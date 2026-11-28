/**
 * Datas e horas no fuso do usuário (`ctx.config.fuso`), sem biblioteca: `Intl` faz a conversão.
 *
 * As datas de calendário (`AAAA-MM-DD`) são texto e a conta com elas é feita em UTC ao meio-dia, que não sofre com
 * horário de verão. Um instante (evento com hora) vira data e hora locais com `partes()`.
 */

const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

const formatos = new Map<string, Intl.DateTimeFormat>();
function formato(fuso: string) {
  let f = formatos.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatos.set(fuso, f);
  }
  return f;
}

export interface Partes {
  data: string;
  hora: string;
  /** Horas decimais (10:30 → 10.5). */
  h: number;
}

/** A data e a hora locais de um instante, no fuso. */
export function partes(instante: number | Date, fuso: string): Partes {
  const p = Object.fromEntries(formato(fuso).formatToParts(new Date(instante)).map((x) => [x.type, x.value]));
  const hh = p.hour === "24" ? "00" : (p.hour ?? "00");
  const data = `${p.year}-${p.month}-${p.day}`;
  const hora = `${hh}:${p.minute}`;
  return { data, hora, h: Number(hh) + Number(p.minute) / 60 };
}

/** Hoje, no fuso (a data real do sistema). */
export const hoje = (fuso: string, agora = Date.now()) => partes(agora, fuso).data;

/** Diferença, em minutos, entre a hora local e a UTC naquele instante (−180 em São Paulo). */
export function deslocamento(instante: number, fuso: string): number {
  const p = Object.fromEntries(formato(fuso).formatToParts(new Date(instante)).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
  return Math.round((local - Math.floor(instante / 1000) * 1000) / 60000);
}

/**
 * O instante de uma data e hora locais no fuso. Na hora repetida (fim do horário de verão), a primeira; no buraco
 * (começo do horário de verão: 02:30 que não existe), empurra para a frente, como as agendas fazem (02:30 → 03:30).
 */
export function instanteDe(data: string, hora: string, fuso: string): number {
  const [a, m, d] = data.split("-").map(Number) as [number, number, number];
  const [hh, mm] = hora.split(":").map(Number) as [number, number];
  const chute = Date.UTC(a, m - 1, d, hh, mm);
  const t1 = chute - deslocamento(chute, fuso) * 60000;
  const t2 = chute - deslocamento(t1, fuso) * 60000;
  const cai = (t: number) => {
    const p = partes(t, fuso);
    return p.data === data && p.hora === hora;
  };
  const validos = [t1, t2].filter(cai);
  if (validos.length) return Math.min(...validos);
  // no buraco: o deslocamento de antes da mudança dá a hora empurrada para a frente
  return Math.max(t1, t2);
}

const dois = (n: number) => String(Math.abs(n)).padStart(2, "0");

/** O instante como `AAAA-MM-DDTHH:MM:00±HH:MM`, com a data, a hora e o deslocamento daquele instante. */
function isoDe(instante: number, fuso: string): string {
  const p = partes(instante, fuso);
  const off = deslocamento(instante, fuso);
  const sinal = off < 0 ? "-" : "+";
  return `${p.data}T${p.hora}:00${sinal}${dois(Math.trunc(off / 60))}:${dois(off % 60)}`;
}

/**
 * `2026-11-28T10:00:00-03:00`: a forma com que os eventos são gravados. Sai de `instanteDe`, então os dois concordam
 * até no buraco do horário de verão (a hora que não existe sai já empurrada).
 */
export function isoLocal(data: string, hora: string, fuso: string): string {
  return isoDe(instanteDe(data, hora, fuso), fuso);
}

/** Um instante qualquer como ISO com o deslocamento do fuso (com os segundos, quando há). */
export function isoDoInstante(instante: number, fuso: string): string {
  const iso = isoDe(instante, fuso);
  const seg = Math.floor(instante / 1000) % 60;
  return seg ? iso.replace(/:00([+-])/, `:${dois(seg)}$1`) : iso;
}

const utc = (data: string) => {
  const [a, m, d] = data.split("-").map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d, 12);
};
const deUtc = (t: number) => new Date(t).toISOString().slice(0, 10);

export const somarDias = (data: string, n: number) => deUtc(utc(data) + n * 864e5);
export const diasEntre = (de: string, ate: string) => Math.round((utc(ate) - utc(de)) / 864e5);
/** 0 = domingo … 6 = sábado. */
export const diaDaSemana = (data: string) => new Date(utc(data)).getUTCDay();
export const mesDe = (data: string) => data.slice(0, 7);

export function dataValida(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = RE_DATA.exec(s);
  if (!m) return false;
  const [a, me, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const x = new Date(Date.UTC(a, me - 1, d));
  return x.getUTCFullYear() === a && x.getUTCMonth() === me - 1 && x.getUTCDate() === d;
}
export const horaValida = (s: unknown): s is string => typeof s === "string" && RE_HORA.test(s);

/** "10:30" → 10.5 */
export const horaDec = (hora: string) => Number(hora.slice(0, 2)) + Number(hora.slice(3, 5)) / 60;
/** 10.5 → "10:30" (arredonda ao minuto; 24 ou mais fica em 23:59). */
export function decHora(h: number): string {
  const min = Math.min(23 * 60 + 59, Math.max(0, Math.round(h * 60)));
  return `${dois(Math.floor(min / 60))}:${dois(min % 60)}`;
}

/** Os dias entre `de` e `ate`, inclusive. */
export function diasDe(de: string, ate: string): string[] {
  const n = diasEntre(de, ate);
  return Array.from({ length: Math.max(0, n + 1) }, (_, k) => somarDias(de, k));
}

/** Meses (`AAAA-MM`) que a janela toca. */
export function mesesDe(de: string, ate: string): string[] {
  const r: string[] = [];
  let [a, m] = de.split("-").map(Number) as [number, number];
  const fim = mesDe(ate);
  for (let i = 0; i < 600; i++) {
    const s = `${a}-${dois(m)}`;
    r.push(s);
    if (s >= fim) break;
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return r;
}

export const SIGLAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
export type Sigla = (typeof SIGLAS)[number];
/** O front conta a semana de segunda (0) a domingo (6); o schema usa siglas. */
export const siglaDoIndiceDoFront = (i: number): Sigla => SIGLAS[(i + 1) % 7]!;
export const indiceDoFrontDaSigla = (s: string) => (SIGLAS.indexOf(s as Sigla) + 6) % 7;
