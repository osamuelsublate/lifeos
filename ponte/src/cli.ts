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

  // o preClose fecha as conexões abertas (o SSE de uma aba) e o onClose faz o commit final e fecha o banco; o prazo é
  // só a última garantia, para o `systemctl stop` não esperar o SIGKILL
  let fechando = false;
  const fechar = async () => {
    if (fechando) return;
    fechando = true;
    setTimeout(() => process.exit(0), 10_000).unref();
    await app.close().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", fechar);
  process.on("SIGTERM", fechar);
}

principal().catch((e) => {
  const erro = e as NodeJS.ErrnoException & { port?: number };
  if (erro?.code === "EADDRINUSE") {
    // a porta do app (a da origem isolada dos artefatos não derruba a ponte: vira um erro no registro)
    const porta = erro.port ?? (/:(\d+)\s*$/.exec(erro.message)?.[1] ?? "");
    console.error(`A porta ${porta} já está em uso em 127.0.0.1. Outro LifeOS já está no ar? Feche-o, ou escolha outra porta com LIFEOS_PORTA=<porta>.`);
    process.exit(1);
  }
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
