// O servidor do app de exemplo: Node puro, sem dependências. Responde embaixo do prefixo do portão (LIFEOS_BASE,
// ex.: /apps/exemplo/):
//   GET  <base>           a página (lista os itens, cria e mostra o erro)
//   GET  <base>api/oi     um JSON de "oi" (a verificação de saúde usa)
//   GET  <base>api/itens  { itens: [{ id, texto, criado_em }] }, do mais novo para o mais velho
//   POST <base>api/itens  { texto } (obrigatório, até 200 caracteres) → { item }
// O banco é o SQLite em LIFEOS_DB (/dados/app.db, uma pasta da máquina montada no container). As tabelas vêm das
// migrações de servidor/migracoes/, que o LifeOS aplica antes de subir: aqui o servidor só abre e usa.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";

const PORTA = Number(process.env.PORT || 8080);
const BASE = (process.env.LIFEOS_BASE || "/").replace(/\/?$/, "/");
const ARQUIVO_DO_BANCO = process.env.LIFEOS_DB || "/dados/app.db";
const MAXIMO = 200;

const db = new DatabaseSync(ARQUIVO_DO_BANCO);
db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
const listarItens = db.prepare("SELECT id, texto, criado_em FROM itens ORDER BY id DESC LIMIT 500");
const criarItem = db.prepare("INSERT INTO itens (texto, criado_em) VALUES (?, ?) RETURNING id, texto, criado_em");

const PAGINA = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Exemplo</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.5 system-ui, sans-serif; margin: 0; padding: 32px; max-width: 560px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  code { font-size: 13px; }
  .suave { opacity: .7; }
  form { display: flex; gap: 8px; margin: 20px 0 6px; }
  input { flex: 1; font: inherit; padding: 6px 10px; border: 1px solid #8888; border-radius: 8px; background: transparent; color: inherit; }
  button { font: inherit; padding: 6px 14px; border: 1px solid #8888; border-radius: 8px; background: transparent; color: inherit; cursor: pointer; }
  .erro { color: #c0392b; min-height: 1.5em; margin: 0 0 12px; }
  ul { padding-left: 20px; }
  li { margin: 4px 0; }
</style>
</head>
<body>
  <h1>Oi! Eu sou o app de exemplo.</h1>
  <p>Esta página vem de um container que o LifeOS subiu, atrás do portão. Os itens ficam num banco só deste app.</p>
  <form id="novo" autocomplete="off">
    <input id="texto" name="texto" aria-label="Novo item" maxlength="${MAXIMO}" placeholder="Um item, por exemplo: comprar pão">
    <button type="submit">Adicionar</button>
  </form>
  <p class="erro" id="erro" role="alert"></p>
  <ul id="itens"><li class="suave">carregando…</li></ul>
  <p class="suave">A API respondeu: <code id="oi">perguntando…</code> · endereço base: <code>${BASE}</code></p>
  <script>
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    function desenhar(itens) {
      $("itens").innerHTML = itens.length ? itens.map((i) => "<li>" + esc(i.texto) + "</li>").join("") : '<li class="suave">Nenhum item ainda.</li>';
    }
    async function carregar() {
      try {
        const r = await fetch("api/itens");
        desenhar((await r.json()).itens);
      } catch {
        $("itens").innerHTML = '<li class="erro">Não deu para carregar os itens.</li>';
      }
    }
    $("novo").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      $("erro").textContent = "";
      try {
        const r = await fetch("api/itens", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto: $("texto").value }) });
        const d = await r.json();
        if (!r.ok) { $("erro").textContent = d.erro || "Não deu para adicionar."; return; }
        $("texto").value = "";
        await carregar();
      } catch {
        $("erro").textContent = "Não deu para adicionar: o app não respondeu.";
      }
    });
    carregar();
    fetch("api/oi").then((r) => r.json()).then((d) => { $("oi").textContent = d.mensagem; })
      .catch(() => { $("oi").textContent = "não respondeu"; });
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
    if (req.method === "GET" && caminho === "/api/oi") return json(res, 200, { ok: true, app: "exemplo", mensagem: "Oi do app de exemplo", hora: new Date().toISOString() });
    if (req.method === "GET" && caminho === "/api/itens") return json(res, 200, { itens: listarItens.all() });
    if (req.method === "POST" && caminho === "/api/itens") {
      const corpo = await lerCorpo(req);
      const texto = typeof corpo?.texto === "string" ? corpo.texto.trim() : "";
      if (!texto) return json(res, 400, { ok: false, erro: "Escreva alguma coisa" });
      if (texto.length > MAXIMO) return json(res, 400, { ok: false, erro: `No máximo ${MAXIMO} caracteres (tem ${texto.length})` });
      return json(res, 201, { item: criarItem.get(texto, new Date().toISOString()) });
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

servidor.listen(PORTA, "0.0.0.0", () => console.log(`exemplo ouvindo na ${PORTA}, base ${BASE}, banco ${ARQUIVO_DO_BANCO}`));
process.on("SIGTERM", () =>
  servidor.close(() => {
    db.close();
    process.exit(0);
  }),
);
