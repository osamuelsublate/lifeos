import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";

/**
 * Abre os módulos congelados do protótipo (semente/fonte/) numa página do Playwright e devolve o estado como JSON.
 * Os módulos esperam um navegador (document, Blob, localStorage), então rodam num chromium headless, servidos por um
 * servidor estático mínimo em 127.0.0.1, numa porta da faixa da semente (7820–7829).
 */

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FONTE = path.join(AQUI, "fonte");
const NAVEGADOR = path.join(AQUI, "navegador");

/** O "agora" do protótipo: quinta, 26/11/2026, 09:05 em São Paulo (as execuções de exemplo contam a partir daqui). */
export const AGORA_PROTOTIPO = "2026-11-26T09:05:00-03:00";
export const FUSO = "America/Sao_Paulo";
export const PORTAS = Array.from({ length: 10 }, (_, k) => 7820 + k);

const TIPOS: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json" };

// sem o volume: as funções de dados/_volume.js devolvem listas vazias (o que dados-de-exemplo.md chama de "tirar as chamadas")
const VOLUME_VAZIO = `export * from '/dados/_volume.js?original';
export const diarioGerado = () => [];
export const notasGeradas = () => [];
export const skillsGeradas = () => [];
export const rotinasGeradas = () => [];
export const artefatosGerados = () => [];
export const tarefasGeradas = () => [];
export const eventosGerados = () => [];
export const emailsGerados = () => [];
export const execucoesGeradas = () => [];
`;

function servidor(semVolume: boolean): http.Server {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      let arquivo: string;
      if (url.pathname === "/" || url.pathname === "/index.html") {
        res.writeHead(200, { "content-type": TIPOS[".html"] });
        res.end('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>semente</title></head><body></body></html>');
        return;
      }
      if (semVolume && url.pathname === "/dados/_volume.js" && !url.searchParams.has("original")) {
        res.writeHead(200, { "content-type": TIPOS[".js"] });
        res.end(VOLUME_VAZIO);
        return;
      }
      if (url.pathname.startsWith("/__semente/")) arquivo = path.join(NAVEGADOR, url.pathname.slice("/__semente/".length));
      else arquivo = path.join(FONTE, url.pathname);
      const base = arquivo.startsWith(NAVEGADOR) ? NAVEGADOR : FONTE;
      if (!path.resolve(arquivo).startsWith(base + path.sep)) throw new Error("fora da pasta");
      const dado = await readFile(arquivo);
      res.writeHead(200, { "content-type": TIPOS[path.extname(arquivo)] ?? "application/octet-stream" });
      res.end(dado);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
}

async function escutar(s: http.Server): Promise<number> {
  for (const porta of PORTAS) {
    const ok = await new Promise<boolean>((resolve) => {
      const erro = () => resolve(false);
      s.once("error", erro);
      s.listen(porta, "127.0.0.1", () => {
        s.off("error", erro);
        resolve(true);
      });
    });
    if (ok) return (s.address() as AddressInfo).port;
  }
  throw new Error(`semente: nenhuma porta livre entre ${PORTAS[0]} e ${PORTAS.at(-1)}`);
}

/** O estado do protótipo, como dados simples. É o que `navegador/extrair.js` devolve. */
export type EstadoDoPrototipo = Record<string, any>;

export async function extrairEstado({ semVolume = false } = {}): Promise<EstadoDoPrototipo> {
  const { chromium } = await import("playwright");
  const s = servidor(semVolume);
  const porta = await escutar(s);
  let navegador: Awaited<ReturnType<typeof chromium.launch>>;
  try {
    navegador = await chromium.launch({ headless: true });
  } catch (e) {
    // sem o chromium do Playwright (máquina limpa): fecha o servidor estático, senão a porta fica presa
    await new Promise((r) => s.close(r));
    throw e;
  }
  try {
    const contexto = await navegador.newContext({ timezoneId: FUSO, locale: "pt-BR" });
    const pagina = await contexto.newPage();
    const erros: string[] = [];
    pagina.on("pageerror", (e) => erros.push(String(e)));
    // relógio falso e parado: o setInterval da loja (a simulação das execuções) nunca anda
    const agora = new Date(AGORA_PROTOTIPO);
    await pagina.clock.install({ time: new Date(agora.getTime() - 1000) });
    await pagina.clock.pauseAt(agora);
    await pagina.goto(`http://127.0.0.1:${porta}/`);
    // em texto, para nenhum transformador (vitest, tsx) mexer no import() que roda dentro da página
    const json = (await pagina.evaluate("import('/__semente/extrair.js').then(async (m) => JSON.stringify(await m.extrair()))")) as string;
    if (erros.length) throw new Error("semente: erro na página do protótipo:\n" + erros.join("\n"));
    return JSON.parse(json);
  } finally {
    await navegador.close();
    await new Promise((r) => s.close(r));
  }
}
