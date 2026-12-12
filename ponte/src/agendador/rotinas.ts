import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Document, isScalar, parseDocument } from "yaml";
import { z } from "zod";
import { Modelo } from "../contrato/execucao.ts";
import { conflito, invalido, naoAchou } from "../nucleo/erros.ts";
import { normalizarQuando, Quando, quandoParaCron } from "./quando.ts";

/**
 * As rotinas no cofre: `<cofre>/.lifeos/rotinas/<id>.yaml` (o arquivo é a fonte da verdade; o SQLite só guarda o
 * estado do agendador). Formato combinado com a frente semente:
 *
 * ```yaml
 * nome: Resumo do dia
 * skill: /resumo-do-dia          # o prompt
 * quando: { frequencia: diaria, hora: "07:00" }
 * cron: "0 7 * * *"              # derivado de `quando` (a ponte reescreve)
 * modelo: sonnet                 # o modelo é da rotina, nunca da skill
 * livre: [Read, mcp__claude_ai_Google_Calendar__list_events]
 * aprovacao: []
 * nunca: []
 * avisa: Entregas
 * ligada: false
 * perdida: rodar                 # rodar | pular
 * ```
 *
 * `livre`, `aprovacao` e `nunca` aceitam o nome de uma ferramenta (`mcp__srv__ferramenta`, `Bash(git log *)`), um
 * texto para a tela ("Ler a agenda") ou os dois: `{ txt: "Ler a agenda", ferramenta: "mcp__…" }`. Só as ferramentas
 * entram nas colunas de permissão da execução; a tela mostra o texto.
 *
 * `teto_usd` (de antes de 12/12, quando a rotina tinha teto por execução) continua sendo aceito na leitura, com
 * qualquer valor, e é ignorado: desde então nenhuma rotina tem teto de uso. Não é mais escrito numa rotina nova.
 */

const minusculo = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : v);

export const AcaoDaRotina = z.union([
  z.string().min(1),
  z.object({ txt: z.string().optional(), ferramenta: z.string().optional() }).passthrough(),
]);
export type AcaoDaRotina = z.infer<typeof AcaoDaRotina>;

const acoes = z.array(AcaoDaRotina).nullable().default([]).transform((v) => v ?? []);

export const Rotina = z
  .object({
    nome: z.string().min(1, "dê um nome à rotina"),
    skill: z.string().min(1, "diga qual skill a rotina roda (ex.: /resumo-do-dia)"),
    quando: Quando,
    cron: z.string().optional(),
    modelo: z.preprocess(minusculo, Modelo).default("sonnet"),
    livre: acoes,
    aprovacao: acoes,
    nunca: acoes,
    avisa: z.union([z.string(), z.array(z.string())]).default("Só no LifeOS"),
    ligada: z.boolean().default(false),
    perdida: z.preprocess(minusculo, z.enum(["rodar", "pular"])).default("rodar"),
    descricao: z.string().optional(),
    tipo: z.enum(["ativa", "passiva"]).optional(),
  })
  .passthrough();
export type Rotina = z.infer<typeof Rotina>;

export interface RotinaLida {
  id: string;
  /** Relativo ao cofre, com `/`. */
  arquivo: string;
  texto: string;
  mtime: number;
  /** A rotina validada, com `cron` derivado de `quando`. Ausente quando o arquivo é inválido. */
  dado?: Rotina & { cron: string };
  /** O motivo, em português, quando o arquivo não vale. */
  erro?: string;
}

export const ID_DE_ROTINA = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PARECE_FERRAMENTA = /^(\*|mcp__[\w.-]+(__[\w.*-]+)?\*?|[A-Z][A-Za-z]+\*?(\(.*\))?)$/;

/** O texto de uma ação, para a tela. */
export function textoDaAcao(a: AcaoDaRotina): string {
  if (typeof a === "string") return a;
  return String(a.txt ?? a.ferramenta ?? "");
}

/** A regra de ferramenta de uma ação, se houver (o texto livre não vira permissão). */
export function regraDaAcao(a: AcaoDaRotina): string | null {
  if (typeof a === "string") return PARECE_FERRAMENTA.test(a.trim()) ? a.trim() : null;
  return typeof a.ferramenta === "string" && a.ferramenta ? a.ferramenta : null;
}

export function slugDe(nome: string): string {
  const s = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^\//, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return s || "rotina";
}

function motivoDoZod(e: z.ZodError): string {
  return e.issues.map((i) => `${i.path.join(".") || "rotina"}: ${i.message}`).join("; ");
}

/** Valida um objeto de rotina e deriva o `cron`. Lança `invalido` com a mensagem pronta para o toast. */
export function validarRotina(obj: unknown): Rotina & { cron: string } {
  const r = Rotina.safeParse(obj);
  if (!r.success) throw invalido(`Rotina inválida: ${motivoDoZod(r.error)}.`);
  const quando = normalizarQuando(r.data.quando);
  return { ...r.data, quando, cron: quandoParaCron(quando) };
}

/** Grava sem deixar arquivo pela metade: escreve ao lado (arquivo oculto) e renomeia. */
export function gravarAtomico(caminho: string, texto: string) {
  const tmp = join(caminho, "..", `.${caminho.split("/").pop()}.${randomBytes(4).toString("hex")}.tmp`);
  writeFileSync(tmp, texto, "utf8");
  try {
    renameSync(tmp, caminho);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {
      /* já foi */
    }
    throw e;
  }
}

/**
 * `hora` e `cron` sempre entre aspas: leitores de YAML 1.1 (e o js-yaml do gray-matter) leem `10:30` sem aspas como
 * número sexagesimal, e um cron que começa com `*` seria um alias.
 */
function aspas(doc: Document) {
  for (const caminho of [["hora"], ["quando", "hora"], ["cron"]]) {
    const no = doc.getIn(caminho, true);
    if (isScalar(no) && typeof no.value === "string") no.type = "QUOTE_DOUBLE";
  }
}

/** Os campos que não se escrevem mais (o `teto_usd` de antes de 12/12): um arquivo antigo pode tê-los, e eles ficam lá. */
const CAMPOS_ANTIGOS = ["teto_usd"];
const semCamposAntigos = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([k]) => !CAMPOS_ANTIGOS.includes(k)));

/** A ordem das chaves num arquivo novo, para ficar legível. */
const ORDEM = ["nome", "descricao", "tipo", "skill", "quando", "cron", "modelo", "livre", "aprovacao", "nunca", "avisa", "ligada", "perdida"];

export class RepositorioDeRotinas {
  readonly pasta: string;

  constructor(private readonly raizDoCofre: string) {
    this.pasta = join(raizDoCofre, ".lifeos", "rotinas");
  }

  private arquivoDe(id: string): string | null {
    for (const ext of [".yaml", ".yml"]) {
      const c = join(this.pasta, id + ext);
      if (existsSync(c)) return c;
    }
    return null;
  }

  /**
   * O arquivo da rotina relativo ao cofre (`.lifeos/rotinas/<id>.yaml` ou `.yml`, o que existe; o `.yaml` primeiro,
   * como `listar`), ou `null`. Excluir uma rotina vai por aqui: fixar `.yaml` deixava a `.yml` para trás.
   */
  arquivoNoCofre(id: string): string | null {
    if (!ID_DE_ROTINA.test(id)) return null;
    const c = this.arquivoDe(id);
    return c ? `.lifeos/rotinas/${c.split("/").pop()}` : null;
  }

  private nomesDeArquivo(): string[] {
    if (!existsSync(this.pasta)) return [];
    return readdirSync(this.pasta)
      .filter((f) => /\.ya?ml$/.test(f) && !f.startsWith(".") && ID_DE_ROTINA.test(f.replace(/\.ya?ml$/, "")))
      .sort();
  }

  /** Nomes, tamanhos e datas: muda quando algum arquivo muda (para não recarregar à toa). */
  assinatura(): string {
    return this.nomesDeArquivo()
      .map((f) => {
        try {
          const s = statSync(join(this.pasta, f));
          return `${f}:${s.size}:${s.mtimeMs}`;
        } catch {
          return f;
        }
      })
      .join("|");
  }

  listar(): RotinaLida[] {
    const vistos = new Set<string>();
    const saida: RotinaLida[] = [];
    for (const f of this.nomesDeArquivo()) {
      const id = f.replace(/\.ya?ml$/, "");
      if (vistos.has(id)) continue; // `x.yaml` e `x.yml`: vale o primeiro
      vistos.add(id);
      const lida = this.lerArquivo(id, join(this.pasta, f));
      if (lida) saida.push(lida);
    }
    return saida;
  }

  obter(id: string): RotinaLida | null {
    if (!ID_DE_ROTINA.test(id)) return null;
    const c = this.arquivoDe(id);
    return c ? this.lerArquivo(id, c) : null;
  }

  private lerArquivo(id: string, caminho: string): RotinaLida | null {
    let texto: string;
    let mtime: number;
    try {
      texto = readFileSync(caminho, "utf8");
      mtime = statSync(caminho).mtimeMs;
    } catch {
      return null; // apagado entre o readdir e a leitura
    }
    const arquivo = `.lifeos/rotinas/${caminho.split("/").pop()}`;
    const doc = parseDocument(texto);
    if (doc.errors.length) return { id, arquivo, texto, mtime, erro: `YAML inválido: ${doc.errors[0]!.message.split("\n")[0]}` };
    try {
      return { id, arquivo, texto, mtime, dado: validarRotina(doc.toJS()) };
    } catch (e) {
      return { id, arquivo, texto, mtime, erro: (e as Error).message };
    }
  }

  /** Cria `<id>.yaml`. O id sai do nome (ou do `id` pedido), sem colidir com um existente. */
  criar(obj: Record<string, unknown>, idPedido?: string): RotinaLida {
    const r = validarRotina(semCamposAntigos(obj));
    let id = idPedido ?? slugDe(r.nome);
    if (!ID_DE_ROTINA.test(id)) throw invalido("O id da rotina usa só letras minúsculas, números e hífen.");
    if (idPedido && this.arquivoDe(id)) throw conflito(`Já existe uma rotina com o id ${id}.`);
    for (let n = 2; this.arquivoDe(id); n++) id = `${slugDe(r.nome).slice(0, 56)}-${n}`;
    const ordenado: Record<string, unknown> = {};
    for (const k of ORDEM) if ((r as Record<string, unknown>)[k] !== undefined) ordenado[k] = (r as Record<string, unknown>)[k];
    for (const [k, v] of Object.entries(r)) if (!(k in ordenado) && v !== undefined) ordenado[k] = v;
    const doc = new Document(ordenado);
    aspas(doc);
    mkdirSync(this.pasta, { recursive: true });
    gravarAtomico(join(this.pasta, `${id}.yaml`), doc.toString({ lineWidth: 0 }));
    return this.obter(id)!;
  }

  /**
   * Muda campos de uma rotina existente, preservando os comentários e a ordem do arquivo. Valida o resultado
   * inteiro antes de gravar e reescreve o `cron` a partir do `quando`.
   */
  atualizar(id: string, patch: Record<string, unknown>): RotinaLida {
    const atual = this.obter(id);
    if (!atual) throw naoAchou("Essa rotina não existe. Ela pode ter sido apagada, ou o endereço mudou.");
    const caminho = this.arquivoDe(id)!;
    const doc = parseDocument(atual.texto);
    if (doc.errors.length) throw invalido(`O arquivo ${atual.arquivo} tem YAML inválido; corrija à mão antes de editar pela tela.`);
    for (const [k, v] of Object.entries(semCamposAntigos(patch))) {
      if (v === undefined) continue;
      if (v === null) doc.delete(k);
      else doc.set(k, v);
    }
    const r = validarRotina(doc.toJS());
    if (patch.quando !== undefined) doc.set("quando", doc.createNode(r.quando));
    if (patch.modelo !== undefined) doc.set("modelo", r.modelo);
    if (patch.perdida !== undefined) doc.set("perdida", r.perdida);
    if (doc.get("cron") !== r.cron) doc.set("cron", r.cron);
    aspas(doc);
    gravarAtomico(caminho, doc.toString({ lineWidth: 0 }));
    return this.obter(id)!;
  }
}
