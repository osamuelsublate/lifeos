import type { FastifyInstance, FastifyRequest } from "fastify";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Autor } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { cofreDe, gitDe, invalido } from "./comum.ts";

/**
 * Anexos de tarefa e de evento: arquivos no cofre, ligados ao objeto pelo caminho (decisão do usuário, 28/11/2026).
 *
 * O pedido vem em `multipart/form-data` (o `<input type=file>` do front, vários de uma vez). Para não depender de
 * plugin, o corpo é lido inteiro e o `FormData` do próprio Node faz a análise; o parser vale só dentro do escopo das
 * rotas de anexo, sem mexer no resto da ponte. Também aceita JSON `{ arquivos: [{ nome, tipo, base64 }] }`.
 */

export interface ArquivoRecebido {
  nome: string;
  tipo: string;
  dados: Buffer;
}

export interface AnexoGravado {
  caminho: string;
  nome: string;
  tamanho: number;
  tipo: string;
}

const MULTIPART = "multipart/form-data";

/** Chame dentro de um `app.register(async (escopo) => …)`: o parser fica só naquele escopo. */
export function aceitarMultipart(escopo: FastifyInstance) {
  if (escopo.hasContentTypeParser(MULTIPART)) escopo.removeContentTypeParser(MULTIPART);
  escopo.addContentTypeParser(MULTIPART, { parseAs: "buffer", bodyLimit: 25 * 1024 * 1024 }, (_req, corpo, feito) => feito(null, corpo));
}

export async function arquivosDoPedido(req: FastifyRequest): Promise<ArquivoRecebido[]> {
  const tipo = String(req.headers["content-type"] ?? "");
  if (tipo.startsWith(MULTIPART)) {
    const corpo = req.body as Buffer;
    let fd: FormData;
    try {
      fd = await new Response(new Uint8Array(corpo), { headers: { "content-type": tipo } }).formData();
    } catch {
      throw invalido("Não deu para ler os arquivos enviados.");
    }
    const r: ArquivoRecebido[] = [];
    for (const [, v] of fd.entries()) {
      if (typeof v === "string") continue;
      r.push({ nome: v.name || "arquivo", tipo: v.type || "application/octet-stream", dados: Buffer.from(await v.arrayBuffer()) });
    }
    if (!r.length) throw invalido("Nenhum arquivo veio no pedido.");
    return r;
  }
  const b = req.body as { arquivos?: Array<{ nome?: string; tipo?: string; base64?: string }> } | undefined;
  if (!b?.arquivos?.length) throw invalido("Nenhum arquivo veio no pedido.");
  return b.arquivos.map((a) => {
    if (!a.nome || typeof a.base64 !== "string") throw invalido("Cada arquivo precisa de nome e conteúdo.");
    return { nome: a.nome, tipo: a.tipo ?? "application/octet-stream", dados: Buffer.from(a.base64, "base64") };
  });
}

/** O nome de um arquivo cabe em 255 bytes (ext4, APFS, NTFS). */
export const MAX_BYTES_DO_NOME = 255;

/** Corta `s` em até `max` bytes de UTF-8, sem partir um caractere (nem um emoji, que são dois `char` em JS). */
export function cortarBytes(s: string, max: number): string {
  let n = 0;
  let r = "";
  for (const ch of s) {
    const b = Buffer.byteLength(ch, "utf8");
    if (n + b > max) break;
    r += ch;
    n += b;
  }
  return r;
}

/** Um nome de arquivo seguro: sem pasta, sem `..`, sem caractere de controle, com até 120 caracteres. */
export function nomeSeguro(nome: string): string {
  const base = nome.split(/[\\/]/).pop() ?? "arquivo";
  const tudo = Array.from(
    base
      .normalize("NFC")
      .replace(/[\u0000-\u001f<>:"|?*]/g, "")
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "") // meio emoji
      .replace(/^\.+/, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  // a extensão fica (até 20 caracteres); o que sobra de 120 é da raiz
  const ponto = tudo.lastIndexOf(".");
  const ext = ponto > 0 && tudo.length - ponto <= 20 ? tudo.slice(ponto) : [];
  const raiz = ext.length ? tudo.slice(0, ponto) : tudo;
  const limpo = (raiz.slice(0, 120 - ext.length).join("").trim() + ext.join("")).trim();
  return limpo || "arquivo";
}

/** `<prefixo>-<raiz>[-k]<ext>` em até 255 bytes: corta a raiz (e uma extensão comprida), nunca o prefixo. */
function nomeDoArquivo(prefixo: string, raiz: string, ext: string, k: number): string {
  const e = cortarBytes(ext, 20);
  const sufixo = k > 1 ? `-${k}` : "";
  const fixo = Buffer.byteLength(`${prefixo}-${sufixo}${e}`, "utf8");
  const r = cortarBytes(raiz, Math.max(1, MAX_BYTES_DO_NOME - fixo)).trim() || "arquivo";
  return `${prefixo}-${r}${sufixo}${e}`;
}

/** Grava cada arquivo em `<pasta>/<prefixo>-<nome>` (sem sobrescrever) e devolve os caminhos no cofre. */
export async function gravarAnexos(ctx: Contexto, pasta: string, prefixo: string, arquivos: ArquivoRecebido[], autor?: Autor): Promise<AnexoGravado[]> {
  const cofre = cofreDe(ctx);
  const r: AnexoGravado[] = [];
  for (const a of arquivos) {
    const nome = nomeSeguro(a.nome);
    const ponto = nome.lastIndexOf(".");
    const [raiz, ext] = ponto > 0 ? [nome.slice(0, ponto), nome.slice(ponto)] : [nome, ""];
    await mkdir(dirname(cofre.resolver(`${pasta}/x`)), { recursive: true });
    // `wx`: cria, e falha se já existe; assim dois anexos de mesmo nome ao mesmo tempo nunca se sobrescrevem
    let caminho = "";
    for (let k = 1; ; k++) {
      caminho = `${pasta}/${nomeDoArquivo(prefixo, raiz, ext, k)}`;
      try {
        await writeFile(cofre.resolver(caminho), a.dados, { flag: "wx" });
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST" || k >= 1000) throw e;
      }
    }
    gitDe(ctx)?.marcarMudancaDoUsuario(caminho, autor?.tipo === "execucao" ? `anexo de ${autor.titulo}` : `anexei ${nome}`);
    r.push({ caminho, nome, tamanho: a.dados.length, tipo: a.tipo });
  }
  return r;
}

