import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { BLOCOS as BIBLIOTECA, validarBloco } from "../../apps/blocos.ts";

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
 * | `pasta` | caminho relativo no cofre, terminando em `/` | sim |
 * | `skill` | `/nome` da skill dona (a única que escreve nas notas do app) | sim |
 * | `rotinas` | lista de ids de `.lifeos/rotinas/` | não (vazia) |
 * | `widget` | `{ largura, altura }` | não |
 * | `combinado` | o que a entrevista decidiu (livre) | não |
 * | `tela` | lista de blocos `{ bloco: <da biblioteca>, … }`, ao menos um | sim, menos num app com vista |
 * | `vista` | `true` quando há `vista.html` (a tela desenhada pelo Claude, docs/apps-vista.md) | não |
 * | `skills` | outras skills do app (`/nome`) que a vista pode pedir para rodar | não |
 */

export const BLOCOS = BIBLIOTECA;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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
    pasta: z
      .string()
      .min(1)
      .refine(
        (p) => !p.startsWith("/") && !p.includes("\\") && !p.includes("\0") && !/^[a-zA-Z]:/.test(p) && p.replace(/\/$/, "").split("/").every((s) => s !== "" && s !== ".." && !s.startsWith(".")),
        "pasta precisa ser relativa ao cofre, sem `..` e fora das pastas ocultas",
      )
      .transform((p) => (p.endsWith("/") ? p : p + "/")),
    skill: z
      .string()
      .regex(/^\/?[a-z0-9]+(?:-[a-z0-9]+)*$/, "skill no formato /nome")
      .transform((s) => (s.startsWith("/") ? s : "/" + s)),
    rotinas: z.array(z.string()).default([]),
    widget: z.object({ largura: z.number().int().positive(), altura: z.number().int().positive() }).optional(),
    combinado: z.record(z.string(), z.unknown()).optional(),
    // num app com vista, a tela desenhada fica no lugar dos blocos: a lista pode vir vazia
    tela: z.array(Bloco).default([]),
    vista: z.boolean().optional(),
  })
  .passthrough()
  .superRefine((m, ctx) => {
    if (!m.vista && m.tela.length === 0) ctx.addIssue({ code: "custom", path: ["tela"], message: "a tela precisa de ao menos um bloco" });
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
