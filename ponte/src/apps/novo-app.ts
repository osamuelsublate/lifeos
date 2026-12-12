import { execFile } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { NOME_DO_CONTRATO, SLUG_DO_APP, validarContrato, type ContratoDoApp } from "./contrato.ts";

/**
 * O app novo (docs/reestruturacao/spec.md §3.1, §7; onda 4.1): a porta de entrada de todo app é a entrevista do
 * `/spec-plan`. A ferramenta `mcp__lifeos__app_novo` cria a pasta `<LIFEOS_APPS_PASTA>/<slug>/` com o git próprio, o
 * `lifeos-app.json` inicial (válido pelo `contrato.ts`), o `README.md` e a pasta `spec/` vazia; a entrevista grava
 * `spec/` e `plan/` ali.
 *
 * "Em planejamento" = a pasta tem o contrato válido e `spec/`, e ainda não tem `infra/` (o `/subir-app` gera). É o
 * que a lista de Apps mostra como "em planejamento", com o `plan/indice.md` quando ele existe; e é a única pasta de
 * fora do cofre em que a trava de caminho deixa escrever sem o terminal livre (só `spec/` e `plan/`).
 */

/** Os arquivos de `spec/` na ordem das etapas do `/spec-plan` (a etapa 7 grava `plan/indice.md`). */
export const ARQUIVOS_DA_SPEC = ["visao.md", "usuarios.md", "telas.md", "visual.md", "dados.md", "arquitetura.md"] as const;
export const PASTAS_DO_PLANEJAMENTO = ["spec", "plan"] as const;

const GIT_AUTOR = ["-c", "user.name=LifeOS", "-c", "user.email=lifeos@127.0.0.1"];

/** A pasta dos apps quando a ponte não diz: `LIFEOS_APPS_PASTA` (com `~`) ou `~/lifeos-apps`, como em `nucleo/config.ts`. */
export function pastaDosAppsDoAmbiente(env: NodeJS.ProcessEnv = process.env): string {
  const p = env.LIFEOS_APPS_PASTA ?? "~/lifeos-apps";
  return p.startsWith("~/") || p === "~" ? join(homedir(), p.slice(1)) : resolve(p);
}

/** "Plantas da Ana" → "plantas-da-ana" (sem acento, minúsculas, hífens, até 40 letras). */
export function slugDoNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** O `lifeos-app.json` de um app que ainda não tem código: sem servidor e sem banco (a etapa 6 decide, o `/construir-app` preenche). */
export function contratoInicial(slug: string, nome: string, descricao = ""): ContratoDoApp {
  return {
    contrato: 1,
    slug,
    nome,
    descricao,
    icone: "apps",
    versao: "0.1.0",
    tela: { modo: "servidor" },
    servidor: { runtime: "nenhum" },
    dados: { banco: "nenhum", arquivos: false },
    servicos: [],
    rotas: { publicas: [] },
    widget: null,
    memoria: [],
    permissoes: [],
    segredos: [],
  };
}

function git(pasta: string, args: string[]): Promise<void> {
  return new Promise((ok, falhou) =>
    execFile("git", ["-C", pasta, ...args], { timeout: 20_000 }, (e, _out, err) => (e ? falhou(new Error(`git ${args[0]}: ${String(err || e.message).trim()}`)) : ok())),
  );
}

/** Commit de tudo o que mudou na pasta do app (sem nada mudado, não faz nada). */
export async function commitDoApp(pasta: string, mensagem: string): Promise<void> {
  if (!existsSync(join(pasta, ".git"))) return;
  await git(pasta, ["add", "-A"]);
  try {
    await git(pasta, [...GIT_AUTOR, "commit", "-q", "-m", mensagem]);
  } catch (e) {
    if (!/nothing to commit|nada a submeter|no changes added/i.test((e as Error).message)) throw e;
  }
}

export interface AppCriado {
  slug: string;
  nome: string;
  pasta: string;
  contrato: ContratoDoApp;
}

export interface PedidoDeAppNovo {
  pastaDosApps: string;
  nome: string;
  /** Sem ele, sai do nome. */
  slug?: string;
  descricao?: string;
  /** Já existe um app com este slug em outro lugar (um manifesto do cofre)? Devolve o nome dele, ou `null`. */
  ocupado?: (slug: string) => string | null;
}

/** O nome de um app que já mora na pasta (do contrato; sem contrato, o slug). */
function nomeNaPasta(pasta: string, slug: string): string {
  try {
    const c = JSON.parse(readFileSync(join(pasta, NOME_DO_CONTRATO), "utf8")) as { nome?: unknown };
    return typeof c.nome === "string" && c.nome.trim() ? c.nome.trim() : slug;
  } catch {
    return slug;
  }
}

/**
 * Cria a pasta do app novo: `mkdir` (falha se já existe, sem corrida), o contrato inicial validado, o `README.md`,
 * `spec/` e o git com o primeiro commit. Recusa (409) um slug que já existe, com "Já existe um app <Nome>".
 */
export async function criarAppNovo(p: PedidoDeAppNovo): Promise<AppCriado> {
  const nome = p.nome.replace(/\s+/g, " ").trim();
  if (!nome) throw invalido("O app precisa de um nome.");
  const slug = (p.slug ?? slugDoNome(nome)).trim();
  if (!slug || !SLUG_DO_APP.test(slug)) throw invalido(`slug: só minúsculas, números e hífens (ex.: plantas), não "${slug}".`);
  const contrato = contratoInicial(slug, nome, (p.descricao ?? "").trim().slice(0, 300));
  const v = validarContrato(contrato, slug);
  if (!v.ok) throw invalido(`O contrato inicial não vale: ${v.motivos.join("; ")}`);
  const outro = p.ocupado?.(slug);
  if (outro) throw new ErroDaPonte(409, "app_existe", `Já existe um app ${outro} (slug ${slug}).`);
  const pasta = join(p.pastaDosApps, slug);
  await mkdir(p.pastaDosApps, { recursive: true });
  try {
    await mkdir(pasta);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new ErroDaPonte(409, "app_existe", `Já existe um app ${nomeNaPasta(pasta, slug)} (slug ${slug}, em ${pasta}).`);
    throw e;
  }
  await writeFile(join(pasta, NOME_DO_CONTRATO), JSON.stringify(v.contrato, null, 2) + "\n", "utf8");
  await writeFile(
    join(pasta, "README.md"),
    `# ${nome}\n\n${contrato.descricao || "Um app do LifeOS."}\n\nEm planejamento: a especificação fica em \`spec/\` e o plano de construção em \`plan/\` (\`plan/indice.md\` diz onde estamos).\n`,
    "utf8",
  );
  await mkdir(join(pasta, "spec"));
  await writeFile(join(pasta, ".gitignore"), "node_modules/\n.venv/\ndist/\n.env\n", "utf8");
  await git(pasta, ["init", "-q", "-b", "main"]);
  await commitDoApp(pasta, `App novo: ${nome} (em planejamento)`);
  return { slug, nome, pasta, contrato: v.contrato };
}

const ehPasta = (p: string) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** A pasta do app está em planejamento? (contrato válido, `spec/`, sem `infra/`) */
export function emPlanejamento(pasta: string, slug: string): boolean {
  if (!SLUG_DO_APP.test(slug) || !ehPasta(join(pasta, "spec")) || existsSync(join(pasta, "infra"))) return false;
  try {
    return validarContrato(readFileSync(join(pasta, NOME_DO_CONTRATO), "utf8"), slug).ok;
  } catch {
    return false;
  }
}

/** Em que etapa da entrevista o app está (1 a 7; 8 = o plano está pronto). */
export function etapaDoPlanejamento(pasta: string): number {
  const i = ARQUIVOS_DA_SPEC.findIndex((a) => !existsSync(join(pasta, "spec", a)));
  if (i >= 0) return i + 1;
  return existsSync(join(pasta, "plan", "indice.md")) ? 8 : 7;
}

export interface AppEmPlanejamento {
  tipo: "plugin";
  slug: string;
  nome: string;
  descricao: string;
  icone: string;
  versao: string;
  estado: "planejamento";
  erro: null;
  url: null;
  /** A etapa da entrevista (1 a 7), se o `plan/indice.md` já existe e a onda ativa dele (`null` sem plano). */
  planejamento: { etapa: number; plano: boolean; onda: string | null };
}

/** Um app em planejamento na forma da lista de Apps, ou `null`. */
export async function lerEmPlanejamento(pastaDosApps: string, slug: string): Promise<AppEmPlanejamento | null> {
  const pasta = join(pastaDosApps, slug);
  if (!emPlanejamento(pasta, slug)) return null;
  const r = validarContrato(await readFile(join(pasta, NOME_DO_CONTRATO), "utf8"), slug);
  if (!r.ok) return null;
  const etapa = etapaDoPlanejamento(pasta);
  const onda = etapa === 8 ? ondaDoPlano(await readFile(join(pasta, "plan", "indice.md"), "utf8").catch(() => "")).onda : null;
  return {
    tipo: "plugin",
    slug,
    nome: r.contrato.nome,
    descricao: r.contrato.descricao,
    icone: r.contrato.icone,
    versao: r.contrato.versao,
    estado: "planejamento",
    erro: null,
    url: null,
    planejamento: { etapa: Math.min(etapa, 7), plano: etapa === 8, onda },
  };
}

/** Os apps em planejamento da pasta dos apps, em ordem de slug. */
export async function listarEmPlanejamento(pastaDosApps: string): Promise<AppEmPlanejamento[]> {
  let nomes: string[] = [];
  try {
    nomes = (await readdir(pastaDosApps, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  const saida: AppEmPlanejamento[] = [];
  for (const n of nomes.sort()) {
    const a = await lerEmPlanejamento(pastaDosApps, n);
    if (a) saida.push(a);
  }
  return saida;
}

/** "Onde estamos" do `plan/indice.md` (o formato da etapa 7 do `/spec-plan`). */
export interface OndeEstamos {
  fase: string | null;
  /** A onda ativa ("1.1"); `null` quando não há (o plano acabou, ou o índice não diz). */
  onda: string | null;
  /** A última onda concluída; `null` quando é "nenhuma". */
  ultima: string | null;
}

const VAZIO = /^(nenhuma|nenhum|-|—|)$/i;

/** Lê "Fase ativa", "Onda ativa" e "Última onda concluída" do `plan/indice.md` (o resto do texto não importa). */
export function ondaDoPlano(indice: string): OndeEstamos {
  const campo = (nome: RegExp) => {
    const m = new RegExp(`^\\s*[*-]?\\s*\\**${nome.source}\\**\\s*:\\s*\\**\\s*(.*?)\\s*\\**\\s*$`, "im").exec(indice);
    const v = (m?.[1] ?? "").replace(/[`*]/g, "").trim();
    return VAZIO.test(v) ? null : v.slice(0, 40);
  };
  return { fase: campo(/Fase ativa/), onda: campo(/Onda ativa/), ultima: campo(/[ÚU]ltima onda conclu[íi]da/) };
}

export interface PlanoDoApp extends OndeEstamos {
  slug: string;
  nome: string;
  /** A etapa da entrevista (1 a 7); 7 com o plano pronto. */
  etapa: number;
  /** O texto do `plan/indice.md`, ou `null`. */
  indice: string | null;
  /** O app já saiu do planejamento (tem `infra/`): está em construção ou pronto. */
  construcao: boolean;
}

/**
 * O `plan/indice.md` de um app (`null` se ainda não existe), com a onda ativa. Vale para o app em planejamento e para
 * o app em construção (o que já tem `infra/` e o plano: o `/construir-app` segue onda a onda). Lança 404 se a pasta não
 * é de um app com contrato válido, ou se é de um app pronto sem `spec/` nem `plan/` (o de exemplo).
 */
export async function lerPlano(pastaDosApps: string, slug: string): Promise<PlanoDoApp> {
  const nao = () => new ErroDaPonte(404, "nao_encontrado", `Nenhum app em planejamento ou em construção com o slug ${slug}.`);
  if (!SLUG_DO_APP.test(slug)) throw nao();
  const pasta = join(pastaDosApps, slug);
  let indice: string | null = null;
  try {
    indice = await readFile(join(pasta, "plan", "indice.md"), "utf8");
  } catch {
    indice = null;
  }
  const planejando = emPlanejamento(pasta, slug);
  if (!planejando && indice === null) throw nao();
  let nome = slug;
  try {
    const r = validarContrato(await readFile(join(pasta, NOME_DO_CONTRATO), "utf8"), slug);
    if (!r.ok) throw nao();
    nome = r.contrato.nome;
  } catch (e) {
    if (e instanceof ErroDaPonte) throw e;
    throw nao();
  }
  const onde = indice === null ? { fase: null, onda: null, ultima: null } : ondaDoPlano(indice);
  return { slug, nome, etapa: Math.min(etapaDoPlanejamento(pasta), 7), indice, construcao: !planejando, ...onde };
}

const realOuIgual = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};

/**
 * O caminho (absoluto, já com os links resolvidos) fica em `spec/` ou `plan/` de um app em planejamento? Devolve a
 * pasta do app, ou `null`. É a exceção da trava de caminho para a entrevista do `/spec-plan` (aprovacao.ts).
 */
export function pastaDePlanejamento(caminho: string, pastaDosApps = pastaDosAppsDoAmbiente()): string | null {
  if (!isAbsolute(caminho)) return null;
  const raiz = realOuIgual(pastaDosApps);
  const rel = relative(raiz, caminho);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  const partes = rel.split(sep);
  const [slug, sub] = partes;
  if (!slug || !sub || !(PASTAS_DO_PLANEJAMENTO as readonly string[]).includes(sub)) return null;
  if (partes.some((x) => x === ".." || x.startsWith("."))) return null;
  const pasta = join(raiz, slug);
  return emPlanejamento(pasta, slug) ? pasta : null;
}
