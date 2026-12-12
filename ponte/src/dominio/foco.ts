import { z } from "zod";
import { SessaoDeFoco } from "../contrato/notas.ts";
import type { Autor } from "../contrato/servicos.ts";
import { transacao, type Banco } from "../db/index.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import {
  carimbo,
  chavesDasLinhas,
  entregarRelatorio,
  guardarRelatorio,
  hashDe,
  inserir,
  marcaDoArquivo,
  marcarVista,
  mdDoRelatorio,
  relatorioGuardado,
  type DeFora,
  type Relatorio,
} from "./banco.ts";
import { VOCE, cofreDe, emFila, emitir, invalido, lerJsonl } from "./comum.ts";
import { dataValida, hoje as hojeNoFuso, isoDoInstante, partes, somarDias } from "./tempo.ts";

/**
 * Foco (docs/03-agenda.md §8): cada sessão terminada é uma linha da tabela `foco_sessoes` do `lifeos.db` (onda 6.4 da
 * reestruturação; `SessaoDeFoco`). O `foco/registro.jsonl` de antes foi importado na primeira leitura e ficou no cofre
 * como estava.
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

/** Uma linha do registro antigo na forma do schema, ou o motivo de ficar de fora. */
function sessaoDe(l: unknown): { ok: true; s: Sessao } | { ok: false; motivo: string } {
  if (l && typeof l === "object" && typeof (l as Record<string, unknown>).modo === "string") {
    const o = l as Record<string, unknown>;
    o.modo = MODO_DO_FRONT[o.modo as string] ?? o.modo;
  }
  const r = SessaoDeFoco.safeParse(l);
  if (!r.success) {
    const i = r.error.issues[0];
    return { ok: false, motivo: `${i?.path.join(".") || "linha"}: ${i?.message}` };
  }
  if (!Number.isFinite(Date.parse(r.data.inicio)) || !Number.isFinite(Date.parse(r.data.fim))) return { ok: false, motivo: "início ou fim não é data e hora" };
  return { ok: true, s: r.data };
}

const ordenar = (r: SessaoApi[]) => r.sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));

function sessoesDoBanco(db: Banco, fuso: string): SessaoApi[] {
  const linhas = db.prepare("SELECT inicio, fim, modo, tarefa FROM foco_sessoes ORDER BY seq").all() as Array<{ inicio: string; fim: string; modo: Sessao["modo"]; tarefa: string | null }>;
  return ordenar(linhas.map((l) => sessaoParaApi(l, fuso)));
}

const ROTULOS: Record<string, string> = {
  linhas_lidas: "Linhas novas lidas no foco/registro.jsonl",
  sessoes: "Sessões válidas",
  importadas: "Sessões importadas",
  de_fora: "Ficaram de fora (não deu para ler)",
};

/**
 * Traz para o banco as sessões do `foco/registro.jsonl` que ele ainda não viu, **sem mexer no arquivo**. Na primeira
 * vez importa tudo, confere a contagem e os totais (pomodoros, minutos e dias seguidos, das notas e do banco) e grava o
 * relatório em `importacoes_cofre` e numa entrega. Depois, só relê o arquivo se ele mudou; nada entra em dobro.
 */
export function importarFoco(ctx: Contexto): Promise<Relatorio | null> {
  return emFila("foco:importar", async () => {
    const c = cofreDe(ctx);
    const db = ctx.db;
    const fuso = ctx.config.fuso;
    const primeira = !relatorioGuardado(db, "foco");
    const de_fora: DeFora[] = [];
    let texto = "";
    let ler = false;
    if (await c.existe(REGISTRO).catch(() => false)) {
      try {
        texto = await c.lerTexto(REGISTRO);
        ler = hashDe(texto) !== marcaDoArquivo(db, REGISTRO);
      } catch (e) {
        de_fora.push({ origem: REGISTRO, motivo: e instanceof Error ? e.message : String(e) });
      }
    }
    if (!primeira && !ler && !de_fora.length) return null;

    const novas: Array<Sessao & { origem: string }> = [];
    let linhasLidas = 0;
    if (ler) {
      const conhecidas = new Set((db.prepare("SELECT origem FROM foco_sessoes WHERE origem LIKE ?").all(`${REGISTRO}#%`) as Array<{ origem: string }>).map((r) => r.origem));
      for (const l of chavesDasLinhas(REGISTRO, texto)) {
        if (conhecidas.has(l.origem)) continue;
        linhasLidas++;
        let obj: unknown;
        try {
          obj = JSON.parse(l.linha);
        } catch {
          de_fora.push({ origem: `${REGISTRO}, linha ${l.n}`, motivo: "não é JSON" });
          continue;
        }
        const r = sessaoDe(obj);
        if (r.ok) novas.push({ ...r.s, tarefa: r.s.tarefa ?? null, origem: l.origem });
        else de_fora.push({ origem: `${REGISTRO}, linha ${l.n}`, motivo: r.motivo });
      }
    }

    let importadas = 0;
    transacao(db, () => {
      for (const s of novas) if (Number(inserir(db, "foco_sessoes", { inicio: s.inicio, fim: s.fim, modo: s.modo, tarefa: s.tarefa ?? null, origem: s.origem }, "OR IGNORE").changes) > 0) importadas++;
      if (ler) marcarVista(db, "foco", `arquivo:${REGISTRO}`, "lido", hashDe(texto));
    });

    const contagens = { linhas_lidas: linhasLidas, sessoes: novas.length, importadas, de_fora: de_fora.length };
    const detalhes: string[] = [];
    if (importadas !== novas.length) detalhes.push(`${novas.length} sessões válidas no registro, ${importadas} importadas.`);
    if (primeira) {
      const h = hojeNoFuso(fuso);
      const antes: SessaoApi[] = [];
      for (const l of await lerJsonl(c, REGISTRO)) {
        const r = sessaoDe(l);
        if (r.ok) antes.push(sessaoParaApi(r.s, fuso));
      }
      const a = totais(ordenar(antes), h);
      const d = totais(sessoesDoBanco(db, fuso), h);
      if (JSON.stringify(a) !== JSON.stringify(d)) detalhes.push(`Totais diferentes: ${a.pomos} pomodoros e ${a.minutos} min no arquivo, ${d.pomos} e ${d.minutos} no banco.`);
    }
    const ok = detalhes.length === 0;
    if (ok) detalhes.push(`${importadas} sessões${primeira ? "; pomodoros, minutos e dias seguidos iguais aos do arquivo" : ""}.`);
    const rel: Relatorio = { recurso: "foco", quando: isoDoInstante(Date.now(), fuso), primeira, contagens, de_fora, conferencia: { ok, detalhes } };
    if (primeira) {
      guardarRelatorio(db, rel);
      if (linhasLidas || de_fora.length) {
        const resumo = `${importadas} sessões de foco importadas${de_fora.length ? `; ${de_fora.length} ficaram de fora` : ""}. ${ok ? "A contagem bate." : "Há diferença."}`;
        await entregarRelatorio(ctx, "Foco no banco do LifeOS", resumo, mdDoRelatorio(rel, ROTULOS));
      }
    } else guardarRelatorio(db, { ...rel, recurso: "foco:depois" });
    return rel;
  });
}

export function criarServicoFoco(ctx: Contexto) {
  const fuso = () => ctx.config.fuso;

  async function todas(): Promise<SessaoApi[]> {
    await importarFoco(ctx);
    return sessoesDoBanco(ctx.db, fuso());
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
      void autor;
      return emFila("foco", async () => {
        await importarFoco(ctx);
        inserir(ctx.db, "foco_sessoes", { inicio: s.inicio, fim: s.fim, modo: s.modo, tarefa: s.tarefa ?? null });
        const api = sessaoParaApi(s, fuso());
        emitir(ctx, "foco", "criou", api.inicio, api);
        return api;
      });
    },

    /** "Exportar para nota": as sessões numa nota em `foco/exportados/`. */
    async exportar(autor: Autor = VOCE) {
      const c = cofreDe(ctx);
      const t = await todas();
      const base = `foco/exportados/${carimbo(fuso())}`;
      let caminho = `${base}.md`;
      for (let k = 2; await c.existe(caminho); k++) caminho = `${base}-${k}.md`;
      const total = totais(t, hojeNoFuso(fuso()));
      const corpo = [
        "As sessões de foco guardadas no banco do LifeOS, como estavam ao exportar.",
        "",
        `${total.pomos} pomodoros, ${total.minutos} minutos no total.`,
        "",
        "| Dia | Início | Minutos | Modo | Tarefa |",
        "|---|---|---|---|---|",
        ...t.map((x) => `| ${x.data} | ${x.ini} | ${x.min} | ${x.modo} | ${String(x.tarefa ?? "").replace(/\|/g, "\\|")} |`),
        "",
      ].join("\n");
      const fm = { tipo: "nota", titulo: `Foco exportado em ${caminho.split("/").pop()!.replace(/\.md$/, "")}`, tags: ["foco"], criada: isoDoInstante(Date.now(), fuso()) };
      await c.gravarNota(caminho, { fm, corpo }, autor);
      return { caminho, sessoes: t.length };
    },

    importar: () => importarFoco(ctx),
    relatorio: () => relatorioGuardado(ctx.db, "foco"),
  };
}
