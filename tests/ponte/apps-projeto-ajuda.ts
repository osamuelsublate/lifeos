import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Ajuda dos testes dos apps de projeto (docs/apps-projeto.md): um servidor node minúsculo de verdade e um ngrok de
 * mentira. Portas: o supervisor usa 8840–8849, a API 8850–8859, as correções da revisão 8860–8869 (nunca 7730, 8730,
 * 8765, 8791 nem 5173).
 */

/** O servidor do app: responde o ambiente em JSON; `/morrer` sai com 1; `/saude` responde `SAUDE` (padrão 200). */
export const SERVIDOR = `
const http = require("node:http");
const status = Number(process.env.SAUDE || 200);
const s = http.createServer((req, res) => {
  if (req.url === "/morrer") { res.end("tchau"); setTimeout(() => process.exit(1), 10); return; }
  if (req.url === "/saude") { res.statusCode = status; res.end("ok"); return; }
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ url: req.url, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PORT|HOST|LIFEOS_APP|LIFEOS_COFRE|PORTA_.*)$/.test(k))) }));
});
s.listen(Number(process.env.PORT), process.env.HOST, () => { console.log("ouvindo na " + process.env.PORT); console.error("um aviso no stderr"); });
process.on("SIGTERM", () => process.exit(0));
`;

/** Um filho que fica no mesmo grupo, grava o pid e dorme (para conferir que desligar mata o grupo). */
export const DORMINHOCO = `
require("node:fs").writeFileSync(process.argv[2], String(process.pid));
setInterval(() => {}, 1000);
process.on("SIGTERM", () => {}); // ignora o SIGTERM: só o SIGKILL do grupo acaba com ele
`;

export function projetoDeTeste(pasta: string) {
  mkdirSync(pasta, { recursive: true });
  writeFileSync(join(pasta, "servidor.js"), SERVIDOR);
  writeFileSync(join(pasta, "dorminhoco.js"), DORMINHOCO);
  return pasta;
}

/** O comando que liga o servidor com o node desta máquina (sem depender do PATH do bash -lc). */
export const NODE = JSON.stringify(process.execPath);
export const comandoDoServidor = (extra = "") => `${extra}${NODE} servidor.js`;

/**
 * Um ngrok de mentira: `config check` passa (e cita o arquivo com authtoken); `http <alvo>` imprime linhas JSON com a
 * URL pública e fica rodando. Com `modo: "falha"`, imprime o erro do plano grátis e sai com 1. Com `modo: "sem-token"`,
 * o arquivo de configuração não tem authtoken.
 */
export function ngrokFalso(pasta: string, modo: "ok" | "falha" | "sem-token" = "ok") {
  mkdirSync(pasta, { recursive: true });
  const config = join(pasta, "ngrok.yml");
  writeFileSync(config, modo === "sem-token" ? 'version: "3"\n' : 'version: "3"\nagent:\n  authtoken: tok_de_mentira_123456\n');
  const bin = join(pasta, "ngrok");
  const script = `#!${process.execPath}
const args = process.argv.slice(2);
if (args[0] === "config" && args[1] === "check") { console.log("Valid configuration file at ${config}"); process.exit(0); }
if (args[0] === "http") {
  require("node:fs").writeFileSync(${JSON.stringify(join(pasta, "args.json"))}, JSON.stringify(args));
  require("node:fs").appendFileSync(${JSON.stringify(join(pasta, "pids"))}, process.pid + "\\n");
  const espera = Number(process.env.NGROK_FALSO_ESPERA || 100);
  console.log(JSON.stringify({ lvl: "info", msg: "starting web service", obj: "web" }));
  ${
    modo === "falha"
      ? `console.log(JSON.stringify({ lvl: "eror", msg: "session closed", err: "ERR_NGROK_108: Your account is limited to 1 simultaneous ngrok agent sessions." })); process.exit(1);`
      : `const i = args.indexOf("--url"); const url = i >= 0 ? args[i + 1] : "https://abc123.ngrok-free.app";
  setTimeout(() => console.log(JSON.stringify({ lvl: "info", msg: "started tunnel", obj: "tunnels", name: "command_line", addr: "http://" + args[1], url })), espera);
  setInterval(() => {}, 1000);`
  }
}
`;
  writeFileSync(bin, script, { mode: 0o755 });
  return { bin, config, args: join(pasta, "args.json"), pids: join(pasta, "pids") };
}

export async function esperar(cond: () => boolean | Promise<boolean>, ms = 15000, passo = 50): Promise<void> {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, passo));
  }
  throw new Error("a condição não chegou a tempo");
}

export async function pegar(url: string): Promise<{ status: number; corpo: any }> {
  const r = await fetch(url);
  const t = await r.text();
  try {
    return { status: r.status, corpo: JSON.parse(t) };
  } catch {
    return { status: r.status, corpo: t };
  }
}

/** O processo está vivo? */
export function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
