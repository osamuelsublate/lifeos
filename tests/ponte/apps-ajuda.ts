import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal, Mudanca } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/** Ajuda dos testes da frente apps (portas 7920–7929): uma ponte inteira com um cofre de verdade numa pasta temporária. */

export const PORTA = 7920;
export const TOKEN = "a".repeat(64);
export const FUSO = "America/Sao_Paulo";

export function escrever(raiz: string, rel: string, texto: string) {
  const abs = join(raiz, ...rel.split("/"));
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, texto);
}

export interface Ponte {
  app: Awaited<ReturnType<typeof criarServidor>>["app"];
  ctx: Awaited<ReturnType<typeof criarServidor>>["ctx"];
  cofre: string;
  eventos: EventoGlobal[];
  pedir: (metodo: string, url: string, corpo?: unknown, cabecalhos?: Record<string, string>) => Promise<{ status: number; corpo: any }>;
  mudancas: (recurso?: string) => Mudanca[];
  fechar: () => Promise<void>;
}

export async function montar(): Promise<Ponte> {
  const cofre = mkdtempSync(join(tmpdir(), "lifeos-apps-cofre-"));
  const config = mkdtempSync(join(tmpdir(), "lifeos-apps-config-"));
  const dados = mkdtempSync(join(tmpdir(), "lifeos-apps-dados-"));
  process.env.LIFEOS_GIT_ESPERA_MS = "60000";
  process.env.LIFEOS_OBSERVADOR_ESPERA_MS = "40";
  // a pasta de apps também é temporária: nunca a ~/lifeos-apps da máquina (um app plugin instalado de verdade entraria na lista)
  const env: NodeJS.ProcessEnv = { LIFEOS_PORTA: String(PORTA), LIFEOS_CONFIG: config, LIFEOS_DADOS: dados, LIFEOS_COFRE: cofre, LIFEOS_MOTOR: "simulado", LIFEOS_FUSO: FUSO, LIFEOS_APPS_PASTA: join(dados, "lifeos-apps") };
  const { app, ctx } = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  await app.ready();
  const eventos: EventoGlobal[] = [];
  ctx.eventos.ouvir((e) => eventos.push(e));
  return {
    app,
    ctx,
    cofre,
    eventos,
    async pedir(metodo, url, corpo, cabecalhos = {}) {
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
    },
    mudancas: (recurso) => eventos.filter((e) => e.canal === "muda").map((e) => e.dado as Mudanca).filter((m) => !recurso || m.recurso === recurso),
    async fechar() {
      await app.close();
      for (const p of [cofre, config, dados]) rmSync(p, { recursive: true, force: true });
    },
  };
}

/** Um corpo multipart com um arquivo (campo `arquivo`) e campos de texto. */
export async function formulario(arquivo: { nome: string; tipo?: string; conteudo: string }, campos: Record<string, string> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  fd.append("arquivo", new Blob([arquivo.conteudo], { type: arquivo.tipo ?? "text/csv" }), arquivo.nome);
  const r = new Response(fd);
  return { corpo: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get("content-type")! };
}

/** Um app pequeno, com uma nota por livro e um CSV de leituras, para exercitar todos os blocos. */
export function semearLeituras(raiz: string, tela: unknown[]) {
  const yaml = [
    "nome: Leituras",
    "slug: leituras",
    "icone: book",
    "categoria: Estudos",
    "descricao: A fila de livros e o que ler em seguida",
    "pasta: leituras/",
    "skill: /leituras",
    `tela: ${JSON.stringify(tela)}`,
  ].join("\n");
  escrever(raiz, ".lifeos/apps/leituras/app.yaml", yaml + "\n");
  escrever(raiz, "leituras/CLAUDE.md", "# Leituras\n\nUma nota por livro.\n");
  escrever(raiz, "leituras/duna.md", "---\ntipo: livro\nautor: Frank Herbert\nstatus: lido\nnota: 5\npaginas: 600\nterminei: '2026-11-10'\n---\n# Duna\n");
  escrever(raiz, "leituras/fundacao.md", "---\ntipo: livro\nautor: Isaac Asimov\nstatus: lendo\nnota: 4\npaginas: 250\n---\n# Fundação\n");
  escrever(raiz, "leituras/neuromancer.md", "---\ntipo: livro\nautor: William Gibson\nstatus: fila\npaginas: 300\n---\n# Neuromancer\n");
  escrever(
    raiz,
    "leituras/fila.md",
    "---\ntipo: leituras-fila\ntitulo: A fila\nproximos:\n  - { titulo: Neuromancer, lido: false }\n  - { titulo: Solaris, lido: false, antes: Duna }\nestado: aberta\n---\n# A fila\n",
  );
  escrever(raiz, "leituras/sessoes.csv", "data,paginas\n2026-11-20,30\n2026-11-21,45\n2026-11-23,20\n2026-11-24,50\n");
  // uma nota de fora da pasta do app, que nenhuma consulta pode ver
  escrever(raiz, "diario/2026-11-24.md", "---\ntipo: livro\nautor: Segredo do diário\nstatus: lido\n---\n# Não é do app\n");
}
