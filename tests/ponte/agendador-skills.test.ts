import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import type { ServicoGit } from "../../ponte/src/contrato/servicos.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { ferramentasDe, itensDaSecao, nomeDoConector, validarSkill } from "../../ponte/src/skills/skills.ts";
import { configDeTeste, dubleDeExecucoes, escrever, rotinaYaml } from "./_agendador-ajuda.ts";

const PORTA = 7804;
const TOKEN = "b".repeat(64);
const H = { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN };

const SKILL = `---
name: triagem-email
description: 'Tria a caixa de entrada. Use pela rotina das 08:30 nos dias úteis ou quando a pessoa perguntar "o que tem no e-mail?".'
allowed-tools:
  - Read
  - Grep
  - mcp__claude_ai_Gmail__search_threads
  - mcp__claude_ai_Gmail__create_draft
  - mcp__lifeos__entregar
---

# /triagem-email

Tria a caixa.

## Lê

- \`email/CLAUDE.md\` e \`email/tom-pessoal.md\`
- \`email/espelho/\` (o espelho da caixa)

## Escreve

- \`email/triagem-AAAA-MM-DD.md\`

## Passos

1. Leia.
   - \`nao/entra.md\`

## Regras

- Newsletters nunca viram "precisa de você".
- Enviar sempre pede aprovação.
`;

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

async function subir(preparar?: (ctx: Contexto) => void) {
  const config = configDeTeste(PORTA);
  escrever(config.pastaDoCofre, ".claude/skills/triagem-email/SKILL.md", SKILL);
  escrever(config.pastaDoCofre, ".claude/skills/_arquivo/velha/SKILL.md", "---\nname: velha\ndescription: x\n---\n");
  escrever(
    config.pastaDoCofre,
    ".lifeos/rotinas/triagem-email.yaml",
    rotinaYaml({ nome: "Triagem do e-mail", skill: "/triagem-email", frequencia: "dias_uteis", hora: "08:30", modelo: "haiku", teto: 0.1, ligada: true }),
  );
  const s = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  app = s.app;
  preparar?.(s.ctx);
  return s;
}

const pedir = (metodo: "GET" | "PUT" | "POST", url: string, payload?: unknown) =>
  app!.inject({ method: metodo, url, headers: H, ...(payload !== undefined ? { payload: payload as object } : {}) });

describe("leitura do SKILL.md", () => {
  it("allowed-tools em texto ou lista, com parênteses", () => {
    expect(ferramentasDe("Read, Grep Bash(git log *), mcp__x__y")).toEqual(["Read", "Grep", "Bash(git log *)", "mcp__x__y"]);
    expect(ferramentasDe(["Read", "Edit"])).toEqual(["Read", "Edit"]);
  });

  it("conector: nome da tela para os conectores do claude.ai; as do LifeOS não contam", () => {
    expect(nomeDoConector("mcp__claude_ai_Google_Calendar__list_events")).toBe("Google Agenda");
    expect(nomeDoConector("mcp__claude_ai_Gmail__create_draft")).toBe("Gmail");
    expect(nomeDoConector("mcp__lifeos__entregar")).toBeNull();
    expect(nomeDoConector("Read")).toBeNull();
  });

  it("itens de uma seção param na próxima seção do mesmo nível", () => {
    expect(itensDaSecao(SKILL, ["Lê"])).toEqual(["`email/CLAUDE.md` e `email/tom-pessoal.md`", "`email/espelho/` (o espelho da caixa)"]);
    expect(itensDaSecao(SKILL, ["Regras"])).toHaveLength(2);
  });

  it("recusa model e effort no frontmatter, com mensagem clara", () => {
    const comModelo = SKILL.replace("allowed-tools:", "model: opus\neffort: high\nallowed-tools:");
    expect(() => validarSkill(comModelo, "triagem-email")).toThrow(/Skill não tem modelo: tire `model` e `effort` do cabeçalho/);
  });
});

describe("rotas de skills", () => {
  it("GET /api/skills lê nome, descrição, Lê/Escreve, conectores e as rotinas que usam", async () => {
    await subir();
    const r = await pedir("GET", "/api/skills");
    expect(r.statusCode).toBe(200);
    const { skills } = r.json();
    expect(skills).toHaveLength(1); // _arquivo/ fica de fora
    expect(skills[0]).toMatchObject({
      nome: "/triagem-email",
      slug: "triagem-email",
      modelo: null,
      esforco: null,
      fluxo: "/triagem-email",
      le: ["email/CLAUDE.md", "email/tom-pessoal.md", "email/espelho/"],
      escreve: ["email/triagem-AAAA-MM-DD.md"],
      conectores: ["Gmail"],
      rotinas: ["triagem-email"],
      quando: 'Use pela rotina das 08:30 nos dias úteis ou quando a pessoa perguntar "o que tem no e-mail?".',
      regras: ['Newsletters nunca viram "precisa de você".', "Enviar sempre pede aprovação."],
      arquivo: ".claude/skills/triagem-email/SKILL.md",
      usos: 0,
    });
    expect(skills[0]).not.toHaveProperty("teto");
    expect(skills[0].perms).toContainEqual({ con: "Gmail", acao: "Create draft", regra: "livre" });
    expect(skills[0].semanas).toHaveLength(12);
  });

  it("GET /api/skills/:nome traz o arquivo, as execuções, as rotinas e os aprendizados (commits)", async () => {
    const ex = dubleDeExecucoes();
    const git: Pick<ServicoGit, "log"> = {
      log: async (caminho) =>
        caminho === ".claude/skills/triagem-email/SKILL.md"
          ? [{ hash: "e19a44b0000000", assunto: "Aprendeu a tratar a escola como precisa de você", autor: "LifeOS", quando: "2026-11-25T10:00:00-03:00", execucao: "1046", arquivos: [caminho] }]
          : [],
    };
    await subir((ctx) => {
      ctx.servicos.set("execucoes", ex.servico);
      ctx.servicos.set("git", git);
    });
    await pedir("POST", "/api/rotinas/triagem-email/rodar");
    const r = await pedir("GET", "/api/skills/%2Ftriagem-email");
    expect(r.statusCode).toBe(200);
    const s = r.json();
    expect(s.texto).toBe(SKILL);
    expect(s.fm.name).toBe("triagem-email");
    expect(s.execucoes).toHaveLength(1);
    expect(s.execucoes[0]).toMatchObject({ id: ex.abertas[0]!.execucao.id, origem: "rotina", rotina: "triagem-email" });
    expect(s.usos).toBe(1);
    expect(s.rotinasQueUsam).toEqual([expect.objectContaining({ id: "triagem-email", modelo: "Haiku", quando: "dias úteis às 08:30", ligada: true })]);
    expect(s.aprendizados).toEqual([expect.objectContaining({ hash: "e19a44b", data: "25 nov 2026", origem: "execução #1046" })]);
    expect((await pedir("GET", "/api/skills/nao-existe")).statusCode).toBe(404);
  });

  it("PUT grava o arquivo (tipo A); com model ou effort é recusado", async () => {
    const { ctx } = await subir();
    const arq = join(ctx.config.pastaDoCofre, ".claude/skills/triagem-email/SKILL.md");

    const comModelo = SKILL.replace("allowed-tools:", "model: opus\nallowed-tools:");
    let r = await pedir("PUT", "/api/skills/triagem-email", { texto: comModelo });
    expect(r.statusCode).toBe(400);
    expect(r.json().erro.mensagem).toBe(
      "Skill não tem modelo: tire `model` do cabeçalho. Quem escolhe o modelo é quem dispara: o seletor do chat, no pedido avulso, ou o campo da rotina.",
    );
    expect(readFileSync(arq, "utf8")).toBe(SKILL); // nada mudou

    r = await pedir("PUT", "/api/skills/triagem-email", { texto: SKILL.replace("effort", "x").replace("allowed-tools:", "effort: low\nallowed-tools:") });
    expect(r.statusCode).toBe(400);
    expect(r.json().erro.mensagem).toMatch(/`effort`/);

    const novo = SKILL.replace("## Escreve\n\n- `email/triagem-AAAA-MM-DD.md`", "## Escreve\n\n- `email/triagem-AAAA-MM-DD.md`\n- `tarefas/`");
    r = await pedir("PUT", "/api/skills/triagem-email", { texto: novo });
    expect(r.statusCode).toBe(200);
    expect(r.json().escreve).toEqual(["email/triagem-AAAA-MM-DD.md", "tarefas/"]);
    expect(readFileSync(arq, "utf8")).toBe(novo);

    r = await pedir("PUT", "/api/skills/triagem-email", { texto: novo.replace("name: triagem-email", "name: outra") });
    expect(r.statusCode).toBe(400);

    // skill nova pelo PUT, em { fm, corpo }
    r = await pedir("PUT", "/api/skills/treino", { fm: { name: "treino", description: "Monta o treino do dia." }, corpo: "# /treino\n\n## Lê\n\n- `treino/`\n" });
    expect(r.statusCode).toBe(200);
    expect(existsSync(join(ctx.config.pastaDoCofre, ".claude/skills/treino/SKILL.md"))).toBe(true);
    expect(r.json().le).toEqual(["treino/"]);
    expect((await pedir("PUT", "/api/skills/Nome Ruim", { texto: SKILL })).statusCode).toBe(400);
  });
});
