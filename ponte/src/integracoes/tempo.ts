/** Datas no fuso da pessoa, sem biblioteca: o `Intl` dá as partes, e o deslocamento sai da diferença. */

interface Partes {
  ano: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  semana: number;
}

const formatadores = new Map<string, Intl.DateTimeFormat>();
function formatador(fuso: string) {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    formatadores.set(fuso, f);
  }
  return f;
}

const SEMANA_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function partes(ms: number, fuso: string): Partes {
  const p = Object.fromEntries(formatador(fuso).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return {
    ano: Number(p.year),
    mes: Number(p.month),
    dia: Number(p.day),
    hora: Number(p.hour) % 24,
    minuto: Number(p.minute),
    semana: SEMANA_EN.indexOf(String(p.weekday)),
  };
}

/** Quanto o fuso está à frente do UTC naquele instante (ms). */
function deslocamento(ms: number, fuso: string): number {
  const p = partes(ms, fuso);
  const s = new Date(ms).getUTCSeconds();
  return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, s) - (ms - (ms % 1000));
}

/** O instante de uma data/hora local no fuso. */
export function instante(ano: number, mes: number, dia: number, hora: number, minuto: number, fuso: string): number {
  const ingenuo = Date.UTC(ano, mes - 1, dia, hora, minuto);
  let t = ingenuo - deslocamento(ingenuo, fuso);
  t = ingenuo - deslocamento(t, fuso); // acerta na virada do horário de verão
  return t;
}

/** Número do dia (para comparar "hoje", "ontem"), no fuso. */
const diaCorrido = (p: Partes) => Math.floor(Date.UTC(p.ano, p.mes - 1, p.dia) / 86400_000);

/** Amanhã às 08:00 no fuso (o adiar padrão da tela). */
export function amanhaAs8(agora: number, fuso: string): number {
  const p = partes(agora, fuso);
  return instante(p.ano, p.mes, p.dia + 1, 8, 0, fuso);
}

const hhmm = (p: Partes) => `${String(p.hora).padStart(2, "0")}:${String(p.minuto).padStart(2, "0")}`;

/** "amanhã, 08:00", "seg, 08:00", "12/12, 08:00": como a tela mostra a volta de um adiado. */
export function rotuloDaVolta(volta: number, agora: number, fuso: string): string {
  const a = partes(agora, fuso);
  const v = partes(volta, fuso);
  const d = diaCorrido(v) - diaCorrido(a);
  if (d === 0) return `hoje, ${hhmm(v)}`;
  if (d === 1) return `amanhã, ${hhmm(v)}`;
  if (d > 1 && d < 7) return `${SEMANA[v.semana]}, ${hhmm(v)}`;
  return `${String(v.dia).padStart(2, "0")}/${String(v.mes).padStart(2, "0")}, ${hhmm(v)}`;
}

/** A hora de uma linha da caixa, como no protótipo: "08:04" · "ontem 22:10" · "ter 15:10" · "26 nov" · "26 nov 2025". */
export function horaDaLinha(quando: number, agora: number, fuso: string): { hora: string; dia: "hoje" | "ontem" | "antes" } {
  const a = partes(agora, fuso);
  const q = partes(quando, fuso);
  const d = diaCorrido(a) - diaCorrido(q);
  if (d <= 0) return { hora: hhmm(q), dia: "hoje" };
  if (d === 1) return { hora: `ontem ${hhmm(q)}`, dia: "ontem" };
  if (d < 7) return { hora: `${SEMANA[q.semana]} ${hhmm(q)}`, dia: "antes" };
  return { hora: `${q.dia} ${MESES[q.mes - 1]}${d > 330 ? " " + q.ano : ""}`, dia: "antes" };
}
