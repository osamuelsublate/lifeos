import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { chmod, cp, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { NOME_DO_CONTRATO, SLUG_DO_APP, validarContrato, type ContratoDoApp } from "./contrato.ts";
import { NOME_DO_BANCO, pastasDoApp, prepararPastas } from "./dados-app.ts";
import { decidirInfra, motivoDaInfra, servicosDaInfra } from "./infra.ts";
import { commitDoApp } from "./novo-app.ts";
import { descreverPermissao, gravarConcessoes } from "./permissoes-app.ts";

/**
 * Importar e exportar um app plugin (docs/reestruturacao/spec.md §3.4; onda 4.4).
 *
 * Exportar: um `.zip` da pasta do app (os arquivos na raiz do zip), sem `node_modules`, `.venv`, `__pycache__`, `dist`
 * (a não ser a pasta de uma tela `estatico`), `tela/vendor` (o kit, que o LifeOS põe de novo a cada subida), `.git`,
 * `.env` nem links simbólicos. "Com dados" junta, em `.lifeos-dados/dados/` e `.lifeos-dados/arquivos/`, o banco (uma
 * cópia consistente do SQLite, por `VACUUM INTO`) e os arquivos da pasta de dados do app; nunca a chave da API, a
 * chave pública (onda 3.3), os segredos, as permissões nem a senha do Postgres (eles moram na raiz da pasta de dados,
 * fora dessas duas).
 *
 * Importar: um `.zip`, uma pasta da máquina ou um endereço git (`https://`). Tudo vai primeiro para uma pasta temporária,
 * onde o zip é aberto com cuidado (recusa caminho absoluto, `..`, links simbólicos, arquivo fora da pasta, senha e
 * tamanho exagerado), o contrato é validado e sai o resumo (o que o app faz, as permissões que pede, a internet, os
 * segredos, simples ou guarda-chuva). Só no "Instalar" a pasta vai para `<LIFEOS_APPS_PASTA>/<slug>/` (com "-2" no slug
 * e " 2" no nome se já existir), ganha o git próprio, recebe os dados (se vieram), as permissões começam desligadas e o
 * app sobe pelo mesmo caminho do `app_subir` (o `ligar` do serviço `apps-plugin`).
 *
 * O `infra/` escrito à mão (onda 8.2, `seguranca-infra.ts`): o resumo já traz a conferência do compose (`perigos`, com o
 * motivo de cada um: `privileged`, o socket do Docker, o cofre montado, porta em `0.0.0.0`…) e o "Instalar" recusa um
 * app com perigo. Sem o Docker para conferir agora, o resumo avisa, e a conferência acontece ao ligar.
 *
 * O zip é lido e escrito aqui mesmo, com o `zlib` do Node (sem dependência: a máquina não tem `zip`/`unzip`). Só o
 * formato clássico (sem ZIP64): até 4 GB, mais do que os limites deixam passar.
 */

export const PASTA_DOS_DADOS = ".lifeos-dados";
export const MAX_ZIP = 200 * 1024 * 1024;
export const LIMITES_PADRAO = { zip: MAX_ZIP, total: 500 * 1024 * 1024, arquivos: 20_000 };
export type Limites = typeof LIMITES_PADRAO;
/** Quanto tempo uma importação espera o "Instalar" antes de a pasta temporária ser apagada. */
export const VALIDADE_DA_IMPORTACAO_MS = 60 * 60_000;
export const NAO_E_APP = `Este arquivo não é um app do LifeOS (falta o ${NOME_DO_CONTRATO})`;

const PASTAS_FORA = new Set(["node_modules", ".venv", "venv", "__pycache__", "dist", ".git"]);
const CAMINHOS_FORA = new Set(["tela/vendor"]);
const ARQUIVOS_FORA = new Set([".env", "segredos.env", ".DS_Store"]);
/** O que um zip feito no Mac traz e não é do app. */
const LIXO_DO_ZIP = new Set(["__MACOSX", ".DS_Store"]);

const GIT_AUTOR = ["-c", "user.name=LifeOS", "-c", "user.email=lifeos@127.0.0.1"];

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
const recusar = (motivo: string) => new ErroDaPonte(422, "pacote_invalido", motivo);
/** O fim das recusas do zip: o que fazer. */
const REFACA = "Refaça o zip a partir da pasta do app (ou exporte de novo pelo LifeOS).";

// ============================================================================================================ o zip

export interface EntradaDoZip {
  /** O caminho dentro do zip, com `/`. */
  nome: string;
  dados: Buffer;
  /** O modo Unix (`0o644`, `0o755`). */
  modo?: number;
}

function dataDos(d: Date): { hora: number; dia: number } {
  const ano = Math.min(2107, Math.max(1980, d.getFullYear()));
  return { hora: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dia: ((ano - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/** Monta um `.zip` (deflate, ou guardado quando não diminui), com os nomes em UTF-8 e o modo Unix de cada arquivo. */
export function montarZip(entradas: EntradaDoZip[], quando = new Date()): Buffer {
  const { hora, dia } = dataDos(quando);
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let posicao = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, "utf8");
    const comprimido = deflateRawSync(e.dados);
    const guardar = comprimido.length >= e.dados.length;
    const corpo = guardar ? e.dados : comprimido;
    const crc = crc32(e.dados);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(20, 4);
    l.writeUInt16LE(0x0800, 6); // nomes em UTF-8
    l.writeUInt16LE(guardar ? 0 : 8, 8);
    l.writeUInt16LE(hora, 10);
    l.writeUInt16LE(dia, 12);
    l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(corpo.length, 18);
    l.writeUInt32LE(e.dados.length, 22);
    l.writeUInt16LE(nome.length, 26);
    l.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE((3 << 8) | 20, 4); // feito no Unix
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(guardar ? 0 : 8, 10);
    c.writeUInt16LE(hora, 12);
    c.writeUInt16LE(dia, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(corpo.length, 20);
    c.writeUInt32LE(e.dados.length, 24);
    c.writeUInt16LE(nome.length, 28);
    c.writeUInt32LE((((e.modo ?? 0o644) & 0o7777) | 0o100000) * 0x10000, 38); // arquivo comum
    c.writeUInt32LE(posicao, 42);
    locais.push(l, nome, corpo);
    centrais.push(c, nome);
    posicao += l.length + nome.length + corpo.length;
  }
  const tamanhoCentral = centrais.reduce((s, b) => s + b.length, 0);
  if (posicao + tamanhoCentral > 0xffff_fff0 || entradas.length > 0xffff) throw new ErroDaPonte(413, "grande_demais", "O app é grande demais para um zip.");
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(entradas.length, 8);
  fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(tamanhoCentral, 12);
  fim.writeUInt32LE(posicao, 16);
  return Buffer.concat([...locais, ...centrais, fim]);
}

const TIPO_DO_ARQUIVO = 0o170000;
const ARQUIVO_COMUM = 0o100000;
const PASTA = 0o040000;
const LINK = 0o120000;

/** O caminho de uma entrada do zip é seguro? Devolve o caminho limpo (com `/`), ou lança com o motivo. */
export function caminhoSeguro(nome: string): string {
  if (!nome || nome.includes("\0")) throw recusar(`O zip tem um nome de arquivo inválido. ${REFACA}`);
  const n = nome.replace(/\\/g, "/");
  if (n.startsWith("/") || /^[A-Za-z]:/.test(n)) throw recusar(`O zip tem um arquivo com caminho absoluto (${nome}), que escreveria fora da pasta do app: recusado. ${REFACA}`);
  const partes = n.split("/").filter((p) => p !== "" && p !== ".");
  if (partes.includes("..")) throw recusar(`O zip tem um arquivo que sai da pasta do app (${nome}, com ..): recusado. ${REFACA}`);
  return partes.join("/");
}

/**
 * Abre o zip em `destino` (uma pasta vazia), conferindo cada entrada antes de escrever: caminho absoluto, `..`, arquivo
 * que cairia fora da pasta, link simbólico (ou qualquer coisa que não é arquivo ou pasta), senha, compressão
 * desconhecida, o total descompactado e o número de arquivos. Devolve quantos arquivos e quantos bytes escreveu.
 */
export async function extrairZip(zip: Buffer, destino: string, limites: Limites = LIMITES_PADRAO): Promise<{ arquivos: number; tamanho: number }> {
  if (zip.length > limites.zip) throw new ErroDaPonte(413, "grande_demais", `O zip passa de ${mb(limites.zip)}.`);
  // o fim do diretório central: nos últimos 22 + 65535 bytes (o comentário)
  let fim = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (zip.length < 22 || fim < 0) throw recusar("Este arquivo não é um .zip (ou está corrompido). Escolha o .zip do app (o que o Exportar do LifeOS gera).");
  const total = zip.readUInt16LE(fim + 10);
  const tamanhoCentral = zip.readUInt32LE(fim + 12);
  let p = zip.readUInt32LE(fim + 16);
  if (total === 0xffff || p === 0xffffffff) throw recusar("Zip grande demais (ZIP64): recusado.");
  if (p + tamanhoCentral > fim) throw recusar("O zip está corrompido (o índice aponta para fora do arquivo).");
  if (total > limites.arquivos) throw new ErroDaPonte(413, "grande_demais", `O zip tem arquivos demais (${total}; o limite é ${limites.arquivos}).`);
  const raiz = resolve(destino);
  const vistos = new Set<string>();
  let soma = 0;
  let arquivos = 0;
  for (let k = 0; k < total; k++) {
    if (p + 46 > fim || zip.readUInt32LE(p) !== 0x02014b50) throw recusar("O zip está corrompido (o índice não fecha).");
    const feitoEm = zip.readUInt16LE(p + 4) >> 8;
    const flags = zip.readUInt16LE(p + 8);
    const metodo = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16);
    const tamanhoComprimido = zip.readUInt32LE(p + 20);
    const tamanho = zip.readUInt32LE(p + 24);
    const nNome = zip.readUInt16LE(p + 28);
    const nExtra = zip.readUInt16LE(p + 30);
    const nComentario = zip.readUInt16LE(p + 32);
    const externos = zip.readUInt32LE(p + 38);
    const local = zip.readUInt32LE(p + 42);
    const nomeCru = zip.subarray(p + 46, p + 46 + nNome).toString("utf8");
    p += 46 + nNome + nExtra + nComentario;

    const ehPasta = nomeCru.endsWith("/") || nomeCru.endsWith("\\");
    const tipo = feitoEm === 3 ? (externos >>> 16) & TIPO_DO_ARQUIVO : 0;
    if (tipo === LINK) throw recusar(`O zip tem um link simbólico (${nomeCru}), que poderia apontar para fora da pasta do app: recusado. Troque o link pelo arquivo de verdade e refaça o zip.`);
    if (tipo && tipo !== ARQUIVO_COMUM && tipo !== PASTA) throw recusar(`O zip tem algo que não é arquivo nem pasta (${nomeCru}): recusado. ${REFACA}`);
    const rel = caminhoSeguro(nomeCru);
    if (!rel) continue;
    const alvo = resolve(raiz, rel);
    if (alvo !== raiz && !alvo.startsWith(raiz + sep)) throw recusar(`O zip tem um arquivo que sai da pasta do app (${nomeCru}): recusado. ${REFACA}`);
    if (ehPasta || tipo === PASTA) {
      await mkdir(alvo, { recursive: true });
      continue;
    }
    if (flags & 1) throw recusar(`O zip tem arquivo protegido por senha (${nomeCru}): o LifeOS não abre zip com senha. Refaça o zip sem senha.`);
    if (metodo !== 0 && metodo !== 8) throw recusar(`O zip usa uma compressão que o LifeOS não abre (${nomeCru}). Refaça o zip com a compressão padrão.`);
    if (vistos.has(rel)) throw recusar(`O zip tem o arquivo ${rel} duas vezes: recusado. ${REFACA}`);
    vistos.add(rel);
    soma += tamanho;
    if (soma > limites.total) throw new ErroDaPonte(413, "grande_demais", `O app descompactado passa de ${mb(limites.total)}: recusado. Tire do zip o que não é do app (node_modules, .venv, vídeos, dados).`);
    if (local + 30 > zip.length || zip.readUInt32LE(local) !== 0x04034b50) throw recusar(`O zip está corrompido (${nomeCru}).`);
    const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (inicio + tamanhoComprimido > zip.length) throw recusar(`O zip está corrompido (${nomeCru}).`);
    const corpo = zip.subarray(inicio, inicio + tamanhoComprimido);
    let dados: Buffer;
    try {
      // o tamanho do índice manda: um arquivo que diz ter 1 KB e descompacta 1 GB para no limite (a bomba de zip)
      dados = metodo === 0 ? Buffer.from(corpo) : inflateRawSync(corpo, { maxOutputLength: Math.max(1, tamanho) });
    } catch (e) {
      const grande = /larger than|maxOutputLength|ERR_BUFFER_TOO_LARGE/i.test(`${(e as Error).message} ${(e as NodeJS.ErrnoException).code ?? ""}`);
      throw recusar(grande ? `O arquivo ${rel} descompacta mais do que o zip diz: recusado.` : `O zip está corrompido (${rel}).`);
    }
    if (dados.length !== tamanho || crc32(dados) !== crc) throw recusar(`O zip está corrompido (${rel}: o conteúdo não confere).`);
    await mkdir(dirname(alvo), { recursive: true });
    // `wx`: nunca escreve por cima (nem através de algo que já está lá)
    await writeFile(alvo, dados, { flag: "wx", mode: tipo && (externos >>> 16) & 0o111 ? 0o755 : 0o644 });
    arquivos++;
  }
  return { arquivos, tamanho: soma };
}

// ===================================================================================================== as pastas

export interface ArquivoListado {
  /** O caminho relativo, com `/`. */
  rel: string;
  abs: string;
  tamanho: number;
  modo: number;
}

/** O que fica de fora da exportação (e da importação de uma pasta). `estatico`: a pasta da tela estática, que fica. */
export function ficaDeFora(rel: string, ehPasta: boolean, estatico: string | null = null): boolean {
  const partes = rel.split("/");
  const nome = partes[partes.length - 1]!;
  if (rel === PASTA_DOS_DADOS) return true;
  if (ehPasta) {
    if (estatico && rel === estatico) return false;
    return PASTAS_FORA.has(nome) || CAMINHOS_FORA.has(rel);
  }
  return ARQUIVOS_FORA.has(nome);
}

/**
 * Lista os arquivos de uma pasta (sem seguir links). `fora`: o que pular; `links`: `"pular"` (exportar) ou `"recusar"`
 * (importar). Lança 413 acima dos limites.
 */
export async function listarArquivos(
  raiz: string,
  o: { fora?: (rel: string, ehPasta: boolean) => boolean; links: "pular" | "recusar"; limites?: Limites; prefixo?: string },
): Promise<ArquivoListado[]> {
  const limites = o.limites ?? LIMITES_PADRAO;
  const saida: ArquivoListado[] = [];
  let soma = 0;
  const andar = async (pasta: string, base: string) => {
    const itens = await readdir(pasta, { withFileTypes: true });
    itens.sort((a, b) => a.name.localeCompare(b.name));
    for (const d of itens) {
      const rel = base ? `${base}/${d.name}` : d.name;
      const abs = join(pasta, d.name);
      if (d.isSymbolicLink()) {
        if (o.fora?.(rel, false) || o.fora?.(rel, true)) continue;
        if (o.links === "recusar") throw recusar(`O app tem um link simbólico (${rel}): recusado. Troque o link pelo arquivo de verdade.`);
        continue;
      }
      if (d.isDirectory()) {
        if (o.fora?.(rel, true)) continue;
        await andar(abs, rel);
        continue;
      }
      if (!d.isFile()) {
        if (o.links === "recusar") throw recusar(`O app tem algo que não é arquivo nem pasta (${rel}): recusado.`);
        continue;
      }
      if (o.fora?.(rel, false)) continue;
      const s = await lstat(abs);
      soma += s.size;
      if (soma > limites.total) throw new ErroDaPonte(413, "grande_demais", `O app passa de ${mb(limites.total)}.`);
      if (saida.length >= limites.arquivos) throw new ErroDaPonte(413, "grande_demais", `O app tem arquivos demais (mais de ${limites.arquivos}).`);
      saida.push({ rel: (o.prefixo ?? "") + rel, abs, tamanho: s.size, modo: s.mode & 0o777 });
    }
  };
  await andar(raiz, "");
  return saida;
}

/** Copia a lista para `destino` (as pastas são criadas). */
async function copiarLista(lista: ArquivoListado[], destino: string, tirarPrefixo = ""): Promise<void> {
  for (const a of lista) {
    const alvo = join(destino, ...a.rel.slice(tirarPrefixo.length).split("/"));
    await mkdir(dirname(alvo), { recursive: true });
    await cp(a.abs, alvo, { errorOnExist: true, force: false });
    await chmod(alvo, a.modo & 0o111 ? 0o755 : 0o644);
  }
}

const temConteudo = (pasta: string) => {
  try {
    return readdirSync(pasta).length > 0;
  } catch {
    return false;
  }
};

// ===================================================================================================== exportar

/** A pasta da tela estática (fica na exportação mesmo se for `dist`), ou `null`. */
const pastaEstatica = (c: ContratoDoApp) => (c.tela.modo === "estatico" && c.tela.pasta ? c.tela.pasta.replace(/\\/g, "/").replace(/^\.\/|\/+$/g, "") : null);

/**
 * O zip de um app (`<slug>.zip`). `comDados`: junta o banco e os arquivos da pasta de dados em `.lifeos-dados/`.
 * Lança 404 sem a pasta, 422 com o contrato inválido e 413 acima dos limites.
 */
export async function exportarApp(p: { pastaDosApps: string; pastaDeDados: string; slug: string; comDados?: boolean; limites?: Limites }): Promise<{ nomeDoArquivo: string; zip: Buffer }> {
  const limites = p.limites ?? LIMITES_PADRAO;
  if (!SLUG_DO_APP.test(p.slug)) throw invalido(`Slug de app inválido: ${p.slug}`);
  const pasta = join(p.pastaDosApps, p.slug);
  let texto: string;
  try {
    texto = await readFile(join(pasta, NOME_DO_CONTRATO), "utf8");
  } catch {
    throw new ErroDaPonte(404, "nao_encontrado", `Nenhum app plugin ${p.slug} para exportar.`);
  }
  const v = validarContrato(texto, p.slug);
  if (!v.ok) throw new ErroDaPonte(422, "contrato_invalido", `O ${NOME_DO_CONTRATO} de ${p.slug} não vale (corrija antes de exportar): ${v.motivos.join("; ")}`);
  const estatico = pastaEstatica(v.contrato);
  const lista = await listarArquivos(pasta, { fora: (rel, ehPasta) => ficaDeFora(rel, ehPasta, estatico), links: "pular", limites });
  const entradas: EntradaDoZip[] = [];
  let soma = 0;
  const juntar = async (a: ArquivoListado) => {
    soma += a.tamanho;
    if (soma > limites.total) throw new ErroDaPonte(413, "grande_demais", `O app passa de ${mb(limites.total)}.`);
    entradas.push({ nome: a.rel, dados: await readFile(a.abs), modo: a.modo });
  };
  for (const a of lista) await juntar(a);
  let temp: string | null = null;
  try {
    if (p.comDados) {
      const pastas = pastasDoApp(p.pastaDeDados, p.slug);
      if (existsSync(pastas.dados)) {
        const dados = await listarArquivos(pastas.dados, { links: "pular", limites, prefixo: `${PASTA_DOS_DADOS}/dados/`, fora: (rel) => /\.db-(wal|shm|journal)$/.test(rel) });
        for (const a of dados) {
          // o SQLite: uma cópia consistente (com o que ainda está no WAL), mesmo com o app ligado
          if (a.rel.endsWith(`/${NOME_DO_BANCO}`) || /\.(db|sqlite3?)$/.test(a.rel)) {
            temp ??= await mkdtemp(join(tmpdir(), "lifeos-exportar-"));
            const copia = join(temp, `${entradas.length}.db`);
            try {
              const db = new DatabaseSync(a.abs, { readOnly: true });
              try {
                db.exec(`VACUUM INTO '${copia.replace(/'/g, "''")}'`);
              } finally {
                db.close();
              }
              await juntar({ ...a, abs: copia, tamanho: statSync(copia).size });
              continue;
            } catch {
              /* não é um SQLite: vai como está */
            }
          }
          await juntar(a);
        }
      }
      if (existsSync(pastas.arquivos)) for (const a of await listarArquivos(pastas.arquivos, { links: "pular", limites, prefixo: `${PASTA_DOS_DADOS}/arquivos/` })) await juntar(a);
    }
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true });
  }
  return { nomeDoArquivo: `${p.slug}${p.comDados ? "-com-dados" : ""}.zip`, zip: montarZip(entradas) };
}

// ===================================================================================================== importar

export type FonteDoPacote = { zip: Buffer } | { pasta: string } | { git: string };

export interface ResumoDaImportacao {
  id: string;
  origem: "zip" | "pasta" | "git";
  slug: string;
  nome: string;
  descricao: string;
  icone: string;
  versao: string;
  /** Com que slug e nome ele entra (com "-2" e " 2" quando já existe um igual). */
  instalarComo: { slug: string; nome: string };
  tipo: "simples" | "guarda-chuva";
  servicos: Array<{ nome: string; tipo: string; descricao: string }>;
  banco: ContratoDoApp["dados"]["banco"];
  /** O que o app pede ao LifeOS (começa tudo desligado; a pessoa liga em menu › Permissões). */
  permissoes: Array<{ permissao: string; nome: string; descricao: string }>;
  /** As rotas que podem sair pela internet (só com a internet do app ligada pela pessoa). */
  internet: string[];
  /** Os nomes das variáveis que a pessoa preenche (nunca os valores). */
  segredos: string[];
  /** O pacote trouxe dados (o banco e os arquivos). */
  dados: { vem: boolean; arquivos: number; tamanho: number };
  /** O `infra/` foi escrito à mão: o LifeOS sobe como está, sem gerar, depois de conferir. */
  infraManual: boolean;
  /** O que o compose escrito à mão pede de perigoso (cada um com o motivo): com algum, o "Instalar" recusa. */
  perigos: string[];
  arquivos: number;
  tamanho: number;
  avisos: string[];
}

interface Pendente {
  id: string;
  pasta: string;
  app: string;
  resumo: ResumoDaImportacao;
  em: number;
}

function git(args: string[], o: { cwd?: string; timeout?: number } = {}): Promise<void> {
  return new Promise((ok, falhou) =>
    execFile(
      "git",
      args,
      { timeout: o.timeout ?? 20_000, cwd: o.cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "echo", GIT_CONFIG_NOSYSTEM: "1" }, maxBuffer: 1024 * 1024 },
      (e, _out, err) => (e ? falhou(new Error(String(err || e.message).trim().split("\n").slice(-3).join(" "))) : ok()),
    ),
  );
}

/** O endereço git aceito: só `https://`, sem usuário e senha no endereço. */
export function enderecoGit(s: string): string {
  let u: URL;
  try {
    u = new URL(s.trim());
  } catch {
    throw invalido(`Endereço git inválido: ${s}. Use um endereço https:// (ex.: https://github.com/fulano/plantas).`);
  }
  if (u.protocol !== "https:") throw invalido("Só endereço git https:// (nada de ssh, git://, file:// ou http).");
  if (u.username || u.password) throw invalido("Tire o usuário e a senha do endereço git: só repositórios públicos por https://.");
  return u.href;
}

/** A pasta com o `lifeos-app.json`: a raiz, ou a única pasta da raiz (o zip de uma pasta, o "Download ZIP" do GitHub). */
function acharRaiz(pasta: string, naoE: string): string {
  if (existsSync(join(pasta, NOME_DO_CONTRATO))) return pasta;
  const itens = readdirSync(pasta, { withFileTypes: true }).filter((d) => !LIXO_DO_ZIP.has(d.name));
  const unica = itens.length === 1 && itens[0]!.isDirectory() ? join(pasta, itens[0]!.name) : null;
  if (unica && existsSync(join(unica, NOME_DO_CONTRATO))) return unica;
  throw recusar(naoE);
}

const ocupadaNaPasta = (pastaDosApps: string, slug: string) => existsSync(join(pastaDosApps, slug));

/** O slug e o nome livres: o do contrato, ou com "-2"/" 2", "-3"/" 3"… */
export async function slugLivre(pastaDosApps: string, slug: string, nome: string, ocupado: (slug: string) => boolean | Promise<boolean> = () => false): Promise<{ slug: string; nome: string }> {
  for (let n = 1; n < 1000; n++) {
    const fim = n === 1 ? "" : `-${n}`;
    const s = n === 1 ? slug : `${slug.slice(0, 40 - fim.length).replace(/-+$/, "")}${fim}`;
    if (!ocupadaNaPasta(pastaDosApps, s) && !(await ocupado(s))) return { slug: s, nome: n === 1 ? nome : `${nome.slice(0, 60 - String(n).length - 1).trimEnd()} ${n}` };
  }
  throw new ErroDaPonte(409, "app_existe", `Já existem apps demais com o slug ${slug}.`);
}

export interface ServicoDePacotes {
  exportar(slug: string, comDados?: boolean): Promise<{ nomeDoArquivo: string; zip: Buffer }>;
  preparar(fonte: FonteDoPacote): Promise<ResumoDaImportacao>;
  instalar(id: string, o?: { esperar?: boolean }): Promise<{ slug: string; nome: string; app: unknown; erro: string | null }>;
  descartar(id: string): Promise<void>;
  fechar(): Promise<void>;
}

/** O pedaço do serviço `apps-plugin` que a importação usa: o mesmo `ligar` do `app_subir`. */
export interface SubidaDoApp {
  ligar(slug: string, o?: { esperar?: boolean }): Promise<unknown>;
  situacaoDoDocker(forcar?: boolean): Promise<{ ok: boolean; mensagem?: string | null; como?: string | null }>;
  /** A conferência de segurança do `infra/` escrito à mão (`apps-plugin.ts`, `conferirInfra`). */
  conferirInfra?(pastaDoApp: string, contrato: ContratoDoApp, slug: string): Promise<{ motivos: string[]; erro: string | null }>;
}

export function criarServicoDePacotes(o: {
  pastaDosApps: string;
  pastaDeDados: string;
  plugins: SubidaDoApp;
  /** Já existe um app com esse slug em outro lugar (um manifesto do cofre)? */
  ocupado?: (slug: string) => boolean | Promise<boolean>;
  /** A lista de Apps mudou (o app novo entrou). */
  aoInstalar?: (slug: string) => void;
  pastaTemporaria?: string;
  limites?: Limites;
  agora?: () => number;
}): ServicoDePacotes {
  const limites = o.limites ?? LIMITES_PADRAO;
  const agora = o.agora ?? Date.now;
  const pendentes = new Map<string, Pendente>();

  async function limparVencidas() {
    for (const [id, p] of pendentes) {
      if (agora() - p.em > VALIDADE_DA_IMPORTACAO_MS) {
        pendentes.delete(id);
        await rm(p.pasta, { recursive: true, force: true });
      }
    }
  }

  async function preparar(fonte: FonteDoPacote): Promise<ResumoDaImportacao> {
    await limparVencidas();
    const base = o.pastaTemporaria ?? tmpdir();
    await mkdir(base, { recursive: true });
    const pasta = await mkdtemp(join(base, "lifeos-importar-"));
    try {
      let bruto: string;
      let naoE = NAO_E_APP;
      let origem: ResumoDaImportacao["origem"];
      if ("zip" in fonte) {
        origem = "zip";
        bruto = join(pasta, "bruto");
        await mkdir(bruto);
        await extrairZip(fonte.zip, bruto, limites);
      } else if ("pasta" in fonte) {
        origem = "pasta";
        if (!isAbsolute(fonte.pasta)) throw invalido("Diga o caminho inteiro da pasta (ex.: /home/voce/projetos/plantas).");
        bruto = resolve(fonte.pasta);
        const s = await stat(bruto).catch(() => null);
        if (!s?.isDirectory()) throw invalido(`A pasta ${fonte.pasta} não existe.`);
        naoE = `Esta pasta não é um app do LifeOS (falta o ${NOME_DO_CONTRATO})`;
      } else {
        origem = "git";
        const url = enderecoGit(fonte.git);
        bruto = join(pasta, "bruto");
        try {
          await git(["-c", "protocol.allow=never", "-c", "protocol.https.allow=always", "-c", "core.symlinks=true", "clone", "--depth", "1", "--single-branch", "--no-tags", "--quiet", "--", url, bruto], { timeout: 120_000 });
        } catch (e) {
          throw new ErroDaPonte(422, "git_falhou", `Não deu para baixar o repositório ${url} (${(e as Error).message}). Confira o endereço e se o repositório é público.`);
        }
        naoE = `Este repositório não é um app do LifeOS (falta o ${NOME_DO_CONTRATO} na raiz)`;
      }
      const raiz = acharRaiz(bruto, naoE);
      const texto = await readFile(join(raiz, NOME_DO_CONTRATO), "utf8");
      const v = validarContrato(texto);
      if (!v.ok) throw recusar(`O ${NOME_DO_CONTRATO} deste app não vale, e o LifeOS não instala assim:\n- ${v.motivos.join("\n- ")}\nPeça a quem fez o app para corrigir o contrato.`);
      const c = v.contrato;
      // a cópia limpa: sem o que não é do app, sem links simbólicos, dentro dos limites
      const lista = await listarArquivos(raiz, { fora: (rel, ehPasta) => (origem === "zip" ? rel === ".git" || LIXO_DO_ZIP.has(rel.split("/").pop()!) : ficaDeFora(rel, ehPasta, pastaEstatica(c)) && rel !== PASTA_DOS_DADOS), links: "recusar", limites });
      const app = join(pasta, "app");
      await mkdir(app);
      await copiarLista(lista, app);
      if (origem !== "pasta") await rm(bruto, { recursive: true, force: true });
      const semInfra = motivoDaInfra(app, c);
      if (semInfra) throw recusar(`Este app não tem como subir: ${semInfra}. Peça a quem fez o app para corrigir.`);
      const doApp = lista.filter((a) => !a.rel.startsWith(`${PASTA_DOS_DADOS}/`));
      const dosDados = lista.filter((a) => a.rel.startsWith(`${PASTA_DOS_DADOS}/dados/`) || a.rel.startsWith(`${PASTA_DOS_DADOS}/arquivos/`));
      const ss = servicosDaInfra(c);
      const infraManual = decidirInfra(app, c) === "manter";
      const instalarComo = await slugLivre(o.pastaDosApps, c.slug, c.nome, o.ocupado);
      const avisos: string[] = [];
      let perigos: string[] = [];
      if (infraManual) {
        const conferido = o.plugins.conferirInfra ? await o.plugins.conferirInfra(app, c, instalarComo.slug) : { motivos: [], erro: "a conferência não está ligada" };
        perigos = conferido.motivos;
        if (perigos.length) avisos.push(`O LifeOS não instala este app: o infra/compose.yaml (escrito à mão) pede ao Docker o que não é seguro:\n- ${perigos.join("\n- ")}\nPeça a quem fez o app para tirar isso do compose e importe de novo.`);
        else if (conferido.erro) avisos.push(`O app traz o infra/ escrito à mão, e o LifeOS não conseguiu conferir agora (${conferido.erro}). Ele confere de novo ao ligar e recusa se o compose pedir algo perigoso. Instale só se você confia em quem mandou.`);
        else avisos.push("O app traz o infra/ escrito à mão: o LifeOS sobe como está. Ele conferiu e não achou nada perigoso (privileged, socket do Docker, cofre montado, porta aberta para a rede). Instale só se você confia em quem mandou.");
      }
      if (c.dados.banco === "postgres") avisos.push("O banco é Postgres: os dados dele não vêm no pacote (só o SQLite, o TinyDB e os arquivos).");
      const id = randomBytes(12).toString("hex");
      const resumo: ResumoDaImportacao = {
        id,
        origem,
        slug: c.slug,
        nome: c.nome,
        descricao: c.descricao,
        icone: c.icone,
        versao: c.versao,
        instalarComo,
        tipo: ss.length > 1 ? "guarda-chuva" : "simples",
        servicos: ss.map((s) => ({ nome: s.nome, tipo: s.tipo, descricao: s.descricao ?? "" })),
        banco: c.dados.banco,
        permissoes: [...new Set(c.permissoes)].map((x) => ({ permissao: x, ...descreverPermissao(x) })),
        internet: c.rotas.publicas,
        segredos: c.segredos.map((x) => x.nome),
        dados: { vem: dosDados.length > 0, arquivos: dosDados.length, tamanho: dosDados.reduce((s, a) => s + a.tamanho, 0) },
        infraManual,
        perigos,
        arquivos: doApp.length,
        tamanho: doApp.reduce((s, a) => s + a.tamanho, 0),
        avisos,
      };
      pendentes.set(id, { id, pasta, app, resumo, em: agora() });
      return resumo;
    } catch (e) {
      await rm(pasta, { recursive: true, force: true });
      throw e;
    }
  }

  async function instalar(id: string, op: { esperar?: boolean } = {}) {
    const p = pendentes.get(id);
    if (!p) throw new ErroDaPonte(404, "nao_encontrado", "Esta importação não existe mais (passou de uma hora ou já foi instalada). Escolha o app de novo.");
    if (p.resumo.perigos.length) {
      pendentes.delete(id);
      await rm(p.pasta, { recursive: true, force: true });
      throw new ErroDaPonte(
        422,
        "infra_perigosa",
        `O LifeOS não instala ${p.resumo.nome}: o infra/compose.yaml (escrito à mão) pede ao Docker o que não é seguro:\n- ${p.resumo.perigos.join("\n- ")}\nPeça a quem fez o app para tirar isso do compose e importe de novo.`,
      );
    }
    const docker = await o.plugins.situacaoDoDocker(true);
    if (!docker.ok) throw new ErroDaPonte(503, "sem_docker", `${docker.mensagem ?? "O Docker não respondeu."} ${docker.como ?? ""}`.trim());
    pendentes.delete(id);
    try {
      const contrato = JSON.parse(await readFile(join(p.app, NOME_DO_CONTRATO), "utf8")) as Record<string, unknown>;
      await mkdir(o.pastaDosApps, { recursive: true });
      // o slug livre agora; `mkdir` sem recursive falha se outro chegou antes (e tenta o próximo)
      let livre = await slugLivre(o.pastaDosApps, p.resumo.slug, p.resumo.nome, o.ocupado);
      let destino = join(o.pastaDosApps, livre.slug);
      for (let i = 0; ; i++) {
        try {
          await mkdir(destino);
          break;
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "EEXIST" || i > 20) throw e;
          livre = await slugLivre(o.pastaDosApps, p.resumo.slug, p.resumo.nome, o.ocupado);
          destino = join(o.pastaDosApps, livre.slug);
        }
      }
      const { slug, nome } = livre;
      for (const item of readdirSync(p.app)) if (item !== PASTA_DOS_DADOS) await cp(join(p.app, item), join(destino, item), { recursive: true, errorOnExist: true, force: false });
      if (slug !== p.resumo.slug || nome !== p.resumo.nome) await writeFile(join(destino, NOME_DO_CONTRATO), JSON.stringify({ ...contrato, slug, nome }, null, 2) + "\n", "utf8");
      await git(["init", "-q", "-b", "main"], { cwd: destino });
      await commitDoApp(destino, `Importado: ${nome} (${p.resumo.versao})`);
      // os dados (se vieram) vão para a pasta de dados do app novo antes de subir; o que já estava lá fica guardado ao lado
      const vindos = join(p.app, PASTA_DOS_DADOS);
      if (p.resumo.dados.vem) {
        const pastas = prepararPastas(o.pastaDeDados, slug);
        const antes = join(pastas.raiz, `antes-da-importacao-${new Date(agora()).toISOString().replace(/[:.]/g, "-")}`);
        for (const [sub, alvo] of [["dados", pastas.dados], ["arquivos", pastas.arquivos]] as const) {
          const origem = join(vindos, sub);
          if (!existsSync(origem)) continue;
          if (temConteudo(alvo)) {
            await mkdir(antes, { recursive: true });
            await rename(alvo, join(antes, sub));
            await mkdir(alvo, { recursive: true, mode: 0o700 });
          }
          await cp(origem, alvo, { recursive: true, force: true });
        }
      }
      // as permissões começam todas desligadas (mesmo se a pasta de dados já tinha concessões de um app com esse slug)
      gravarConcessoes(o.pastaDeDados, slug, []);
      o.aoInstalar?.(slug);
      try {
        const app = await o.plugins.ligar(slug, op);
        return { slug, nome, app, erro: null };
      } catch (e) {
        return { slug, nome, app: null, erro: (e as Error).message };
      }
    } finally {
      await rm(p.pasta, { recursive: true, force: true });
    }
  }

  async function descartar(id: string) {
    const p = pendentes.get(id);
    if (!p) return;
    pendentes.delete(id);
    await rm(p.pasta, { recursive: true, force: true });
  }

  async function fechar() {
    for (const p of pendentes.values()) await rm(p.pasta, { recursive: true, force: true });
    pendentes.clear();
  }

  return {
    exportar: (slug, comDados = false) => exportarApp({ pastaDosApps: o.pastaDosApps, pastaDeDados: o.pastaDeDados, slug, comDados, limites }),
    preparar,
    instalar,
    descartar,
    fechar,
  };
}
