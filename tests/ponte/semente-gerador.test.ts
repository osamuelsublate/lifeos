import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { validarFrontmatter } from "../../ponte/src/contrato/notas.ts";
import { ehNota, gerarCofreDeDemonstracao, ligacoesQuebradas, type ResultadoDaSemente } from "../../semente/gerar.ts";

// O cofre de demonstração sem o volume, com o "hoje" do protótipo (qui, 26/11/2026) caindo em ter, 01/12/2026 (+5 dias).
const HOJE = "2026-12-01";
let cofre = "";
let r: ResultadoDaSemente;

async function listar(pasta: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const d of await readdir(path.join(pasta, rel), { withFileTypes: true })) {
    if (d.name === ".git") continue;
    const c = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...(await listar(pasta, c)));
    else out.push(c);
  }
  return out;
}
const ler = (c: string) => readFile(path.join(cofre, c), "utf8");
const fmDe = async (c: string) => analisarNota(await ler(c)).fm;

beforeAll(async () => {
  cofre = await mkdtemp(path.join(tmpdir(), "lifeos-semente-"));
  r = await gerarCofreDeDemonstracao(cofre, { semVolume: true, hoje: HOJE });
}, 120_000);
afterAll(async () => { if (cofre) await rm(cofre, { recursive: true, force: true }); });

describe("semente: o cofre de demonstração (sem o volume)", () => {
  it("toda nota passa em validarFrontmatter", async () => {
    const notas = (await listar(cofre)).filter(ehNota);
    expect(notas.length).toBe(r.notas);
    const invalidas: string[] = [];
    for (const c of notas) {
      const v = validarFrontmatter((await fmDe(c)) as Record<string, unknown>);
      if (!v.ok) invalidas.push(`${c}: ${v.motivos.join("; ")}`);
    }
    expect(invalidas).toEqual([]);
  });

  it("as contagens batem com os dados escritos à mão do protótipo", async () => {
    const todos = await listar(cofre);
    const em = (re: RegExp) => todos.filter((c) => re.test(c)).length;
    expect(em(/^tarefas\/[^/]+\/t-\d{4}\.md$/)).toBe(28); // as 7 de loja.js + as 21 de dados/agenda.js
    expect(em(/^tarefas\/[^/]+\/_lista\.md$/)).toBe(7); // os 7 domínios
    expect(em(/^agenda\/eventos\/.+\.md$/)).toBe(30); // dados/agenda.js
    expect(em(/^diario\/\d{4}-\d{2}-\d{2}\.md$/)).toBe(15); // 14 entradas + hoje
    expect(em(/^entregas\/\d{4}-\d{2}-\d{2}-.+\.md$/)).toBe(12); // uma por execução com resultado
    expect(em(/^artefatos\/[^/]+\/artefato\.md$/)).toBe(8);
    expect(em(/^artefatos\/[^/]+\/v\d+\.html$/)).toBe(16); // as versões dos 8 artefatos
    expect(em(/^entrada\/.+\.md$/) - em(/^entrada\/CLAUDE\.md$/)).toBe(9); // as 9 capturas
    expect(em(/^habitos\/[^/]+\.md$/) - em(/^habitos\/CLAUDE\.md$/) - em(/^habitos\/(2026-\d\d|sequencias)\.md$/)).toBe(7);
    expect(em(/^ideias\/[^/]+\.md$/) - em(/^ideias\/CLAUDE\.md$/)).toBe(20); // 17 ideias + 3 índices
    expect(em(/^leituras\/.+\.md$/)).toBe(4);
    const caixa = JSON.parse(await ler("email/demonstracao.json"));
    expect(caixa.emails).toHaveLength(26);
    expect(caixa.emails.filter((m: any) => m.grupo === "precisa")).toHaveLength(3);
    const loja = JSON.parse(await ler(".lifeos/demonstracao/loja.json"));
    expect(loja.execucoes).toHaveLength(14); // 1037…1050
    expect(loja.execucoes.filter((x: any) => x.estado === "aguardando").map((x: any) => x.id).sort()).toEqual(["1041", "1044", "1045", "1049"]);
  });

  it("desloca o hoje do protótipo para o dia pedido", async () => {
    expect(r.deslocamento).toBe(5);
    const hoje = await fmDe(`diario/${HOJE}.md`);
    expect(hoje.titulo).toBe("Hoje");
    expect(String(hoje.pergunta)).toMatch(/como tem sido o seu dia/);
    expect((await ler(`diario/${HOJE}.md`)).split("\n").find((l) => l.startsWith("# "))).toBe("# Terça, 1 de dezembro");
    expect(await fmDe("diario/2026-11-30.md")).toMatchObject({ tipo: "diario", humor: 4 }); // a entrada de "ontem" (25/11 no protótipo)
    const daily = await fmDe("agenda/eventos/e-daily.md"); // a daily de quinta no protótipo = hoje
    expect(String(daily.inicio)).toBe(`${HOJE}T09:00:00-03:00`);
    const t1 = await fmDe("tarefas/trabalho/t-0001.md");
    expect(t1.data).toBe(HOJE);
    // as repetições semanais continuam caindo nos mesmos dias relativos: o treino de seg/qua/qui/sáb anda 5 dias
    expect((await fmDe("habitos/treinar.md")).dias).toEqual(["sab", "seg", "ter", "qui"]);
    expect(await fmDe("treino/plano.md")).toMatchObject({ semana: "2026-48", de: "2026-11-28", ate: "2026-12-04" }); // a semana ISO do primeiro dia
    const info = JSON.parse(await ler(".lifeos/demonstracao/info.json"));
    expect(info).toMatchObject({ hoje: HOJE, deslocamento_dias: 5, volume: false });
    const ent = (await listar(cofre)).filter((c) => c.startsWith(`entregas/${HOJE}-`));
    expect(ent.length).toBeGreaterThanOrEqual(5);
    const checkins = (await ler("habitos/registro.jsonl")).trim().split("\n").map((l) => JSON.parse(l));
    expect(checkins.at(-1).data <= HOJE).toBe(true);
    expect(checkins.filter((c: any) => c.data === HOJE).map((c: any) => c.habito).sort()).toEqual(["agua", "meditar"]);
  });

  it("as ligações [[...]] acham as notas (só a que o protótipo deixa quebrada de propósito não acha)", async () => {
    const q = await ligacoesQuebradas(cofre);
    expect(q.map((x) => x.para)).toEqual(["trabalho/contrato-cliente.md"]);
    // entregas e artefatos mudaram de nome: as ligações foram reescritas
    const hoje = await ler(`diario/${HOJE}.md`);
    expect(hoje).toMatch(/\[\[entregas\/2026-12-01-[a-z0-9-]+\.md\]\]/);
    expect(await ler("casa/apartamentos.md")).toContain("[[artefatos/comparar-apartamentos/artefato.md]]");
  });

  it("o artefato publicado e as rotinas ligadas", async () => {
    expect(await fmDe("artefatos/comparar-apartamentos/artefato.md")).toMatchObject({ formato: "pagina", vivo: false, versao: 3, publicado_versao: 3 });
    expect(String((await fmDe("artefatos/comparar-apartamentos/artefato.md")).publicado)).toMatch(/^https:\/\//);
    expect(await ler("artefatos/comparar-apartamentos/v1.html")).toMatch(/^<!-- artefato: comparar-apartamentos · v1 ·/);
    const rotinas = (await listar(cofre)).filter((c) => c.startsWith(".lifeos/rotinas/") && c.endsWith(".yaml"));
    expect(rotinas.length).toBeGreaterThanOrEqual(6);
    for (const c of rotinas) expect(await ler(c), c).toMatch(/^ligada: true$/m);
  });

  it("o cofre-modelo vem por cima", async () => {
    const todos = new Set(await listar(cofre));
    for (const c of [".claude/settings.json", ".claude/skills/diario/SKILL.md", "tarefas/CLAUDE.md", "financas/CLAUDE.md", "treino/CLAUDE.md"])
      expect(todos.has(c), c).toBe(true);
    expect(await ler("CLAUDE.md")).toBe(await readFile(path.resolve(__dirname, "../../cofre-modelo/CLAUDE.md"), "utf8"));
  });

  it("o cofre é um repositório git com um commit", () => {
    const log = execFileSync("git", ["log", "--format=%s|%an|%ae"], { cwd: cofre, encoding: "utf8" }).trim().split("\n");
    expect(log).toEqual(["Cofre de demonstração|LifeOS|lifeos@127.0.0.1"]);
    expect(execFileSync("git", ["status", "--porcelain"], { cwd: cofre, encoding: "utf8" })).toBe("");
  });

  it("recusa um destino que não está vazio", async () => {
    const outro = await mkdtemp(path.join(tmpdir(), "lifeos-semente-cheio-"));
    try {
      await writeFile(path.join(outro, "algo.md"), "# já tem coisa\n");
      await expect(gerarCofreDeDemonstracao(outro, { semVolume: true })).rejects.toThrow(/não está vazio/);
    } finally {
      await rm(outro, { recursive: true, force: true });
    }
  });
});

// O volume completo (dados/_volume.js): rode com LIFEOS_TESTE_VOLUME=1.
describe.runIf(process.env.LIFEOS_TESTE_VOLUME === "1")("semente: o cofre com o volume", () => {
  it("gera as cerca de 6 mil notas, 1.400 tarefas e 1.100 eventos", async () => {
    const destino = await mkdtemp(path.join(tmpdir(), "lifeos-semente-volume-"));
    try {
      const t0 = Date.now();
      const v = await gerarCofreDeDemonstracao(destino, { hoje: HOJE });
      console.log(`semente com volume: ${((Date.now() - t0) / 1000).toFixed(1)} s, ${v.arquivos} arquivos, ${v.notas} notas`, JSON.stringify(v.porTipo));
      expect(v.porTipo.tarefa).toBe(1378);
      expect(v.porTipo.evento).toBe(1133);
      expect(v.porTipo.diario).toBe(715);
      expect(v.porTipo.artefato).toBe(400);
      expect(v.notas).toBeGreaterThan(8000);
      expect((await ligacoesQuebradas(destino)).map((x) => x.para)).toEqual(["trabalho/contrato-cliente.md"]);
    } finally {
      await rm(destino, { recursive: true, force: true });
    }
  }, 300_000);
});
