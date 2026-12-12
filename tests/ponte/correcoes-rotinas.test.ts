import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EventoDoMotor, Motor } from "../../ponte/src/contrato/execucao.ts";
import type { GitDoCofre } from "../../ponte/src/cofre/git.ts";
import { escrever, gitNoCofre, montar, type Montagem } from "./cofre-ajuda.ts";
import { esperarQue, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/**
 * Achado 7: a rotina editada pela tela não virava commit "você" (gravava direto no disco, sem marcar a mudança), e a
 * execução cancelada não commitava o que já tinha escrito.
 */

const ROTINA = 'nome: Resumo do dia\nskill: /resumo-do-dia\nquando: { frequencia: diaria, hora: "07:00" }\nmodelo: sonnet\nligada: false\n';

describe("rotina editada pela tela vira commit seu", () => {
  let m: Montagem;
  afterEach(() => m.fechar());

  const preparar = async () => {
    m = await montar();
    escrever(m.cofre, ".lifeos/rotinas/resumo-do-dia.yaml", ROTINA);
    gitNoCofre(m.cofre, "init", "-q", "-b", "main");
    gitNoCofre(m.cofre, "-c", "user.name=t", "-c", "user.email=t@t", "add", "-A");
    gitNoCofre(m.cofre, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "inicio");
    await m.app.ready();
  };

  it("PUT /api/rotinas/:id", async () => {
    await preparar();
    const r = await m.pedir("PUT", "/api/rotinas/resumo-do-dia", { modelo: "haiku" });
    expect(r.status).toBe(200);
    const hash = await (m.ctx.servicos.get("git") as GitDoCofre).descarregar();
    expect(hash).toMatch(/^[0-9a-f]{40}$/);
    expect(gitNoCofre(m.cofre, "log", "-1", "--format=%s").trim()).toMatch(/^você: /);
    expect(gitNoCofre(m.cofre, "show", "--name-only", "--format=", "HEAD")).toContain(".lifeos/rotinas/resumo-do-dia.yaml");
  });

  it("ligar, e criar uma nova", async () => {
    await preparar();
    expect((await m.pedir("POST", "/api/rotinas/resumo-do-dia/ligar")).status).toBe(200);
    const c = await m.pedir("POST", "/api/rotinas", { nome: "Revisar hábitos", skill: "/revisar-habitos", quando: { frequencia: "semanal", hora: "18:00", dias: ["dom"] } });
    expect(c.status).toBe(201);
    await (m.ctx.servicos.get("git") as GitDoCofre).descarregar();
    expect(gitNoCofre(m.cofre, "log", "-1", "--format=%s").trim()).toMatch(/^você: /);
    const arquivos = gitNoCofre(m.cofre, "show", "--name-only", "--format=", "HEAD");
    expect(arquivos).toContain(".lifeos/rotinas/resumo-do-dia.yaml");
    expect(arquivos).toContain(`.lifeos/rotinas/${c.corpo.id}.yaml`);
    expect(gitNoCofre(m.cofre, "status", "--porcelain", ".lifeos").trim()).toBe("");
  });
});

/** Um motor que escreve uma nota e espera ser cancelado. */
function motorQueEscreve(raiz: () => string): Motor {
  return {
    nome: "simulado",
    async *executar(_ex, sinal): AsyncIterable<EventoDoMotor> {
      writeFileSync(join(raiz(), "rascunho.md"), "# o que o Claude já escreveu\n");
      await new Promise<void>((r) => (sinal.aborted ? r() : sinal.addEventListener("abort", () => r(), { once: true })));
    },
  };
}

describe("execução cancelada commita o que escreveu", () => {
  let p: Ponte;
  afterEach(async () => {
    await p.fechar();
    rmSync(p.base, { recursive: true, force: true });
  });

  it("assunto com (cancelada) e o trailer da execução", async () => {
    let raiz = "";
    p = await ponteDeTeste({ porta: 9351, dubleDoMotor: motorQueEscreve(() => raiz) });
    raiz = p.config.pastaDoCofre;
    const ex = await p.pedir("escreve um rascunho");
    await p.ate(ex.id, "rodando");
    await esperarQue(() => existsSync(join(raiz, "rascunho.md")));
    expect(p.execucoes.cancelar(ex.id)).toBe(true);
    let log = "";
    const fim = Date.now() + 5000;
    while (Date.now() < fim) {
      try {
        log = gitNoCofre(raiz, "log", "--format=%s%n%b");
      } catch {
        log = "";
      }
      if (log.includes(`LifeOS-Execucao: ${ex.id}`)) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(log).toContain(`execução #${ex.id} (cancelada)`);
    expect(gitNoCofre(raiz, "show", "--name-only", "--format=", "HEAD")).toContain("rascunho.md");
  });
});
