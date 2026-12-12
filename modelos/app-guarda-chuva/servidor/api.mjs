// A API do exemplo com worker: Node puro, sem dependências. Responde embaixo do prefixo do portão (LIFEOS_BASE, ex.:
// /apps/exemplo-worker/):
//   GET  <base>             a página (cria uma tarefa e mostra quem fez cada uma)
//   GET  <base>api/         o que a API responde (o link "Abrir a API" da página)
//   GET  <base>api/oi       um JSON de "oi"
//   GET  <base>api/tarefas  { tarefas: [{ id, texto, estado, criada_em, feita_por, feita_em }] }, da mais nova à mais velha
//   POST <base>api/tarefas  { texto } (obrigatório, até 200 caracteres) → { tarefa }: grava "pendente" e põe na fila
// O banco é o SQLite em LIFEOS_DB (/dados/app.db), migrado pelo LifeOS antes de subir; a fila é o redis em REDIS_URL
// (o serviço "fila"). Quem faz a tarefa é o worker (servidor/worker.mjs), noutro container.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { criarFila } from "./fila.mjs";

const PORTA = Number(process.env.PORT || 8080);
const BASE = (process.env.LIFEOS_BASE || "/").replace(/\/?$/, "/");
const ARQUIVO_DO_BANCO = process.env.LIFEOS_DB || "/dados/app.db";
const MAXIMO = 200;

const db = new DatabaseSync(ARQUIVO_DO_BANCO);
db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
const listar = db.prepare("SELECT id, texto, estado, criada_em, feita_por, feita_em FROM tarefas ORDER BY id DESC LIMIT 200");
const criar = db.prepare("INSERT INTO tarefas (texto, criada_em) VALUES (?, ?) RETURNING id, texto, estado, criada_em, feita_por, feita_em");
const fila = criarFila();

const PAGINA = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Exemplo com worker</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.5 system-ui, sans-serif; margin: 0; padding: 32px; max-width: 600px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  .suave { opacity: .7; }
  form { display: flex; gap: 8px; margin: 20px 0 6px; }
  input { flex: 1; font: inherit; padding: 6px 10px; border: 1px solid #8888; border-radius: 8px; background: transparent; color: inherit; }
  button { font: inherit; padding: 6px 14px; border: 1px solid #8888; border-radius: 8px; background: transparent; color: inherit; cursor: pointer; }
  .erro { color: #c0392b; min-height: 1.5em; margin: 0 0 12px; }
  ul { padding-left: 0; list-style: none; }
  li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-bottom: 1px solid #8883; }
  .feita { color: #1e8449; } .pendente { color: #b9770e; }
</style>
</head>
<body>
  <h1>Exemplo com worker</h1>
  <p>Três containers: esta API recebe a tarefa, a <b>fila</b> guarda e o <b>worker</b> faz e grava no banco.</p>
  <p class="suave"><a href="api/" target="_blank" rel="noopener">Abrir a API</a></p>
  <form id="nova" autocomplete="off">
    <input id="texto" name="texto" aria-label="Nova tarefa" maxlength="${MAXIMO}" placeholder="Uma tarefa, por exemplo: lavar a louça">
    <button type="submit">Criar</button>
  </form>
  <p class="erro" id="erro" role="alert"></p>
  <ul id="tarefas"><li class="suave">carregando…</li></ul>
  <script>
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const hora = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    function desenhar(ts) {
      $("tarefas").innerHTML = ts.length ? ts.map((t) => "<li><span>" + esc(t.texto) + "</span>" + (t.estado === "feita"
        ? '<span class="feita">feita pelo ' + esc(t.feita_por) + " às " + hora(t.feita_em) + "</span>"
        : '<span class="pendente">esperando o worker…</span>') + "</li>").join("") : '<li class="suave">Nenhuma tarefa ainda.</li>';
    }
    async function carregar() {
      try { desenhar((await (await fetch("api/tarefas")).json()).tarefas); }
      catch { $("tarefas").innerHTML = '<li class="erro">Não deu para carregar as tarefas.</li>'; }
    }
    $("nova").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      $("erro").textContent = "";
      try {
        const r = await fetch("api/tarefas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto: $("texto").value }) });
        const d = await r.json();
        if (!r.ok) { $("erro").textContent = d.erro || "Não deu para criar."; return; }
        $("texto").value = "";
        await carregar();
      } catch {
        $("erro").textContent = "Não deu para criar: o app não respondeu.";
      }
    });
    carregar();
    setInterval(carregar, 2000);
  </script>
</body>
</html>`;

function json(res, status, corpo) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(corpo));
}

/** O corpo JSON do pedido (até 16 KB), ou `null` se não for JSON. */
function lerCorpo(req) {
  return new Promise((ok) => {
    let texto = "";
    let grande = false;
    req.on("data", (c) => {
      texto += c;
      if (texto.length > 16_384) grande = true;
    });
    req.on("end", () => {
      if (grande) return ok(null);
      try {
        ok(JSON.parse(texto || "{}"));
      } catch {
        ok(null);
      }
    });
    req.on("error", () => ok(null));
  });
}

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  // aceita o caminho com o prefixo (pelo portão) e sem ele (direto na porta, para depurar)
  const caminho = url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length - 1) : url.pathname;
  try {
    if (req.method === "GET" && (caminho === "/api" || caminho === "/api/"))
      return json(res, 200, { ok: true, app: "exemplo-worker", api: BASE + "api/", rotas: ["GET api/oi", "GET api/tarefas", "POST api/tarefas { texto }"] });
    if (req.method === "GET" && caminho === "/api/oi") return json(res, 200, { ok: true, app: "exemplo-worker", mensagem: "Oi da API do exemplo com worker", hora: new Date().toISOString() });
    if (req.method === "GET" && caminho === "/api/tarefas") return json(res, 200, { tarefas: listar.all() });
    if (req.method === "POST" && caminho === "/api/tarefas") {
      const corpo = await lerCorpo(req);
      const texto = typeof corpo?.texto === "string" ? corpo.texto.trim() : "";
      if (!texto) return json(res, 400, { ok: false, erro: "Escreva alguma coisa" });
      if (texto.length > MAXIMO) return json(res, 400, { ok: false, erro: `No máximo ${MAXIMO} caracteres (tem ${texto.length})` });
      const tarefa = criar.get(texto, new Date().toISOString());
      // na fila para o worker; sem a fila, a tarefa fica pendente e o worker acha no banco
      const naFila = await fila.comando("LPUSH", "tarefas", String(tarefa.id)).then(() => true, (e) => (console.error(`api: a fila não respondeu (${e.message})`), false));
      return json(res, 201, { tarefa, naFila });
    }
    if (req.method === "GET" && (caminho === "/" || caminho === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(PAGINA);
      return;
    }
    json(res, 404, { ok: false, erro: "não achei esse caminho" });
  } catch (e) {
    console.error(e);
    json(res, 500, { ok: false, erro: "O app teve um problema. Veja os logs." });
  }
});

servidor.listen(PORTA, "0.0.0.0", () => console.log(`api ouvindo na ${PORTA}, base ${BASE}, banco ${ARQUIVO_DO_BANCO}, fila ${process.env.REDIS_URL || "redis://fila:6379"}`));
process.on("SIGTERM", () =>
  servidor.close(() => {
    fila.fechar();
    db.close();
    process.exit(0);
  }),
);
