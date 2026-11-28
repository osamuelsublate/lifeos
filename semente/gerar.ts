#!/usr/bin/env -S npx tsx
/**
 * O gerador do cofre de demonstração (prompt §11.2): o protótipo convertido em arquivos.
 *
 *   npm run semente -- --destino <pasta> [--sem-volume] [--hoje AAAA-MM-DD]
 *
 * Abre os módulos congelados de semente/fonte/ no Playwright, converte o estado em notas com os schemas de
 * ponte/src/contrato/notas.ts, desloca as datas para que o "hoje" do protótipo (26/11/2026) caia no dia pedido,
 * põe por cima o cofre-modelo/ e semente/demo/, e faz um commit "Cofre de demonstração".
 */
import { execFileSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analisarNota, acharLigacoes } from "../ponte/src/cofre/formato.ts";
import { validarFrontmatter } from "../ponte/src/contrato/notas.ts";
import { converter, type Contagens } from "./converter.ts";
import { deslocamentoAte, deslocarTexto, hojeLocal, resolverMarcadores, HOJE_PROTOTIPO } from "./datas.ts";
import { extrairEstado } from "./extrair.ts";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "..");

export interface OpcoesDaSemente {
  /** Sem o volume de dados/_volume.js (só o que foi escrito à mão). */
  semVolume?: boolean;
  /** O dia em que o "hoje" do protótipo cai (AAAA-MM-DD). Padrão: hoje, em São Paulo. */
  hoje?: string;
  /** A pasta do cofre-modelo (padrão: cofre-modelo/ do repositório). */
  modelo?: string;
  /** A pasta com os arquivos só do cofre de demonstração (padrão: semente/demo/). */
  demo?: string;
  /** Sem `git init` e commit (para testes que só olham os arquivos). */
  semGit?: boolean;
  /** Mensagens de andamento. */
  log?: (msg: string) => void;
}

export interface ResultadoDaSemente {
  destino: string;
  hoje: string;
  deslocamento: number;
  volume: boolean;
  arquivos: number;
  notas: number;
  porTipo: Record<string, number>;
  contagens: Contagens;
  ms: number;
}

async function vazia(pasta: string): Promise<boolean> {
  try {
    return (await readdir(pasta)).length === 0;
  } catch (e: any) {
    if (e.code === "ENOENT") return true;
    throw e;
  }
}

async function existe(p: string) {
  try { await stat(p); return true; } catch { return false; }
}

/** Todos os arquivos de uma pasta (caminhos relativos), sem node_modules e sem package.json. */
async function listar(pasta: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const d of await readdir(path.join(pasta, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.name === "node_modules" || d.name === ".git" || (!rel && d.name === "package.json")) continue;
    if (d.isDirectory()) out.push(...(await listar(pasta, r)));
    else out.push(r);
  }
  return out;
}

/** O que é nota do cofre e passa pelo schema (o resto é regra, skill, HTML, CSV, JSON…). */
export const ehNota = (c: string) => c.endsWith(".md") && !c.endsWith("CLAUDE.md") && !c.startsWith(".claude/") && !c.startsWith(".lifeos/");

export async function gerarCofreDeDemonstracao(destino: string, opcoes: OpcoesDaSemente = {}): Promise<ResultadoDaSemente> {
  const t0 = Date.now();
  const log = opcoes.log ?? (() => {});
  const alvo = path.resolve(destino);
  if (!(await vazia(alvo))) throw new Error(`semente: o destino não está vazio: ${alvo}`);
  const hoje = opcoes.hoje ?? hojeLocal();
  const dias = deslocamentoAte(hoje);
  const volume = !opcoes.semVolume;

  log(`lendo o protótipo${volume ? " (com o volume)" : " (sem o volume)"}…`);
  const estado = await extrairEstado({ semVolume: !volume });
  log(`convertendo ${estado.arquivos.length} notas do protótipo; hoje = ${hoje} (${dias >= 0 ? "+" : ""}${dias} dias)…`);
  const { arquivos, contagens } = converter(estado, { dias });

  // desloca as datas (texto e caminho) e confere cada nota contra o schema
  const porTipo: Record<string, number> = {};
  const invalidas: string[] = [];
  const escritos = new Map<string, string>();
  for (const a of arquivos) {
    const caminho = resolverMarcadores(deslocarTexto(a.caminho, dias));
    const conteudo = resolverMarcadores(deslocarTexto(a.conteudo, dias));
    if (escritos.has(caminho)) throw new Error(`semente: dois arquivos no mesmo caminho: ${caminho}`);
    escritos.set(caminho, conteudo);
    if (a.nota) {
      const { fm } = analisarNota(conteudo);
      const v = validarFrontmatter(fm);
      if (!v.ok) invalidas.push(`${caminho}: ${v.motivos.join("; ")}`);
      porTipo[v.tipo === "desconhecido" ? String(fm.tipo ?? "nota") : v.tipo] = (porTipo[v.tipo === "desconhecido" ? String(fm.tipo ?? "nota") : v.tipo] ?? 0) + 1;
    }
  }
  if (invalidas.length) throw new Error(`semente: ${invalidas.length} nota(s) fora do schema (bug do gerador):\n${invalidas.slice(0, 20).join("\n")}`);

  log(`escrevendo ${escritos.size} arquivos em ${alvo}…`);
  await mkdir(alvo, { recursive: true });
  const pastas = new Set<string>();
  for (const c of escritos.keys()) pastas.add(path.dirname(path.join(alvo, c)));
  for (const p of pastas) await mkdir(p, { recursive: true });
  const fila = [...escritos];
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let x = fila.pop(); x; x = fila.pop()) await writeFile(path.join(alvo, x[0]), x[1]);
  }));

  // por cima: o cofre-modelo (skills, CLAUDE.md, settings, rotinas) e o que é só da demonstração (semente/demo/)
  const modelo = opcoes.modelo ?? path.join(RAIZ, "cofre-modelo");
  const demo = opcoes.demo ?? path.join(AQUI, "demo");
  for (const [nome, pasta] of [["cofre-modelo", modelo], ["semente/demo", demo]] as const) {
    if (!(await existe(pasta))) { log(`${nome} não existe: seguindo sem ele`); continue; }
    const lista = await listar(pasta);
    for (const r of lista) {
      await mkdir(path.dirname(path.join(alvo, r)), { recursive: true });
      await cp(path.join(pasta, r), path.join(alvo, r));
    }
    contagens[`de_${nome.replace("/", "_")}`] = lista.length;
  }
  // no cofre de demonstração as rotinas vêm ligadas
  const rotinas = path.join(alvo, ".lifeos", "rotinas");
  if (await existe(rotinas)) for (const f of await readdir(rotinas)) {
    if (!/\.ya?ml$/.test(f)) continue;
    const p = path.join(rotinas, f);
    await writeFile(p, (await readFile(p, "utf8")).replace(/^ligada:\s*false\b/m, "ligada: true"));
  }

  const totalNotas = Object.values(porTipo).reduce((s, n) => s + n, 0);
  const info = {
    sobre: "Cofre de demonstração do LifeOS, gerado por semente/ a partir dos dados de exemplo do protótipo.",
    hoje, hoje_do_prototipo: HOJE_PROTOTIPO.split("-").reverse().join("/"), deslocamento_dias: dias, volume,
    gerado_em: new Date().toISOString(), notas: totalNotas, por_tipo: porTipo, contagens,
  };
  await mkdir(path.join(alvo, ".lifeos", "demonstracao"), { recursive: true });
  // escrito depois do deslocamento: as datas daqui já são as do cofre
  await writeFile(path.join(alvo, ".lifeos", "demonstracao", "info.json"), JSON.stringify(info, null, 2) + "\n");

  if (!opcoes.semGit) {
    log("git init e commit…");
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=LifeOS", "-c", "user.email=lifeos@127.0.0.1", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { cwd: alvo, stdio: "pipe" });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("commit", "-q", "-m", "Cofre de demonstração");
  }

  return { destino: alvo, hoje, deslocamento: dias, volume, arquivos: escritos.size, notas: totalNotas, porTipo, contagens, ms: Date.now() - t0 };
}

/** As ligações `[[...]]` de um cofre que não acham nota (para os testes e para conferir à mão). */
export async function ligacoesQuebradas(cofre: string): Promise<{ de: string; para: string }[]> {
  const todos = await listar(cofre);
  const tem = new Set(todos);
  const porNome = new Set(todos.map((c) => c.split("/").pop()!.replace(/\.md$/, "")));
  const out: { de: string; para: string }[] = [];
  for (const c of todos.filter((x) => x.endsWith(".md") && !x.startsWith(".claude/"))) {
    const { corpo } = analisarNota(await readFile(path.join(cofre, c), "utf8"));
    const semCodigo = corpo.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, ""); // exemplo em código não é ligação
    for (const alvo of acharLigacoes(semCodigo)) {
      if (tem.has(alvo) || tem.has(alvo + ".md") || porNome.has(alvo.replace(/\.md$/, "")) || tem.has(alvo.replace(/\/$/, "") + "/CLAUDE.md")) continue;
      out.push({ de: c, para: alvo });
    }
  }
  return out;
}

// ---------------------------------------------------------------- linha de comando
function argumentos(argv: string[]) {
  const o: { destino?: string; semVolume: boolean; hoje?: string } = { semVolume: false };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k]!;
    if (a === "--destino") o.destino = argv[++k];
    else if (a.startsWith("--destino=")) o.destino = a.slice(10);
    else if (a === "--sem-volume") o.semVolume = true;
    else if (a === "--hoje") o.hoje = argv[++k];
    else if (a.startsWith("--hoje=")) o.hoje = a.slice(7);
    else throw new Error(`argumento desconhecido: ${a}`);
  }
  return o;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = argumentos(process.argv.slice(2));
    if (!o.destino) throw new Error("uso: npm run semente -- --destino <pasta> [--sem-volume] [--hoje AAAA-MM-DD]");
    const destino = path.resolve(process.env.INIT_CWD ?? process.cwd(), o.destino);
    const r = await gerarCofreDeDemonstracao(destino, { semVolume: o.semVolume, hoje: o.hoje, log: (m) => console.log(`semente: ${m}`) });
    console.log(`semente: pronto em ${(r.ms / 1000).toFixed(1)} s · ${r.arquivos} arquivos · ${r.notas} notas · hoje ${r.hoje} (${r.deslocamento >= 0 ? "+" : ""}${r.deslocamento} dias)`);
    console.log(JSON.stringify({ porTipo: r.porTipo, contagens: r.contagens }, null, 2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
