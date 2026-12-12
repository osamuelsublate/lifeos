// O servidor do app de exemplo: Node puro, sem dependências. Responde embaixo do prefixo do portão (LIFEOS_BASE,
// ex.: /apps/exemplo/): `GET <base>` devolve a página e `GET <base>api/oi` devolve um JSON.
import { createServer } from "node:http";

const PORTA = Number(process.env.PORT || 8080);
const BASE = (process.env.LIFEOS_BASE || "/").replace(/\/?$/, "/");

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
</style>
</head>
<body>
  <h1>Oi! Eu sou o app de exemplo.</h1>
  <p>Esta página vem de um container que o LifeOS subiu, atrás do portão.</p>
  <p>A API respondeu: <code id="oi">perguntando…</code></p>
  <p class="suave">Endereço base: <code>${BASE}</code></p>
  <script>
    fetch("api/oi").then((r) => r.json()).then((d) => { document.getElementById("oi").textContent = d.mensagem + " (" + d.hora + ")"; })
      .catch(() => { document.getElementById("oi").textContent = "não respondeu"; });
  </script>
</body>
</html>`;

const servidor = createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  // aceita o caminho com o prefixo (pelo portão) e sem ele (direto na porta, para depurar)
  const caminho = url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length - 1) : url.pathname;
  if (req.method === "GET" && caminho === "/api/oi") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify({ ok: true, app: "exemplo", mensagem: "Oi do app de exemplo", hora: new Date().toISOString() }));
    return;
  }
  if (req.method === "GET" && (caminho === "/" || caminho === "/index.html")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(PAGINA);
    return;
  }
  res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ ok: false, erro: "não achei esse caminho" }));
});

servidor.listen(PORTA, "0.0.0.0", () => console.log(`exemplo ouvindo na ${PORTA}, base ${BASE}`));
process.on("SIGTERM", () => servidor.close(() => process.exit(0)));
