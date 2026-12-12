// O worker do exemplo com worker: espera as tarefas na fila (BRPOP no redis) e faz cada uma: marca "feita" no banco,
// com quem fez e quando. Sem tarefa por 5 s, confere o banco e faz as pendentes que ficaram de fora da fila (a fila
// estava fora do ar quando a API recebeu, ou o worker estava desligado). Roda no seu container, com o mesmo código e o
// mesmo banco da API (LIFEOS_DB, a pasta de dados do app montada nos dois).
import { DatabaseSync } from "node:sqlite";
import { setTimeout as esperar } from "node:timers/promises";
import { criarFila } from "./fila.mjs";

const ARQUIVO_DO_BANCO = process.env.LIFEOS_DB || "/dados/app.db";
const db = new DatabaseSync(ARQUIVO_DO_BANCO);
db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
const marcarFeita = db.prepare("UPDATE tarefas SET estado = 'feita', feita_por = 'worker', feita_em = ? WHERE id = ? AND estado = 'pendente' RETURNING id, texto");
const pendentes = db.prepare("SELECT id FROM tarefas WHERE estado = 'pendente' ORDER BY id LIMIT 100");

function fazer(id) {
  const t = marcarFeita.get(new Date().toISOString(), id);
  if (t) console.log(`worker: fiz a tarefa ${t.id} (${t.texto})`);
}

const fazerPendentes = () => { for (const { id } of pendentes.all()) fazer(id); };

let parar = false;
process.on("SIGTERM", () => { parar = true; db.close(); process.exit(0); });

console.log(`worker: pronto, esperando tarefas na fila (${process.env.REDIS_URL || "redis://fila:6379"}), banco ${ARQUIVO_DO_BANCO}`);
fazerPendentes();
const fila = criarFila();
while (!parar) {
  try {
    const r = await fila.comando("BRPOP", "tarefas", "5");
    if (r) fazer(Number(r[1]));
    else fazerPendentes();
  } catch (e) {
    console.error(`worker: a fila não respondeu (${e.message}); tento de novo em 2 s`);
    await esperar(2000);
  }
}
