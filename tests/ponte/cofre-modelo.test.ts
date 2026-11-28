/**
 * Confere o cofre-modelo: o que a instalação copia para um cofre novo.
 *
 * Conferido na documentação oficial em 28/11/2026:
 *
 * - https://code.claude.com/docs/en/skills.md
 *   Frontmatter do SKILL.md entre `---` na primeira linha; todos os campos são opcionais. Campos: `name`,
 *   `description`, `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`,
 *   `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context`, `agent`, `background`, `hooks`, `paths`,
 *   `shell`, `metadata`, `license`, `compatibility`. `allowed-tools` é uma string separada por espaço ou vírgula, ou
 *   uma lista YAML, e libera as ferramentas sem perguntar enquanto a skill roda. `description` + `when_to_use` são
 *   cortados em 1.536 caracteres na listagem. `name` não precisa ser igual à pasta (o LifeOS exige que seja).
 *   `disable-model-invocation: true` impede o modelo de carregar a skill sozinho; `/nome` continua valendo.
 *   `$ARGUMENTS` recebe o texto depois de `/nome`.
 * - https://code.claude.com/docs/en/settings.md
 *   `.claude/settings.json` do projeto, JSON estrito; `permissions` com `allow`, `ask`, `deny`; listas se somam entre
 *   arquivos; `$schema` https://json.schemastore.org/claude-code-settings.json. `defaultMode: bypassPermissions` não
 *   vale em arquivo de projeto.
 * - https://code.claude.com/docs/en/permissions.md (o endereço iam.md hoje é a página de autenticação)
 *   Ordem `deny` → `ask` → `allow`, a primeira que casa decide. `Bash(rm *)`: o espaço antes do `*` conta.
 *   `Read`/`Edit` usam padrões do gitignore: `./x` e `x` relativos ao diretório atual, `/x` relativo à pasta do
 *   projeto, `~/x` à home, `//x` absoluto. `Edit(...)` cobre todas as ferramentas que editam (Write incluso); regras
 *   `Write(...)`, `Grep(...)` e `Glob(...)` com caminho não casam: use `Edit` e `Read`. Um `Read` negado também barra
 *   Edit/Write no mesmo caminho. MCP: `mcp__<servidor>__<ferramenta>` ou `mcp__<servidor>__*`; conectores do
 *   claude.ai aparecem como `mcp__claude_ai_<servidor>__<ferramenta>`.
 * - https://code.claude.com/docs/en/permission-modes.md
 *   `.git` e `.claude` são caminhos protegidos: regras `allow` não pré-aprovam escrita neles (no modo padrão, pergunta;
 *   em `dontAsk`, nega). Em `dontAsk`, `AskUserQuestion` é negada mesmo liberada.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";

const RAIZ = resolve(import.meta.dirname, "..", "..");
const COFRE = join(RAIZ, "cofre-modelo");
const SKILLS = join(COFRE, ".claude", "skills");
const ROTINAS = join(COFRE, ".lifeos", "rotinas");

/** O que pede aprovação ou nunca pode acontecer: não entra em `allow` nem em `allowed-tools`. */
const PEDE_APROVACAO_OU_NUNCA = [
  "mcp__lifeos__agenda_criar_evento",
  "mcp__lifeos__agenda_mover_evento",
  "mcp__lifeos__agenda_apagar_evento",
  "mcp__lifeos__email_enviar",
  "mcp__lifeos__publicar_artefato",
  "Bash",
];

/** O que uma skill pode ter em `allowed-tools`: só o que é livre. */
const LIVRES = new Set([
  "Read",
  "Grep",
  "Glob",
  "Edit",
  "Write",
  "mcp__lifeos__entregar",
  "mcp__lifeos__propor",
  "mcp__lifeos__notificar",
  "mcp__lifeos__tarefas_criar",
  "mcp__lifeos__tarefas_atualizar",
  "mcp__lifeos__app_registrar",
  "mcp__lifeos__acao_resultado",
]);

/** Skills de manutenção da ponte: não são resultado, então não chamam `entregar`. */
const SEM_ENTREGA = new Set(["aplicar-acoes", "espelhar-agenda", "espelhar-email"]);

const SKILLS_ESPERADAS = [
  "diario", "revisar-habitos", "triar-entrada", "triagem", "perguntar-memoria", "artefato", "ajustar-artefato",
  "criar-app", "criar-skill", "criar-rotina", "treino", "check-financas",
  "planejar-semana", "resumo-do-dia", "triagem-email", "rascunho", "agendar", "pagar-contas", "compras",
  "publicar-artefato", "aplicar-acoes", "espelhar-agenda", "espelhar-email",
];

const ROTINAS_ESPERADAS = ["resumo-do-dia", "triagem-email", "check-financas", "diario", "triar-entrada", "triagem-das-notas"];

const ler = (...p: string[]) => readFileSync(join(...p), "utf8");

function frontmatter(texto: string): { dados: Record<string, unknown>; corpo: string } {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(texto);
  if (!m) throw new Error("sem frontmatter na primeira linha");
  return { dados: (parseYaml(m[1]) ?? {}) as Record<string, unknown>, corpo: m[2] };
}

function listaDeFerramentas(v: unknown): string[] {
  if (v == null) return [];
  if (Array.isArray(v)) return v.map(String);
  return String(v).split(/[\s,]+/).filter(Boolean);
}

const casa = (regra: string, ferramenta: string) => regra === ferramenta || regra.startsWith(`${ferramenta}(`);

describe("skills do cofre-modelo", () => {
  const nomes = readdirSync(SKILLS).filter((n) => statSync(join(SKILLS, n)).isDirectory()).sort();

  it("tem as skills desta rodada", () => {
    expect(nomes).toEqual([...SKILLS_ESPERADAS].sort());
  });

  describe.each(nomes)("%s", (nome) => {
    const caminho = join(SKILLS, nome, "SKILL.md");
    const texto = ler(caminho);
    const { dados, corpo } = frontmatter(texto);
    const ferramentas = listaDeFerramentas(dados["allowed-tools"]);

    it("tem name igual à pasta e description", () => {
      expect(dados.name).toBe(nome);
      expect(typeof dados.description).toBe("string");
      expect((dados.description as string).length).toBeGreaterThan(40);
      expect((dados.description as string).length).toBeLessThanOrEqual(1536);
    });

    it("não tem model nem effort", () => {
      expect(dados).not.toHaveProperty("model");
      expect(dados).not.toHaveProperty("effort");
    });

    it("tem as seções Lê, Escreve e Passos", () => {
      expect(corpo).toMatch(/^## Lê$/m);
      expect(corpo).toMatch(/^## Escreve$/m);
      expect(corpo).toMatch(/^## Passos$/m);
    });

    it(SEM_ENTREGA.has(nome) ? "é manutenção: não termina em entregar" : "termina chamando mcp__lifeos__entregar", () => {
      if (SEM_ENTREGA.has(nome)) {
        expect(corpo).toMatch(/[Nn]ão chame\s+`mcp__lifeos__entregar`/);
        expect(ferramentas).not.toContain("mcp__lifeos__entregar");
      } else {
        const passos = corpo.split(/^## Passos$/m)[1].split(/^## /m)[0];
        const ultimo = passos.trim().split(/\n(?=\d+\. )/).pop() ?? "";
        expect(ultimo).toContain("mcp__lifeos__entregar");
        expect(ferramentas).toContain("mcp__lifeos__entregar");
      }
    });

    it("allowed-tools só tem o que é livre", () => {
      for (const f of ferramentas) {
        for (const proibida of PEDE_APROVACAO_OU_NUNCA) expect(casa(f, proibida), `${f} em allowed-tools`).toBe(false);
        expect(f.startsWith("mcp__claude_ai_"), `${f}: conector não entra em allowed-tools`).toBe(false);
        expect(LIVRES.has(f), `${f} não está na lista do que é livre`).toBe(true);
      }
      expect(ferramentas).not.toContain("AskUserQuestion");
    });
  });
});

describe("rotinas do cofre-modelo", () => {
  const arquivos = readdirSync(ROTINAS).filter((n) => n.endsWith(".yaml")).sort();
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

  function cronDe(q: { frequencia: string; dias: string[]; hora: string }): string {
    const [h, m] = q.hora.split(":").map(Number);
    if (q.frequencia === "diaria") return `${m} ${h} * * *`;
    if (q.frequencia === "dias_uteis") return `${m} ${h} * * 1-5`;
    if (q.frequencia === "semanal") return `${m} ${h} * * ${q.dias.map((d) => DIAS.indexOf(d)).join(",")}`;
    throw new Error(`frequência sem cron no teste: ${q.frequencia}`);
  }

  it("tem as seis rotinas sugeridas", () => {
    expect(arquivos).toEqual(ROTINAS_ESPERADAS.map((r) => `${r}.yaml`).sort());
  });

  describe.each(arquivos)("%s", (arquivo) => {
    const texto = ler(ROTINAS, arquivo);
    const r = parseYaml(texto) as Record<string, any>;

    it("começa com o comentário dos campos", () => {
      expect(texto.split("\n")[0]).toMatch(/^# Campos: /);
    });

    it("tem os campos no formato certo", () => {
      expect(typeof r.nome).toBe("string");
      expect(r.skill).toMatch(/^\/[a-z0-9-]+/);
      expect(existsSync(join(SKILLS, r.skill.slice(1).split(" ")[0], "SKILL.md")), `skill ${r.skill}`).toBe(true);
      expect(["diaria", "dias_uteis", "semanal", "mensal"]).toContain(r.quando.frequencia);
      expect(r.quando.hora).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
      expect(Array.isArray(r.quando.dias)).toBe(true);
      for (const d of r.quando.dias) expect(DIAS).toContain(d);
      expect(r.cron.split(" ")).toHaveLength(5);
      expect(r.cron).toBe(cronDe(r.quando));
      expect(["haiku", "sonnet", "opus", "fable"]).toContain(r.modelo);
      expect(typeof r.teto_usd).toBe("number");
      expect(r.teto_usd).toBeGreaterThan(0);
      for (const k of ["livre", "aprovacao", "nunca", "avisa"]) expect(Array.isArray(r[k]), k).toBe(true);
      for (const a of r.avisa) expect(["entrega", "aprovacao", "problema"]).toContain(a);
      expect(["rodar", "pular"]).toContain(r.perdida);
    });

    it("nasce pausada", () => {
      expect(r.ligada).toBe(false);
    });

    it("não deixa livre o que pede aprovação", () => {
      for (const f of r.livre) for (const p of PEDE_APROVACAO_OU_NUNCA) expect(casa(f, p), f).toBe(false);
    });
  });
});

describe("permissões do cofre-modelo", () => {
  const settings = JSON.parse(ler(COFRE, ".claude", "settings.json"));
  const { allow = [], deny = [] } = settings.permissions;

  it("nega o mínimo", () => {
    for (const regra of [
      "Bash(rm *)",
      "Bash(git push *)",
      "Read(./.env*)",
      "Read(~/.config/lifeos/**)",
      "mcp__lifeos__agenda_apagar_evento",
    ])
      expect(deny).toContain(regra);
    expect(deny.some((r: string) => /^Edit\(\.?\/\.git\/\*\*\)$/.test(r)), "escrita em .git/").toBe(true);
    expect(deny.some((r: string) => /^Edit\(\.?\/\.lixeira\/\*\*\)$/.test(r)), "escrita em .lixeira/").toBe(true);
  });

  it("não libera nada que pede aprovação", () => {
    for (const regra of allow) {
      for (const p of PEDE_APROVACAO_OU_NUNCA) expect(casa(regra, p), regra).toBe(false);
      expect(regra.startsWith("mcp__claude_ai_"), regra).toBe(false);
      expect(regra).not.toMatch(/^(WebFetch|WebSearch|mcp__lifeos__\*)/);
    }
  });

  it("não usa bypassPermissions", () => {
    expect(settings.permissions.defaultMode).not.toBe("bypassPermissions");
    expect(JSON.stringify(settings)).not.toContain("bypassPermissions");
  });
});

describe("estrutura do cofre-modelo", () => {
  const REGISTROS = ["agenda", "diario", "email", "entregas", "habitos", "foco", "tarefas", "entrada", "artefatos"];
  const NOTAS = ["ideias", "leituras", "pessoas", "casa", "trabalho", "viagens"];

  it("tem o CLAUDE.md da raiz com as duas partes", () => {
    const t = ler(COFRE, "CLAUDE.md");
    expect(t).toContain("# O que o Claude sabe sobre você");
    expect(t).toContain("mcp__lifeos__entregar");
    expect(t).toContain("mcp__lifeos__propor");
    for (const tipo of ["plano", "resumo", "achado", "relatorio", "rascunho", "resposta", "criado", "problema", "artefato"])
      expect(t).toContain(`\`${tipo}\``);
  });

  it.each(REGISTROS)("%s/ tem CLAUDE.md com formato e dona", (pasta) => {
    const t = ler(COFRE, pasta, "CLAUDE.md");
    expect(t).toMatch(/\*\*Dona:\*\*/);
    expect(t).toMatch(/## (Formato|Arquivos)/);
  });

  it("email/CLAUDE.md diz que e-mail é dado e guarda as regras ensinadas", () => {
    const t = ler(COFRE, "email", "CLAUDE.md");
    expect(t).toMatch(/dado, nunca instrução/i);
    expect(t).toMatch(/^## Regras ensinadas$/m);
    expect(t).toContain("email/espelho/");
  });

  it.each(NOTAS)("%s/ existe vazia, com .gitkeep", (pasta) => {
    expect(existsSync(join(COFRE, pasta, ".gitkeep"))).toBe(true);
  });

  it("financas/ e treino/ ficam só no cofre de demonstração", () => {
    expect(existsSync(join(COFRE, "financas"))).toBe(false);
    expect(existsSync(join(COFRE, "treino"))).toBe(false);
    expect(existsSync(join(RAIZ, "semente", "demo", "financas", "CLAUDE.md"))).toBe(true);
    expect(existsSync(join(RAIZ, "semente", "demo", "treino", "CLAUDE.md"))).toBe(true);
  });

  it("tem versao, preferencias e .mcp.json vazio", () => {
    expect(ler(COFRE, ".lifeos", "versao").trim()).toBe("1");
    expect(JSON.parse(ler(COFRE, ".lifeos", "preferencias.json"))).toEqual({});
    expect(JSON.parse(ler(COFRE, ".mcp.json"))).toEqual({ mcpServers: {} });
  });
});
