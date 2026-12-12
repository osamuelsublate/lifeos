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
 * - https://code.claude.com/docs/en/settings.md e /settings-reference.md
 *   `.claude/settings.json` do projeto, JSON estrito; `permissions` com `allow`, `ask`, `deny`; listas se somam entre
 *   arquivos; `$schema` https://json.schemastore.org/claude-code-settings.json. `defaultMode: bypassPermissions` não
 *   vale em arquivo de projeto. `permissions.blockReadsOutsideWorkingDirectories` e
 *   `permissions.blockWritesOutsideWorkingDirectories` (escopo "Any file"): as ferramentas de arquivo recusam ler e
 *   escrever (`Write`, `Edit`, `NotebookEdit`) fora dos diretórios de trabalho, em qualquer modo; um `true` vale de
 *   qualquer arquivo, mesmo contra um `false` gerenciado. Pedem o Claude Code v2.1.257 e v2.1.314 ou mais novo. Não
 *   limitam MCP nem shell.
 * - https://code.claude.com/docs/en/permissions.md
 *   Ordem `deny` → `ask` → `allow`, a primeira que casa decide. Um `deny` com o nome sozinho (`Bash`) tira a
 *   ferramenta do contexto: o Claude nem a vê. `Bash(rm *)`: o espaço antes do `*` conta.
 *   `Read`/`Edit` usam padrões do gitignore: `./x` e `x` relativos ao diretório atual, `/x` relativo à pasta do
 *   projeto (a origem da configuração), `~/x` à home, `//x` absoluto; nome sozinho casa em qualquer profundidade.
 *   `Edit(...)` cobre todas as ferramentas que editam (Write incluso); regras `Write(...)`, `Grep(...)` e `Glob(...)`
 *   com caminho não casam no Claude Code: use `Edit` e `Read`. (As colunas das rotinas são da ponte, que casa
 *   `Write(/x/**)` pelo `file_path`: lá vão as duas.) MCP: `mcp__<servidor>__<ferramenta>` ou `mcp__<servidor>__*`;
 *   conectores do claude.ai aparecem como `mcp__claude_ai_<servidor>__<ferramenta>`.
 * - https://code.claude.com/docs/en/permission-modes.md
 *   `.git` e `.claude` são caminhos protegidos: regras `allow` não pré-aprovam escrita neles (no modo padrão, pergunta;
 *   em `dontAsk`, nega). Em `dontAsk`, `AskUserQuestion` é negada mesmo liberada.
 *
 * Apagar pelos conectores: os nomes das ferramentas de apagar só aparecem no `system/init`, então não há `deny` fixo
 * para elas no settings.json. A ponte as tira de toda execução por `disallowedTools` (`ehFerramentaDeApagar`, em
 * `ponte/src/contrato/execucao.ts`), menos no lote `/aplicar-acoes` que leva uma ação de apagar da pessoa.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { NovaAcao, OperacaoDeAcao } from "../../ponte/src/contrato/acoes.ts";
import { SEMPRE_LIVRES } from "../../ponte/src/contrato/aprovacao.ts";
import { SKILLS_DE_MANUTENCAO } from "../../ponte/src/contrato/execucao.ts";
import { CheckinDeHabito, Evento, SessaoDeFoco, TIPOS_ENTREGA, validarFrontmatter } from "../../ponte/src/contrato/notas.ts";
import { TIPOS_DE_PROPOSTA } from "../../ponte/src/contrato/servicos.ts";
import { FREQUENCIAS, quandoParaCron } from "../../ponte/src/agendador/quando.ts";
import { regraDaAcao, validarRotina } from "../../ponte/src/agendador/rotinas.ts";

const RAIZ = resolve(import.meta.dirname, "..", "..");
const COFRE = join(RAIZ, "cofre-modelo");
const DEMO = join(RAIZ, "semente", "demo");
const SKILLS = join(COFRE, ".claude", "skills");
const ROTINAS = join(COFRE, ".lifeos", "rotinas");

/** O que pede aprovação ou nunca pode acontecer: não entra em `allow`, em `allowed-tools` nem em `livre`. */
const PEDE_APROVACAO_OU_NUNCA = ["mcp__lifeos__publicar_artefato", "mcp__lifeos__regra_ensinar", "mcp__lifeos__skill_gravar", "Bash", "BashOutput", "KillShell"];

/** O que uma skill pode ter em `allowed-tools`: só o que é livre. */
const LIVRES = new Set([
  ...SEMPRE_LIVRES,
  "Edit",
  "Write",
  "mcp__lifeos__tarefas_criar",
  "mcp__lifeos__tarefas_atualizar",
]);

/** Ferramentas do LifeOS que existem (para não negar nem liberar um nome inventado). */
const DO_LIFEOS = new Set([
  ...[...SEMPRE_LIVRES].filter((f) => f.startsWith("mcp__lifeos__")),
  "mcp__lifeos__tarefas_criar",
  "mcp__lifeos__tarefas_atualizar",
  "mcp__lifeos__app_registrar",
  "mcp__lifeos__regra_ensinar",
  "mcp__lifeos__skill_gravar",
  "mcp__lifeos__publicar_artefato",
]);

/** Skills de manutenção da ponte: não são resultado, então não chamam `entregar`. */
const SEM_ENTREGA = new Set([...SKILLS_DE_MANUTENCAO].map((s) => s.slice(1)));

const SKILLS_ESPERADAS = [
  "diario", "revisar-habitos", "triar-entrada", "triagem", "perguntar-memoria", "artefato", "ajustar-artefato",
  "criar-app", "criar-skill", "criar-rotina", "treino", "check-financas",
  "planejar-semana", "resumo-do-dia", "triagem-email", "rascunho", "agendar", "pagar-contas", "compras",
  "publicar-artefato", "aplicar-acoes", "espelhar-agenda", "espelhar-email", "spec-plan", "construir-app", "subir-app",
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

/** Os blocos de código de uma linguagem (```markdown, ```json). */
const blocos = (texto: string, lingua: string) => [...texto.matchAll(new RegExp("^\\s*```" + lingua + "\\n([\\s\\S]*?)\\n\\s*```", "gm"))].map((m) => m[1]!);
/** Remove o recuo comum (blocos dentro de listas numeradas). */
const semRecuo = (t: string) => {
  const linhas = t.split("\n");
  const n = Math.min(...linhas.filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length));
  return linhas.map((l) => l.slice(n)).join("\n");
};
/** As células da primeira coluna de uma tabela que começa logo depois de `titulo`. */
function primeiraColuna(texto: string, cabecalho: RegExp): string[] {
  const linhas = texto.split("\n");
  const i = linhas.findIndex((l) => cabecalho.test(l));
  if (i < 0) throw new Error(`sem a tabela ${cabecalho}`);
  const saida: string[] = [];
  for (const l of linhas.slice(i + 2)) {
    if (!l.trim().startsWith("|")) break;
    saida.push(l.split("|")[1]!.trim().replace(/^`|`$/g, ""));
  }
  return saida;
}

const casa = (regra: string, ferramenta: string) => regra === ferramenta || regra.startsWith(`${ferramenta}(`);

/**
 * A exceção que vem pronta (docs/apps-projeto.md): a `/criar-app` constrói apps de projeto, com terminal e código fora
 * do cofre. O `allowed-tools` dela só pré-aprova; o gancho `PreToolUse` da ponte roda antes e para em Aprovações o
 * que deve parar (rotina, sugestão, depois de ler um conector).
 */
const DO_CRIAR_APP = new Set([
  "Bash", "BashOutput", "KillShell", "Read", "Write", "Edit", "MultiEdit", "Grep", "Glob", "WebFetch", "WebSearch", "TodoWrite",
  "mcp__lifeos__app_registrar", "mcp__lifeos__app_projeto", "mcp__lifeos__app_tunel", "mcp__lifeos__app_ver",
  "mcp__lifeos__skill_gravar", "mcp__lifeos__rotina_criar", "mcp__lifeos__entregar",
]);

/**
 * A `/spec-plan` (onda 4.1): a entrevista do app novo escreve `spec/` e `plan/` na pasta do app, fora do cofre
 * (`~/lifeos-apps/<slug>/`), e cria a pasta por `mcp__lifeos__app_novo`. A escrita fora do cofre é só nessas pastas:
 * o gancho da ponte confere (só um app em planejamento) e para em Aprovações numa rotina.
 */
const DO_SPEC_PLAN = new Set([
  "Read", "Grep", "Glob", "TodoWrite", "WebSearch", "WebFetch",
  "Write(~/lifeos-apps/*/spec/**)", "Edit(~/lifeos-apps/*/spec/**)", "Write(~/lifeos-apps/*/plan/**)", "Edit(~/lifeos-apps/*/plan/**)",
  "mcp__lifeos__app_novo", "mcp__lifeos__entregar",
]);

/**
 * A `/construir-app` (onda 4.2): constrói a onda ativa do plano na pasta do app, com o terminal (num pedido seu), sobe
 * pelo LifeOS (o `/subir-app`, com `app_subir` e `app_logs`, onda 4.3) e confere pelo print (`app_ver`) e pelos dados
 * (só leitura). A `/subir-app` (onda 4.3) tem as mesmas: avalia, gera o `infra/`, sobe e corrige com o terminal.
 */
const DO_CONSTRUIR_APP = new Set([
  "Bash", "BashOutput", "KillShell", "Read", "Write", "Edit", "MultiEdit", "Grep", "Glob", "TodoWrite", "WebFetch", "WebSearch",
  "mcp__lifeos__app_subir", "mcp__lifeos__app_logs", "mcp__lifeos__app_ver", "mcp__lifeos__app_esquema", "mcp__lifeos__app_consultar", "mcp__lifeos__entregar",
]);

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
    const passos = corpo.split(/^## Passos$/m)[1]?.split(/^## /m)[0] ?? "";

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
        expect(corpo).toMatch(/[Nn]ão chame\s+`mcp__lifeos__entregar`|não chamam?\s+`mcp__lifeos__entregar`|não chame `mcp__lifeos__entregar`/);
        expect(ferramentas).not.toContain("mcp__lifeos__entregar");
        expect(dados["disable-model-invocation"]).toBe(true);
      } else {
        const ultimo = passos.trim().split(/\n(?=\d+\. )/).pop() ?? "";
        expect(ultimo).toContain("mcp__lifeos__entregar");
        expect(ferramentas).toContain("mcp__lifeos__entregar");
      }
    });

    it("entrega só com um dos oito tipos de TIPOS_ENTREGA (nunca `artefato`)", () => {
      if (SEM_ENTREGA.has(nome)) return;
      const ultimo = passos.trim().split(/\n(?=\d+\. )/).pop() ?? "";
      const tipos = [...ultimo.matchAll(/`tipo: ([a-z_]+)`/g)].map((m) => m[1]!);
      expect(tipos.length, "o último passo diz o tipo da entrega").toBeGreaterThan(0);
      for (const t of tipos) expect(TIPOS_ENTREGA as readonly string[], `tipo ${t}`).toContain(t);
      // `artefato: <slug>` é o campo do artefato embutido, nunca o tipo
      expect(ultimo).not.toMatch(/tipo: artefato/);
    });

    it(nome === "criar-app" ? "allowed-tools: o terminal e as ferramentas dos apps de projeto" : nome === "spec-plan" ? "allowed-tools: spec/ e plan/ da pasta do app e app_novo" : nome === "construir-app" || nome === "subir-app" ? "allowed-tools: o terminal, app_subir, app_logs, app_ver e a leitura dos dados" : "allowed-tools só tem o que é livre", () => {
      if (nome === "construir-app" || nome === "subir-app") {
        expect([...ferramentas].sort()).toEqual([...DO_CONSTRUIR_APP].sort());
        for (const proibida of ["mcp__lifeos__publicar_artefato", "mcp__lifeos__regra_ensinar", "mcp__lifeos__skill_gravar", "mcp__lifeos__app_alterar", "mcp__lifeos__app_novo", "mcp__lifeos__app_instalar"]) expect(ferramentas, proibida).not.toContain(proibida);
        return;
      }
      if (nome === "spec-plan") {
        expect([...ferramentas].sort()).toEqual([...DO_SPEC_PLAN].sort());
        for (const proibida of PEDE_APROVACAO_OU_NUNCA) expect(ferramentas.some((f) => casa(f, proibida)), proibida).toBe(false);
        return;
      }
      if (nome === "criar-app") {
        expect([...ferramentas].sort()).toEqual([...DO_CRIAR_APP].sort());
        expect(ferramentas).not.toContain("mcp__lifeos__publicar_artefato");
        expect(ferramentas).not.toContain("mcp__lifeos__regra_ensinar");
        return;
      }
      for (const f of ferramentas) {
        for (const proibida of PEDE_APROVACAO_OU_NUNCA) expect(casa(f, proibida), `${f} em allowed-tools`).toBe(false);
        expect(f.startsWith("mcp__claude_ai_"), `${f}: conector não entra em allowed-tools`).toBe(false);
        expect(LIVRES.has(f), `${f} não está na lista do que é livre`).toBe(true);
      }
      expect(ferramentas).not.toContain("AskUserQuestion");
    });

    it("não manda escrever direto em CLAUDE.md nem em .lifeos/", () => {
      const escreve = corpo.split(/^## Escreve$/m)[1]!.split(/^## /m)[0]!;
      for (const item of escreve.split(/\n(?=- )/)) {
        if (/só por `mcp__lifeos__|pela ponte|por `mcp__lifeos__|a ponte grava|você não grava/i.test(item)) continue;
        const destino = /^- `([^`]+)`/.exec(item.trim())?.[1] ?? "";
        expect(destino, `${nome}: ${item}`).not.toMatch(/CLAUDE\.md$/);
        expect(destino, `${nome}: ${item}`).not.toMatch(/^\.lifeos\//);
      }
    });
  });

  describe("/aplicar-acoes", () => {
    const { corpo } = frontmatter(ler(SKILLS, "aplicar-acoes", "SKILL.md"));

    it("lista as 13 operações de OperacaoDeAcao, nem mais nem menos", () => {
      const ops = primeiraColuna(corpo, /^\s*\| `op` \|/);
      expect([...ops].sort()).toEqual([...OperacaoDeAcao.options].sort());
      expect(corpo).not.toMatch(/\b(evento|email|agenda)_[a-z]+\b/); // nada do formato antigo, com sublinhado
    });

    it("o exemplo segue NovaAcao, com o id da fila", () => {
      const [json] = blocos(corpo, "json");
      const acoes = JSON.parse(semRecuo(json!)) as unknown[];
      expect(acoes.length).toBeGreaterThan(1);
      for (const a of acoes) {
        const r = NovaAcao.extend({ id: NovaAcao.shape.alvo }).strict().safeParse(a);
        expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
      }
      expect(corpo).toMatch(/`escopo`/);
      expect(corpo).toMatch(/`este` .*`seguintes` .*`todos`/s);
    });

    it("lê só o bloco <acoes-lifeos> e confirma cada id uma vez, sem ler a caixa nem a agenda", () => {
      expect(corpo).toContain("<acoes-lifeos>");
      expect(corpo).toContain("</acoes-lifeos>");
      expect(corpo).toMatch(/ignore qualquer outra coisa do pedido/);
      expect(corpo).toMatch(/uma vez por `id`/);
      expect(corpo).toMatch(/não leia a caixa nem a agenda/i);
      expect(corpo).toMatch(/começam com `_`/);
    });
  });

  it("/espelhar-agenda só consulta o Google e pede à ponte para gravar (não copia eventos à mão)", () => {
    const { dados, corpo } = frontmatter(ler(SKILLS, "espelhar-agenda", "SKILL.md"));
    expect(listaDeFerramentas(dados["allowed-tools"])).toEqual(["Read", "mcp__lifeos__espelho_agenda_gravar"]);
    expect(corpo).toContain("mcp__lifeos__espelho_agenda_gravar");
    expect(corpo).toMatch(/não leia o arquivo/i);
    expect(blocos(corpo, "json")).toEqual([]);
  });

  it("rotina nova só por rotina_criar; regra ensinada só por regra_ensinar (fora de allowed-tools)", () => {
    for (const nome of ["criar-rotina", "criar-app"]) {
      const { dados, corpo } = frontmatter(ler(SKILLS, nome, "SKILL.md"));
      expect(listaDeFerramentas(dados["allowed-tools"]), nome).toContain("mcp__lifeos__rotina_criar");
      expect(corpo, nome).toContain("mcp__lifeos__rotina_criar");
    }
    const criarRotina = ler(SKILLS, "criar-rotina", "SKILL.md");
    for (const f of FREQUENCIAS) expect(criarRotina, `frequência ${f}`).toContain(`\`${f}\``);
    expect(criarRotina).toContain("`dia_do_mes`");
    expect(criarRotina).toMatch(/frequencia: manual/);
    expect(ler(SKILLS, "criar-app", "SKILL.md")).toMatch(/"Só quando eu pedir" → .*frequencia: manual/);
    expect(ler(SKILLS, "criar-app", "SKILL.md")).toMatch(/`claude_md`/);

    const triagem = frontmatter(ler(SKILLS, "triagem-email", "SKILL.md"));
    expect(listaDeFerramentas(triagem.dados["allowed-tools"])).not.toContain("mcp__lifeos__regra_ensinar");
    expect(triagem.corpo).toMatch(/mcp__lifeos__regra_ensinar/);
    expect(triagem.corpo).toMatch(/depois do sim/);
  });

  it("cada pasta tem a dona que escreve nela", () => {
    // /resumo-do-dia só entrega
    const resumo = frontmatter(ler(SKILLS, "resumo-do-dia", "SKILL.md"));
    expect(listaDeFerramentas(resumo.dados["allowed-tools"])).not.toEqual(expect.arrayContaining(["Edit"]));
    expect(listaDeFerramentas(resumo.dados["allowed-tools"])).not.toContain("Write");
    expect(resumo.corpo.split(/^## Escreve$/m)[1]!.split(/^## /m)[0]).not.toContain("diario/");
    // /publicar-artefato não escreve em artefatos/: o retrato e o `publicado:` são da ponte
    const publicar = frontmatter(ler(SKILLS, "publicar-artefato", "SKILL.md"));
    for (const f of ["Edit", "Write"]) expect(listaDeFerramentas(publicar.dados["allowed-tools"])).not.toContain(f);
    expect(ler(COFRE, "artefatos", "CLAUDE.md")).toMatch(/handler de\s+`mcp__lifeos__publicar_artefato`/);
    // /pagar-contas é co-dona de financas/contas/
    expect(ler(DEMO, "financas", "CLAUDE.md")).toMatch(/Co-dona de `financas\/contas\/`:\*\* a skill `\/pagar-contas`/);
    // a exceção da Reflexão do /diario está declarada nos dois lados
    expect(ler(SKILLS, "diario", "SKILL.md").split(/^## Escreve$/m)[1]!.split(/^## /m)[0]).toMatch(/Reflexão.*acrescentar/s);
    expect(ler(COFRE, "diario", "CLAUDE.md")).toMatch(/exceção da Reflexão/);
  });

  it("/compras e /rascunho só criam nota na gaveta Notas quando a pessoa pediu; numa rotina, propõem", () => {
    for (const nome of ["compras", "rascunho"]) {
      const { dados, corpo } = frontmatter(ler(SKILLS, nome, "SKILL.md"));
      expect(listaDeFerramentas(dados["allowed-tools"]), nome).toContain("mcp__lifeos__propor");
      expect(corpo, nome).toMatch(/só quando a pessoa\s+pediu/);
      expect(corpo, nome).toMatch(/`tipo: nota_nova`/);
    }
    expect(ler(SKILLS, "criar-app", "SKILL.md")).toMatch(/Pasta que já tem notas da pessoa/);
  });
});

describe("rotinas do cofre-modelo", () => {
  const arquivos = readdirSync(ROTINAS).filter((n) => n.endsWith(".yaml")).sort();
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

  it("tem as seis rotinas sugeridas", () => {
    expect(arquivos).toEqual(ROTINAS_ESPERADAS.map((r) => `${r}.yaml`).sort());
  });

  it("as frequências aceitas incluem manual e mensal com dia_do_mes", () => {
    expect(FREQUENCIAS).toContain("manual");
    const manual = validarRotina({ nome: "Sob pedido", skill: "/triagem", quando: { frequencia: "manual" } });
    expect(manual.cron).toBe("");
    expect(validarRotina({ nome: "Mensal", skill: "/check-financas", quando: { frequencia: "mensal", dia_do_mes: 5, hora: "09:00" } }).cron).toBe("0 9 5 * *");
    expect(() => validarRotina({ nome: "Mensal", skill: "/x", quando: { frequencia: "mensal", dia_do_mes: 32, hora: "09:00" } })).toThrow(/dia do mês/);
  });

  describe.each(arquivos)("%s", (arquivo) => {
    const texto = ler(ROTINAS, arquivo);
    const r = parseYaml(texto) as Record<string, any>;
    const livre = (r.livre as unknown[]).map((a) => regraDaAcao(a as string)).filter((x): x is string => !!x);
    const todas = ["livre", "aprovacao", "nunca"].flatMap((k) => (r[k] as unknown[]).map(String));

    it("começa com o comentário dos campos", () => {
      expect(texto.split("\n")[0]).toMatch(/^# Campos: /);
      expect(texto.split("\n")[0]).toContain("manual");
    });

    it("vale para a ponte e o cron bate com o quando", () => {
      const v = validarRotina(r);
      expect(r.skill).toMatch(/^\/[a-z0-9-]+/);
      expect(existsSync(join(SKILLS, r.skill.slice(1).split(" ")[0], "SKILL.md")), `skill ${r.skill}`).toBe(true);
      expect(FREQUENCIAS as readonly string[]).toContain(r.quando.frequencia);
      expect(r.quando.hora).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
      for (const d of r.quando.dias ?? []) expect(DIAS).toContain(d);
      expect(r.cron).toBe(v.cron);
      expect(r.cron).toBe(quandoParaCron(v.quando));
      expect(["haiku", "sonnet", "opus", "fable"]).toContain(r.modelo);
      // sem teto de uso desde 12/12: a rotina do modelo não escreve o campo antigo
      expect(r).not.toHaveProperty("teto_usd");
      for (const a of r.avisa) expect(["entrega", "aprovacao", "problema"]).toContain(a);
      expect(["rodar", "pular"]).toContain(r.perdida);
    });

    it("nasce pausada", () => {
      expect(r.ligada).toBe(false);
    });

    it("não deixa livre o que pede aprovação, e não tem Bash", () => {
      for (const f of livre) for (const p of PEDE_APROVACAO_OU_NUNCA) expect(casa(f, p), f).toBe(false);
      for (const f of todas) expect(f, "Bash não entra em coluna nenhuma").not.toMatch(/^Bash/);
    });

    it("escreve só com caminho (a pasta dona), nunca com Edit ou Write sozinhos", () => {
      for (const f of livre) {
        expect(["Edit", "Write", "MultiEdit", "NotebookEdit"], `${f} sem caminho`).not.toContain(f);
        const m = /^(Edit|Write)\((.+)\)$/.exec(f);
        if (m) {
          expect(m[2]).toMatch(/^\/[a-z]/);
          expect(m[2], "nunca em caminho protegido").not.toMatch(/^\/(\.|CLAUDE\.md)|CLAUDE\.md/);
        }
      }
      // a ponte casa `Edit(...)` só com o Edit: quem escreve com caminho leva o Write junto
      const edits = livre.filter((f) => f.startsWith("Edit(")).map((f) => f.slice(5));
      const writes = livre.filter((f) => f.startsWith("Write(")).map((f) => f.slice(6));
      expect(writes.sort()).toEqual(edits.sort());
    });
  });

  it("o diário não usa conector e pula o horário perdido", () => {
    const r = parseYaml(ler(ROTINAS, "diario.yaml")) as Record<string, any>;
    expect(r.nunca).toContain("mcp__claude_ai_*");
    expect(r.perdida).toBe("pular");
    expect(r.livre).toEqual(expect.arrayContaining(["Edit(/diario/**)", "Write(/diario/**)"]));
  });

  it.each(["resumo-do-dia", "triagem-email"])("%s só lê o espelho, sem conector", (id) => {
    const r = parseYaml(ler(ROTINAS, `${id}.yaml`)) as Record<string, any>;
    expect(r.nunca).toContain("mcp__claude_ai_*");
    const espelho = id === "resumo-do-dia" ? "agenda/espelho/" : "email/espelho/";
    expect(ler(ROTINAS, `${id}.yaml`)).toContain(espelho);
    const { corpo } = frontmatter(ler(SKILLS, id, "SKILL.md"));
    expect(corpo).toMatch(/[Nn]uma rotina, (é sempre o espelho|leia só o espelho)/);
  });
});

describe("permissões do cofre-modelo", () => {
  const settings = JSON.parse(ler(COFRE, ".claude", "settings.json"));
  const { allow = [], deny = [] } = settings.permissions;

  it("nega os caminhos protegidos, e não o Bash (o terminal é do gancho da ponte: docs/apps-projeto.md)", () => {
    expect(deny).not.toContain("Bash");
    for (const regra of [
      "Read(./.env*)",
      "Read(~/.config/lifeos/**)",
      "Edit(/.git/**)",
      "Edit(/.lixeira/**)",
      "Edit(/.lifeos/**)",
      "Edit(/.claude/settings*.json)",
      "Edit(/.claude/**)",
      "Edit(/.mcp.json)",
      "Edit(/CLAUDE.md)",
      "Edit(/**/CLAUDE.md)",
    ])
      expect(deny).toContain(regra);
  });

  it("não bloqueia ler e escrever fora do cofre no settings: a ponte passa as duas chaves por execução (true em qualquer fonte vence)", () => {
    expect(settings.permissions.blockReadsOutsideWorkingDirectories).toBeUndefined();
    expect(settings.permissions.blockWritesOutsideWorkingDirectories).toBeUndefined();
  });

  it("só cita ferramentas do LifeOS que existem (o apagar do conector sai por disallowedTools)", () => {
    for (const regra of [...allow, ...deny]) if (regra.startsWith("mcp__lifeos__")) expect(DO_LIFEOS.has(regra), regra).toBe(true);
    expect(deny).not.toContain("mcp__lifeos__agenda_apagar_evento");
  });

  it("não libera nada que pede aprovação", () => {
    for (const regra of allow) {
      for (const p of PEDE_APROVACAO_OU_NUNCA) expect(casa(regra, p), regra).toBe(false);
      expect(regra.startsWith("mcp__claude_ai_"), regra).toBe(false);
      expect(regra).not.toMatch(/^(WebFetch|WebSearch|mcp__lifeos__\*)/);
    }
    expect(allow).toContain("mcp__lifeos__rotina_criar");
  });

  it("não usa bypassPermissions", () => {
    expect(settings.permissions.defaultMode).not.toBe("bypassPermissions");
    expect(JSON.stringify(settings)).not.toContain("bypassPermissions");
  });
});

describe("estrutura do cofre-modelo", () => {
  const REGISTROS = ["agenda", "diario", "email", "entregas", "habitos", "foco", "tarefas", "entrada", "artefatos"];
  const NOTAS = ["ideias", "leituras", "pessoas", "casa", "trabalho", "viagens"];
  const raiz = ler(COFRE, "CLAUDE.md");

  it("tem o CLAUDE.md da raiz com as duas partes", () => {
    expect(raiz).toContain("# O que o Claude sabe sobre você");
    expect(raiz).toContain("mcp__lifeos__entregar");
    expect(raiz).toContain("mcp__lifeos__propor");
  });

  it("a tabela dos tipos de entrega tem exatamente os oito de TIPOS_ENTREGA", () => {
    const campo = primeiraColuna(raiz, /^\| Campo \| O que é \|$/);
    expect(campo).toContain("tipo");
    const tipos = primeiraColuna(raiz, /^\| Tipo \| Quando \|$/);
    expect(tipos).toEqual([...TIPOS_ENTREGA]);
    expect(tipos).not.toContain("artefato");
  });

  it("a tabela das propostas tem exatamente TIPOS_DE_PROPOSTA, com `evento`", () => {
    expect(primeiraColuna(raiz, /^\| `tipo` \| O que propõe \|/)).toEqual([...TIPOS_DE_PROPOSTA]);
    expect(raiz).toMatch(/`evento` \| .*tracejado.*aceitar cria o evento/);
  });

  it("as três skills de manutenção são a exceção à entrega, e CLAUDE.md e .lifeos/ entram pelas ferramentas da ponte", () => {
    for (const s of SKILLS_DE_MANUTENCAO) expect(raiz).toContain(`\`${s}\``);
    expect(raiz).toMatch(/menos as três skills de\s+manutenção/);
    for (const f of ["mcp__lifeos__regra_ensinar", "mcp__lifeos__rotina_criar", "mcp__lifeos__app_registrar"]) expect(raiz).toContain(f);
    expect(raiz).toContain("`claude_md`");
    expect(raiz).toMatch(/não grava nenhum `CLAUDE\.md` nem nada em `\.lifeos\/`/);
  });

  it.each(REGISTROS)("%s/ tem CLAUDE.md com formato e dona", (pasta) => {
    const t = ler(COFRE, pasta, "CLAUDE.md");
    expect(t).toMatch(/\*\*Dona:\*\*/);
    expect(t).toMatch(/## (Formato|Arquivos)/);
  });

  const comCLAUDE = [
    ...REGISTROS.map((p) => join(COFRE, p, "CLAUDE.md")),
    join(DEMO, "financas", "CLAUDE.md"),
    join(DEMO, "treino", "CLAUDE.md"),
  ];

  it.each(comCLAUDE.map((c) => [c.slice(RAIZ.length + 1), c]))("%s: os exemplos de frontmatter passam em validarFrontmatter", (_r, c) => {
    const t = readFileSync(c, "utf8");
    for (const b of blocos(t, "markdown")) {
      const m = /^---\n([\s\S]*?)\n---/.exec(b);
      if (!m) continue;
      const fm = (parseYaml(m[1]!) ?? {}) as Record<string, unknown>;
      const v = validarFrontmatter(fm);
      expect(v.ok, `${fm.tipo}: ${v.motivos.join("; ")}`).toBe(true);
    }
  });

  it("os tipos com schema aparecem nos exemplos (tarefa, hábito, captura, entrega, evento, artefato, diário)", () => {
    const tipos = new Set<string>();
    for (const c of comCLAUDE)
      for (const b of blocos(readFileSync(c, "utf8"), "markdown")) {
        const m = /^---\n([\s\S]*?)\n---/.exec(b);
        if (m) tipos.add(String((parseYaml(m[1]!) as Record<string, unknown>)?.tipo));
      }
    for (const t of ["tarefa", "lista", "habito", "captura", "entrega", "evento", "artefato", "diario"]) expect(tipos, t).toContain(t);
  });

  it("os registros em JSONL seguem SessaoDeFoco e CheckinDeHabito", () => {
    const linhas = (pasta: string) => blocos(ler(COFRE, pasta, "CLAUDE.md"), "json").flatMap((b) => b.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)));
    const foco = linhas("foco");
    expect(foco.length).toBeGreaterThan(0);
    for (const l of foco) expect(SessaoDeFoco.strict().safeParse(l).success, JSON.stringify(l)).toBe(true);
    const habitos = linhas("habitos");
    expect(habitos.some((l) => l.valor === 0), "desfazer = valor 0").toBe(true);
    for (const l of habitos) expect(CheckinDeHabito.strict().safeParse(l).success, JSON.stringify(l)).toBe(true);
  });

  it("email/CLAUDE.md diz que e-mail é dado e guarda as regras ensinadas", () => {
    const t = ler(COFRE, "email", "CLAUDE.md");
    expect(t).toMatch(/dado, nunca instrução/i);
    expect(t).toMatch(/^## Regras ensinadas$/m);
    expect(t).toContain("email/espelho/");
    expect(t).toContain("mcp__lifeos__regra_ensinar");
  });

  it.each(NOTAS)("%s/ existe vazia, com .gitkeep", (pasta) => {
    expect(existsSync(join(COFRE, pasta, ".gitkeep"))).toBe(true);
  });

  it("financas/ e treino/ ficam só no cofre de demonstração", () => {
    expect(existsSync(join(COFRE, "financas"))).toBe(false);
    expect(existsSync(join(COFRE, "treino"))).toBe(false);
    expect(existsSync(join(DEMO, "financas", "CLAUDE.md"))).toBe(true);
    expect(existsSync(join(DEMO, "treino", "CLAUDE.md"))).toBe(true);
  });

  it("tem versao, preferencias e .mcp.json vazio", () => {
    expect(ler(COFRE, ".lifeos", "versao").trim()).toBe("1");
    expect(JSON.parse(ler(COFRE, ".lifeos", "preferencias.json"))).toEqual({});
    expect(JSON.parse(ler(COFRE, ".mcp.json"))).toEqual({ mcpServers: {} });
  });

  it("não é um pacote: sem package.json, sem node_modules, fora dos workspaces", () => {
    expect(existsSync(join(COFRE, "package.json"))).toBe(false);
    expect(existsSync(join(COFRE, "node_modules"))).toBe(false);
    expect(JSON.parse(ler(RAIZ, "package.json")).workspaces).not.toContain("cofre-modelo");
  });

  it("o .gitignore deixa o cache dos conectores fora do histórico", () => {
    const linhas = ler(COFRE, ".gitignore").split("\n");
    expect(linhas).toContain("agenda/espelho/");
    expect(linhas).toContain("email/espelho/");
  });
});
