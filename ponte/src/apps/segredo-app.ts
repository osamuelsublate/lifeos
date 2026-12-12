import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ErroDaPonte } from "../nucleo/erros.ts";
import { SLUG_DO_APP, type ContratoDoApp } from "./contrato.ts";
import { pastasDoApp } from "./dados-app.ts";

/**
 * Os segredos de um app plugin (docs/reestruturacao/spec.md §3.2, §4.3, §10; onda 3.4): as chaves de serviços externos
 * que o app declara no contrato (`segredos: [{ nome, descricao }]`) e a pessoa preenche na tela do app (menu ›
 * Segredos), sem nunca passar pelo código, pelo cofre ou pelo Claude.
 *
 * - O arquivo é `<pastaDeDados>/apps/<slug>/segredos.env` (permissão 600), na raiz da pasta do app, fora das pastas
 *   montadas no container (`dados/` e `arquivos/`): o app não lê nem muda o arquivo, só recebe as variáveis.
 * - Como chegam ao container: o compose do app traz `env_file` com `${LIFEOS_SEGREDOS}`, e a ponte passa ao `docker
 *   compose` só o caminho do arquivo (`LIFEOS_SEGREDOS`). O valor nunca entra no ambiente da ponte, no compose.yaml
 *   (que fica na pasta do app, que vai para o git e para a exportação), no comando nem na saída do `docker compose`
 *   que a tela e o Claude leem (`compose up` não imprime o ambiente; o `compose config` da conferência de
 *   segurança, `seguranca-infra.ts`, roda sem abrir o `env_file` e descarta o `environment`).
 * - Só os nomes declarados entram no arquivo (um nome tirado do contrato some na próxima subida), e o app com um
 *   segredo faltando não liga: "Falta preencher CHAVE_DO_TEMPO".
 * - A API e a tela só sabem o nome, a descrição e se está preenchido; o valor nunca sai daqui.
 */

export const ARQUIVO_DOS_SEGREDOS = "segredos.env";
/** O tamanho máximo de um valor (uma chave de API, um token). */
export const TAMANHO_MAXIMO = 8192;

export interface SegredoDoApp {
  nome: string;
  descricao: string;
  preenchido: boolean;
}

function exigirSlug(slug: string) {
  if (!SLUG_DO_APP.test(slug)) throw new ErroDaPonte(400, "invalido", `Slug de app inválido: ${slug}`);
}

/** O caminho do `segredos.env` do app. */
export function arquivoDosSegredos(pastaDeDados: string, slug: string): string {
  exigirSlug(slug);
  return join(pastasDoApp(pastaDeDados, slug).raiz, ARQUIVO_DOS_SEGREDOS);
}

/**
 * Uma linha do `env_file` do Compose: o valor entre aspas duplas, com `\`, `"` e `$` escapados (o Compose lê `\\`,
 * `\"` e `$$`), para nada ser interpretado (nem `${OUTRA}`, nem `\n`, nem `#`).
 */
export function linhaDoEnv(nome: string, valor: string): string {
  return `${nome}="${valor.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "$$$$")}"`;
}

/** O contrário de `linhaDoEnv` (só o formato que o LifeOS grava); `null` se a linha não é dele. */
export function lerLinhaDoEnv(linha: string): { nome: string; valor: string } | null {
  const m = /^([A-Z][A-Z0-9_]{0,59})="((?:[^"\\$]|\\\\|\\"|\$\$)*)"$/.exec(linha);
  if (!m) return null;
  return { nome: m[1]!, valor: m[2]!.replace(/\\(["\\])|\$\$/g, (x, c: string | undefined) => c ?? "$") };
}

/** Os valores gravados (arquivo ausente ou linha estranha = nada). Nunca sai deste módulo pela API. */
function lerValores(pastaDeDados: string, slug: string): Map<string, string> {
  const valores = new Map<string, string>();
  let texto = "";
  try {
    texto = readFileSync(arquivoDosSegredos(pastaDeDados, slug), "utf8");
  } catch {
    return valores;
  }
  for (const linha of texto.split("\n")) {
    const l = lerLinhaDoEnv(linha);
    if (l && l.valor !== "") valores.set(l.nome, l.valor);
  }
  return valores;
}

/** Grava o arquivo por cima, de uma vez (temporário e `rename`), com permissão 600, só com os nomes declarados. */
function gravarValores(pastaDeDados: string, contrato: Pick<ContratoDoApp, "slug" | "segredos">, valores: Map<string, string>): string {
  const arq = arquivoDosSegredos(pastaDeDados, contrato.slug);
  mkdirSync(pastasDoApp(pastaDeDados, contrato.slug).raiz, { recursive: true, mode: 0o700 });
  const linhas = contrato.segredos.flatMap((s) => {
    const v = valores.get(s.nome);
    return v ? [linhaDoEnv(s.nome, v)] : [];
  });
  const conteudo = [`# ${ARQUIVO_DOS_SEGREDOS} de ${contrato.slug}: gravado pelo LifeOS (menu do app › Segredos). Não edite nem copie.`, ...linhas, ""].join("\n");
  let atual: string | null = null;
  try {
    atual = readFileSync(arq, "utf8");
  } catch {
    /* ainda não existe */
  }
  if (atual !== conteudo) {
    const tmp = `${arq}.${process.pid}.tmp`;
    writeFileSync(tmp, conteudo, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, arq);
  }
  chmodSync(arq, 0o600);
  return arq;
}

/** O que o app pediu, cada um com a descrição e se está preenchido (nunca o valor). */
export function segredosDoApp(pastaDeDados: string, contrato: Pick<ContratoDoApp, "slug" | "segredos">): SegredoDoApp[] {
  const valores = lerValores(pastaDeDados, contrato.slug);
  return contrato.segredos.map((s) => ({ nome: s.nome, descricao: s.descricao, preenchido: valores.has(s.nome) }));
}

/** Os nomes que o app pediu e ainda não foram preenchidos. */
export function segredosFaltando(pastaDeDados: string, contrato: Pick<ContratoDoApp, "slug" | "segredos">): string[] {
  if (!contrato.segredos.length) return [];
  return segredosDoApp(pastaDeDados, contrato).flatMap((s) => (s.preenchido ? [] : [s.nome]));
}

/** "Falta preencher A", "Falta preencher A e B", "Falta preencher A, B e C". */
export function mensagemDeFalta(nomes: string[]): string {
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : (nomes[0] ?? "");
  return `Falta preencher ${lista}`;
}

/** O 409 do app que não liga por falta de segredo, com onde preencher. */
export function erroDeFalta(nomes: string[]): ErroDaPonte {
  return new ErroDaPonte(409, "falta_segredo", `${mensagemDeFalta(nomes)} (no menu do app › Segredos).`);
}

/**
 * Grava os valores mandados pela tela (`{ NOME: "valor" }`; vazio apaga) por cima dos que já estavam. Nome que o
 * contrato não traz e valor com quebra de linha, caractere de controle ou longo demais são recusados (a mensagem
 * nunca repete o valor). Devolve os nomes que mudaram.
 */
export function gravarSegredos(pastaDeDados: string, contrato: Pick<ContratoDoApp, "slug" | "segredos">, novos: Record<string, string>): string[] {
  const pedidos = new Set(contrato.segredos.map((s) => s.nome));
  for (const [nome, valor] of Object.entries(novos)) {
    if (!pedidos.has(nome)) throw new ErroDaPonte(400, "invalido", `O app ${contrato.slug} não pediu o segredo "${nome.slice(0, 60)}" (só dá para preencher o que está em "segredos" no contrato).`);
    if (typeof valor !== "string") throw new ErroDaPonte(400, "invalido", `O valor de ${nome} tem de ser um texto.`);
    if (valor.length > TAMANHO_MAXIMO) throw new ErroDaPonte(400, "invalido", `O valor de ${nome} é longo demais (no máximo ${TAMANHO_MAXIMO} letras).`);
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f]/.test(valor)) throw new ErroDaPonte(400, "invalido", `O valor de ${nome} não pode ter quebra de linha nem caractere de controle.`);
  }
  const valores = lerValores(pastaDeDados, contrato.slug);
  const mudaram: string[] = [];
  for (const [nome, bruto] of Object.entries(novos)) {
    const valor = bruto.trim();
    if ((valores.get(nome) ?? "") === valor) continue;
    if (valor) valores.set(nome, valor);
    else valores.delete(nome);
    mudaram.push(nome);
  }
  gravarValores(pastaDeDados, contrato, valores);
  return mudaram;
}

/**
 * Antes de subir: o arquivo existe (vazio, se o app não pede nada), com permissão 600 e só os nomes declarados.
 * Devolve a variável que o compose recebe (`LIFEOS_SEGREDOS`: o caminho, nunca os valores).
 */
export function prepararSegredos(pastaDeDados: string, contrato: Pick<ContratoDoApp, "slug" | "segredos">): { LIFEOS_SEGREDOS: string } {
  const arq = arquivoDosSegredos(pastaDeDados, contrato.slug);
  const valores = existsSync(arq) ? lerValores(pastaDeDados, contrato.slug) : new Map<string, string>();
  return { LIFEOS_SEGREDOS: gravarValores(pastaDeDados, contrato, valores) };
}
