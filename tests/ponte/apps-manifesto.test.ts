import { readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { validarBloco } from "../../ponte/src/apps/blocos.ts";
import { Consulta } from "../../ponte/src/apps/consulta.ts";
import { lerYaml, validarManifesto } from "../../ponte/src/motor/claude/manifesto.ts";
import { escrever, montar, semearLeituras, type Ponte } from "./apps-ajuda.ts";

/** Um manifesto inválido é recusado com o motivo; uma consulta nunca sai da pasta do app; fixar no menu. */

const RAIZ = fileURLToPath(new URL("../..", import.meta.url));
const base = { nome: "Leituras", slug: "leituras", icone: "book", categoria: "Estudos", descricao: "x", pasta: "leituras/", skill: "/leituras" };

describe("o manifesto", () => {
  it("Finanças e Treino do cofre de demonstração são manifestos válidos, só com blocos da biblioteca", () => {
    for (const slug of ["financas", "treino"]) {
      const v = validarManifesto(lerYaml(readFileSync(join(RAIZ, `semente/demo/.lifeos/apps/${slug}/app.yaml`), "utf8")));
      expect(v.ok, v.ok ? "" : v.motivos.join("; ")).toBe(true);
      if (v.ok) expect(v.manifesto.tela.length).toBeGreaterThan(5);
    }
  });

  it("recusa com o motivo: bloco fora da biblioteca, campo desconhecido, consulta malformada", () => {
    const casos: Array<[unknown[], RegExp]> = [
      [[{ bloco: "grafico-pizza" }], /tela\.0\.bloco: bloco fora da biblioteca/],
      [[{ bloco: "texto", texto: "oi", script: "alert(1)" }], /tela\.0: campo desconhecido: script/],
      [[{ bloco: "tabela-notas", consulta: { limite: "muito" } }], /tela\.0: consulta\.limite/],
      [[{ bloco: "tabela-notas", consulta: { onde: { "status; drop": "x" } } }], /tela\.0: consulta\.onde/],
      [[{ bloco: "tabela-notas", consulta: { somar: "a", contar: true } }], /use só um de somar, contar ou maximo/],
      [[{ bloco: "botao-skill", rotulo: "Rodar", skill: "rm -rf" }], /skill no formato \/nome/],
      [[{ bloco: "cartoes-numero", cartoes: [] }], /tela\.0: cartoes/],
      [[], /a tela precisa de ao menos um bloco/],
    ];
    for (const [tela, re] of casos) {
      const v = validarManifesto({ ...base, tela });
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.motivos.join("; ")).toMatch(re);
    }
    const semNome = validarManifesto({ ...base, nome: "", tela: [{ bloco: "texto" }] });
    expect(!semNome.ok && semNome.motivos.join(";")).toMatch(/nome: falta o nome/);
  });

  it("GET /api/apps lista o inválido com os motivos, e GET /api/apps/:slug diz por que não abre", async () => {
    const p = await montar();
    try {
      escrever(p.cofre, ".lifeos/apps/quebrado/app.yaml", "nome: Quebrado\nslug: quebrado\nicone: apps\ncategoria: x\ndescricao: x\npasta: quebrado/\nskill: /quebrado\ntela:\n  - bloco: grafico-pizza\n");
      escrever(p.cofre, ".lifeos/apps/yaml/app.yaml", "nome: [\n");
      const l = await p.pedir("GET", "/api/apps");
      expect(l.corpo.apps).toEqual([]);
      expect(l.corpo.invalidos).toEqual(
        expect.arrayContaining([
          { slug: "quebrado", motivos: [expect.stringMatching(/tela\.0\.bloco: bloco fora da biblioteca/)] },
          { slug: "yaml", motivos: [expect.stringMatching(/não é YAML válido/)] },
        ]),
      );
      const r = await p.pedir("GET", "/api/apps/quebrado");
      expect(r.status).toBe(422);
      expect(r.corpo.erro.mensagem).toMatch(/grafico-pizza|bloco fora da biblioteca/);
      expect((await p.pedir("GET", "/api/apps/nao-existe")).status).toBe(404);
      expect((await p.pedir("GET", "/api/apps/..%2Fx")).status).toBe(400);
    } finally {
      await p.fechar();
    }
  });
});

describe("uma consulta não sai da pasta do app", () => {
  it("o schema recusa fonte com .., caminho absoluto, pasta oculta e extensão que não é .md nem .csv", () => {
    for (const fonte of ["../diario/*.md", "/etc/passwd.md", "a/../../b.md", ".git/config.md", "x/.lifeos/a.md", "*.json", "**/*.yaml"]) {
      expect(Consulta.safeParse({ fonte }).success, fonte).toBe(false);
    }
    for (const fonte of ["*.md", "contas/*.md", "lancamentos/*.csv", "**/*.md"]) expect(Consulta.safeParse({ fonte }).success, fonte).toBe(true);
    const b = validarBloco({ bloco: "tabela-notas", consulta: { fonte: "../diario/*.md" } });
    expect(b.ok).toBe(false);
  });

  let p: Ponte;
  beforeEach(async () => {
    p = await montar();
  });
  afterEach(() => p.fechar());

  it("a fonte padrão (todas as notas) só vê a pasta do app, nunca o diário", async () => {
    semearLeituras(p.cofre, [{ bloco: "tabela-notas", id: "tudo", consulta: { fonte: "**/*.md" }, colunas: ["autor"] }]);
    const r = await p.pedir("GET", "/api/apps/leituras");
    const linhas = r.corpo.blocos[0].dados.linhas;
    expect(linhas.length).toBe(4);
    expect(linhas.every((l: any) => l._caminho.startsWith("leituras/"))).toBe(true);
    expect(JSON.stringify(r.corpo)).not.toContain("Segredo do diário");
    // nem o CLAUDE.md da pasta entra como linha
    expect(linhas.some((l: any) => l._caminho.endsWith("CLAUDE.md"))).toBe(false);
  });

  it("um link simbólico na pasta do app que aponta para fora não é lido", async () => {
    semearLeituras(p.cofre, [{ bloco: "tabela-notas", id: "tudo", colunas: ["autor"] }]);
    symlinkSync(join(p.cofre, "diario"), join(p.cofre, "leituras", "atalho"));
    symlinkSync(join(p.cofre, "diario", "2026-11-24.md"), join(p.cofre, "leituras", "segredo.md"));
    const r = await p.pedir("GET", "/api/apps/leituras");
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.corpo)).not.toContain("Segredo do diário");
  });

  it("a escrita tipo A recusa arquivo fora da pasta, fora da fonte do bloco, ou com ..", async () => {
    semearLeituras(p.cofre, [{ bloco: "lista-pendencias", id: "fila", consulta: { fonte: "fila.md", desdobrar: "proximos" }, item: "titulo", marcar: "lido" }]);
    const mudar = (caminho: string) => p.pedir("PATCH", "/api/apps/leituras/registros", { bloco: 0, caminho, indice: 0, valor: true });
    expect((await mudar("diario/2026-11-24.md")).status).toBe(403);
    expect((await mudar("leituras/../diario/2026-11-24.md")).status).toBe(403);
    expect((await mudar("leituras/duna.md")).status).toBe(403); // da pasta, mas fora da fonte do bloco
    expect((await mudar("leituras/fila.md")).status).toBe(200);
    expect(readFileSync(join(p.cofre, "diario/2026-11-24.md"), "utf8")).toContain("Não é do app");
  });
});

describe("fixar no menu principal", () => {
  let p: Ponte;
  beforeEach(async () => {
    p = await montar();
    semearLeituras(p.cofre, [{ bloco: "texto", texto: "oi" }]);
    for (const s of ["casa", "viagens"]) escrever(p.cofre, `.lifeos/apps/${s}/app.yaml`, `nome: ${s}\nslug: ${s}\nicone: home\ncategoria: Casa\ndescricao: x\npasta: ${s}/\nskill: /${s}\ntela:\n  - bloco: texto\n`);
  });
  afterEach(() => p.fechar());

  const prefs = () => JSON.parse(readFileSync(join(p.cofre, ".lifeos/preferencias.json"), "utf8"));

  it("PATCH fixa na ordem, muda a posição e solta, gravando apps_fixados nas preferências", async () => {
    expect((await p.pedir("PATCH", "/api/apps/viagens", { fixado: true })).corpo).toEqual({ apps_fixados: ["viagens"] });
    expect((await p.pedir("PATCH", "/api/apps/leituras", { fixado: true })).corpo).toEqual({ apps_fixados: ["viagens", "leituras"] });
    expect((await p.pedir("PATCH", "/api/apps/casa", { fixado: true, posicao: 0 })).corpo).toEqual({ apps_fixados: ["casa", "viagens", "leituras"] });
    expect((await p.pedir("PATCH", "/api/apps/leituras", { posicao: 1 })).corpo).toEqual({ apps_fixados: ["casa", "leituras", "viagens"] });
    expect(prefs().apps_fixados).toEqual(["casa", "leituras", "viagens"]);
    expect((await p.pedir("PATCH", "/api/apps/casa", { fixado: false })).corpo).toEqual({ apps_fixados: ["leituras", "viagens"] });
    expect(prefs().apps_fixados).toEqual(["leituras", "viagens"]);
    expect(p.mudancas("preferencias").at(-1)?.dado).toMatchObject({ apps_fixados: ["leituras", "viagens"] });
    expect((await p.pedir("GET", "/api/preferencias")).corpo.apps_fixados).toEqual(["leituras", "viagens"]);
  });

  it("recusa app que não existe e corpo sem nada", async () => {
    expect((await p.pedir("PATCH", "/api/apps/nada", { fixado: true })).status).toBe(404);
    expect((await p.pedir("PATCH", "/api/apps/leituras", {})).status).toBe(400);
    expect((await p.pedir("PATCH", "/api/apps/leituras", { fixado: "sim" })).status).toBe(400);
  });
});
