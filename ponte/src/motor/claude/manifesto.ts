import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { BLOCOS as BIBLIOTECA, validarBloco } from "../../apps/blocos.ts";
import { PASTAS_FIXAS } from "../../cofre/caminhos.ts";
import { REGISTROS_FIXOS } from "../../indice/ler.ts";

/**
 * O manifesto de um app (prompt §8.9; o formato que `/criar-app` escreve, em `cofre-modelo/.claude/skills/criar-app`):
 * `.lifeos/apps/<slug>/app.yaml`. Um app é um manifesto, nunca código: a tela é uma lista de blocos da biblioteca fixa.
 *
 * Schema básico (a frente de apps pode acrescentar campos; `passthrough` guarda o resto):
 *
 * | Campo | Tipo | Obrigatório |
 * |---|---|---|
 * | `nome` | texto, até 28 caracteres | sim |
 * | `slug` | `a-z0-9-` (igual ao nome da pasta do manifesto) | sim |
 * | `icone` | texto (nome de ícone) | sim |
 * | `categoria` | texto | sim |
 * | `descricao` | texto, até 280 | sim |
 * | `pasta` | caminho relativo no cofre, terminando em `/` | sim, menos num app de projeto |
 * | `skill` | `/nome` da skill dona (a única que escreve nas notas do app) | sim, menos num app de projeto |
 * | `rotinas` | lista de ids de `.lifeos/rotinas/` | não (vazia) |
 * | `widget` | `{ largura, altura }` | não |
 * | `combinado` | o que a entrevista decidiu (livre) | não |
 * | `tela` | lista de blocos `{ bloco: <da biblioteca>, … }`, ao menos um | sim, menos num app com vista |
 * | `vista` | `true` quando há `vista.html` (a tela desenhada pelo Claude, docs/apps-vista.md) | não |
 * | `skills` | outras skills do app (`/nome`) que a vista pode pedir para rodar | não |
 * | `pasta_criada` | a ponte marca ao registrar: a pasta não existia (ou estava vazia) e é do app; só então excluir o app leva a pasta | não |
 * | `projeto` | o app de projeto (docs/apps-projeto.md): a pasta de código fora do cofre e os processos que a ponte liga | não |
 *
 * A `pasta` nunca é uma pasta do sistema (`PASTAS_DO_SISTEMA`), e a `skill` (e as `skills`) nunca é uma de manutenção
 * (revisão de 30/11: um app sobre `tarefas/` levava as tarefas para a lixeira ao ser excluído, e um app com
 * `skill: /aplicar-acoes` levava a skill da fila de ações).
 */

export const BLOCOS = BIBLIOTECA;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** As pastas de Registros que são de um app (Finanças e Treino, da demonstração): um app pode morar nelas. */
const REGISTROS_DE_APP = new Set(["financas", "treino"]);

/**
 * As pastas do sistema, que um app nunca toma (nem uma subpasta delas): as fixas da Memória (`entrada/`, `ideias/`),
 * `artefatos/` e as de Registros que as telas leem (`tarefas/`, `diario/`, `habitos/`, `agenda/`…).
 */
export const PASTAS_DO_SISTEMA = new Set([...PASTAS_FIXAS, "artefatos", ...REGISTROS_FIXOS.filter((p) => !REGISTROS_DE_APP.has(p))]);

/** A pasta (relativa, com ou sem `/` no fim) fica numa pasta do sistema? Sem diferenciar maiúsculas. */
export const ehPastaDoSistema = (pasta: string) => PASTAS_DO_SISTEMA.has((pasta.replace(/^\.\//, "").split("/")[0] ?? "").toLowerCase());

/** As skills de manutenção da ponte (`/aplicar-acoes`, `/espelhar-*`): não são de app nenhum. */
export const ehSkillDeManutencaoDoApp = (skill: string) => {
  const n = skill.trim().replace(/^\//, "");
  return n === "aplicar-acoes" || n.startsWith("espelhar-");
};

const Pasta = z
  .string()
  .min(1)
  .refine(
    (p) => !p.startsWith("/") && !p.includes("\\") && !p.includes("\0") && !/^[a-zA-Z]:/.test(p) && p.replace(/\/$/, "").split("/").every((s) => s !== "" && s !== ".." && !s.startsWith(".")),
    "pasta precisa ser relativa ao cofre, sem `..` e fora das pastas ocultas",
  )
  .transform((p) => (p.endsWith("/") ? p : p + "/"));
const Skill = z
  .string()
  .regex(/^\/?[a-z0-9]+(?:-[a-z0-9]+)*$/, "skill no formato /nome")
  .transform((s) => (s.startsWith("/") ? s : "/" + s));

/** O nome de um processo de um app de projeto (vira `PORTA_<NOME>` no ambiente). */
export const NOME_DO_PROCESSO = /^[a-z][a-z0-9-]{0,19}$/;
/** As portas automáticas dos processos dos apps de projeto (a escolha fica em `<dados>/apps-portas.json`). */
export const FAIXA_DE_PORTAS: readonly [number, number] = [7740, 7799];

const Rota = z
  .string()
  .max(400, "rota com mais de 400 caracteres")
  .regex(/^\/[^\s\0]*$/, "rota começa com / e não tem espaços (ex.: /, /widget, /api/saude)");

/** `~` e `~/` são a pasta pessoal; o resto precisa ser absoluto. */
const PastaDoProjeto = z
  .string()
  .trim()
  .min(1, "a pasta do projeto está vazia")
  .refine((p) => !p.includes("\0") && !p.includes("\n"), "pasta do projeto com caractere inválido")
  .transform((p) => (p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p))
  .refine((p) => isAbsolute(p), "a pasta do projeto é um caminho absoluto (ex.: /home/voce/lifeos-apps/meu-app)")
  .transform((p) => resolve(p))
  .refine((p) => p !== "/", "a pasta do projeto não pode ser a raiz do disco");

export const ProcessoDoProjeto = z
  .object({
    nome: z.string().regex(NOME_DO_PROCESSO, "nome do processo: minúsculas, números e hífens, começando por letra (até 20)"),
    comando: z
      .string()
      .trim()
      .min(1, "falta o comando do processo")
      .max(2000, "comando com mais de 2000 caracteres")
      .refine((c) => !c.includes("\0"), "comando com caractere nulo"),
    porta: z
      .union([z.literal("auto"), z.number().int().min(1024, "porta fixa de 1024 a 65535").max(65535, "porta fixa de 1024 a 65535")], {
        message: "porta: auto ou um número de 1024 a 65535",
      })
      .default("auto"),
    principal: z.boolean().optional(),
    caminho: Rota.default("/"),
    saude: Rota.optional(),
  })
  .strict();
export type ProcessoDoProjeto = z.infer<typeof ProcessoDoProjeto> & { principal: boolean };

/**
 * O bloco `projeto:` (docs/apps-projeto.md). Normaliza: `porta: auto`, `caminho: /` e `principal` em todos (o
 * primeiro, se nenhum foi marcado). A `pasta` padrão (`<LIFEOS_APPS_PASTA>/<slug>`) não é escrita aqui: a ponte resolve
 * na hora (`pastaDoProjeto`), e o registro confere que ela existe.
 */
export const ProjetoDoManifesto = z
  .object({
    pasta: PastaDoProjeto.optional(),
    processos: z.array(ProcessoDoProjeto).min(1, "o projeto precisa de ao menos um processo").max(6, "no máximo 6 processos"),
    ligar_sozinho: z.boolean().default(true),
    widget: Rota.optional(),
    tunel: z
      .object({
        processo: z.string().regex(NOME_DO_PROCESSO, "tunel.processo: o nome de um processo do app"),
        dominio: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/, "tunel.dominio: só o domínio, sem https:// (ex.: meu-app.ngrok-free.app)")
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((p, ctx) => {
    const nomes = new Set<string>();
    p.processos.forEach((x, i) => {
      if (nomes.has(x.nome)) ctx.addIssue({ code: "custom", path: ["processos", i, "nome"], message: `o nome ${x.nome} se repete: cada processo tem um nome só dele` });
      nomes.add(x.nome);
    });
    const principais = p.processos.filter((x) => x.principal === true);
    if (principais.length > 1) ctx.addIssue({ code: "custom", path: ["processos"], message: "só um processo é o principal (o que a tela mostra)" });
    const fixas = new Map<number, string>();
    for (const x of p.processos) {
      if (typeof x.porta !== "number") continue;
      if (fixas.has(x.porta)) ctx.addIssue({ code: "custom", path: ["processos"], message: `a porta ${x.porta} está em ${fixas.get(x.porta)} e em ${x.nome}` });
      fixas.set(x.porta, x.nome);
    }
    if (p.tunel && !nomes.has(p.tunel.processo)) ctx.addIssue({ code: "custom", path: ["tunel", "processo"], message: `o túnel aponta para ${p.tunel.processo}, que não é um processo do app` });
  })
  .transform((p) => {
    const i = Math.max(0, p.processos.findIndex((x) => x.principal === true));
    return { ...p, processos: p.processos.map((x, k) => ({ ...x, principal: k === i })) as ProcessoDoProjeto[] };
  });
export type ProjetoDoManifesto = z.infer<typeof ProjetoDoManifesto>;

/** A pasta de código do app de projeto: a do manifesto ou `<pastaDosApps>/<slug>`. */
export const pastaDoProjeto = (slug: string, p: Pick<ProjetoDoManifesto, "pasta">, pastaDosApps: string) => p.pasta ?? join(pastaDosApps, slug);

/** Um bloco da tela: o tipo vem da biblioteca fixa, e a forma de cada tipo (e a consulta) é a de `apps/blocos.ts`. */
export const Bloco = z
  .object({
    bloco: z.enum(BLOCOS, { message: `bloco fora da biblioteca (use um de: ${BLOCOS.join(", ")})` }),
  })
  .passthrough()
  .superRefine((b, ctx) => {
    const v = validarBloco(b);
    if (!v.ok) for (const m of v.motivos) ctx.addIssue({ code: "custom", message: m });
  });

export const Manifesto = z
  .object({
    nome: z.string().min(1, "falta o nome").max(28, "nome com mais de 28 caracteres"),
    slug: z.string().regex(SLUG, "slug só com minúsculas, números e hífens"),
    icone: z.string().min(1, "falta o ícone"),
    categoria: z.string().min(1, "falta a categoria"),
    descricao: z.string().min(1, "falta a descrição").max(280, "descrição com mais de 280 caracteres"),
    // num app de projeto, a pasta de notas e a skill dona podem faltar (o app é o código, fora do cofre)
    pasta: Pasta.optional(),
    skill: Skill.optional(),
    rotinas: z.array(z.string()).default([]),
    widget: z.object({ largura: z.number().int().positive(), altura: z.number().int().positive() }).optional(),
    combinado: z.record(z.string(), z.unknown()).optional(),
    // num app com vista, a tela desenhada fica no lugar dos blocos: a lista pode vir vazia
    tela: z.array(Bloco).default([]),
    vista: z.boolean().optional(),
    pasta_criada: z.boolean().optional(),
    projeto: ProjetoDoManifesto.optional(),
  })
  .passthrough()
  .superRefine((m, ctx) => {
    if (!m.projeto && m.pasta === undefined) ctx.addIssue({ code: "custom", path: ["pasta"], message: "falta a pasta das notas do app (ex.: clima/)" });
    if (!m.projeto && m.skill === undefined) ctx.addIssue({ code: "custom", path: ["skill"], message: "falta a skill dona do app (ex.: /clima)" });
    // a tela de um app de projeto é o próprio app web; num app com vista, a vista desenhada
    if (!m.vista && !m.projeto && m.tela.length === 0) ctx.addIssue({ code: "custom", path: ["tela"], message: "a tela precisa de ao menos um bloco" });
    if (m.pasta !== undefined && ehPastaDoSistema(m.pasta)) {
      ctx.addIssue({ code: "custom", path: ["pasta"], message: `${m.pasta} é uma pasta do sistema (${[...PASTAS_DO_SISTEMA].join(", ")}): um app usa uma pasta própria` });
    }
    if (m.skill !== undefined && ehSkillDeManutencaoDoApp(m.skill)) ctx.addIssue({ code: "custom", path: ["skill"], message: `${m.skill} é uma skill de manutenção do LifeOS: não é de app nenhum` });
    const outras = Array.isArray(m.skills) ? m.skills.filter((x): x is string => typeof x === "string") : [];
    for (const x of outras.filter(ehSkillDeManutencaoDoApp)) ctx.addIssue({ code: "custom", path: ["skills"], message: `${x} é uma skill de manutenção do LifeOS: não é de app nenhum` });
  });
export type Manifesto = z.infer<typeof Manifesto>;

export const caminhoDoManifesto = (slug: string) => `.lifeos/apps/${slug}/app.yaml`;

export function validarManifesto(dado: unknown): { ok: true; manifesto: Manifesto } | { ok: false; motivos: string[] } {
  const r = Manifesto.safeParse(dado);
  if (r.success) return { ok: true, manifesto: r.data };
  return { ok: false, motivos: r.error.issues.map((i) => `${i.path.join(".") || "manifesto"}: ${i.message}`) };
}

export function lerYaml(texto: string): unknown {
  return parse(texto);
}

export function escreverYaml(m: Manifesto): string {
  return stringify(m);
}

export interface DonoDeApp {
  slug: string;
  nome: string;
  /** Relativa ao cofre, terminando em `/`. */
  pasta: string;
  /** `/nome` da skill dona. */
  skill: string;
}

/**
 * De quem é cada pasta de app, para o gancho `PreToolUse`. Lê só `pasta` e `skill` do YAML, **mesmo que o resto do
 * manifesto esteja inválido**: um manifesto quebrado não pode tirar a proteção das notas do app.
 */
export async function lerDonos(raiz: string): Promise<DonoDeApp[]> {
  const pasta = join(raiz, ".lifeos", "apps");
  let nomes: string[];
  try {
    nomes = await readdir(pasta);
  } catch {
    return [];
  }
  const donos: DonoDeApp[] = [];
  for (const slug of nomes) {
    let bruto: unknown;
    try {
      bruto = lerYaml(await readFile(join(pasta, slug, "app.yaml"), "utf8"));
    } catch {
      continue;
    }
    const o = (bruto ?? {}) as Record<string, unknown>;
    if (typeof o.pasta !== "string" || !o.pasta.trim()) continue;
    const p = o.pasta.trim().replace(/^\.\//, "").replace(/\/+$/, "") + "/";
    const skill = typeof o.skill === "string" && o.skill.trim() ? "/" + o.skill.trim().replace(/^\//, "") : "/" + slug;
    donos.push({ slug, nome: typeof o.nome === "string" ? o.nome : slug, pasta: p, skill });
  }
  return donos;
}

/** Os manifestos válidos que existem no cofre. */
export async function lerManifestos(raiz: string): Promise<Manifesto[]> {
  const pasta = join(raiz, ".lifeos", "apps");
  let nomes: string[];
  try {
    nomes = await readdir(pasta);
  } catch {
    return [];
  }
  const lista: Manifesto[] = [];
  for (const n of nomes) {
    try {
      const v = validarManifesto(lerYaml(await readFile(join(pasta, n, "app.yaml"), "utf8")));
      if (v.ok) lista.push(v.manifesto);
    } catch {
      /* manifesto ilegível: não protege nada, e a tela de Apps mostra o problema */
    }
  }
  return lista;
}

/** O que excluir um app leva: lido campo a campo, para valer também num manifesto inválido (revisão de 30/11). */
export interface PartesDoApp {
  /** Relativa ao cofre, terminando em `/`, ou `null` se o YAML não tem uma pasta que valha. */
  pasta: string | null;
  /** `/nome`, ou `null`. */
  skill: string | null;
  /** As outras skills do app (`skills`). */
  skills: string[];
  rotinas: string[];
  pasta_criada: boolean;
}

export function partesDoApp(bruto: unknown): PartesDoApp {
  const o = (bruto && typeof bruto === "object" && !Array.isArray(bruto) ? bruto : {}) as Record<string, unknown>;
  const pasta = Pasta.safeParse(typeof o.pasta === "string" ? o.pasta.trim().replace(/^\.\//, "") : undefined);
  const skill = Skill.safeParse(typeof o.skill === "string" ? o.skill.trim() : undefined);
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return {
    pasta: pasta.success ? pasta.data : null,
    skill: skill.success ? skill.data : null,
    skills: lista(o.skills).flatMap((x) => {
      const r = Skill.safeParse(x.trim());
      return r.success ? [r.data] : [];
    }),
    rotinas: lista(o.rotinas).filter((r) => SLUG.test(r)),
    pasta_criada: o.pasta_criada === true,
  };
}

/** A pasta não tem nenhum arquivo além de `CLAUDE.md` (e dos ocultos), em nenhum nível? Não existir conta como vazia. */
async function vazia(abs: string): Promise<boolean> {
  let itens;
  try {
    itens = await readdir(abs, { withFileTypes: true });
  } catch {
    return true;
  }
  for (const i of itens) {
    if (i.name.startsWith(".")) continue;
    if (i.isDirectory()) {
      if (!(await vazia(join(abs, i.name)))) return false;
    } else if (!/^CLAUDE(\.local)?\.md$/i.test(i.name)) return false;
  }
  return true;
}

/**
 * O `pasta_criada` de um registro: quem registra nunca escolhe (o que vem no manifesto é ignorado). Registrar de novo
 * o mesmo app na mesma pasta guarda o que já estava (a pasta agora tem as notas do app); numa pasta nova, vale se ela
 * não existia ou estava vazia. Só uma pasta criada pelo app vai junto quando o app é excluído.
 */
export async function pastaCriadaAoRegistrar(raiz: string, slug: string, pasta: string): Promise<boolean> {
  let anterior: PartesDoApp | null = null;
  try {
    anterior = partesDoApp(lerYaml(await readFile(join(raiz, caminhoDoManifesto(slug)), "utf8")));
  } catch {
    /* app novo (ou manifesto ilegível): decide pela pasta */
  }
  const mesma = (a: string | null) => (a ?? "").replace(/\/+$/, "").toLowerCase() === pasta.replace(/\/+$/, "").toLowerCase();
  if (anterior && mesma(anterior.pasta)) return anterior.pasta_criada;
  return vazia(join(raiz, ...pasta.split("/").filter(Boolean)));
}
