import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarServicoAppsPlugin, type ServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import { criarDocker, executorReal, ouvinteReal } from "../../ponte/src/apps/docker.ts";
import { tratarNoPortao, upgradeNoPortao, type OpcoesDoPortao } from "../../ponte/src/apps/portao.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarBarramento } from "../../ponte/src/nucleo/eventos.ts";
import { esperar } from "./apps-projeto-ajuda.ts";

/**
 * O aceite técnico da onda 3.2 com o Docker de verdade (só com `LIFEOS_TESTE_DOCKER=1`): o guarda-chuva do exemplo com
 * worker, mais um serviço `painel` com `rota`, sobe pelo LifeOS; pelo portão, `/apps/<slug>/` é a tela,
 * `/apps/<slug>/api/` o servidor, `/apps/<slug>/painel/` o painel (no container dele), e `/apps/<slug>/fila/` e
 * `/apps/<slug>/worker/` dão 404. Projeto `lifeos-teste-rotas-worker`, pastas temporárias, portão na 9721, portas
 * internas 9722–9729; apaga containers, rede, imagens e volumes no fim.
 */

const LIGADO = process.env.LIFEOS_TESTE_DOCKER === "1";
const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const SLUG = "rotas-worker";
const PROJETO = `lifeos-teste-${SLUG}`;
const PORTAO = 9721;

const PAINEL = `import { createServer } from "node:http";
const BASE = process.env.LIFEOS_BASE || "/";
createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ quem: "painel", base: BASE, url: req.url }));
}).listen(Number(process.env.PORT || 8080), "0.0.0.0", () => console.log("painel em " + BASE));
`;

describe.skipIf(!LIGADO)("as rotas por serviço no Docker de verdade", () => {
  let raiz: string;
  let s: ServicoAppsPlugin;
  let portao: Server;
  const docker = criarDocker({ executar: executorReal("docker"), ouvir: ouvinteReal("docker") });

  beforeAll(async () => {
    raiz = mkdtempSync(join(tmpdir(), "lifeos-teste-rotas-docker-"));
    const pasta = join(raiz, "apps", SLUG);
    cpSync(join(RAIZ, "modelos/app-guarda-chuva"), pasta, { recursive: true });
    const c = JSON.parse(readFileSync(join(pasta, "lifeos-app.json"), "utf8"));
    c.slug = SLUG;
    c.servicos.push({ nome: "painel", tipo: "worker", entrada: "servidor/painel.mjs", rota: true, descricao: "um painel com rota" });
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify(c, null, 2));
    writeFileSync(join(pasta, "servidor/painel.mjs"), PAINEL);
    const config = lerConfig({
      LIFEOS_PORTA: "9720",
      LIFEOS_PORTA_ARTEFATOS: String(PORTAO),
      LIFEOS_CONFIG: join(raiz, "config"),
      LIFEOS_DADOS: join(raiz, "dados"),
      LIFEOS_COFRE: join(raiz, "cofre"),
      LIFEOS_APPS_PASTA: join(raiz, "apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9722-9729",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
      LIFEOS_MODELOS: join(RAIZ, "modelos"),
    });
    s = criarServicoAppsPlugin({ config, eventos: criarBarramento() } as unknown as Contexto, { docker, intervaloDeVigiaMs: 500, intervaloDeConferenciaMs: 3000 });
    const o: OpcoesDoPortao = { hostLocal: `127.0.0.1:${PORTAO}`, fonte: () => s.portao };
    portao = createServer((req, res) => void tratarNoPortao(req, res, o));
    portao.on("upgrade", (req, socket, cabeca) => void upgradeNoPortao(req, socket, cabeca, o));
    await new Promise<void>((ok) => portao.listen(PORTAO, "127.0.0.1", () => ok()));
  });

  afterAll(async () => {
    s?.fechar();
    portao?.closeAllConnections();
    await new Promise<void>((ok) => (portao ? portao.close(() => ok()) : ok()));
    await docker.apagar(PROJETO, { imagens: true, volumes: true }).catch(() => {});
    rmSync(raiz, { recursive: true, force: true });
  }, 180_000);

  it("cada rota responde do serviço certo; os serviços sem rota dão 404", async () => {
    await s.ligar(SLUG, { esperar: true });
    await esperar(async () => {
      const x = await s.obter(SLUG);
      return x!.estado === "ligado" && x!.servicos.every((y) => y.estado === "ligado");
    }, 180_000, 500);
    // só o app e o painel publicam porta, as duas na faixa
    const cs = await docker.estado(PROJETO);
    const portas = Object.fromEntries(cs.map((c) => [c.servico, c.porta]));
    expect(portas.app).toBeGreaterThanOrEqual(9722);
    expect(portas.painel).toBeGreaterThanOrEqual(9722);
    expect(portas.painel).not.toBe(portas.app);
    expect(portas.worker).toBeNull();
    expect(portas.fila).toBeNull();

    const base = `http://127.0.0.1:${PORTAO}/apps/${SLUG}/`;
    const tela = await fetch(base);
    expect(tela.status).toBe(200);
    expect(await tela.text()).toContain("Abrir a API");
    const api = await fetch(`${base}api/`);
    expect(api.status).toBe(200);
    expect(await api.json()).toMatchObject({ ok: true, api: `/apps/${SLUG}/api/` });
    const painel = await fetch(`${base}painel/oi?x=1`);
    expect(painel.status).toBe(200);
    expect(await painel.json()).toEqual({ quem: "painel", base: `/apps/${SLUG}/painel/`, url: `/apps/${SLUG}/painel/oi?x=1` });
    for (const nome of ["fila", "worker"]) expect((await fetch(`${base}${nome}/`)).status, nome).toBe(404);
  }, 600_000);
});
