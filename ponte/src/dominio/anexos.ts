import type { FastifyInstance, FastifyRequest } from "fastify";
import { mkdir, stat, writeFile } from "node:fs/promises";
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

/** Um nome de arquivo seguro: sem pasta, sem `..`, sem caractere de controle. */
export function nomeSeguro(nome: string): string {
  const base = nome.split(/[\\/]/).pop() ?? "arquivo";
  const limpo = base
    .normalize("NFC")
    .replace(/[\u0000-\u001f<>:"|?*]/g, "")
    .replace(/^\.+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return limpo || "arquivo";
}

/** Grava cada arquivo em `<pasta>/<prefixo>-<nome>` (sem sobrescrever) e devolve os caminhos no cofre. */
export async function gravarAnexos(ctx: Contexto, pasta: string, prefixo: string, arquivos: ArquivoRecebido[], autor?: Autor): Promise<AnexoGravado[]> {
  const cofre = cofreDe(ctx);
  const r: AnexoGravado[] = [];
  for (const a of arquivos) {
    const nome = nomeSeguro(a.nome);
    const ponto = nome.lastIndexOf(".");
    const [raiz, ext] = ponto > 0 ? [nome.slice(0, ponto), nome.slice(ponto)] : [nome, ""];
    let caminho = `${pasta}/${prefixo}-${nome}`;
    for (let k = 2; await existe(cofre.resolver(caminho)); k++) caminho = `${pasta}/${prefixo}-${raiz}-${k}${ext}`;
    const abs = cofre.resolver(caminho);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, a.dados);
    gitDe(ctx)?.marcarMudancaDoUsuario(caminho, autor?.tipo === "execucao" ? `anexo de ${autor.titulo}` : `anexei ${nome}`);
    r.push({ caminho, nome, tamanho: a.dados.length, tipo: a.tipo });
  }
  return r;
}

const existe = (abs: string) => stat(abs).then(
  () => true,
  () => false,
);
