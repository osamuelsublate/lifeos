import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GitDoCofre, garantirRepositorio } from "../../ponte/src/cofre/git.ts";
import { escrever, gitNoCofre, pastaTemporaria } from "./cofre-ajuda.ts";

/**
 * Achado 6: o commit agrupado perdia o lote quando o git falhava. E o provável #9: um `commitDaExecucao` que já
 * estava na fila lia `pendentes` depois que o `descarregar` limpou, e levava as mudanças do usuário como do Claude.
 */

const assuntos = (raiz: string) => gitNoCofre(raiz, "log", "--format=%s").trim().split("\n").filter(Boolean);
const arquivosDe = (raiz: string, ref: string) => gitNoCofre(raiz, "show", "--name-only", "--format=", ref).trim().split("\n").filter(Boolean).sort();

describe("commit agrupado do usuário", () => {
  let raiz: string;
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  it("quando o git falha, o lote volta para os pendentes e sai no próximo commit", async () => {
    raiz = pastaTemporaria();
    await garantirRepositorio(raiz);
    const git = new GitDoCofre({ raiz: () => raiz, esperaMs: 60_000 });
    escrever(raiz, "ideias/a.md", "a\n");
    git.marcarMudancaDoUsuario("ideias/a.md", "criei ideias/a");
    // outro git segurando o índice: o `git add` falha
    writeFileSync(join(raiz, ".git", "index.lock"), "");
    await expect(git.descarregar()).rejects.toThrow();
    expect(git.pendentesDoUsuario).toBe(1);
    rmSync(join(raiz, ".git", "index.lock"));
    const hash = await git.descarregar();
    expect(hash).toMatch(/^[0-9a-f]{40}$/);
    expect(assuntos(raiz)).toEqual(["você: criei ideias/a"]);
    expect(arquivosDe(raiz, "HEAD")).toContain("ideias/a.md");
    await git.fechar();
  });

  it("o commit da execução que já estava na fila não leva o lote em voo do usuário", async () => {
    raiz = pastaTemporaria();
    await garantirRepositorio(raiz);
    const git = new GitDoCofre({ raiz: () => raiz, esperaMs: 60_000 });
    escrever(raiz, "ideias/minha.md", "minha\n"); // você
    git.marcarMudancaDoUsuario("ideias/minha.md", "criei ideias/minha");
    escrever(raiz, "agenda/semana.md", "# plano\n"); // o Claude
    const daExecucao = git.commitDaExecucao({ id: "77", titulo: "Planejar", fluxo: "/planejar-semana" });
    const doUsuario = git.descarregar(); // limpa os pendentes antes de a execução rodar
    await Promise.all([daExecucao, doUsuario]);
    const log = assuntos(raiz);
    expect(log).toHaveLength(2);
    const daEx = gitNoCofre(raiz, "log", "--format=%H", "--grep=execução #77").trim();
    expect(arquivosDe(raiz, daEx)).not.toContain("ideias/minha.md");
    const voce = gitNoCofre(raiz, "log", "--format=%H", "--grep=^você:").trim();
    expect(arquivosDe(raiz, voce)).toContain("ideias/minha.md");
    await git.fechar();
  });
});
