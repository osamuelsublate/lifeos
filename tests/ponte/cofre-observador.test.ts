import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { observadorDe } from "../../ponte/src/cofre/index.ts";
import { escrever, esperar, montar, type Montagem } from "./cofre-ajuda.ts";

describe("observador do cofre", () => {
  let m: Montagem;
  beforeEach(async () => {
    const { pastaTemporaria } = await import("./cofre-ajuda.ts");
    const cofre = pastaTemporaria();
    escrever(cofre, "ideias/velha.md", "# velha\n");
    m = await montar({ cofre, esperaObservador: 30 });
    await observadorDe(m.ctx)!.pronto;
  });
  afterEach(() => m.fechar());

  const vistas = () => m.mudancas("nota").map((x) => `${x.op} ${x.id}`);

  it("vê um arquivo escrito por fora (editor, git pull, o Claude)", async () => {
    writeFileSync(join(m.cofre, "ideias", "nova.md"), "# nova\n");
    await esperar(() => vistas().includes("criou ideias/nova.md"));
    writeFileSync(join(m.cofre, "ideias", "velha.md"), "# velha, editada\n");
    await esperar(() => vistas().includes("mudou ideias/velha.md"));
    rmSync(join(m.cofre, "ideias", "nova.md"));
    await esperar(() => vistas().includes("removeu ideias/nova.md"));
    const ev = m.mudancas("nota").find((x) => x.id === "ideias/nova.md");
    expect(ev?.dado).toEqual({ deFora: true });
  });

  it("vê pastas novas e o que tem dentro", async () => {
    mkdirSync(join(m.cofre, "viagens", "lisboa"), { recursive: true });
    writeFileSync(join(m.cofre, "viagens", "lisboa", "roteiro.md"), "# roteiro\n");
    await esperar(() => vistas().includes("criou viagens/lisboa/roteiro.md"));
  });

  it("ignora .git, .lixeira e temporários, e não repete o que a própria ponte gravou", async () => {
    mkdirSync(join(m.cofre, ".git"), { recursive: true });
    writeFileSync(join(m.cofre, ".git", "HEAD"), "x");
    writeFileSync(join(m.cofre, "ideias", ".nota.md.swp"), "x");
    writeFileSync(join(m.cofre, "ideias", "x.md~"), "x");
    await m.pedir("POST", "/api/nota", { caminho: "ideias/pela-api.md", corpo: "api" });
    // uma escrita de fora no fim, para saber que o lote passou
    writeFileSync(join(m.cofre, "marco.md"), "x");
    await esperar(() => vistas().includes("criou marco.md"));
    await new Promise((r) => setTimeout(r, 120));
    expect(vistas().filter((v) => v.includes("pela-api"))).toEqual(["criou ideias/pela-api.md"]); // só o da API, uma vez
    expect(vistas().some((v) => v.includes(".git") || v.includes(".swp") || v.includes("~"))).toBe(false);
  });

  it("escrita atômica de editor (temporário + rename) conta como mudança", async () => {
    writeFileSync(join(m.cofre, "ideias", ".velha.md.tmp"), "# velha 3\n");
    renameSync(join(m.cofre, "ideias", ".velha.md.tmp"), join(m.cofre, "ideias", "velha.md"));
    await esperar(() => vistas().includes("mudou ideias/velha.md"));
  });

  it("fechar a ponte para o observador", async () => {
    await m.app.close();
    expect(observadorDe(m.ctx)).toBeNull();
    m.app.close = async () => undefined;
  });
});
