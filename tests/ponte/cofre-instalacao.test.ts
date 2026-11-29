import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { escrever, gitNoCofre, montar, pastaTemporaria, type Montagem } from "./cofre-ajuda.ts";

describe("instalação", () => {
  let m: Montagem;
  const extras: string[] = [];
  afterEach(async () => {
    await m.fechar();
    const { rmSync } = await import("node:fs");
    for (const p of extras.splice(0)) rmSync(p, { recursive: true, force: true });
  });

  it("num diretório vazio: copia o modelo, git init, primeiro commit e guarda a pasta", async () => {
    m = await montar({ cofre: null });
    const antes = await m.pedir("GET", "/api/instalacao");
    expect(antes.corpo).toMatchObject({ configurado: false, origem: "padrao", pronto: false });
    expect(antes.corpo.git.disponivel).toBe(true);

    const pasta = pastaTemporaria("novo");
    extras.push(pasta);
    const r = await m.pedir("POST", "/api/instalacao", { pasta, comeco: "vazio" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ configurado: true, origem: "arquivo", pasta, pronto: true, adotado: false });
    expect(r.corpo.tem).toEqual({ claudeMd: true, claude: true, lifeos: true, git: true });
    for (const f of ["CLAUDE.md", ".claude/settings.json", ".lifeos/versao", "entrada/CLAUDE.md", ".gitignore"]) {
      expect(existsSync(join(pasta, f)), f).toBe(true);
    }
    expect(existsSync(join(pasta, "package.json"))).toBe(false); // é do workspace, não do cofre
    expect(gitNoCofre(pasta, "log", "--format=%s").trim()).toBe("LifeOS: cofre criado");
    expect(gitNoCofre(pasta, "status", "--porcelain").trim()).toBe("");
    expect(JSON.parse(readFileSync(join(m.config, "config.json"), "utf8"))).toEqual({ pastaDoCofre: pasta });

    // a ponte passa a usar a pasta na hora, e a próxima leitura da configuração também
    expect((await m.pedir("POST", "/api/captura", { texto: "comprar pão" })).status).toBe(201);
    expect(lerConfig({ LIFEOS_CONFIG: m.config }).pastaDoCofre).toBe(pasta);
    expect(lerConfig({ LIFEOS_CONFIG: m.config }).origemDoCofre).toBe("arquivo");
    expect(lerConfig({ LIFEOS_CONFIG: m.config, LIFEOS_COFRE: "/tmp/outro" }).pastaDoCofre).toBe("/tmp/outro");
  });

  it("numa pasta com notas: adota sem apagar nem sobrescrever nada", async () => {
    m = await montar({ cofre: null });
    const pasta = pastaTemporaria("obsidian");
    extras.push(pasta);
    escrever(pasta, "CLAUDE.md", "# o meu, à mão\n");
    escrever(pasta, "diario/2025-01-01.md", "o meu diário\n");
    escrever(pasta, "ideias/coisa.md", "minha ideia\n");
    escrever(pasta, ".obsidian/app.json", "{}");
    const r = await m.pedir("POST", "/api/instalacao", { pasta, comeco: "vazio" });
    expect(r.status).toBe(200);
    expect(r.corpo.adotado).toBe(true);
    expect(readFileSync(join(pasta, "CLAUDE.md"), "utf8")).toBe("# o meu, à mão\n");
    expect(readFileSync(join(pasta, "diario/2025-01-01.md"), "utf8")).toBe("o meu diário\n");
    expect(readFileSync(join(pasta, "ideias/coisa.md"), "utf8")).toBe("minha ideia\n");
    expect(existsSync(join(pasta, ".obsidian/app.json"))).toBe(true);
    expect(existsSync(join(pasta, ".lifeos/versao"))).toBe(true);
    expect(r.corpo.criados).not.toContain("CLAUDE.md");
    expect(gitNoCofre(pasta, "log", "--format=%s").trim()).toBe("LifeOS: cofre adotado");
  });

  it("num repositório git que já existe, o commit leva só o que o LifeOS acrescentou", async () => {
    m = await montar({ cofre: null });
    const pasta = pastaTemporaria("repo");
    extras.push(pasta);
    escrever(pasta, "notas/a.md", "a\n");
    gitNoCofre(pasta, "init", "-q");
    escrever(pasta, "rascunho-sem-commit.md", "não é meu commit\n");
    const r = await m.pedir("POST", "/api/instalacao", { pasta, comeco: "vazio" });
    expect(r.status).toBe(200);
    const arquivos = gitNoCofre(pasta, "show", "--name-only", "--format=", "HEAD").split("\n");
    expect(arquivos).toContain(".lifeos/versao");
    expect(arquivos).not.toContain("rascunho-sem-commit.md");
    expect(arquivos).not.toContain("notas/a.md");
  });

  it("demonstração sem a frente semente responde 501; com ela, gera", async () => {
    m = await montar({ cofre: null });
    m.ctx.servicos.delete("semente"); // a frente semente registra o serviço de verdade: tira para ver o 501
    const pasta = pastaTemporaria("demo");
    extras.push(pasta);
    const sem = await m.pedir("POST", "/api/instalacao", { pasta, comeco: "demonstracao" });
    expect(sem.status).toBe(501);
    expect(sem.corpo.erro.mensagem).toMatch(/demonstração/);
    expect(existsSync(join(pasta, "CLAUDE.md"))).toBe(false);

    const geradas: string[] = [];
    m.ctx.servicos.set("semente", {
      gerar: async (destino: string) => {
        geradas.push(destino);
        escrever(destino, "ideias/exemplo.md", "# exemplo\n");
      },
    });
    expect((await m.pedir("GET", "/api/instalacao")).corpo.demonstracao).toBe(true);
    m.ctx.config.motor = "claude"; // como numa instalação de verdade, sem LIFEOS_MOTOR
    const com = await m.pedir("POST", "/api/instalacao", { pasta, comeco: "demonstracao" });
    expect(com.status).toBe(200);
    expect(geradas).toEqual([pasta]);
    expect(gitNoCofre(pasta, "show", "--name-only", "--format=", "HEAD")).toContain("ideias/exemplo.md");
    // no cofre de demonstração, o motor passa a ser o simulado (sem LIFEOS_MOTOR), e fica gravado
    if (!process.env.LIFEOS_MOTOR) {
      expect(m.ctx.config.motor).toBe("simulado");
      expect(JSON.parse(readFileSync(join(m.config, "config.json"), "utf8"))).toMatchObject({ pastaDoCofre: pasta, motor: "simulado" });
    }
  });

  it("recusa a pasta pessoal inteira, um arquivo, e outra pasta quando LIFEOS_COFRE manda", async () => {
    m = await montar({ cofre: null });
    expect((await m.pedir("POST", "/api/instalacao", { pasta: "~" })).status).toBe(400);
    const arq = join(pastaTemporaria("arq"), "x.txt");
    extras.push(join(arq, ".."));
    escrever(join(arq, ".."), "x.txt", "x");
    expect((await m.pedir("POST", "/api/instalacao", { pasta: arq })).status).toBe(400);
    await m.fechar();

    m = await montar();
    const outra = pastaTemporaria("outra");
    extras.push(outra);
    const r = await m.pedir("POST", "/api/instalacao", { pasta: outra });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/LIFEOS_COFRE/);
    // e a mesma pasta da variável vale
    expect((await m.pedir("POST", "/api/instalacao", { pasta: m.cofre })).corpo.pronto).toBe(true);
  });
});
