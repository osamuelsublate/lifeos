import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DENY_DE_SEGURANCA, motivoParaNaoLiberar } from "../../ponte/src/config/permissoes.ts";
import { escrever, montar, type Montagem } from "./cofre-ajuda.ts";

/** Frente uso, insights e configurações: as seções de Configurações, as permissões e a Zona de perigo. */

const MODELO = JSON.parse(readFileSync(new URL("../../cofre-modelo/.claude/settings.json", import.meta.url), "utf8")) as {
  permissions: { allow: string[]; ask: string[]; deny: string[] };
};

let m: Montagem;
beforeEach(async () => {
  m = await montar();
  escrever(m.cofre, ".claude/settings.json", JSON.stringify(MODELO, null, 2));
});
afterEach(() => m.fechar());

describe("permissões (.claude/settings.json)", () => {
  it("os deny de segurança do modelo são os protegidos", () => {
    for (const r of DENY_DE_SEGURANCA) expect(MODELO.permissions.deny).toContain(r);
  });

  it("lê as três listas e grava uma regra nova", async () => {
    const { corpo } = await m.pedir("GET", "/api/config/permissoes");
    expect(corpo).toMatchObject({ legivel: true, allow: MODELO.permissions.allow });
    const r = await m.pedir("PUT", "/api/config/permissoes", { ask: ["mcp__claude_ai_Gmail__send_email"], allow: [...MODELO.permissions.allow, "Edit(/diario/**)"] });
    expect(r.status).toBe(200);
    const s = JSON.parse(readFileSync(join(m.cofre, ".claude/settings.json"), "utf8"));
    expect(s.permissions.ask).toEqual(["mcp__claude_ai_Gmail__send_email"]);
    expect(s.permissions.allow).toContain("Edit(/diario/**)");
    expect(s.permissions.deny).toEqual(MODELO.permissions.deny); // o resto do settings fica
    expect(s.$schema).toBeDefined();
  });

  it("recusa tirar um deny de segurança", async () => {
    const deny = MODELO.permissions.deny.filter((r) => r !== "Edit(/.git/**)");
    const r = await m.pedir("PUT", "/api/config/permissoes", { deny });
    expect(r.status).toBe(422);
    expect(r.corpo.erro.mensagem).toContain("Edit(/.git/**)");
    const r2 = await m.pedir("PUT", "/api/config/permissoes", { deny: MODELO.permissions.deny.filter((x) => x !== "Bash"), allow: [...MODELO.permissions.allow, "Bash"] });
    expect(r2.status).toBe(422);
    const s = JSON.parse(readFileSync(join(m.cofre, ".claude/settings.json"), "utf8"));
    expect(s.permissions.deny).toEqual(MODELO.permissions.deny); // nada mudou
  });

  it("recusa pôr em allow ferramenta que pede aprovação", async () => {
    for (const regra of [
      "mcp__lifeos__publicar_artefato",
      "mcp__lifeos__skill_gravar",
      "mcp__lifeos__regra_ensinar",
      "mcp__lifeos__*",
      "mcp__claude_ai_Banco__pay_bill",
      "mcp__claude_ai_Gmail__delete_email",
      "Edit(/.claude/skills/**)",
      "Bash(git log *)",
    ]) {
      expect(motivoParaNaoLiberar(regra), regra).not.toBeNull();
      const r = await m.pedir("PUT", "/api/config/permissoes", { allow: [...MODELO.permissions.allow, regra] });
      expect(r.status, regra).toBe(422);
    }
    expect(motivoParaNaoLiberar("Edit(/diario/**)")).toBeNull();
    expect(motivoParaNaoLiberar("mcp__claude_ai_Google_Calendar__list_events")).toBeNull();
  });

  it("um settings.json ilegível dá 409 e nada é gravado", async () => {
    writeFileSync(join(m.cofre, ".claude/settings.json"), "{ quebrado");
    expect((await m.pedir("GET", "/api/config/permissoes")).corpo).toMatchObject({ legivel: false });
    const r = await m.pedir("PUT", "/api/config/permissoes", { ask: ["Read"] });
    expect(r.status).toBe(409);
    expect(readFileSync(join(m.cofre, ".claude/settings.json"), "utf8")).toBe("{ quebrado");
  });
});

describe("as seções", () => {
  it("geral: o fuso vai para o config.json da ponte e vale na hora; a pasta é só leitura", async () => {
    const r = await m.pedir("PUT", "/api/config/geral", { fuso: "America/Manaus", nome: "Casa", semana: "domingo" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ fuso: "America/Manaus", nome: "Casa", semana: "domingo", pasta: m.cofre });
    expect(m.ctx.config.fuso).toBe("America/Manaus");
    expect(JSON.parse(readFileSync(join(m.config, "config.json"), "utf8")).fuso).toBe("America/Manaus");
    expect(JSON.parse(readFileSync(join(m.cofre, ".lifeos/config.json"), "utf8")).geral).toMatchObject({ nome: "Casa", semana: "domingo" });
    expect((await m.pedir("GET", "/api/estado")).corpo.fuso).toBe("America/Manaus");
    expect((await m.pedir("PUT", "/api/config/geral", { fuso: "Lua/Base" })).status).toBe(400);
    expect((await m.pedir("PUT", "/api/config/geral", { pasta: "/tmp/outro" })).status).toBe(400);
  });

  it("notificações: a tabela no cofre e o silêncio na chave que a casca lê", async () => {
    const r = await m.pedir("PUT", "/api/config/notificacoes", { tipos: { rotina: { lifeos: true } }, silencio: { inicio: "22:00", fim: "07:00" } });
    expect(r.status).toBe(200);
    expect(r.corpo.tipos.rotina).toEqual({ lifeos: true, celular: false });
    expect(r.corpo.silencio).toEqual({ inicio: "22:00", fim: "07:00" });
    expect((await m.pedir("GET", "/api/preferencias")).corpo["notificacoes.silencio"]).toEqual({ inicio: "22:00", fim: "07:00" });
    expect((await m.pedir("PUT", "/api/config/notificacoes", { silencio: { inicio: "25:00", fim: "07:00" } })).status).toBe(400);
  });

  it("o aviso do uso do plano e os modelos: validados e gravados; a seção dos tetos não existe mais", async () => {
    const r = await m.pedir("PUT", "/api/config/uso", { avisarEmPct: 70, porExecucaoPct: 2.5, aoBater: "pausar" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ avisarEmPct: 70, unidade: "pct_semana" });
    expect(r.corpo).not.toHaveProperty("porExecucaoPct");
    expect(r.corpo).not.toHaveProperty("aoBater");
    expect((await m.pedir("GET", "/api/estado")).corpo.uso.avisoPct).toBe(70);
    expect((await m.pedir("GET", "/api/uso")).corpo.avisoPct).toBe(70);
    expect((await m.pedir("PUT", "/api/config/uso", { avisarEmPct: 130 })).status).toBe(400);
    expect((await m.pedir("PUT", "/api/config/uso", { avisarEmPct: -1 })).status).toBe(400);
    expect((await m.pedir("GET", "/api/config/tetos")).status).toBe(404);
    expect((await m.pedir("PUT", "/api/config/tetos", { semanaPct: 50 })).status).toBe(404);
    expect(Object.keys((await m.pedir("GET", "/api/config")).corpo)).toEqual(["geral", "aparencia", "notificacoes", "permissoes", "modelos", "uso"]);
    const mo = await m.pedir("PUT", "/api/config/modelos", { padrao: "haiku", regras: [{ alvo: "/diario", modelo: "opus", esforco: "high" }] });
    expect(mo.corpo).toMatchObject({ padrao: "haiku", regras: [{ alvo: "/diario", modelo: "opus" }] });
    expect((await m.pedir("PUT", "/api/config/modelos", { regras: [{ alvo: "/x", modelo: "gpt" }] })).status).toBe(400);
    expect((await m.pedir("GET", "/api/config/qualquer")).status).toBe(404);
  });

  it("um .lifeos/config.json quebrado: a leitura vale os padrões e a escrita dá 409", async () => {
    escrever(m.cofre, ".lifeos/config.json", "{ nada");
    expect((await m.pedir("GET", "/api/config/uso")).corpo).toMatchObject({ avisarEmPct: 80 });
    expect((await m.pedir("PUT", "/api/config/uso", { avisarEmPct: 3 })).status).toBe(409);
  });
});

describe("servidor local e zona de perigo", () => {
  it("o estado da ponte, sem o token", async () => {
    await m.pedir("GET", "/api/config/geral");
    const { corpo } = await m.pedir("GET", "/api/servidor");
    expect(corpo).toMatchObject({ estado: "no ar", motor: "simulado", pasta: m.cofre, fila: { rodando: 0 } });
    expect(JSON.stringify(corpo)).not.toContain("t".repeat(64));
    expect(corpo.registros.some((r: { linha: string }) => r.linha.startsWith("GET /api/config/geral → 200"))).toBe(true);
  });

  it("trocar o motor grava no config.json da ponte", async () => {
    const r = await m.pedir("POST", "/api/servidor/motor", { motor: "simulado" });
    expect(r.corpo).toMatchObject({ motor: "simulado", vale: "agora" });
    expect(JSON.parse(readFileSync(join(m.config, "config.json"), "utf8")).motor).toBe("simulado");
    expect((await m.pedir("POST", "/api/servidor/motor", { motor: "outro" })).status).toBe(400);
  });

  it("a zona de perigo pede a palavra digitada; apagar os dados não toca nas notas", async () => {
    escrever(m.cofre, "ideias/fica.md", "# Fica\n");
    m.ctx.db.prepare("INSERT INTO notificacoes (txt, quando, lida) VALUES ('x', 1, 0)").run();
    const sem = await m.pedir("POST", "/api/servidor/perigo", { acao: "apagar-dados", confirmacao: "sim" });
    expect(sem.status).toBe(400);
    expect(sem.corpo.erro.mensagem).toContain("apagar");
    expect((m.ctx.db.prepare("SELECT COUNT(*) AS n FROM notificacoes").get() as { n: number }).n).toBe(1);
    const r = await m.pedir("POST", "/api/servidor/perigo", { acao: "apagar-dados", confirmacao: " Apagar " });
    expect(r.status).toBe(200);
    expect(r.corpo.apagadas.notificacoes).toBe(1);
    expect((m.ctx.db.prepare("SELECT COUNT(*) AS n FROM notificacoes").get() as { n: number }).n).toBe(0);
    expect(existsSync(join(m.cofre, "ideias/fica.md"))).toBe(true);
  });

  it("voltar a demonstração ao início usa o serviço `demonstracao`; sem ele, 501", async () => {
    m.ctx.servicos.delete("demonstracao"); // a frente demonstração registra o de verdade: aqui, a ponte sem ele
    const sem = await m.pedir("POST", "/api/servidor/perigo", { acao: "demonstracao", confirmacao: "recomeçar" });
    expect(sem.status).toBe(501);
    expect(sem.corpo.erro.mensagem).toContain("serviço de demonstração");
    let chamadas = 0;
    m.ctx.servicos.set("demonstracao", { semear: async () => ({}), reiniciar: async () => (chamadas++, { arquivos: 3 }) });
    expect((await m.pedir("POST", "/api/servidor/perigo", { acao: "demonstracao", confirmacao: "sim" })).status).toBe(400);
    expect(chamadas).toBe(0);
    const r = await m.pedir("POST", "/api/servidor/perigo", { acao: "demonstracao", confirmacao: "Recomeçar" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ acao: "demonstracao", resultado: { arquivos: 3 }, recarregar: true });
    expect(chamadas).toBe(1);
  });
});
