#!/usr/bin/env -S node --disable-warning=ExperimentalWarning
import "./nucleo/relogio.ts";
import { execFile } from "node:child_process";
import { lerConfig, origemDoApp } from "./nucleo/config.ts";
import { iniciar } from "./servidor.ts";

/** Abre o navegador no endereço da ponte, detectando o sistema (Linux, WSL, macOS). */
function abrirNavegador(url: string) {
  const candidatos = process.platform === "darwin" ? ["open"] : ["wslview", "xdg-open"];
  const tentar = (i: number) => {
    const cmd = candidatos[i];
    if (!cmd) return;
    execFile(cmd, [url], (e) => e && tentar(i + 1));
  };
  tentar(0);
}

if (process.argv[2] === "reindexar") {
  const { reindexarPelaLinhaDeComando } = await import("./indice/linha-de-comando.ts");
  process.exit(await reindexarPelaLinhaDeComando(lerConfig()));
}

async function principal() {
  const config = lerConfig();
  const app = await iniciar(config);
  const url = `${origemDoApp(config)}/`;
  app.log.info(`LifeOS no ar em ${url} (cofre: ${config.pastaDoCofre}, motor: ${config.motor})`);
  if (process.env.LIFEOS_ABRIR === "1") abrirNavegador(url);

  const fechar = async () => {
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", fechar);
  process.on("SIGTERM", fechar);
}

principal().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
