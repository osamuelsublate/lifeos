import { z } from "zod";
import { SessaoDeFoco } from "../contrato/notas.ts";
import type { Autor } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { VOCE, cofreDe, emFila, emitir, invalido, lerJsonl } from "./comum.ts";
import { dataValida, hoje as hojeNoFuso, isoDoInstante, partes, somarDias } from "./tempo.ts";

/**
 * Foco (docs/03-agenda.md §8): cada sessão terminada é uma linha em `foco/registro.jsonl` (`SessaoDeFoco`).
 * A forma da API é a de `FOCO_LOG` e `FOCO_TOTAL` em dados/agenda.js: `{ tarefa, ini, min, tipo: 'pomo' | 'crono' }`
 * e `{ pomos, minutos, sequencia }`.
 */
export const REGISTRO = "foco/registro.jsonl";

const MODO_DO_FRONT: Record<string, "pomodoro" | "cronometro"> = { pomo: "pomodoro", pomodoro: "pomodoro", crono: "cronometro", cronometro: "cronometro" };

export const EntradaFoco = z
  .object({
    inicio: z.string(),
    fim: z.string(),
    modo: z.string(),
    tipo: z.string(),
    /** Minutos (a forma de `registrarFoco(tarefa, min, tipo)` do protótipo): o fim é agora. */
    min: z.number().positive(),
    tarefa: z.union([z.string(), z.number()]).nullable(),
  })
  .partial();

type Sessao = z.infer<typeof SessaoDeFoco>;

export function sessaoParaApi(s: Sessao, fuso: string) {
  const ini = Date.parse(s.inicio);
  const fim = Date.parse(s.fim);
  const p = partes(ini, fuso);
  return {
    inicio: s.inicio,
    fim: s.fim,
    modo: s.modo,
    tipo: s.modo === "pomodoro" ? "pomo" : "crono",
    tarefa: s.tarefa ?? null,
    data: p.data,
    ini: p.hora,
    min: Math.max(0, Math.round((fim - ini) / 60000)),
  };
}
export type SessaoApi = ReturnType<typeof sessaoParaApi>;

function totais(todas: SessaoApi[], hoje: string) {
  const dias = new Set(todas.map((s) => s.data));
  let sequencia = 0;
  for (let d = dias.has(hoje) ? hoje : somarDias(hoje, -1); dias.has(d); d = somarDias(d, -1)) sequencia++;
  const deHoje = todas.filter((s) => s.data === hoje);
  return {
    pomos: todas.filter((s) => s.tipo === "pomo").length,
    minutos: todas.reduce((t, s) => t + s.min, 0),
    sequencia,
    hoje: { pomos: deHoje.filter((s) => s.tipo === "pomo").length, minutos: deHoje.reduce((t, s) => t + s.min, 0) },
  };
}

export function criarServicoFoco(ctx: Contexto) {
  const fuso = () => ctx.config.fuso;

  async function todas(): Promise<SessaoApi[]> {
    const linhas = await lerJsonl(cofreDe(ctx), REGISTRO);
    const r: SessaoApi[] = [];
    for (const l of linhas) {
      if (l && typeof l === "object" && typeof l.modo === "string") l.modo = MODO_DO_FRONT[l.modo] ?? l.modo;
      const s = SessaoDeFoco.safeParse(l);
      if (s.success && Number.isFinite(Date.parse(s.data.inicio)) && Number.isFinite(Date.parse(s.data.fim))) r.push(sessaoParaApi(s.data, fuso()));
    }
    return r.sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  }

  return {
    /** As sessões da janela (padrão: hoje), da mais recente para a mais antiga, e os totais de sempre. */
    async listar(de?: string, ate?: string) {
      for (const d of [de, ate]) if (d !== undefined && !dataValida(d)) throw invalido("Data no formato AAAA-MM-DD.");
      const h = hojeNoFuso(fuso());
      const desde = de ?? ate ?? h;
      const ateQ = ate ?? de ?? h;
      const t = await todas();
      return { sessoes: t.filter((s) => s.data >= desde && s.data <= ateQ).reverse(), total: totais(t, h) };
    },

    registrar(campos: unknown, autor: Autor = VOCE) {
      const e = EntradaFoco.parse(campos ?? {});
      const agora = Date.now();
      let t1 = e.fim !== undefined ? Date.parse(e.fim) : e.min !== undefined ? agora : NaN;
      let t0 = e.inicio !== undefined ? Date.parse(e.inicio) : e.min !== undefined ? t1 - e.min * 60000 : NaN;
      if (e.inicio === undefined && e.fim === undefined && e.min === undefined) throw invalido("Diga quando a sessão começou e terminou.");
      if (e.fim === undefined && e.inicio !== undefined && e.min !== undefined) t1 = t0 + e.min * 60000;
      if (!Number.isFinite(t0) || !Number.isFinite(t1)) throw invalido("Início e fim precisam ser data e hora.");
      if (t1 <= t0) throw invalido("O fim precisa ser depois do começo.");
      if (t1 - t0 < 60000) throw invalido("Sessão com menos de 1 minuto não entra no registro.");
      t0 = Math.round(t0 / 1000) * 1000;
      t1 = Math.round(t1 / 1000) * 1000;
      const modo = MODO_DO_FRONT[e.modo ?? e.tipo ?? "pomo"];
      if (!modo) throw invalido("O modo é pomo ou cronômetro.");
      const s = SessaoDeFoco.parse({
        inicio: isoDoInstante(t0, fuso()),
        fim: isoDoInstante(t1, fuso()),
        modo,
        tarefa: e.tarefa === undefined || e.tarefa === null ? null : String(e.tarefa),
      });
      return emFila("foco", async () => {
        await cofreDe(ctx).acrescentarLinha(REGISTRO, s, autor);
        const api = sessaoParaApi(s, fuso());
        emitir(ctx, "foco", "criou", api.inicio, api);
        return api;
      });
    },
  };
}
