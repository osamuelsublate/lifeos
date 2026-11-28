import { appendFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { AcaoDeIntegracao, NovaAcao } from "../../ponte/src/contrato/acoes.ts";
import { validarFrontmatter } from "../../ponte/src/contrato/notas.ts";
import type { NotaLida, ServicoAcoes, ServicoCofre } from "../../ponte/src/contrato/servicos.ts";
import { acharLigacoes, analisarNota, escreverNota } from "../../ponte/src/cofre/formato.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * Dublês da frente domínio: um `ServicoCofre` de verdade no disco (numa pasta temporária, com `analisarNota` e
 * `escreverNota`), sem git nem índice, e um `ServicoAcoes` que só guarda o que foi enfileirado.
 */
export function cofreDeTeste(raiz: string): ServicoCofre {
  const resolver = (c: string) => {
    if (c.split("/").includes(".git")) throw new Error("caminho proibido");
    const abs = resolve(raiz, c);
    if (abs !== raiz && !abs.startsWith(raiz + sep)) throw new Error("fora do cofre");
    return abs;
  };
  const lerNota = async (caminho: string): Promise<NotaLida> => {
    const abs = resolver(caminho);
    const texto = await readFile(abs, "utf8");
    const { fm, corpo } = analisarNota(texto);
    return { caminho, fm, corpo, validacao: validarFrontmatter(fm), ligacoes: acharLigacoes(corpo), mtime: (await stat(abs)).mtimeMs };
  };
  const listarTudo = async (abs: string, recursivo: boolean): Promise<string[]> => {
    const r: string[] = [];
    for (const d of await readdir(abs, { withFileTypes: true })) {
      if (d.name.startsWith(".")) continue;
      const p = join(abs, d.name);
      if (d.isDirectory()) {
        if (recursivo) r.push(...(await listarTudo(p, true)));
      } else r.push(relative(raiz, p).split(sep).join("/"));
    }
    return r;
  };
  let seq = 0;
  return {
    raiz,
    resolver,
    existe: (c) => stat(resolver(c)).then(
      () => true,
      () => false,
    ),
    lerNota,
    async gravarNota(caminho, nota) {
      const abs = resolver(caminho);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, escreverNota(nota));
      return lerNota(caminho);
    },
    lerTexto: (c) => readFile(resolver(c), "utf8"),
    async gravarTexto(c, texto) {
      const abs = resolver(c);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, texto);
    },
    async acrescentarLinha(c, obj) {
      const abs = resolver(c);
      await mkdir(dirname(abs), { recursive: true });
      await appendFile(abs, JSON.stringify(obj) + "\n");
    },
    async listar(pasta, op) {
      return (await listarTudo(resolver(pasta), op?.recursivo ?? false)).filter((c) => !op?.extensao || c.endsWith(op.extensao));
    },
    async mover(de, para) {
      await mkdir(dirname(resolver(para)), { recursive: true });
      await rename(resolver(de), resolver(para));
      return { reescritas: [] };
    },
    async excluir(c) {
      const idLixeira = `${++seq}-${c.split("/").pop()}`;
      await mkdir(resolver(".lixeira"), { recursive: true });
      await rename(resolver(c), resolver(`.lixeira/${idLixeira}`));
      return { idLixeira };
    },
    async restaurar(idLixeira) {
      return { caminho: idLixeira };
    },
  };
}

export function acoesDeTeste(): ServicoAcoes & { fila: AcaoDeIntegracao[] } {
  const fila: AcaoDeIntegracao[] = [];
  return {
    fila,
    enfileirar(a: NovaAcao) {
      const x: AcaoDeIntegracao = { ...a, id: `a${fila.length + 1}`, estado: "pendente", criada: Date.now(), execucao: null, erro: null };
      fila.push(x);
      return x;
    },
    resultado() {},
  };
}

export const PORTA = 7810;
export const TOKEN = "t".repeat(64);
export const FUSO = "America/Sao_Paulo";

export interface Montado {
  app: Awaited<ReturnType<typeof criarServidor>>["app"];
  ctx: Awaited<ReturnType<typeof criarServidor>>["ctx"];
  raiz: string;
  eventos: EventoGlobal[];
  pedir: (metodo: string, url: string, corpo?: unknown, cabecalhos?: Record<string, string>) => Promise<{ status: number; corpo: any }>;
  fechar: () => Promise<void>;
}

/** Uma ponte inteira (as rotas de todas as frentes), com o cofre e a fila de ações dublados. */
export async function montar(op: { acoes?: ServicoAcoes | null } = {}): Promise<Montado> {
  const raiz = await mkdtemp(join(tmpdir(), "lifeos-dominio-"));
  const fora = await mkdtemp(join(tmpdir(), "lifeos-dominio-dados-"));
  const config = { ...lerConfig({}), porta: PORTA, pastaDoCofre: raiz, pastaDeDados: fora, pastaDeConfig: fora, motor: "simulado" as const, fuso: FUSO };
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  await app.ready();
  ctx.servicos.set("cofre", cofreDeTeste(raiz));
  if (op.acoes) ctx.servicos.set("acoes", op.acoes);
  else if (op.acoes === null) ctx.servicos.delete("acoes");
  const eventos: EventoGlobal[] = [];
  ctx.eventos.ouvir((e) => eventos.push(e));
  const pedir: Montado["pedir"] = async (metodo, url, corpo, cabecalhos = {}) => {
    const r = await app.inject({
      method: metodo as "GET",
      url,
      headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN, ...cabecalhos },
      ...(corpo === undefined ? {} : Buffer.isBuffer(corpo) ? { payload: corpo } : { payload: corpo as object }),
    });
    let c: unknown = r.body;
    try {
      c = JSON.parse(r.body);
    } catch {
      /* texto */
    }
    return { status: r.statusCode, corpo: c };
  };
  return {
    app,
    ctx,
    raiz,
    eventos,
    pedir,
    async fechar() {
      await app.close();
      await rm(raiz, { recursive: true, force: true });
      await rm(fora, { recursive: true, force: true });
    },
  };
}

/** Um corpo `multipart/form-data` com os arquivos, para `app.inject`. */
export async function multipart(arquivos: Array<{ nome: string; tipo: string; conteudo: string }>) {
  const fd = new FormData();
  for (const a of arquivos) fd.append("arquivo", new Blob([a.conteudo], { type: a.tipo }), a.nome);
  const r = new Response(fd);
  return { corpo: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get("content-type")! };
}

export const lerArquivo = (raiz: string, c: string) => readFile(join(raiz, c), "utf8");
export const existeArquivo = (raiz: string, c: string) =>
  stat(join(raiz, c)).then(
    () => true,
    () => false,
  );
export async function escreverArquivo(raiz: string, c: string, texto: string) {
  await mkdir(dirname(join(raiz, c)), { recursive: true });
  await writeFile(join(raiz, c), texto);
}
