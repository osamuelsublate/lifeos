import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { analisarNota } from "../cofre/formato.ts";
import { invalido } from "../nucleo/erros.ts";

/**
 * As skills do cofre: `<cofre>/.claude/skills/<nome>/SKILL.md`. A ponte só lê os arquivos (não gasta nada) e grava
 * quando você edita na tela (tipo A).
 *
 * Convenção do LifeOS no `SKILL.md`: frontmatter com `name`, `description` e `allowed-tools`, **sem** `model` nem
 * `effort` (a skill não tem modelo: é de quem dispara); no corpo, as seções `## Lê` e `## Escreve` (listas de
 * caminhos entre crases), e opcionalmente `## Regras` e `## Exemplos`.
 */

export const NOME_DE_SKILL = /^[a-z0-9][a-z0-9-]{0,63}$/;

export interface SkillLida {
  slug: string;
  /** Relativo ao cofre, com `/`. */
  caminho: string;
  texto: string;
  fm: Record<string, unknown>;
  corpo: string;
  mtime: number;
}

export interface Permissao {
  con: string;
  acao: string;
  regra: "livre" | "aprova" | "nunca";
}

export interface SkillAnalisada {
  nome: string;
  desc: string;
  quando: string;
  ferramentas: string[];
  proibidas: string[];
  conectores: string[];
  le: string[];
  escreve: string[];
  regras: string[];
  exemplos: string[];
  perms: Permissao[];
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const pastaDasSkills = (raizDoCofre: string) => join(raizDoCofre, ".claude", "skills");
export const caminhoDaSkill = (slug: string) => `.claude/skills/${slug}/SKILL.md`;

/** Tira a barra e confere o nome. */
export function slugDaSkill(nome: string): string {
  // o Fastify já decodifica o parâmetro: decodificar de novo dava URIError (500) com "%"
  const s = nome.trim().replace(/^\/+/, "");
  if (!NOME_DE_SKILL.test(s)) throw invalido("O nome da skill usa só letras minúsculas, números e hífen (ex.: resumo-do-dia).");
  return s;
}

export function lerSkill(raizDoCofre: string, slug: string): SkillLida | null {
  if (!NOME_DE_SKILL.test(slug)) return null;
  const arq = join(pastaDasSkills(raizDoCofre), slug, "SKILL.md");
  let texto: string;
  let mtime: number;
  try {
    texto = readFileSync(arq, "utf8");
    mtime = statSync(arq).mtimeMs;
  } catch {
    return null;
  }
  const { fm, corpo } = analisarNota(texto);
  return { slug, caminho: caminhoDaSkill(slug), texto, fm, corpo, mtime };
}

/** Todas as skills, em ordem de nome. Pastas que começam com `_` (ex.: `_arquivo/`) ou `.` ficam de fora. */
export function listarSkills(raizDoCofre: string): SkillLida[] {
  const pasta = pastaDasSkills(raizDoCofre);
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith(".") && NOME_DE_SKILL.test(d.name))
    .map((d) => lerSkill(raizDoCofre, d.name))
    .filter((s): s is SkillLida => s !== null)
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

/** `allowed-tools` vem como lista YAML ou como texto ("Read, Grep, Bash(git log *)"). Vírgulas dentro de () ficam. */
export function ferramentasDe(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap((v) => ferramentasDe(v));
  if (typeof valor !== "string") return [];
  const saida: string[] = [];
  let atual = "";
  let fundo = 0;
  for (const c of valor) {
    if (c === "(") fundo++;
    if (c === ")") fundo = Math.max(0, fundo - 1);
    if (fundo === 0 && (c === "," || /\s/.test(c))) {
      if (atual.trim()) saida.push(atual.trim());
      atual = "";
      continue;
    }
    atual += c;
  }
  if (atual.trim()) saida.push(atual.trim());
  return saida;
}

/** Os nomes que a tela já conhece (`CONECTOR_IC` em `assets/dados/skills.js`). */
const CONECTORES_CONHECIDOS: Record<string, string> = {
  google_calendar: "Google Agenda",
  "google-calendar": "Google Agenda",
  "google-agenda": "Google Agenda",
  google_agenda: "Google Agenda",
  gcal: "Google Agenda",
  gmail: "Gmail",
  telegram: "Telegram",
  playwright: "Navegador",
  navegador: "Navegador",
  browser: "Navegador",
  "claude-in-chrome": "Navegador",
};

/** `mcp__claude_ai_Google_Calendar__list_events` → "Google Agenda". As ferramentas do próprio LifeOS não contam. */
export function nomeDoConector(ferramenta: string): string | null {
  const m = /^mcp__(.+?)(?:__.*)?$/.exec(ferramenta);
  if (!m) return null;
  const servidor = m[1]!.replace(/^claude_ai_/, "");
  if (servidor === "lifeos") return null;
  return CONECTORES_CONHECIDOS[servidor.toLowerCase()] ?? servidor.replace(/[_-]+/g, " ").trim();
}

/** A ação de uma ferramenta, em português simples, para as listas de permissão. */
export function acaoDaFerramenta(f: string): string {
  const fixas: Record<string, string> = {
    Read: "Ler as notas",
    Grep: "Buscar nas notas",
    Glob: "Achar arquivos nas notas",
    Edit: "Editar notas",
    Write: "Escrever notas",
    Bash: "Rodar comandos no terminal",
    WebFetch: "Abrir páginas da web",
    WebSearch: "Pesquisar na web",
    TodoWrite: "Anotar os passos",
    mcp__lifeos__entregar: "Publicar o resultado em Entregas",
    mcp__lifeos__notificar: "Notificar você",
    mcp__lifeos__propor: "Propor mudanças nas notas",
    mcp__lifeos__publicar_artefato: "Publicar um artefato",
    mcp__lifeos__acao_resultado: "Confirmar uma ação na agenda ou no e-mail",
    mcp__lifeos__tarefas_criar: "Criar tarefas",
  };
  const nome = f.replace(/\(.*\)$/, "");
  if (fixas[f]) return fixas[f];
  if (fixas[nome]) return f === nome ? fixas[nome] : `${fixas[nome]}: ${f.slice(nome.length + 1, -1)}`;
  const m = /^mcp__.+?__(.+)$/.exec(f);
  if (m) return m[1]!.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  return f;
}

/** Os itens de lista de uma seção `## Título` (até o próximo título do mesmo nível ou acima). */
export function itensDaSecao(corpo: string, titulos: string[]): string[] {
  const alvo = new Set(titulos.map(semAcento));
  const linhas = corpo.split(/\r?\n/);
  const saida: string[] = [];
  let nivel = 0;
  let dentro = false;
  let cerca = false;
  for (const l of linhas) {
    if (/^\s*(```|~~~)/.test(l)) cerca = !cerca;
    if (cerca) continue;
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (h) {
      const n = h[1]!.length;
      if (dentro && n <= nivel) dentro = false;
      if (!dentro && alvo.has(semAcento(h[2]!).replace(/[:.]$/, "").trim())) {
        dentro = true;
        nivel = n;
      }
      continue;
    }
    if (!dentro) continue;
    const item = /^\s{0,3}(?:[-*+]|\d+[.)])\s+(.+)$/.exec(l);
    if (item) saida.push(item[1]!.trim());
    else if (/^\s{2,}\S/.test(l) && saida.length) saida[saida.length - 1] += " " + l.trim(); // continuação do item
  }
  return saida;
}

/** De "`agenda/` e `hoje/tarefas.md` (as de hoje)" tira os caminhos entre crases; sem crase, o texto todo. */
export function caminhosDoItem(item: string): string[] {
  const entre = [...item.matchAll(/`([^`]+)`/g)].map((m) => m[1]!.trim()).filter(Boolean);
  return entre.length ? entre : [item.replace(/\s+—.*$/, "").trim()];
}

const unicos = (xs: string[]) => [...new Set(xs)];

/** "… Use pela rotina das 07:00 ou quando …" → "Use pela rotina das 07:00 ou quando …". */
function quandoUsar(fm: Record<string, unknown>, desc: string): string {
  if (typeof fm.when_to_use === "string" && fm.when_to_use.trim()) return fm.when_to_use.trim();
  const i = desc.search(/\bUse (quando|pela|pelo|no|na|nos|nas|antes|depois|sempre|toda|todo|para)\b/);
  return i > 0 ? desc.slice(i).trim() : desc;
}

export function analisarSkill(s: SkillLida): SkillAnalisada {
  const fm = s.fm;
  const desc = typeof fm.description === "string" ? fm.description.trim() : "";
  const ferramentas = ferramentasDe(fm["allowed-tools"]);
  const proibidas = ferramentasDe(fm["disallowed-tools"]);
  const le: string[] = [];
  const escreve: string[] = [];
  for (const it of itensDaSecao(s.corpo, ["Lê", "Le", "O que lê"])) le.push(...caminhosDoItem(it));
  for (const it of itensDaSecao(s.corpo, ["Escreve", "O que escreve"])) escreve.push(...caminhosDoItem(it));
  // uma seção única "Arquivos" (ou "Lê / Escreve"), com itens "Lê: …" e "Escreve: …"
  for (const it of itensDaSecao(s.corpo, ["Arquivos", "Lê / Escreve", "Le / Escreve", "Lê e escreve"])) {
    const m = /^(l[eê]|escreve)\s*:\s*(.+)$/i.exec(it);
    if (m) (semAcento(m[1]!) === "le" ? le : escreve).push(...caminhosDoItem(m[2]!));
  }
  const tiraCrase = (t: string) => t.replace(/^`(.+)`$/, "$1");
  const perms: Permissao[] = [
    ...ferramentas.filter((f) => f.startsWith("mcp__")).map((f): Permissao => ({ con: nomeDoConector(f) ?? "Memória", acao: acaoDaFerramenta(f), regra: "livre" })),
    ...proibidas.map((f): Permissao => ({ con: nomeDoConector(f) ?? "Memória", acao: acaoDaFerramenta(f), regra: "nunca" })),
  ];
  return {
    nome: `/${s.slug}`,
    desc,
    quando: quandoUsar(fm, desc),
    ferramentas,
    proibidas,
    conectores: unicos(ferramentas.map(nomeDoConector).filter((c): c is string => c !== null)),
    le: unicos(le),
    escreve: unicos(escreve),
    regras: itensDaSecao(s.corpo, ["Regras"]),
    exemplos: itensDaSecao(s.corpo, ["Exemplos", "Jeitos de pedir"]).map(tiraCrase),
    perms,
  };
}

/**
 * Confere um `SKILL.md` antes de gravar. Recusa `model` e `effort` no frontmatter (regra 6 do produto: a skill não
 * tem modelo) e um `name` diferente da pasta.
 */
export function validarSkill(texto: string, slug: string): { fm: Record<string, unknown>; corpo: string } {
  if (typeof texto !== "string" || !texto.trim()) throw invalido("O SKILL.md não pode ficar vazio.");
  if (!/^---\r?\n/.test(texto)) throw invalido("O SKILL.md começa pelo cabeçalho entre --- (name, description, allowed-tools).");
  const { fm, corpo } = analisarNota(texto);
  if (fm.__frontmatter_invalido) throw invalido("O cabeçalho do SKILL.md (entre ---) não é YAML válido.");
  const proibidos = ["model", "effort"].filter((k) => k in fm);
  if (proibidos.length) {
    throw invalido(
      `Skill não tem modelo: tire ${proibidos.map((k) => `\`${k}\``).join(" e ")} do cabeçalho. ` +
        "Quem escolhe o modelo é quem dispara: o seletor do chat, no pedido avulso, ou o campo da rotina.",
    );
  }
  if (fm.name !== undefined && fm.name !== slug) throw invalido(`O name do cabeçalho (${String(fm.name)}) precisa ser igual ao nome da pasta (${slug}).`);
  if (typeof fm.description !== "string" || !fm.description.trim()) throw invalido("Falta a description no cabeçalho: é por ela que o Claude escolhe a skill.");
  return { fm, corpo };
}

export function garantirPastaDaSkill(raizDoCofre: string, slug: string): string {
  const pasta = join(pastaDasSkills(raizDoCofre), slug);
  mkdirSync(pasta, { recursive: true });
  return join(pasta, "SKILL.md");
}
