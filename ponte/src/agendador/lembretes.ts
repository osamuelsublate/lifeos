import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { analisarNota } from "../cofre/formato.ts";
import type { ServicoNotificacoes } from "../contrato/servicos.ts";
import type { Banco } from "../db/index.ts";
import { instanteNoFuso, normalizarHora } from "./quando.ts";

/**
 * Lembretes de tarefa: a tarefa com `lembrete` (minutos antes de `data` + `hora`; 0 = na hora) vira uma notificação
 * na hora certa. Tarefa sem `hora` usa 09:00. Cada (tarefa, horário-alvo) avisa uma vez só (`lembretes_disparados`).
 *
 * As tarefas vêm de `ctx.servicos.get("tarefas")` quando ele oferece `listar()`; senão, dos arquivos
 * `tarefas/**\/*.md` do cofre (com cache por data de modificação).
 *
 * Os adiados do e-mail ficam com a frente de integrações.
 */

export interface TarefaComLembrete {
  id: string;
  titulo: string;
  data: string;
  hora: string | null;
  lembrete: number;
}

/** Lembrete que passou há mais disto (a ponte estava desligada) não avisa mais. */
export const JANELA_DO_LEMBRETE_MS = 60 * 60 * 1000;

interface ContextoDosLembretes {
  config: { pastaDoCofre: string; fuso: string };
  db: Banco;
  servicos: Map<string, unknown>;
}

const dataISO = (v: unknown): string | null => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  return null;
};

/** De um frontmatter (ou objeto da API de tarefas) para o que o lembrete precisa; null se não tem lembrete. */
export function tarefaComLembrete(o: Record<string, unknown>, idPadrao: string): TarefaComLembrete | null {
  const fm = (o.fm && typeof o.fm === "object" ? o.fm : o) as Record<string, unknown>;
  if (fm.tipo !== undefined && fm.tipo !== "tarefa") return null;
  if (fm.feita === true || fm.descartada === true) return null;
  const lembrete = typeof fm.lembrete === "number" ? fm.lembrete : typeof fm.lembrete === "string" && fm.lembrete !== "" ? Number(fm.lembrete) : NaN;
  if (!Number.isFinite(lembrete) || lembrete < 0) return null;
  const data = dataISO(fm.data);
  if (!data) return null;
  return {
    id: String(fm.id ?? o.id ?? idPadrao),
    titulo: String(fm.titulo ?? fm.txt ?? o.titulo ?? "Tarefa"),
    data,
    hora: normalizarHora(fm.hora) ?? null,
    lembrete,
  };
}

/** O instante em que o lembrete toca. */
export function alvoDoLembrete(t: TarefaComLembrete, fuso: string): number {
  return instanteNoFuso(t.data, t.hora ?? "09:00", fuso) - t.lembrete * 60_000;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function antecedencia(min: number): string {
  if (min === 0) return "Agora";
  if (min % 1440 === 0) return min === 1440 ? "Amanhã" : `Em ${min / 1440} dias`;
  if (min % 60 === 0) return `Em ${min / 60} h`;
  return `Em ${min} min`;
}

export function textoDoLembrete(t: TarefaComLembrete): string {
  return `<b>${esc(t.titulo)}</b><br>${antecedencia(t.lembrete)}${t.hora ? ` · ${t.hora}` : ""}`;
}

export class Lembretes {
  private cache = new Map<string, { mtime: number; tarefa: TarefaComLembrete | null }>();
  private relogio?: ReturnType<typeof setInterval>;

  constructor(
    private readonly ctx: ContextoDosLembretes,
    private readonly op: { agora: () => number; log: { error: (o: unknown, m?: string) => void } },
  ) {}

  iniciar(intervaloMs = 30_000) {
    this.parar();
    this.relogio = setInterval(() => void this.verificar().catch((e) => this.op.log.error(e, "lembretes")), intervaloMs);
    this.relogio.unref?.();
  }

  parar() {
    if (this.relogio) clearInterval(this.relogio);
    this.relogio = undefined;
  }

  async tarefas(): Promise<TarefaComLembrete[]> {
    const s = this.ctx.servicos.get("tarefas") as { listar?: () => unknown } | undefined;
    if (s && typeof s.listar === "function") {
      const lista = (await s.listar()) as unknown;
      if (Array.isArray(lista)) {
        return lista
          .map((o, i) => (o && typeof o === "object" ? tarefaComLembrete(o as Record<string, unknown>, `tarefa-${i}`) : null))
          .filter((t): t is TarefaComLembrete => t !== null);
      }
    }
    return this.tarefasDosArquivos();
  }

  private tarefasDosArquivos(): TarefaComLembrete[] {
    const raiz = join(this.ctx.config.pastaDoCofre, "tarefas");
    if (!existsSync(raiz)) return [];
    const vistos = new Set<string>();
    const saida: TarefaComLembrete[] = [];
    const andar = (pasta: string) => {
      let itens: import("node:fs").Dirent[];
      try {
        itens = readdirSync(pasta, { withFileTypes: true });
      } catch {
        return;
      }
      for (const it of itens) {
        if (it.name.startsWith(".")) continue;
        const c = join(pasta, it.name);
        if (it.isDirectory()) andar(c);
        else if (it.isFile() && it.name.endsWith(".md")) {
          vistos.add(c);
          let mtime = 0;
          try {
            mtime = statSync(c).mtimeMs;
          } catch {
            continue;
          }
          let item = this.cache.get(c);
          if (!item || item.mtime !== mtime) {
            let tarefa: TarefaComLembrete | null = null;
            try {
              const { fm } = analisarNota(readFileSync(c, "utf8"));
              tarefa = tarefaComLembrete(fm, relative(this.ctx.config.pastaDoCofre, c).replace(/\.md$/, ""));
            } catch {
              tarefa = null;
            }
            item = { mtime, tarefa };
            this.cache.set(c, item);
          }
          if (item.tarefa) saida.push(item.tarefa);
        }
      }
    };
    andar(raiz);
    for (const c of this.cache.keys()) if (!vistos.has(c)) this.cache.delete(c);
    return saida;
  }

  /** Avisa os lembretes que tocaram (até `JANELA_DO_LEMBRETE_MS` atrás). Devolve quantos avisou. */
  async verificar(agora = this.op.agora()): Promise<number> {
    const notif = this.ctx.servicos.get("notificacoes") as ServicoNotificacoes | undefined;
    const ja = this.ctx.db.prepare("SELECT 1 FROM lembretes_disparados WHERE tarefa = ? AND alvo = ?");
    const marcar = this.ctx.db.prepare("INSERT OR IGNORE INTO lembretes_disparados (tarefa, alvo, quando) VALUES (?, ?, ?)");
    let n = 0;
    for (const t of await this.tarefas()) {
      const alvo = alvoDoLembrete(t, this.ctx.config.fuso);
      if (alvo > agora || agora - alvo > JANELA_DO_LEMBRETE_MS) continue;
      if (ja.get(t.id, alvo)) continue;
      if (!notif) {
        this.op.log.error({ tarefa: t.id }, "lembrete sem o serviço de notificações");
        continue; // tenta de novo no próximo ciclo, enquanto estiver na janela
      }
      marcar.run(t.id, alvo, agora);
      notif.criar({ txt: textoDoLembrete(t), rota: `agenda/item/${t.id}`, tipo: "lembrete" });
      n++;
    }
    return n;
  }
}
