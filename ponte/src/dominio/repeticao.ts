import { Repeticao as SchemaRepeticao } from "../contrato/notas.ts";
import type { z } from "zod";
import { invalido } from "./comum.ts";
import { SIGLAS, dataValida, diaDaSemana, diasEntre, indiceDoFrontDaSigla, partes, siglaDoIndiceDoFront, somarDias, type Sigla } from "./tempo.ts";

/**
 * Repetição: a forma do cofre (`repete:` no schema, `freq: diaria | semanal | mensal | anual`) e as duas que o front usa:
 * a do evento (`rep: { freq: dia | semana | mes | ano, cada, dias: [0 = seg … 6 = dom], ate, vezes }`) e a simples da
 * tarefa e do hábito (`repete: 'dia' | 'uteis' | 'semana'`). A expansão numa janela segue a regra de `ocorreEm` do
 * protótipo (dados/agenda.js), com as datas de verdade.
 */
export type Repeticao = z.infer<typeof SchemaRepeticao>;

const FREQ_DO_FRONT: Record<string, Repeticao["freq"]> = { dia: "diaria", semana: "semanal", mes: "mensal", ano: "anual" };
const FRONT_DA_FREQ: Record<Repeticao["freq"], string> = { diaria: "dia", semanal: "semana", mensal: "mes", anual: "ano" };
const UTEIS: Sigla[] = ["seg", "ter", "qua", "qui", "sex"];
const LIMITE_DIAS = 366 * 30; // 30 anos: o bastante para uma série sem fim

/** Aceita qualquer forma (cofre, evento do front, simples, RRULE). `null`/`''` = não repete; `undefined` = não mexe. */
export function repeticaoDeEntrada(v: unknown, fuso?: string): Repeticao | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "" || v === false) return null;
  if (typeof v === "string") {
    if (v === "dia") return { freq: "diaria", intervalo: 1 };
    if (v === "uteis") return { freq: "semanal", intervalo: 1, dias: [...UTEIS] };
    if (v === "semana") return { freq: "semanal", intervalo: 1 };
    if (v === "mes") return { freq: "mensal", intervalo: 1 };
    if (v === "ano") return { freq: "anual", intervalo: 1 };
    const r = deRrule(v, fuso);
    if (r) return r;
    throw invalido(`Repetição desconhecida: ${v}.`);
  }
  if (typeof v !== "object") throw invalido("Repetição em formato errado.");
  const o = { ...(v as Record<string, unknown>) };
  // a forma do front: freq curta, `cada`, dias como índices a partir de segunda
  if (typeof o.freq === "string" && o.freq in FREQ_DO_FRONT) o.freq = FREQ_DO_FRONT[o.freq];
  if (o.cada !== undefined && o.intervalo === undefined) o.intervalo = o.cada;
  delete o.cada;
  if (Array.isArray(o.dias)) o.dias = o.dias.map((d) => (typeof d === "number" ? siglaDoIndiceDoFront(d) : d));
  if (o.dias && Array.isArray(o.dias) && !o.dias.length) delete o.dias;
  for (const k of ["ate", "vezes"]) if (o[k] === null || o[k] === "" || o[k] === 0) delete o[k];
  const r = SchemaRepeticao.safeParse(o);
  if (!r.success) throw invalido(`Repetição inválida: ${r.error.issues[0]?.path.join(".") || "regra"}: ${r.error.issues[0]?.message}.`);
  if (r.data.ate && !dataValida(r.data.ate)) throw invalido("A data de término da repetição não existe.");
  return r.data;
}

/** As partes da regra que o LifeOS sabe expandir; qualquer outra (`BYMONTHDAY`, `BYSETPOS`, `BYMONTH`…) muda o sentido. */
const PARTES_SUPORTADAS = new Set(["FREQ", "INTERVAL", "BYDAY", "UNTIL", "COUNT", "WKST"]);

/** A linha `RRULE:` (ou a regra sem prefixo) de um texto que pode trazer também `DTSTART` e `EXDATE`. */
function linhaDaRegra(s: string): string | null {
  const linhas = s.split(/\r?\n|\\n/).map((l) => l.trim()).filter(Boolean);
  const l = linhas.find((x) => /^RRULE:/i.test(x)) ?? linhas.find((x) => !/^[A-Z-]+[;:]/i.test(x) || /^FREQ=/i.test(x));
  return l ? l.replace(/^RRULE:/i, "").trim() : null;
}

/** Uma data-hora do iCalendar (`20261230`, `20261230T020000Z`, `20261230T090000`) como o dia no fuso. */
function diaDoICal(v: string, fuso?: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i.exec(v.trim());
  if (!m) return null;
  const data = `${m[1]}-${m[2]}-${m[3]}`;
  if (!dataValida(data)) return null;
  // em UTC (`Z`): o dia no fuso da pessoa; sem `Z`, a hora já é local
  if (m[7] && m[4] && fuso) return partes(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)), fuso).data;
  return data;
}

/**
 * `RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20261230T000000Z;COUNT=10` → repetição. Devolve `null` para o que o
 * LifeOS não sabe expandir sem perder o sentido: `BYDAY` com número (`1MO`, `-1FR`), `BYDAY` fora da semanal,
 * `BYMONTHDAY`, `BYSETPOS` e as outras partes. Quem lê trata o evento como instância. O `UNTIL` em UTC vira o dia no
 * `fuso`.
 */
export function deRrule(s: string, fuso?: string): Repeticao | null {
  const corpo = linhaDaRegra(s);
  if (!corpo || !/FREQ=/i.test(corpo)) return null;
  const p = Object.fromEntries(
    corpo
      .split(";")
      .filter((x) => x.trim())
      .map((x) => {
        const i = x.indexOf("=");
        return [x.slice(0, i).trim().toUpperCase(), x.slice(i + 1).trim().toUpperCase()] as [string, string];
      }),
  );
  if (Object.keys(p).some((k) => !PARTES_SUPORTADAS.has(k))) return null;
  const freqs: Record<string, Repeticao["freq"]> = { DAILY: "diaria", WEEKLY: "semanal", MONTHLY: "mensal", YEARLY: "anual" };
  const freq = freqs[p.FREQ ?? ""];
  if (!freq) return null;
  const r: Repeticao = { freq, intervalo: Math.max(1, Number(p.INTERVAL) || 1) };
  if (p.BYDAY) {
    if (freq !== "semanal") return null;
    const mapa: Record<string, Sigla> = { SU: "dom", MO: "seg", TU: "ter", WE: "qua", TH: "qui", FR: "sex", SA: "sab" };
    const partesDoDia = p.BYDAY.split(",").map((d) => d.trim());
    if (partesDoDia.some((d) => !/^(SU|MO|TU|WE|TH|FR|SA)$/.test(d))) return null; // `1MO`, `-1FR`
    r.dias = partesDoDia.map((d) => mapa[d]!);
  }
  if (p.UNTIL) {
    const ate = diaDoICal(p.UNTIL, fuso);
    if (!ate) return null;
    r.ate = ate;
  }
  if (p.COUNT) r.vezes = Math.max(1, Number(p.COUNT) || 1);
  return r;
}

/** Os dias do `EXDATE` (uma ou mais linhas, `EXDATE:…` ou `EXDATE;TZID=…:…`), no fuso. */
export function excecoesDaRrule(s: string, fuso?: string): string[] {
  const r = new Set<string>();
  for (const l of s.split(/\r?\n|\\n/)) {
    const m = /^\s*EXDATE(?:;[^:]*)?:(.+)$/i.exec(l);
    if (!m) continue;
    for (const v of m[1]!.split(",")) {
      const d = diaDoICal(v, fuso);
      if (d) r.add(d);
    }
  }
  return [...r].sort();
}

/** A forma `rep` do evento no front, com `ate` como data. */
export function repParaFront(r: Repeticao | null | undefined) {
  if (!r) return null;
  return {
    freq: FRONT_DA_FREQ[r.freq],
    cada: r.intervalo ?? 1,
    ...(r.dias?.length ? { dias: r.dias.map(indiceDoFrontDaSigla).sort((a, b) => a - b) } : {}),
    ate: r.ate ?? null,
    vezes: r.vezes ?? null,
  };
}

/** A forma simples da tarefa e do hábito: 'dia' | 'uteis' | 'semana' (ou a curta do evento, para as outras). */
export function repeteSimples(r: Repeticao | null | undefined): string | null {
  if (!r) return null;
  if (r.freq === "diaria" && (r.intervalo ?? 1) === 1) return "dia";
  if (r.freq === "semanal" && r.dias?.length === 5 && UTEIS.every((d) => r.dias!.includes(d))) return "uteis";
  return FRONT_DA_FREQ[r.freq];
}

/** Sem contar o limite de vezes: a regra cai na data? (`inicio` = o primeiro dia da série.) */
export function naRegra(r: Repeticao, inicio: string, data: string): boolean {
  const n = diasEntre(inicio, data);
  if (n < 0) return false;
  const c = Math.max(1, r.intervalo ?? 1);
  if (r.freq === "diaria") return n % c === 0;
  if (r.freq === "semanal") {
    const dias = r.dias?.length ? r.dias.map((d) => SIGLAS.indexOf(d)) : [diaDaSemana(inicio)];
    if (!dias.includes(diaDaSemana(data))) return false;
    const segundaDoInicio = somarDias(inicio, -((diaDaSemana(inicio) + 6) % 7));
    return Math.floor(diasEntre(segundaDoInicio, data) / 7) % c === 0;
  }
  if (inicio.slice(8) !== data.slice(8)) return false;
  const meses = (Number(data.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 + Number(data.slice(5, 7)) - Number(inicio.slice(5, 7));
  if (r.freq === "mensal") return meses % c === 0;
  return inicio.slice(5, 7) === data.slice(5, 7) && (meses / 12) % c === 0;
}

/**
 * As datas em que a série acontece dentro de [de, ate], em ordem. As `excecoes` (ocorrências tiradas da série ao editar
 * "só este") saem da lista, mas contam para o limite de `vezes`, como no Google.
 */
export function ocorrencias(r: Repeticao, inicio: string, de: string, ate: string, excecoes: string[] = []): string[] {
  const fora = new Set(excecoes);
  const fim = r.ate && r.ate < ate ? r.ate : ate;
  const limite = somarDias(inicio, LIMITE_DIAS);
  const ultimo = fim < limite ? fim : limite;
  if (ultimo < inicio || ultimo < de) return [];
  const out: string[] = [];
  // com `vezes`, a contagem começa no primeiro dia; sem, dá para pular direto para a janela
  let d = r.vezes ? inicio : de > inicio ? de : inicio;
  let n = 0;
  for (; d <= ultimo; d = somarDias(d, 1)) {
    if (!naRegra(r, inicio, d)) continue;
    n++;
    if (r.vezes && n > r.vezes) break;
    if (d >= de && !fora.has(d)) out.push(d);
  }
  return out;
}

/** A série acontece nesta data? */
export function ocorreEm(r: Repeticao, inicio: string, data: string, excecoes: string[] = []) {
  return ocorrencias(r, inicio, data, data, excecoes).length > 0;
}

/** Quantas vezes a série aconteceu antes da data (para partir uma série com limite de vezes). */
export function contarAntes(r: Repeticao, inicio: string, data: string): number {
  let n = 0;
  for (let d = inicio; d < data && diasEntre(inicio, d) <= LIMITE_DIAS; d = somarDias(d, 1)) if (naRegra(r, inicio, d)) n++;
  return n;
}

/** Desloca a regra junto com a série (mover uma ocorrência move a série inteira: dias da semana e término andam junto). */
export function deslocarRegra(r: Repeticao, dias: number): Repeticao {
  if (!dias) return r;
  const n: Repeticao = { ...r };
  if (n.dias?.length) n.dias = n.dias.map((s) => SIGLAS[(((SIGLAS.indexOf(s) + dias) % 7) + 7) % 7]!);
  if (n.ate) n.ate = somarDias(n.ate, dias);
  return n;
}
