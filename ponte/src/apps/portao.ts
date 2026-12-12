import { request, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from "node:http";
import { connect } from "node:net";
import type { Duplex } from "node:stream";
import { HOST } from "../nucleo/config.ts";
import type { EstadoDoProcesso } from "./processos.ts";

/**
 * O portão dos apps (docs/apps-projeto.md, "O portão"; os apps plugin, docs/reestruturacao/spec.md §3.3): um proxy reverso só, na origem dos artefatos
 * (`127.0.0.1:<portaArtefatos>`, 7731), em `/apps/<slug>/…`. Nenhum app fica na origem do LifeOS (7730): lá o
 * `index.html` tem o token e a API inteira responde.
 *
 * - Um app plugin (`tipo: "container"`, onda 3.2): `/apps/<slug>/<servico>/…` → a porta que o serviço `<servico>`
 *   publicou em `127.0.0.1` (só os que declararam `rota` no contrato publicam); `/apps/<slug>/…` (o resto, incluindo
 *   `/apps/<slug>/api/`) → o serviço principal (`app`, a tela e o servidor). O segmento com o nome de um serviço sem
 *   rota (banco, fila, worker) dá 404: ele nunca recebe pedido de fora da rede do app.
 * - `/apps/<slug>/<nome>/…` → o processo `<nome>` (quando o app tem um processo com esse nome);
 *   `/apps/<slug>/…` (o resto) → o processo principal. `/apps/<slug>/<principal>/x` vira `/apps/<slug>/x`.
 * - O prefixo é **repassado**: o processo recebe o caminho inteiro (`/apps/<slug>/x`) e monta as rotas e os assets
 *   embaixo de `LIFEOS_BASE` (o Vite com `base`, o Express montado no prefixo). `Host` vai como `127.0.0.1:<porta>`
 *   (servidores de desenvolvimento recusam outro), com `X-Forwarded-Host`, `X-Forwarded-Proto`, `X-Forwarded-For` e
 *   `X-Forwarded-Prefix`.
 * - HTTP com o corpo e a resposta em fluxo (upload grande, SSE, download), e WebSocket (`upgrade`: o HMR do Vite).
 * - Pela internet (o túnel único do ngrok aponta para esta origem inteira; onda 3.3): só o `Host` do túnel (outro `Host`
 *   que não é o local dá 421), e só o que a fonte marcar `naInternet`: as `rotas.publicas` dos apps plugin com a
 *   internet ligada e os processos que o manifesto de um app de projeto declarou em `tunel`, com o túnel do app ligado.
 *   O resto dá 404.
 * - App que não existe → 404; desligado, ligando ou com erro → 503 com uma página que diz o que fazer; o processo não
 *   respondeu → 502.
 */

export const PREFIXO_DOS_APPS = "/apps/";

/** Para onde vai um pedido do portão, segundo o serviço de projetos. */
export type RotaDoPortao =
  | { tipo: "nenhum" }
  | {
      tipo: "processo";
      nome: string;
      app: string;
      processo: string;
      principal: boolean;
      porta: number | null;
      estado: EstadoDoProcesso;
      /** O prefixo do processo (`/apps/<slug>/` ou `/apps/<slug>/<nome>/`). */
      base: string;
      /** O primeiro segmento depois do slug era o nome do processo (e já faz parte do prefixo). */
      peloNome: boolean;
      /** Este processo pode ser alcançado pela internet agora (declarou `tunel` e o túnel do app está ligado). */
      naInternet: boolean;
      erro: string | null;
    }
  | {
      /** Um app plugin (docs/reestruturacao/spec.md §3.3): a porta que o container publicou em `127.0.0.1`. */
      tipo: "container";
      nome: string;
      app: string;
      porta: number | null;
      estado: EstadoDoProcesso;
      /** O prefixo do serviço (`/apps/<slug>/` do principal, `/apps/<slug>/<servico>/` de um serviço com rota). */
      base: string;
      /** Um serviço com rota, achado pelo primeiro segmento depois do slug (o caminho vai inteiro, com o prefixo). */
      peloNome?: boolean;
      naInternet: boolean;
      erro: string | null;
    };

export interface FonteDoPortao {
  /**
   * `segmento`: o primeiro segmento depois do slug (`null` se não há). `caminho`: o caminho depois de `/apps/<slug>/`,
   * sem a consulta e sem decodificar (`api/publica`), para a fonte decidir o que pode sair pela internet.
   */
  rota(slug: string, segmento: string | null, caminho?: string): Promise<RotaDoPortao>;
  /** O `Host` público do túnel ligado (`abc.ngrok-free.app`), ou `null`. */
  hostDoTunel(): string | null;
}

/**
 * Junta várias fontes (os apps plugin e os apps de projeto): a primeira que conhece o slug decide; o `Host` do túnel é
 * o da primeira que tem um.
 */
export function juntarFontes(...fontes: Array<FonteDoPortao | undefined>): FonteDoPortao | undefined {
  const ativas = fontes.filter((f): f is FonteDoPortao => !!f);
  if (!ativas.length) return undefined;
  if (ativas.length === 1) return ativas[0];
  return {
    async rota(slug, segmento, caminho) {
      for (const f of ativas) {
        const r = await f.rota(slug, segmento, caminho);
        if (r.tipo !== "nenhum") return r;
      }
      return { tipo: "nenhum" };
    },
    hostDoTunel: () => ativas.map((f) => f.hostDoTunel()).find((h) => !!h) ?? null,
  };
}

export interface OpcoesDoPortao {
  /** `127.0.0.1:<portaArtefatos>`: o único `Host` de um pedido local. */
  hostLocal: string;
  fonte: () => FonteDoPortao | undefined;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SALTOS = ["connection", "keep-alive", "proxy-connection", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"];

/** É um caminho do portão? (`/apps`, `/apps/…`, com ou sem `?`) */
export const ehDoPortao = (url: string | undefined) => !!url && (url === "/apps" || url.startsWith("/apps/") || url.startsWith("/apps?"));

/** `/apps/<slug>/<segmento>/…?q` → as partes (sem decodificar: slug e nome são ASCII). */
export function partesDoCaminho(url: string): { slug: string | null; segmento: string | null; resto: string; consulta: string; barra: boolean } {
  const q = url.indexOf("?");
  const caminho = q >= 0 ? url.slice(0, q) : url;
  const consulta = q >= 0 ? url.slice(q) : "";
  const depois = caminho.slice(PREFIXO_DOS_APPS.length - 1); // "/<slug>/…"
  const m = /^\/([^/]*)(\/([^/]*))?(.*)$/.exec(depois);
  if (!m || !m[1]) return { slug: null, segmento: null, resto: "", consulta, barra: false };
  return { slug: m[1], segmento: m[2] ? m[3]! : null, resto: m[4] ?? "", consulta, barra: m[2] !== undefined };
}

/** Pedido local de verdade: o `Host` exato da origem e nada que um proxy (o ngrok) põe. */
export const ehLocal = (req: IncomingMessage, hostLocal: string) => req.headers.host === hostLocal && req.headers["x-forwarded-for"] === undefined;

const PAGINA = (titulo: string, msg: string) =>
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${titulo}</title><style>:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;margin:0;padding:32px;color:#59636e;max-width:560px}h1{font-size:17px;margin:0 0 6px;color:inherit}</style></head><body><h1>${titulo}</h1><p>${msg}</p></body></html>`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function pagina(res: ServerResponse, status: number, titulo: string, msg: string, extra: Record<string, string> = {}) {
  const html = PAGINA(esc(titulo), msg);
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors *",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(html),
    ...extra,
  });
  res.end(html);
}

const NADA = "Nenhum app neste endereço.";
type Decisao =
  | { ok: true; porta: number; caminho: string; base: string }
  | { ok: false; status: number; titulo: string; msg: string; local?: string };

/** Decide o destino de um pedido do portão (comum ao HTTP e ao WebSocket). */
async function decidir(req: IncomingMessage, o: OpcoesDoPortao): Promise<Decisao> {
  const local = ehLocal(req, o.hostLocal);
  const fonte = o.fonte();
  const internet = !local && !!fonte && !!req.headers.host && req.headers.host === fonte.hostDoTunel();
  if (!local && !internet) return { ok: false, status: 421, titulo: "Endereço errado", msg: `Use http://${o.hostLocal}${PREFIXO_DOS_APPS}.` };
  const p = partesDoCaminho(req.url ?? "/");
  if (!fonte || !p.slug || !SLUG.test(p.slug)) return { ok: false, status: 404, titulo: "Nada aqui", msg: NADA };
  const achada = await fonte.rota(p.slug, p.segmento, p.segmento === null ? "" : `${p.segmento}${p.resto}`);
  if (achada.tipo === "nenhum" || (internet && !achada.naInternet)) return { ok: false, status: 404, titulo: "Nada aqui", msg: NADA };
  // um container: o principal (o serviço `app`), ou um serviço com rota pelo nome (que recebe o caminho inteiro)
  const r = achada.tipo === "container" ? { ...achada, principal: !achada.peloNome, peloNome: !!achada.peloNome } : achada;
  // sem a barra do fim, os caminhos relativos do app quebram: `/apps/x` → `/apps/x/`, `/apps/x/api` → `/apps/x/api/`
  if (!p.barra || (r.peloNome && !p.resto.startsWith("/"))) {
    const alvo = `${PREFIXO_DOS_APPS}${p.slug}/${r.peloNome ? `${p.segmento}/` : ""}${p.consulta}`;
    return { ok: false, status: 308, titulo: "Mudou", msg: "", local: alvo };
  }
  if (r.estado !== "ligado" || !r.porta) {
    const como = internet ? "Tente de novo daqui a pouco." : `Ligue em Apps › ${esc(r.nome)}${r.erro ? ` (o último erro: ${esc(r.erro)})` : ""}.`;
    return { ok: false, status: 503, titulo: r.estado === "ligando" ? `${r.nome} está ligando` : `${r.nome} está desligado`, msg: r.estado === "ligando" ? "Espere uns segundos e recarregue." : como };
  }
  // o principal também responde pelo nome: `/apps/<slug>/<principal>/x` → `/apps/<slug>/x`
  const caminho = r.principal && r.peloNome ? `${PREFIXO_DOS_APPS}${p.slug}${p.resto}${p.consulta}` : (req.url ?? "/");
  return { ok: true, porta: r.porta, caminho, base: r.base };
}

function cabecalhosParaOApp(req: IncomingMessage, porta: number, base: string, manterUpgrade: boolean): IncomingHttpHeaders {
  const h: IncomingHttpHeaders = { ...req.headers };
  if (!manterUpgrade) for (const k of SALTOS) delete h[k];
  const original = req.headers.host ?? "";
  const ip = req.socket.remoteAddress ?? HOST;
  h.host = `${HOST}:${porta}`;
  h["x-forwarded-host"] = (req.headers["x-forwarded-host"] as string | undefined) ?? original;
  h["x-forwarded-proto"] = (req.headers["x-forwarded-proto"] as string | undefined) ?? "http";
  h["x-forwarded-for"] = req.headers["x-forwarded-for"] ? `${req.headers["x-forwarded-for"]}, ${ip}` : ip;
  h["x-forwarded-prefix"] = base.replace(/\/$/, "");
  return h;
}

/** Trata um pedido HTTP em `/apps/…`. */
export async function tratarNoPortao(req: IncomingMessage, res: ServerResponse, o: OpcoesDoPortao): Promise<void> {
  let d: Decisao;
  try {
    d = await decidir(req, o);
  } catch {
    return pagina(res, 500, "Erro no portão", "Não deu para achar o app agora.");
  }
  if (!d.ok) {
    if (d.local) {
      res.writeHead(d.status, { Location: d.local, "Cache-Control": "no-store", "Content-Length": 0 });
      res.end();
      return;
    }
    return pagina(res, d.status, d.titulo, d.msg);
  }
  const ida = request({ host: HOST, port: d.porta, method: req.method, path: d.caminho, headers: cabecalhosParaOApp(req, d.porta, d.base, false) }, (volta) => {
    const h: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(volta.headers)) if (v !== undefined && !SALTOS.includes(k)) h[k] = v;
    res.writeHead(volta.statusCode ?? 502, volta.statusMessage, h);
    res.flushHeaders();
    volta.pipe(res);
    volta.on("error", () => res.destroy());
  });
  ida.on("error", () => {
    if (!res.headersSent) pagina(res, 502, "O app não respondeu", "O app está ligado mas não atendeu o pedido. Veja os logs em Apps.");
    else res.destroy();
  });
  // a pessoa fechou a aba (ou cancelou o upload): o pedido ao app cai junto
  res.on("close", () => {
    if (!res.writableFinished) ida.destroy();
  });
  req.pipe(ida);
}

/** Trata um `upgrade` (WebSocket) em `/apps/…`: liga o socket do navegador ao do processo, byte a byte. */
export async function upgradeNoPortao(req: IncomingMessage, socket: Duplex, cabeca: Buffer, o: OpcoesDoPortao): Promise<void> {
  socket.on("error", () => socket.destroy());
  let d: Decisao;
  try {
    d = await decidir(req, o);
  } catch {
    d = { ok: false, status: 500, titulo: "Erro", msg: "" };
  }
  if (!d.ok) {
    const motivo = d.status === 404 ? "Not Found" : d.status === 421 ? "Misdirected Request" : d.status === 308 ? "Permanent Redirect" : "Service Unavailable";
    socket.end(`HTTP/1.1 ${d.status} ${motivo}\r\nConnection: close\r\nContent-Length: 0\r\n${d.local ? `Location: ${d.local}\r\n` : ""}\r\n`);
    return;
  }
  const alvo = connect({ host: HOST, port: d.porta });
  alvo.on("error", () => {
    if (alvo.connecting) socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    else socket.destroy();
  });
  socket.on("close", () => alvo.destroy());
  alvo.on("close", () => socket.destroy());
  alvo.once("connect", () => {
    const h = cabecalhosParaOApp(req, d.porta, d.base, true);
    let texto = `${req.method ?? "GET"} ${d.caminho} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(h)) {
      if (v === undefined) continue;
      for (const x of Array.isArray(v) ? v : [v]) texto += `${k}: ${String(x).replace(/[\r\n]/g, "")}\r\n`;
    }
    alvo.write(`${texto}\r\n`);
    if (cabeca.length) alvo.write(cabeca);
    alvo.pipe(socket);
    socket.pipe(alvo);
  });
}
