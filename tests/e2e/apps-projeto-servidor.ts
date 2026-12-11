/**
 * A ponte dos testes de navegador do app de projeto (docs/apps-projeto.md; portas 8040–8049): a ponte de verdade
 * (`criarServidor`), com o motor simulado, mais uma camada de mentira só para o teste, que faz o papel do supervisor de
 * processos e do túnel enquanto a ponte não os tem:
 *
 * - o app `criativos` (o manifesto fica no cofre) ganha `projeto` em `GET /api/estado`, `GET /api/apps` e
 *   `GET /api/apps/criativos`, no formato do contrato;
 * - `POST /api/apps/criativos/projeto/ligar|desligar|reiniciar`, `GET …/logs` e `POST …/tunel` mudam o estado de
 *   mentira e mandam o SSE `app-projeto` pelo barramento de verdade (ligar passa por `ligando` antes de `ligado`);
 * - `POST /api/teste/projeto` `{ mudar }` troca o estado na mão (o ngrok, um processo em erro) e manda o SSE;
 *   `GET /api/teste/pedidos` devolve os pedidos que chegaram às rotas do projeto;
 * - a CSP do LifeOS deixa `frame-src` também para `http://127.0.0.1:*`, como o contrato pede;
 * - o "app web" é um servidor HTTP de verdade em `LIFEOS_TESTE_PORTA_APP` (a tela em `/`, o widget em `/widget`).
 *
 * As rotas são interceptadas num gancho (`preValidation`), antes de qualquer rota: com a ponte que já tem as rotas
 * novas, o teste continua conferindo só o front. Rodado por `apps-ajuda.ts` com `tsx`, com as variáveis LIFEOS_* de
 * uma ponte isolada.
 */
import "../../ponte/src/nucleo/relogio.ts";
import { createServer } from "node:http";
import { HOST, lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const config = lerConfig();
const { app, ctx } = await criarServidor({ config });
const PORTA_APP = Number(process.env.LIFEOS_TESTE_PORTA_APP || config.porta + 2);
const SLUG = "criativos";
const URL_APP = `http://${HOST}:${PORTA_APP}/`;

// ------------------------------------------------------------------ o "app web" (a tela e o widget)
const pagina = (titulo: string, corpo: string) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title>
<style>
:root { --bg: #0f1420; --fg: #e8ecf4; --sub: #8b93a7; --card: #171e2d; --acc: #7c5cff; }
:root[data-tema="claro"] { --bg: #f7f8fb; --fg: #1d2330; --sub: #5d667a; --card: #ffffff; --acc: #5b3ee6; }
* { box-sizing: border-box; } body { margin: 0; font: 14px/1.5 system-ui, sans-serif; background: var(--bg); color: var(--fg); }
main { padding: 28px; display: grid; gap: 16px; } h1 { margin: 0; font-size: 22px; } p { margin: 0; color: var(--sub); }
.grade { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; }
.c { background: var(--card); border-radius: 12px; padding: 14px; box-shadow: 0 1px 0 rgba(0,0,0,.08); }
.c i { display: block; height: 90px; border-radius: 8px; background: linear-gradient(135deg, var(--acc), #ff6a8a); margin-bottom: 10px; }
.w { padding: 14px; display: grid; gap: 6px; } .w b { font-size: 26px; }
</style>
<script>
var t = new URLSearchParams(location.search).get('tema'); if (t) document.documentElement.dataset.tema = t;
addEventListener('message', function (e) { if (e.data && (e.data.tema === 'claro' || e.data.tema === 'escuro')) { document.documentElement.dataset.tema = e.data.tema; window.temaRecebido = e.data.tema; } });
</script></head><body>${corpo}</body></html>`;
const web = createServer((req, res) => {
  const u = new URL(req.url || "/", URL_APP);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (u.pathname === "/widget") return res.end(pagina("Widget", `<div class="w" id="widget-criativos"><p>Criativos na fila</p><b>12</b><p>3 prontos hoje</p></div>`));
  res.end(pagina("Criativos", `<main id="app-criativos"><h1>Criativos</h1><p>Baixe, corte e legende os vídeos da semana.</p>
    <div class="grade">${["Reels da padaria", "Corte do podcast", "Teaser de dezembro", "Depoimento da Ana"].map((n) => `<div class="c"><i></i><b>${n}</b><p>pronto para revisar</p></div>`).join("")}</div></main>`));
});
await new Promise<void>((ok) => web.listen(PORTA_APP, HOST, ok));

// ------------------------------------------------------------------ o estado de mentira
interface Proc { nome: string; porta: number; principal: boolean; estado: string; pid: number | null; desde: string | null; erro: string | null }
const E = {
  pasta: "/home/teste/lifeos-apps/criativos",
  processos: [
    { nome: "web", porta: PORTA_APP, principal: true, estado: "ligado", pid: 4101, desde: new Date().toISOString(), erro: null },
    { nome: "api", porta: PORTA_APP + 1, principal: false, estado: "ligado", pid: 4102, desde: new Date().toISOString(), erro: null },
  ] as Proc[],
  widget: true,
  tunel: { processo: "api", estado: "desligado", url: null as string | null, erro: null as string | null },
  ngrok: { instalado: false, autenticado: false },
  logs: [] as Array<{ t: string; processo: string; fluxo: "out" | "err"; texto: string }>,
};
const pedidos: Array<{ metodo: string; caminho: string; corpo: unknown }> = [];
const log = (processo: string, texto: string, fluxo: "out" | "err" = "out") => {
  E.logs.push({ t: new Date().toISOString(), processo, fluxo, texto });
  if (E.logs.length > 2000) E.logs.shift();
};
log("web", "> criativos@0.1.0 dev");
log("web", `  VITE v6.0.0  ready in 412 ms`);
log("web", `  ➜  Local:   http://127.0.0.1:${PORTA_APP}/`);
log("api", `INFO:     Uvicorn running on http://127.0.0.1:${PORTA_APP + 1} (Press CTRL+C to quit)`);
log("api", "WARNING:  ffmpeg demorou 4,2 s no corte 3", "err");

const projeto = () => ({
  pasta: E.pasta,
  url: URL_APP,
  widget_url: E.widget ? `${URL_APP}widget` : null,
  processos: E.processos.map((p) => ({ ...p, url: `http://${HOST}:${p.porta}/` })),
  tunel: E.tunel ? { ...E.tunel } : null,
  ngrok: { ...E.ngrok },
});
const avisar = () => ctx.eventos.emitir("app-projeto" as never, { slug: SLUG, projeto: projeto() });
const alvo = (nome?: unknown) => E.processos.filter((p) => !nome || p.nome === nome);
let pid = 5000;
function ligar(nome?: unknown) {
  const ps = alvo(nome);
  for (const p of ps) { p.estado = "ligando"; p.erro = null; p.pid = null; p.desde = null; log(p.nome, `ligando ${p.nome}…`); }
  avisar();
  setTimeout(() => {
    for (const p of ps) if (p.estado === "ligando") { p.estado = "ligado"; p.pid = ++pid; p.desde = new Date().toISOString(); log(p.nome, `${p.nome} pronto na porta ${p.porta}`); }
    avisar();
  }, 700);
}
function desligar(nome?: unknown) {
  for (const p of alvo(nome)) { p.estado = "desligado"; p.pid = null; p.desde = null; p.erro = null; log(p.nome, `${p.nome} desligado`); }
  avisar();
}
// enquanto a api está ligada, ela escreve uma linha de vez em quando (os logs "ao vivo")
let n = 0;
setInterval(() => { if (E.processos.find((p) => p.nome === "api")?.estado === "ligado") log("api", `GET /saude 200 (${++n})`); }, 400).unref();

const erroJson = (codigo: string, mensagem: string) => JSON.stringify({ erro: { codigo, mensagem } });
app.addHook("preValidation", async (req, res) => {
  const caminho = decodeURIComponent(req.url.split("?")[0] ?? "");
  const corpo = (req.body ?? {}) as Record<string, unknown>;
  if (caminho === "/api/teste/projeto" && req.method === "POST") {
    const m = (corpo.mudar ?? {}) as Record<string, unknown>;
    if (m.ngrok) Object.assign(E.ngrok, m.ngrok);
    if ("tunel" in m) E.tunel = m.tunel === null ? (null as never) : Object.assign(E.tunel ?? {}, m.tunel);
    if ("widget" in m) E.widget = !!m.widget;
    if (Array.isArray(m.processos)) for (const x of m.processos as Array<Partial<Proc>>) { const p = E.processos.find((y) => y.nome === x.nome); if (p) Object.assign(p, x); }
    if (Array.isArray(m.logs)) for (const l of m.logs as Array<{ processo: string; texto: string; fluxo?: "out" | "err" }>) log(l.processo, l.texto, l.fluxo);
    avisar();
    return res.type("application/json").send(JSON.stringify(projeto()));
  }
  if (caminho === "/api/teste/pedidos" && req.method === "GET") return res.type("application/json").send(JSON.stringify(pedidos));
  const r = new RegExp(`^/api/apps/${SLUG}/projeto/(ligar|desligar|reiniciar|logs|tunel)$`).exec(caminho);
  if (!r) return;
  pedidos.push({ metodo: req.method, caminho, corpo: req.method === "GET" ? Object.fromEntries(new URL(req.url, "http://x").searchParams) : corpo });
  const acao = r[1];
  if (acao === "logs") {
    const q = new URL(req.url, "http://x").searchParams, linhas = Math.min(2000, Number(q.get("linhas") || 200));
    const ls = E.logs.filter((l) => !q.get("processo") || l.processo === q.get("processo")).slice(-linhas);
    return res.type("application/json").send(JSON.stringify({ linhas: ls }));
  }
  if (req.method !== "POST") return res.code(405).type("application/json").send(erroJson("metodo", "Use POST."));
  if (acao === "ligar") ligar(corpo.processo);
  if (acao === "desligar") desligar(corpo.processo);
  if (acao === "reiniciar") { desligar(corpo.processo); ligar(corpo.processo); }
  if (acao === "tunel") {
    if (!E.tunel) return res.code(400).type("application/json").send(erroJson("sem_tunel", "Este app não tem túnel."));
    if (!E.ngrok.instalado || !E.ngrok.autenticado) return res.code(409).type("application/json").send(erroJson("sem_ngrok", "O ngrok não está instalado ou autenticado."));
    if (corpo.ligar) {
      E.tunel.estado = "ligando"; E.tunel.erro = null; avisar();
      setTimeout(() => { E.tunel.estado = "ligado"; E.tunel.url = "https://criativos-teste.ngrok-free.app"; avisar(); }, 500);
    } else { E.tunel.estado = "desligado"; E.tunel.url = null; avisar(); }
  }
  return res.type("application/json").send(JSON.stringify(projeto()));
});

// `projeto` nas respostas da API (e `null` nos outros apps), e a CSP com os apps de projeto
const comProjeto = (a: any) => (a && typeof a === "object" && a.slug ? { ...a, projeto: a.slug === SLUG ? projeto() : a.projeto ?? null } : a);
app.addHook("onSend", async (req, res, corpo) => {
  const caminho = (req.url.split("?")[0] ?? "");
  const csp = res.getHeader("content-security-policy");
  if (typeof csp === "string" && !csp.includes("http://127.0.0.1:*")) res.header("content-security-policy", csp.replace("frame-src ", "frame-src http://127.0.0.1:* "));
  if (req.method !== "GET" || typeof corpo !== "string" || !/^\/api\/(estado|apps|apps\/[a-z0-9-]+)$/.test(caminho)) return corpo;
  try {
    const j = JSON.parse(corpo);
    if (caminho === "/api/estado" && Array.isArray(j?.apps?.apps)) j.apps.apps = j.apps.apps.map(comProjeto);
    else if (caminho === "/api/apps" && Array.isArray(j?.apps)) j.apps = j.apps.map(comProjeto);
    else if (j?.manifesto) j.projeto = j.manifesto.slug === SLUG ? projeto() : j.projeto ?? null;
    return JSON.stringify(j);
  } catch {
    return corpo;
  }
});

await app.listen({ host: HOST, port: config.porta });
console.log(`pronta em http://${HOST}:${config.porta}`);
const fechar = async () => {
  web.close();
  await app.close();
  process.exit(0);
};
process.on("SIGTERM", fechar);
process.on("SIGINT", fechar);
