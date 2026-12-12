import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import type { Config } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/** Ajuda dos testes da frente artefatos: uma ponte com um cofre temporário, na faixa 7930–7939. */

const AQUI = dirname(fileURLToPath(import.meta.url));
export const TOKEN = "a".repeat(64);

export function escrever(raiz: string, rel: string, texto: string) {
  const abs = join(raiz, ...rel.split("/"));
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, texto);
}

/** Um artefato no formato das skills (`cofre-modelo/artefatos/CLAUDE.md`). */
export function artefato(raiz: string, slug: string, op: { titulo?: string; vivo?: boolean; de?: string[]; versoes?: number; fixado?: boolean; extra?: string; html?: (n: number) => string } = {}) {
  const n = op.versoes ?? 1;
  const fm = [
    "tipo: artefato",
    `titulo: "${op.titulo ?? slug}"`,
    "formato: grafico",
    `vivo: ${op.vivo ?? true}`,
    `retrato_de: ${op.vivo === false ? "2026-11-20" : "null"}`,
    `versao: ${n}`,
    "de:",
    ...(op.de ?? []).map((d) => `  - "${d}"`),
    "publicado: false",
    'feito_por: "/artefato"',
    "dominio: financas",
    ...(op.fixado ? ["fixado: true"] : []),
    ...(op.extra ? [op.extra] : []),
    "criada: 2026-11-20",
  ];
  const versoes = Array.from({ length: n }, (_, k) => `- v${n - k} · 2026-11-${String(20 + n - k).padStart(2, "0")} · Claude · ${n - k === 1 ? "primeira versão" : "ajuste " + (n - k)}`);
  escrever(raiz, `artefatos/${slug}/artefato.md`, `---\n${fm.join("\n")}\n---\n\n# ${op.titulo ?? slug}\n\nUma descrição.\n\n## Feito de\n\n## Versões\n${versoes.join("\n")}\n\n## Compartilhado\nNão sai do LifeOS.\n\n## Anotações\nMinha anotação.\n`);
  for (let k = 1; k <= n; k++) {
    escrever(raiz, `artefatos/${slug}/v${k}.html`, op.html?.(k) ?? `<!-- artefato: ${slug} · v${k} · 2026-11-2${k} · x -->\n<!doctype html><html><head><meta charset="utf-8"><title>${slug}</title></head><body><p id="v">v${k}</p><script>document.body.dataset.rodou='1'</script></body></html>`);
  }
}

export async function ponteDeArtefatos(porta = 7930) {
  const base = mkdtempSync(join(tmpdir(), "lifeos-artefatos-"));
  for (const p of ["cofre", "dados", "config"]) mkdirSync(join(base, p), { recursive: true });
  const config: Config = {
    porta,
    portaArtefatos: porta + 1,
    pastaDoCofre: join(base, "cofre"),
    origemDoCofre: "variavel",
    pastaDeDados: join(base, "dados"),
    pastaDeConfig: join(base, "config"),
    pastaDaCasca: resolve(AQUI, "../../casca/dist"),
    motor: "simulado",
    fuso: "America/Sao_Paulo",
  };
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  const eventos: EventoGlobal[] = [];
  ctx.eventos.ouvir((e) => eventos.push(e));
  await app.ready();
  const api = async <T = any>(method: "GET" | "POST", url: string, payload?: unknown, host = `127.0.0.1:${porta}`) => {
    const r = await app.inject({
      method,
      url,
      headers: { host, "x-lifeos-token": TOKEN, ...(payload !== undefined ? { "content-type": "application/json" } : {}) },
      ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
    });
    return { status: r.statusCode, corpo: (r.body ? (() => { try { return r.json(); } catch { return r.body; } })() : null) as T, cabecalhos: r.headers };
  };
  /** Uma aprovação pendente de `mcp__lifeos__publicar_artefato` (direto no SQLite, como a ponte grava). */
  const aprovacaoDePublicar = (id: string, entrada: Record<string, unknown>, estado = "pendente") => {
    const ex = `ex-${id}`;
    ctx.db
      .prepare("INSERT INTO execucoes (id, num, titulo, fluxo, origem, estado, inicio, pedido, dados) VALUES (?, 1, 't', '/publicar-artefato', 'voce', 'aguardando', ?, '{}', '{}')")
      .run(ex, Date.now());
    ctx.db
      .prepare("INSERT INTO aprovacoes (id, num, execucao, tipo, ferramenta, acao, entrada, estado, criada) VALUES (?, ?, ?, 'publicar', 'mcp__lifeos__publicar_artefato', 'Publicar', ?, ?, ?)")
      .run(id, Number(id.replace(/\D/g, "")) || 1, ex, JSON.stringify(entrada), estado, Date.now());
    return ex;
  };
  return { app, ctx, api, config, raiz: config.pastaDoCofre, eventos, aprovacaoDePublicar, fechar: () => app.close() };
}

export async function esperar(f: () => boolean, ms = 3000) {
  const fim = Date.now() + ms;
  while (!f()) {
    if (Date.now() > fim) throw new Error("esperei demais");
    await new Promise((r) => setTimeout(r, 20));
  }
}
