import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBanco, type Banco } from "../../ponte/src/db/index.ts";
import { IndiceDoCofre } from "../../ponte/src/indice/servico.ts";
import { criarCofre, escrever } from "./indice-ajuda.ts";

const N = 5000;
const PASTAS = 50;
const PALAVRAS = ["sono", "treino", "proposta", "viagem", "cerâmica", "orçamento", "leitura", "café", "ação", "reunião", "jardim", "música"];

/** Um cofre de N notas: frontmatter, um corpo de umas 20 linhas, três ligações e algumas #tags cada. */
function cofreGrande(raiz: string) {
  for (let i = 0; i < N; i++) {
    const p = `pasta-${i % PASTAS}`;
    const w = (k: number) => PALAVRAS[(i * 7 + k) % PALAVRAS.length]!;
    const linhas = Array.from({ length: 18 }, (_, k) => `Linha ${k} da nota ${i} fala de ${w(k)} e de ${w(k + 3)}, com um pouco mais de texto para pesar.`);
    escrever(
      raiz,
      `${p}/nota ${i}.md`,
      `---\ntipo: nota\ntags: [${w(1)}, grupo-${i % 10}]\ncriada: 2026-${String((i % 12) + 1).padStart(2, "0")}-15\n---\n# Nota ${i}\n\n` +
        `${linhas.join("\n")}\n\nVer [[nota ${(i + 1) % N}]], [[pasta-${(i + 2) % PASTAS}/nota ${(i + 2) % N}]] e [[nota-que-nao-existe-${i % 3}]]. #${w(5)}\n`,
    );
  }
}

describe(`índice com ${N} notas`, () => {
  let raiz: string;
  let db: Banco;
  let indice: IndiceDoCofre;
  let ms = 0;

  beforeAll(async () => {
    raiz = criarCofre({});
    cofreGrande(raiz);
    db = abrirBanco(":memory:");
    indice = new IndiceDoCofre(db, raiz);
    const r = await indice.reindexar();
    ms = r.ms;
    console.log(`[índice] reindexar ${r.notas} notas: ${r.ms} ms`);
  }, 120_000);
  afterAll(() => {
    db.close();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("indexa tudo em tempo razoável", () => {
    expect(indice.contar()).toBe(N);
    expect(ms).toBeLessThan(30_000);
  });

  it("a busca, o grafo e a árvore respondem rápido", () => {
    let t = performance.now();
    const r = indice.buscarComTotal("ceram", { tag: "grupo-3" });
    const busca = performance.now() - t;
    expect(r.total).toBeGreaterThan(0);
    expect(r.resultados.every((x) => x.tags.includes("grupo-3"))).toBe(true);

    t = performance.now();
    const g = indice.grafo();
    const grafo = performance.now() - t;
    expect(g.nos).toHaveLength(N);

    t = performance.now();
    const a = indice.arvore();
    const arvore = performance.now() - t;
    expect(a.arquivos).toHaveLength(N);

    console.log(`[índice] busca ${busca.toFixed(1)} ms · grafo ${grafo.toFixed(1)} ms · árvore ${arvore.toFixed(1)} ms`);
    expect(busca).toBeLessThan(1000);
    expect(grafo).toBeLessThan(3000);
    expect(arvore).toBeLessThan(3000);
  });

  it("atualizar uma nota é incremental (e rápido)", async () => {
    escrever(raiz, "pasta-0/nota 0.md", "# Nota 0\n\nAgora fala de jabuticaba e liga [[nota 4999]].\n");
    const t = performance.now();
    await indice.atualizar("pasta-0/nota 0.md");
    const dt = performance.now() - t;
    console.log(`[índice] atualizar uma nota: ${dt.toFixed(1)} ms`);
    expect(indice.buscarComTotal("jabuticaba").resultados.map((x) => x.caminho)).toEqual(["pasta-0/nota 0.md"]);
    expect(await indice.ligacoesDeVolta("pasta-49/nota 4999.md")).toContain("pasta-0/nota 0.md");
    expect(dt).toBeLessThan(500);
  });
});

describe("lifeos reindexar", () => {
  const pastas: string[] = [];
  afterAll(() => pastas.forEach((p) => rmSync(p, { recursive: true, force: true })));

  it("refaz o índice do zero pela linha de comando", () => {
    const raiz = criarCofre({ "ideias/a.md": "# A\n\nliga [[b]]", "ideias/b.md": "# B" });
    const dados = mkdtempSync(join(tmpdir(), "lifeos-dados-"));
    const config = mkdtempSync(join(tmpdir(), "lifeos-config-"));
    pastas.push(raiz, dados, config);
    const aqui = dirname(fileURLToPath(import.meta.url));
    const tsx = createRequire(import.meta.url).resolve("tsx");
    const saida = execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--import", tsx, join(aqui, "../../ponte/src/cli.ts"), "reindexar"], {
      env: { ...process.env, LIFEOS_COFRE: raiz, LIFEOS_DADOS: dados, LIFEOS_CONFIG: config, LIFEOS_PORTA: "7761", LIFEOS_MOTOR: "simulado" },
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(saida).toMatch(/Índice refeito: 2 notas/);
    const db = abrirBanco(join(dados, "lifeos.db"));
    try {
      const i = new IndiceDoCofre(db, raiz);
      expect(i.contar()).toBe(2);
      expect(i.ligacoes("ideias/a.md")!.saidas[0]!.para).toBe("ideias/b.md");
    } finally {
      db.close();
    }
  });
});
