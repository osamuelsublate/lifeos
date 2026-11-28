import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { FastifyError } from "fastify";
import { prepararCofre } from "../cofre/index.ts";
import type { ServicoCofre, ServicoGit } from "../contrato/servicos.ts";
import { dataNoFuso } from "../execucoes/forma.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";

/**
 * Os anexos do chat (prompt §6.3): arquivos, imagens, o que foi colado ou arrastado para a barra.
 *
 * `POST /api/anexos` (multipart/form-data, um ou mais campos de arquivo) grava cada um em
 * `entrada/anexos/AAAA-MM-DD/<nome saneado>` (a data no fuso do usuário) e devolve
 * `{ caminhos: [...], anexos: [{ caminho, nome, tamanho, tipo }] }`. O pedido ao Claude leva os caminhos em `anexos`.
 *
 * O caminho passa pelo `ServicoCofre` (`resolver`: dentro do cofre, sem `..`, sem link para fora, sem `.git/`); o
 * conteúdo é gravado em bytes (o cofre só sabe gravar texto) e vira um commit agrupado do usuário.
 */

/** Por arquivo. */
export const MAX_ARQUIVO = 20 * 1024 * 1024;
/** O corpo inteiro (vários arquivos). */
export const MAX_CORPO = 25 * 1024 * 1024;
export const MAX_ARQUIVOS = 10;
export const PASTA_DE_ANEXOS = "entrada/anexos";

export interface ParteDoFormulario {
  campo: string;
  nomeDoArquivo: string | null;
  tipo: string;
  dados: Buffer;
}

/** Lê um corpo multipart/form-data inteiro (já em memória). Lança `invalido` se a forma não fecha. */
export function lerMultipart(corpo: Buffer, tipoDoConteudo: string): ParteDoFormulario[] {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(tipoDoConteudo);
  const fronteira = (m?.[1] ?? m?.[2] ?? "").trim();
  if (!fronteira) throw invalido("Envie os anexos como multipart/form-data.");
  const marca = Buffer.from(`--${fronteira}`);
  const partes: ParteDoFormulario[] = [];
  let pos = corpo.indexOf(marca);
  if (pos < 0) throw invalido("O formulário dos anexos veio incompleto.");
  for (;;) {
    pos += marca.length;
    // "--" depois da fronteira fecha o formulário
    if (corpo[pos] === 0x2d && corpo[pos + 1] === 0x2d) break;
    if (corpo[pos] === 0x0d && corpo[pos + 1] === 0x0a) pos += 2;
    const fimDoCabecalho = corpo.indexOf("\r\n\r\n", pos);
    if (fimDoCabecalho < 0) throw invalido("O formulário dos anexos veio incompleto.");
    const cabecalho = corpo.subarray(pos, fimDoCabecalho).toString("utf8");
    const inicio = fimDoCabecalho + 4;
    const proxima = corpo.indexOf(Buffer.concat([Buffer.from("\r\n"), marca]), inicio);
    if (proxima < 0) throw invalido("O formulário dos anexos veio incompleto.");
    const disp = /^content-disposition:(.*)$/im.exec(cabecalho)?.[1] ?? "";
    const campo = /\bname="([^"]*)"/i.exec(disp)?.[1] ?? "";
    const nomeAsterisco = /\bfilename\*=(?:UTF-8'')?([^;]+)/i.exec(disp)?.[1];
    const nomeSimples = /\bfilename="([^"]*)"/i.exec(disp)?.[1];
    let nomeDoArquivo: string | null = null;
    if (nomeAsterisco) {
      try {
        nomeDoArquivo = decodeURIComponent(nomeAsterisco.trim().replace(/^"|"$/g, ""));
      } catch {
        nomeDoArquivo = nomeAsterisco;
      }
    } else if (nomeSimples !== undefined) nomeDoArquivo = nomeSimples;
    const tipo = (/^content-type:\s*(.*)$/im.exec(cabecalho)?.[1] ?? "application/octet-stream").trim();
    partes.push({ campo, nomeDoArquivo, tipo, dados: corpo.subarray(inicio, proxima) });
    pos = proxima + 2;
  }
  return partes;
}

/**
 * O nome que vai para o disco: só a última parte do caminho, sem caracteres de controle nem separadores, sem ponto no
 * começo (nada de arquivo escondido), com no máximo 80 caracteres e a extensão preservada.
 */
export function sanearNome(bruto: string): string {
  const base = (bruto.split(/[\\/]/).pop() ?? "").normalize("NFC");
  let nome = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^\p{L}\p{N} ._()+,-]/gu, "-")
    .replace(/\s+/g, " ")
    .replace(/-{2,}/g, "-")
    .trim()
    .replace(/^[.\s-]+/, "")
    .replace(/[.\s]+$/, "");
  const ext = /(\.[\p{L}\p{N}]{1,10})$/u.exec(nome)?.[1] ?? "";
  let raiz = ext ? nome.slice(0, -ext.length) : nome;
  if (!raiz.replace(/[-_ ()+,]/g, "")) raiz = "anexo";
  if (raiz.length + ext.length > 80) raiz = raiz.slice(0, 80 - ext.length).trim();
  nome = raiz + ext.toLowerCase();
  return nome;
}

const rotas: ModuloDeRotas = async (app, ctx) => {
  prepararCofre(ctx, { log: app.log });
  const cofre = () => ctx.servicos.get("cofre") as ServicoCofre;
  const git = () => ctx.servicos.get("git") as ServicoGit | undefined;

  /** `entrada/anexos/<dia>/<nome>`, com `-2`, `-3`… se já existe. */
  const caminhoLivre = (dia: string, nome: string): string => {
    const ext = /(\.[^.]+)$/.exec(nome)?.[1] ?? "";
    const raiz = ext ? nome.slice(0, -ext.length) : nome;
    let c = `${PASTA_DE_ANEXOS}/${dia}/${nome}`;
    for (let k = 2; existsSync(cofre().resolver(c)); k++) c = `${PASTA_DE_ANEXOS}/${dia}/${raiz}-${k}${ext}`;
    return c;
  };

  const gravar = async (caminho: string, dados: Buffer) => {
    const abs = cofre().resolver(caminho);
    await mkdir(dirname(abs), { recursive: true });
    const tmp = join(dirname(abs), `.anexo.lifeos-tmp-${randomBytes(4).toString("hex")}`);
    try {
      await writeFile(tmp, dados);
      await rename(tmp, abs);
    } catch (e) {
      await rm(tmp, { force: true });
      throw e;
    }
  };

  // o formulário chega cru: um escopo próprio, para o leitor de multipart não valer para as rotas das outras frentes
  await app.register(async (escopo) => {
    escopo.addContentTypeParser("multipart/form-data", { parseAs: "buffer", bodyLimit: MAX_CORPO }, (_req, corpo, pronto) => pronto(null, corpo));
    escopo.setErrorHandler((e: FastifyError) => {
      if (e.code === "FST_ERR_CTP_BODY_TOO_LARGE") throw new ErroDaPonte(413, "grande_demais", `Os anexos passam de ${MAX_CORPO / 1024 / 1024} MB juntos. Mande menos de cada vez.`);
      if (e.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") throw invalido("Envie os anexos como multipart/form-data.");
      throw e;
    });

    escopo.post("/api/anexos", async (req, res) => {
      const tipo = String(req.headers["content-type"] ?? "");
      if (!Buffer.isBuffer(req.body)) throw invalido("Envie os anexos como multipart/form-data.");
      const arquivos = lerMultipart(req.body, tipo).filter((p) => p.nomeDoArquivo !== null);
      if (!arquivos.length) throw invalido("Nenhum arquivo veio no formulário.");
      if (arquivos.length > MAX_ARQUIVOS) throw invalido(`No máximo ${MAX_ARQUIVOS} anexos por mensagem.`);
      const grande = arquivos.find((a) => a.dados.length > MAX_ARQUIVO);
      if (grande) {
        throw new ErroDaPonte(413, "grande_demais", `“${sanearNome(grande.nomeDoArquivo ?? "")}” passa de ${MAX_ARQUIVO / 1024 / 1024} MB.`);
      }
      const vazio = arquivos.find((a) => a.dados.length === 0);
      if (vazio) throw invalido(`“${sanearNome(vazio.nomeDoArquivo ?? "")}” está vazio.`);

      const dia = dataNoFuso(Date.now(), ctx.config.fuso);
      const anexos: Array<{ caminho: string; nome: string; tamanho: number; tipo: string }> = [];
      for (const a of arquivos) {
        const nome = sanearNome(a.nomeDoArquivo ?? "");
        const caminho = caminhoLivre(dia, nome);
        await gravar(caminho, a.dados);
        git()?.marcarMudancaDoUsuario(caminho, `anexei ${nome}`);
        const item = { caminho, nome, tamanho: a.dados.length, tipo: a.tipo };
        anexos.push(item);
        ctx.eventos.mudou({ recurso: "anexos", id: caminho, op: "criou", dado: item });
      }
      return res.code(201).send({ caminhos: anexos.map((a) => a.caminho), anexos });
    });
  });
};

export default rotas;
