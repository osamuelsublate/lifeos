// Um cliente mínimo do redis (o protocolo RESP), sem dependências: o bastante para a fila do exemplo (LPUSH na API,
// BRPOP no worker). Cada `criarFila()` é uma conexão; os comandos respondem na ordem em que foram mandados. Caiu a
// conexão, os pedidos pendentes falham e o próximo comando conecta de novo.
import { connect } from "node:net";

/** Um comando em RESP: um array de textos. */
const codificar = (args) => `*${args.length}\r\n${args.map((a) => { const s = String(a); return `$${Buffer.byteLength(s)}\r\n${s}\r\n`; }).join("")}`;

/** Lê uma resposta a partir de `i`: `{ valor, fim }`, ou `null` se ainda não chegou inteira. */
function ler(b, i) {
  const fimDaLinha = b.indexOf("\r\n", i);
  if (fimDaLinha < 0) return null;
  const tipo = String.fromCharCode(b[i]);
  const linha = b.toString("utf8", i + 1, fimDaLinha);
  const depois = fimDaLinha + 2;
  if (tipo === "+") return { valor: linha, fim: depois };
  if (tipo === "-") return { valor: new Error(linha), fim: depois };
  if (tipo === ":") return { valor: Number(linha), fim: depois };
  if (tipo === "$") {
    const n = Number(linha);
    if (n < 0) return { valor: null, fim: depois };
    if (b.length < depois + n + 2) return null;
    return { valor: b.toString("utf8", depois, depois + n), fim: depois + n + 2 };
  }
  if (tipo === "*") {
    const n = Number(linha);
    if (n < 0) return { valor: null, fim: depois };
    const itens = [];
    let j = depois;
    for (let k = 0; k < n; k++) {
      const r = ler(b, j);
      if (!r) return null;
      itens.push(r.valor);
      j = r.fim;
    }
    return { valor: itens, fim: j };
  }
  return { valor: new Error(`resposta desconhecida do redis: ${tipo}`), fim: depois };
}

export function criarFila(endereco = process.env.REDIS_URL || "redis://fila:6379") {
  const u = new URL(endereco);
  let sock = null;
  let buf = Buffer.alloc(0);
  let pendentes = [];

  function abrir() {
    buf = Buffer.alloc(0);
    const s = connect(Number(u.port || 6379), u.hostname);
    sock = s;
    s.on("data", (c) => {
      buf = Buffer.concat([buf, c]);
      while (pendentes.length) {
        const r = ler(buf, 0);
        if (!r) break;
        buf = buf.subarray(r.fim);
        const p = pendentes.shift();
        if (r.valor instanceof Error) p.falha(r.valor);
        else p.ok(r.valor);
      }
    });
    const caiu = (e) => {
      if (sock !== s) return; // uma conexão velha fechando depois de a nova abrir
      const ps = pendentes;
      pendentes = [];
      sock = null;
      for (const p of ps) p.falha(e instanceof Error ? e : new Error("a conexão com a fila caiu"));
    };
    s.on("error", caiu);
    s.on("close", () => caiu(new Error("a conexão com a fila fechou")));
  }

  /** Manda um comando (`comando("LPUSH", "tarefas", "1")`) e devolve a resposta. */
  function comando(...args) {
    if (!sock) abrir();
    return new Promise((ok, falha) => {
      pendentes.push({ ok, falha });
      sock.write(codificar(args));
    });
  }

  return { comando, fechar: () => sock?.end() };
}
