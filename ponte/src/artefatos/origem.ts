import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { analisarNota } from "../cofre/formato.ts";
import { resolverNoCofre } from "../cofre/caminhos.ts";
import { conferirPortaDoPortao, HOST, type Config } from "../nucleo/config.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { lerArtefato, lerVersao, PASTA, SLUG } from "./galeria.ts";
import { previaDoToken } from "./previas.ts";
import { cspDasVistas, htmlDaTelaDoApp, rotaDeApp } from "../apps/vista-origem.ts";
import { ehDoKit, tratarNoKit } from "./kit.ts";
import { ehDoPortao, juntarFontes, tratarNoPortao, upgradeNoPortao, type FonteDoPortao, type OpcoesDoPortao } from "../apps/portao.ts";

/**
 * A origem isolada dos artefatos (prompt §8.7 e §13): um segundo servidor HTTP da ponte, em
 * `127.0.0.1:<LIFEOS_PORTA_ARTEFATOS>` (padrão 7731), que só serve o HTML das versões. O app mostra cada versão em
 * `<iframe sandbox="allow-scripts" src="http://127.0.0.1:7731/v/<slug>/<n>">`, sem `allow-same-origin`: o artefato
 * roda numa origem opaca, sem cookie, sem token e sem nenhuma rota da API.
 *
 * Rotas (só `GET`/`HEAD`):
 * - `/v/:slug/:n` — a `vN.html`. Num artefato **vivo**, a ponte injeta `window.lifeos` com o conteúdo das notas
 *   listadas em `de` (e só delas), lido na hora do pedido: o iframe nunca fala com a ponte.
 *   Num **retrato**, injeta o instantâneo gravado ao congelar (`retrato.json`), se houver.
 * - `/v/:slug/publico-:n` — o retrato revisado que foi publicado (`publico-vN.html`), sem nada injetado.
 * - `/previa/aprovacao/:token` — o `html` da entrada de uma aprovação pendente de `mcp__lifeos__publicar_artefato`
 *   (ver `previas.ts`): a prévia exata que a tela de Aprovações mostra.
 * - `/app/:slug/vista` e `/app/:slug/widget` — a tela desenhada de um app (`.lifeos/apps/<slug>/vista.html` e
 *   `widget.html`), com o kit e só as notas da pasta do app injetados, e uma CSP sem CDN nenhuma
 *   (`apps/vista-origem.ts`, docs/apps-vista.md). No widget, `?largura=<cols>&altura=<linhas>`.
 * - `?tema=claro|escuro` em qualquer uma: o tema inicial (o app manda `postMessage({ tema })` quando ele muda).
 * - `/apps/_kit/…` — o build do kit `@lifeos/ui` (`kit.ts`), só leitura, antes do portão.
 * - `/apps/<slug>/…` — o portão dos apps de projeto (`apps/portao.ts`): um proxy reverso (HTTP e WebSocket) para os
 *   processos de cada app, que ouvem em portas internas. É a única rota que aceita outro método, outro `Host` (o do
 *   túnel único, só para os processos que declararam `tunel`) e não leva a CSP dos artefatos (o app manda a dele).
 *
 * Travas: `Host` só `127.0.0.1:<porta>` (421 no resto, contra DNS rebinding); CSP que bloqueia rede, exceto as CDNs do
 * design system, com `sandbox allow-scripts` (mesmo aberto fora do iframe, a página não ganha origem) e
 * `frame-ancestors` só o app; `Cross-Origin-Resource-Policy: same-origin`; nunca `Set-Cookie`, nunca CORS.
 */

/** As CDNs da lista do design system (as mesmas da CSP do app). */
export const CDNS = ["https://cdn.jsdelivr.net", "https://unpkg.com", "https://cdnjs.cloudflare.com"];

export function cspDosArtefatos(c: Pick<Config, "porta">): string {
  const cdn = CDNS.join(" ");
  return [
    "default-src 'none'",
    // o artefato é um arquivo só: script e estilo em linha são dele (a origem é opaca e não alcança nada)
    `script-src 'unsafe-inline' ${cdn}`,
    `style-src 'unsafe-inline' ${cdn}`,
    `font-src data: ${cdn}`,
    "img-src data: blob:",
    "media-src data: blob:",
    `connect-src ${cdn}`,
    "worker-src blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors http://${HOST}:${c.porta}`,
    "sandbox allow-scripts",
  ].join("; ");
}

// ------------------------------------------------------------------ os dados das notas de origem
/** Extensões que um artefato pode ler das notas de origem. Nada de pasta com ponto (`.lifeos`, `.claude`, `.env`). */
const EXTENSOES = /\.(md|csv|txt|json|jsonl)$/i;
const MAX_ARQUIVO = 512 * 1024;
const MAX_TOTAL = 4 * 1024 * 1024;
const MAX_NA_PASTA = 200;

export type NotaInjetada = { caminho: string; fm: Record<string, unknown>; corpo: string } | { caminho: string; texto: string };
export interface DadosDasFontes {
  notas: Record<string, NotaInjetada>;
  /** `pasta/` → os caminhos de dentro (uma fonte que é pasta, como no "Virar gráfico"). */
  pastas: Record<string, string[]>;
  /** As fontes que não deu para ler (não existem, ou não podem ser lidas por um artefato). */
  faltam: string[];
}

const permitido = (rel: string) => !rel.split("/").some((p) => p.startsWith(".")) && !/(^|\/)CLAUDE\.md$/i.test(rel);

/** Lê as notas de origem (`fontes` já em caminhos do cofre), conferindo cada uma contra o cofre. */
export function dadosDasFontes(raiz: string, fontes: string[]): DadosDasFontes {
  const r: DadosDasFontes = { notas: {}, pastas: {}, faltam: [] };
  let total = 0;
  const ler = (rel: string): boolean => {
    if (!permitido(rel) || !EXTENSOES.test(rel)) return false;
    let abs: string;
    try {
      abs = resolverNoCofre(raiz, rel).abs;
      const st = statSync(abs);
      if (!st.isFile() || st.size > MAX_ARQUIVO || total + st.size > MAX_TOTAL) return false;
      total += st.size;
    } catch {
      return false;
    }
    const bruto = readFileSync(abs, "utf8");
    r.notas[rel] = /\.md$/i.test(rel) ? { caminho: rel, ...analisarNota(bruto) } : { caminho: rel, texto: bruto };
    return true;
  };
  for (const f of fontes.slice(0, 300)) {
    if (f.endsWith("/")) {
      const pasta = f.replace(/\/+$/, "");
      try {
        if (!permitido(pasta)) throw new Error("proibida");
        const { abs } = resolverNoCofre(raiz, pasta);
        const dentro = readdirSync(abs, { withFileTypes: true })
          .filter((d) => d.isFile() && EXTENSOES.test(d.name) && !d.name.startsWith(".") && d.name !== "CLAUDE.md")
          .map((d) => `${pasta}/${d.name}`)
          .sort()
          .slice(0, MAX_NA_PASTA);
        r.pastas[`${pasta}/`] = dentro.filter(ler);
      } catch {
        r.faltam.push(f);
      }
      continue;
    }
    if (!ler(f)) r.faltam.push(f);
  }
  return r;
}

/** JSON que pode ir dentro de `<script>` sem fechar a tag (`</script>`, `<!--`) nem quebrar o JS (U+2028). */
export const jsonSeguro = (v: unknown) =>
  JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

const temaValido = (t: unknown) => (t === "claro" || t === "escuro" ? t : null);

/**
 * O script que a ponte põe no começo do `<head>`: o tema e, num artefato vivo (ou num retrato com instantâneo), a API
 * mínima de leitura `window.lifeos`. Ela só tem as notas que vieram em `dados` (as de `de`); qualquer outro caminho
 * devolve `null`, porque o conteúdo nunca saiu da ponte.
 *
 *   await lifeos.notas()                          // todas as notas de origem: [{ caminho, fm, corpo } | { caminho, texto }]
 *   await lifeos.notas('financas/2026-11.md')     // uma (ou null); `[[…]]` também vale
 *   await lifeos.notas(['a.md', 'b.md'])          // várias, na ordem
 *   await lifeos.notas('financas/')               // uma fonte que é pasta: as notas de dentro
 */
export function scriptInjetado(op: { slug: string; versao: number; vivo: boolean; retratoDe: string | null; tema: string | null; dados: DadosDasFontes | null }): string {
  const meta = { slug: op.slug, versao: op.versao, vivo: op.vivo, retratoDe: op.retratoDe };
  const corpo = `(function(){var M=${jsonSeguro(meta)},D=${jsonSeguro(op.dados ?? { notas: {}, pastas: {}, faltam: [] })},T=${jsonSeguro(op.tema)};
var R=document.documentElement;if(T)R.setAttribute('data-tema',T);
addEventListener('message',function(e){if(e.source!==parent)return;var t=e.data&&e.data.tema;if(t==='claro'||t==='escuro')R.setAttribute('data-tema',t);});
function c(x){return x==null?null:JSON.parse(JSON.stringify(x));}
function n(k){k=String(k==null?'':k).trim();var m=/^!?\\[\\[([^\\]|#]+)/.exec(k);if(m)k=m[1].trim();if(k&&!/\\/$/.test(k)&&!/\\.[a-z0-9]{1,6}$/i.test(k))k+='.md';return k.normalize?k.normalize('NFC'):k;}
function um(k){k=n(k);if(Object.prototype.hasOwnProperty.call(D.pastas,k))return D.pastas[k].map(function(x){return c(D.notas[x]);});return Object.prototype.hasOwnProperty.call(D.notas,k)?c(D.notas[k]):null;}
var api={slug:M.slug,versao:M.versao,vivo:M.vivo,retratoDe:M.retratoDe,fontes:Object.keys(D.notas).concat(Object.keys(D.pastas)),faltam:D.faltam.slice(),
notas:function(k){return Promise.resolve(k===undefined?Object.keys(D.notas).map(function(x){return c(D.notas[x]);}):Array.isArray(k)?k.map(um):um(k));},
nota:function(k){var r=um(k);return Promise.resolve(Array.isArray(r)?null:r);}};
try{Object.freeze(api.fontes);Object.freeze(api.faltam);Object.defineProperty(window,'lifeos',{value:Object.freeze(api),enumerable:true});}catch(e){}})();`;
  return `<script>/* LifeOS: tema e leitura das notas de origem (só as de "de") */${corpo}</script>`;
}

/** Põe o script logo depois de `<head>` (ou de `<html>`, ou do `<!doctype>`), antes de qualquer script do artefato. */
export function injetar(html: string, script: string): string {
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(html);
    if (m) return html.slice(0, m.index + m[0].length) + script + html.slice(m.index + m[0].length);
  }
  return script + html;
}

/** O instantâneo de um retrato (gravado ao congelar): `artefatos/<slug>/retrato.json`. */
export function lerInstantaneo(raiz: string, slug: string): DadosDasFontes | null {
  try {
    const { abs } = resolverNoCofre(raiz, `${PASTA}/${slug}/retrato.json`);
    const j = JSON.parse(readFileSync(abs, "utf8")) as { dados?: DadosDasFontes };
    return j?.dados && typeof j.dados === "object" ? { notas: j.dados.notas ?? {}, pastas: j.dados.pastas ?? {}, faltam: j.dados.faltam ?? [] } : null;
  } catch {
    return null;
  }
}

/** O HTML de uma versão como ele roda (ou é baixado): com o tema e os dados das notas injetados. `null` se não existe. */
export function htmlDaVersao(raiz: string, slug: string, n: number, op: { tema?: string | null; congelar?: boolean } = {}): string | null {
  const a = lerArtefato(raiz, slug);
  if (!a) return null;
  const html = lerVersao(raiz, slug, n);
  if (html === null) return null;
  const vivo = a.modo === "vivo" && !op.congelar;
  const dados = a.modo === "vivo" ? dadosDasFontes(raiz, a.fontes) : lerInstantaneo(raiz, slug);
  const retratoDe = a.modo === "retrato" ? (typeof a.fm.retrato_de === "string" ? a.fm.retrato_de : null) : null;
  return injetar(html, scriptInjetado({ slug, versao: n, vivo, retratoDe, tema: temaValido(op.tema), dados }));
}

// ------------------------------------------------------------------ o servidor
const PAGINA_DE_ERRO = (msg: string) =>
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>:root{color-scheme:light dark}body{font:14px system-ui,sans-serif;margin:0;padding:24px;color:#59636e}</style></head><body>${msg}</body></html>`;

function responder(res: ServerResponse, status: number, html: string, csp: string, cabeca: boolean) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": csp,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(html, "utf8"),
  });
  res.end(cabeca ? undefined : html);
}

const opcoesDoPortao = (ctx: Contexto): OpcoesDoPortao => ({
  hostLocal: `${HOST}:${ctx.config.portaArtefatos}`,
  // os apps de projeto primeiro (o que já existe vale), depois os apps plugin (a porta publicada do container)
  fonte: () =>
    juntarFontes(
      (ctx.servicos.get("projetos") as { portao?: FonteDoPortao } | undefined)?.portao,
      (ctx.servicos.get("apps-plugin") as { portao?: FonteDoPortao } | undefined)?.portao,
    ),
});

/** O tratador da origem isolada (exportado para os testes, que chamam sem abrir porta). */
export function tratadorDaOrigem(ctx: Contexto) {
  return (req: IncomingMessage, res: ServerResponse) => {
    // o kit `@lifeos/ui` (`kit.ts`) antes do portão: `/apps/_kit/` nunca é um app
    if (ehDoKit(req.url)) return tratarNoKit(req, res, ctx.config);
    if (ehDoPortao(req.url)) {
      void tratarNoPortao(req, res, opcoesDoPortao(ctx));
      return;
    }
    const csp = cspDosArtefatos(ctx.config);
    const host = `${HOST}:${ctx.config.portaArtefatos}`;
    // um proxy (o túnel) põe X-Forwarded-For: fora do portão, só o navegador desta máquina
    if (req.headers.host !== host || req.headers["x-forwarded-for"] !== undefined) {
      res.writeHead(421, { "Content-Type": "text/plain; charset=utf-8", "Content-Security-Policy": "default-src 'none'", "X-Content-Type-Options": "nosniff" });
      res.end(`Use http://${host}.`);
      return;
    }
    const cabeca = req.method === "HEAD";
    if (req.method !== "GET" && !cabeca) {
      res.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8", "Content-Security-Policy": "default-src 'none'" });
      res.end("Só leitura.");
      return;
    }
    let url: URL;
    let caminho: string;
    try {
      url = new URL(req.url ?? "/", `http://${host}`);
      caminho = decodeURIComponent(url.pathname);
    } catch {
      return responder(res, 400, PAGINA_DE_ERRO("Endereço inválido."), csp, cabeca);
    }
    const tema = url.searchParams.get("tema");
    const raiz = ctx.config.pastaDoCofre;
    if (caminho.startsWith("/app/")) {
      const cspApp = cspDasVistas(ctx.config);
      try {
        const r = rotaDeApp(caminho);
        const html = r ? htmlDaTelaDoApp(ctx.config, r.slug, r.tela, { tema, largura: url.searchParams.get("largura"), altura: url.searchParams.get("altura") }) : null;
        if (html !== null) return responder(res, 200, html, cspApp, cabeca);
        return responder(res, 404, PAGINA_DE_ERRO(r ? `Este app não tem ${r.tela === "vista" ? "a tela desenhada" : "o widget desenhado"}.` : "Nada aqui."), cspApp, cabeca);
      } catch {
        return responder(res, 500, PAGINA_DE_ERRO("Não deu para montar este app."), cspApp, cabeca);
      }
    }
    try {
      let m = /^\/v\/([^/]+)\/(publico-)?v?([1-9]\d{0,4})$/.exec(caminho);
      if (m && SLUG.test(m[1]!)) {
        const html = m[2]
          ? (() => {
              const h = lerVersao(raiz, m![1]!, Number(m![3]), true);
              return h === null ? null : injetar(h, scriptInjetado({ slug: m![1]!, versao: Number(m![3]), vivo: false, retratoDe: null, tema: temaValido(tema), dados: null }));
            })()
          : htmlDaVersao(raiz, m[1]!, Number(m[3]), { tema });
        if (html !== null) return responder(res, 200, html, csp, cabeca);
        return responder(res, 404, PAGINA_DE_ERRO("Não deu para montar este artefato."), csp, cabeca);
      }
      m = /^\/previa\/aprovacao\/([A-Za-z0-9_-]{16,128})$/.exec(caminho);
      if (m) {
        const previa = previaDoToken(ctx.db, m[1]!);
        if (previa?.html) return responder(res, 200, injetar(previa.html, scriptInjetado({ slug: "previa", versao: 0, vivo: false, retratoDe: null, tema: temaValido(tema), dados: null })), csp, cabeca);
        if (previa) return responder(res, 200, PAGINA_DE_ERRO("Esta publicação não trouxe o HTML revisado: não há prévia para mostrar."), csp, cabeca);
      }
      return responder(res, 404, PAGINA_DE_ERRO("Nada aqui."), csp, cabeca);
    } catch {
      return responder(res, 500, PAGINA_DE_ERRO("Não deu para montar este artefato."), csp, cabeca);
    }
  };
}

/** Sobe a origem isolada em `127.0.0.1:<portaArtefatos>`. Fecha junto com a ponte (`ctx.aoFechar`). */
export async function subirOrigemIsolada(ctx: Contexto): Promise<Server> {
  // o portão dos apps mora aqui: nunca na porta do LifeOS (7730)
  conferirPortaDoPortao(ctx.config.porta, ctx.config.portaArtefatos);
  const srv = createServer(tratadorDaOrigem(ctx));
  srv.keepAliveTimeout = 5000;
  // o portão repassa uploads grandes e respostas longas (SSE, download): sem prazo para o pedido inteiro
  srv.requestTimeout = 0;
  // um WebSocket aberto (o HMR de uma aba) sai do controle do servidor HTTP: o fechar da ponte derruba cada um
  const abertos = new Set<import("node:stream").Duplex>();
  srv.on("upgrade", (req: IncomingMessage, socket, cabeca: Buffer) => {
    abertos.add(socket);
    socket.once("close", () => abertos.delete(socket));
    if (!ehDoPortao(req.url)) {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    void upgradeNoPortao(req, socket, cabeca, opcoesDoPortao(ctx));
  });
  await new Promise<void>((ok, falha) => {
    srv.once("error", falha);
    srv.listen(ctx.config.portaArtefatos, HOST, () => {
      srv.off("error", falha);
      ok();
    });
  });
  ctx.aoFechar.push(
    () =>
      new Promise<void>((ok) => {
        for (const s of abertos) s.destroy();
        srv.closeAllConnections?.();
        srv.close(() => ok());
      }),
  );
  return srv;
}

export const origemDe = (c: Pick<Config, "portaArtefatos">) => `http://${HOST}:${c.portaArtefatos}`;

/** O endereço de uma versão na origem isolada. */
export const urlDaVersao = (c: Pick<Config, "portaArtefatos">, slug: string, n: number, publico = false) => `${origemDe(c)}/v/${slug}/${publico ? "publico-" : ""}${n}`;

