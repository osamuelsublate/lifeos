import { Cron } from "croner";
import { z } from "zod";

/**
 * O horário de uma rotina, do jeito que a tela edita (`quando`), e o que se deriva dele: o `cron`, a frase em
 * português, o `ag` que as páginas do protótipo já usam e a próxima vez no fuso do usuário. Tudo puro.
 *
 * `quando: { frequencia: diaria | dias_uteis | semanal | mensal | horas | manual, dias, dia_do_mes, hora, cada }`
 * - `semanal`: `dias` são dias da semana (`seg`…`dom`); `mensal`: `dia_do_mes` (1–31) ou `dias` (vários dias do mês);
 * - `horas` (a "A cada N horas" da tela): `cada` (1, 2, 3, 4, 6, 8 ou 12) e, opcional, `inicio` (a primeira hora);
 * - `manual` ("Só quando eu pedir"): sem agendamento. O `cron` é `""` e não há próxima vez; roda só pelo "Rodar agora".
 */

export const FREQUENCIAS = ["diaria", "dias_uteis", "semanal", "mensal", "horas", "manual"] as const;
export type Frequencia = (typeof FREQUENCIAS)[number];

/** Domingo = 0, como no cron. */
const DIA_DA_SEMANA: Record<string, number> = { dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6 };
const SIGLAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
const SIGLAS_NA_TELA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const DIAS_LONGOS = ["todo domingo", "toda segunda", "toda terça", "toda quarta", "toda quinta", "toda sexta", "todo sábado"];
const INTERVALOS = [1, 2, 3, 4, 6, 8, 12];

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** `"sex"`, `"sexta"`, `"Sábado"`, `5` → 0..6 (domingo = 0). */
export function diaDaSemana(d: unknown): number | null {
  if (typeof d === "number") return Number.isInteger(d) && d >= 0 && d <= 7 ? d % 7 : null;
  if (typeof d !== "string") return null;
  const n = DIA_DA_SEMANA[semAcento(d.trim()).slice(0, 3)];
  return n ?? null;
}

/** `"7:00"`, `"07:00"`, `7` → `"07:00"`; inválido → null. */
export function normalizarHora(h: unknown): string | null {
  if (typeof h === "number" && Number.isInteger(h) && h >= 0 && h <= 23) return `${String(h).padStart(2, "0")}:00`;
  if (typeof h !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(h.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return null;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export const Quando = z
  .object({
    frequencia: z.enum(FREQUENCIAS, { message: "frequência: diaria, dias_uteis, semanal, mensal, horas ou manual" }),
    dias: z.array(z.union([z.string(), z.number()])).optional(),
    dia_do_mes: z.number({ message: "dia do mês: um número de 1 a 31" }).int("dia do mês: um número de 1 a 31").min(1, "dia do mês: de 1 a 31").max(31, "dia do mês: de 1 a 31").optional(),
    hora: z.union([z.string(), z.number()]).optional(),
    cada: z.number().int().optional(),
    inicio: z.number().int().min(0).max(23).optional(),
  })
  .superRefine((q, c) => {
    if (q.frequencia === "manual") return;
    if (q.frequencia === "horas") {
      if (!q.cada || !INTERVALOS.includes(q.cada)) c.addIssue({ code: "custom", path: ["cada"], message: "a cada 1, 2, 3, 4, 6, 8 ou 12 horas" });
      return;
    }
    if (normalizarHora(q.hora ?? "09:00") === null) c.addIssue({ code: "custom", path: ["hora"], message: "hora no formato HH:MM" });
    if (q.frequencia === "semanal") {
      for (const d of q.dias ?? []) if (diaDaSemana(d) === null) c.addIssue({ code: "custom", path: ["dias"], message: `dia da semana inválido: ${d}` });
    }
    if (q.frequencia === "mensal") {
      for (const d of q.dias ?? []) {
        const n = Number(d);
        if (!Number.isInteger(n) || n < 1 || n > 31) c.addIssue({ code: "custom", path: ["dias"], message: `dia do mês inválido: ${d}` });
      }
    }
  });
export type Quando = z.infer<typeof Quando>;

const horaEMinuto = (q: Quando): [number, number] => {
  const [h, m] = (normalizarHora(q.hora ?? "09:00") ?? "09:00").split(":").map(Number);
  return [h ?? 9, m ?? 0];
};

const diasDaSemana = (q: Quando): number[] => {
  const ds = [...new Set((q.dias ?? []).map(diaDaSemana).filter((d): d is number => d !== null))].sort((a, b) => a - b);
  return ds.length ? ds : [1]; // sem dia: segunda
};

const diasDoMes = (q: Quando): number[] => {
  const todos = [...(q.dias ?? []), ...(q.dia_do_mes !== undefined ? [q.dia_do_mes] : [])];
  const ds = [...new Set(todos.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 31))].sort((a, b) => a - b);
  return ds.length ? ds : [1];
};

const horasDoIntervalo = (q: Quando): number[] | null => {
  const cada = q.cada ?? 6;
  if (q.inicio === undefined || q.inicio === 0) return null;
  const hs: number[] = [];
  for (let h = q.inicio % cada; h < 24; h += cada) hs.push(h);
  return hs;
};

/** O cron de 5 campos (minuto hora dia-do-mês mês dia-da-semana). `manual` não tem agendamento: `""`. */
export function quandoParaCron(q: Quando): string {
  if (q.frequencia === "manual") return "";
  if (q.frequencia === "horas") {
    const hs = horasDoIntervalo(q);
    return hs ? `0 ${hs.join(",")} * * *` : `0 */${q.cada ?? 6} * * *`;
  }
  const [h, m] = horaEMinuto(q);
  switch (q.frequencia) {
    case "diaria":
      return `${m} ${h} * * *`;
    case "dias_uteis":
      return `${m} ${h} * * 1-5`;
    case "semanal":
      return `${m} ${h} * * ${diasDaSemana(q).join(",")}`;
    case "mensal":
      return `${m} ${h} ${diasDoMes(q).join(",")} * *`;
  }
}

const juntar = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

/** A frase da tela: "todo dia às 07:00", "dias úteis às 08:30", "toda sexta às 18:00", "a cada 6 h". */
export function fraseDoQuando(q: Quando): string {
  if (q.frequencia === "manual") return "só quando você pedir";
  if (q.frequencia === "horas") return `a cada ${q.cada ?? 6} h`;
  const hora = normalizarHora(q.hora ?? "09:00") ?? "09:00";
  switch (q.frequencia) {
    case "diaria":
      return `todo dia às ${hora}`;
    case "dias_uteis":
      return `dias úteis às ${hora}`;
    case "semanal": {
      const ds = diasDaSemana(q);
      return ds.length === 1 ? `${DIAS_LONGOS[ds[0]!]} às ${hora}` : `${juntar(ds.map((d) => SIGLAS_NA_TELA[d]!))} às ${hora}`;
    }
    case "mensal": {
      const ds = diasDoMes(q);
      return ds.length === 1 ? `todo dia ${ds[0]} do mês às ${hora}` : `dias ${juntar(ds.map(String))} de cada mês às ${hora}`;
    }
  }
}

/**
 * O `ag` das páginas do protótipo (`assets/dados/skills.js`): `freq` dia | uteis | semana | horas | mes,
 * `dia` com segunda = 0, `hora`, `cada`, `inicio`.
 */
export interface Ag {
  freq: "dia" | "uteis" | "semana" | "horas" | "mes" | "manual";
  hora?: string;
  dia?: number;
  dias?: number[];
  cada?: number;
  inicio?: number;
}

export function quandoParaAg(q: Quando): Ag {
  if (q.frequencia === "manual") return { freq: "manual" };
  const hora = normalizarHora(q.hora ?? "09:00") ?? "09:00";
  switch (q.frequencia) {
    case "diaria":
      return { freq: "dia", hora };
    case "dias_uteis":
      return { freq: "uteis", hora };
    case "semanal": {
      const dias = diasDaSemana(q).map((d) => (d + 6) % 7); // domingo 0 → segunda 0
      return { freq: "semana", hora, dia: dias[0]!, dias };
    }
    case "mensal": {
      const dias = diasDoMes(q);
      return { freq: "mes", hora, dia: dias[0]!, dias };
    }
    case "horas":
      return q.inicio !== undefined ? { freq: "horas", cada: q.cada ?? 6, inicio: q.inicio } : { freq: "horas", cada: q.cada ?? 6 };
  }
}

/** O caminho de volta, para a tela poder mandar o `ag` que ela já tem. */
export function agParaQuando(ag: Ag): Quando {
  switch (ag.freq) {
    case "dia":
      return { frequencia: "diaria", hora: ag.hora ?? "09:00" };
    case "uteis":
      return { frequencia: "dias_uteis", hora: ag.hora ?? "09:00" };
    case "semana": {
      const dias = (ag.dias?.length ? ag.dias : [ag.dia ?? 0]).map((d) => SIGLAS[(d + 1) % 7]!);
      return { frequencia: "semanal", dias, hora: ag.hora ?? "09:00" };
    }
    case "mes":
      return { frequencia: "mensal", dias: ag.dias?.length ? ag.dias : [ag.dia ?? 1], hora: ag.hora ?? "09:00" };
    case "horas":
      return ag.inicio !== undefined ? { frequencia: "horas", cada: ag.cada ?? 6, inicio: ag.inicio } : { frequencia: "horas", cada: ag.cada ?? 6 };
    case "manual":
      return { frequencia: "manual" };
  }
}

/** Forma canônica para gravar: hora normalizada, dias em ordem, sem campos que a frequência não usa. */
export function normalizarQuando(q: Quando): Quando {
  switch (q.frequencia) {
    case "horas":
      return q.inicio !== undefined ? { frequencia: "horas", cada: q.cada ?? 6, inicio: q.inicio } : { frequencia: "horas", cada: q.cada ?? 6 };
    case "semanal":
      return { frequencia: "semanal", dias: diasDaSemana(q).map((d) => SIGLAS[d]!), hora: normalizarHora(q.hora ?? "09:00")! };
    case "mensal": {
      const dias = diasDoMes(q);
      const hora = normalizarHora(q.hora ?? "09:00")!;
      // um dia só, escrito como `dia_do_mes`, fica como veio
      return !q.dias?.length && dias.length === 1 ? { frequencia: "mensal", dia_do_mes: dias[0]!, hora } : { frequencia: "mensal", dias, hora };
    }
    case "manual":
      return { frequencia: "manual" };
    default:
      return { frequencia: q.frequencia, hora: normalizarHora(q.hora ?? "09:00")! };
  }
}

/** A próxima vez em que o cron cai, depois de `depois`, no fuso dado. Sem cron (`manual`): `null`. */
export function proximaExecucao(cron: string, fuso: string, depois: Date | number = Date.now()): Date | null {
  if (!cron) return null;
  return new Cron(cron, { timezone: fuso, paused: true }).nextRun(new Date(depois));
}

/** A última vez em que o cron caiu antes de `antes` (para achar o horário perdido). */
export function ultimaPrevista(cron: string, fuso: string, antes: Date | number = Date.now()): Date | null {
  if (!cron) return null;
  return new Cron(cron, { timezone: fuso, paused: true }).previousRuns(1, new Date(antes))[0] ?? null;
}

/** Dia (AAAA-MM-DD) e hora (HH:MM) de um instante, no fuso. */
export function partesNoFuso(d: Date | number, fuso: string): { dia: string; hora: string; semana: number } {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  const semana = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday ?? "");
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, semana };
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

/** "hoje 07:00", "amanhã 08:30", "sex 18:00", "12/12 09:00" — como `proxima()` do protótipo, mas no fuso. */
export function rotuloDaProxima(d: Date | number | null, fuso: string, agora: Date | number = Date.now()): string | null {
  if (d === null) return null;
  const alvo = partesNoFuso(d, fuso);
  const hoje = partesNoFuso(agora, fuso);
  const n = diasEntre(hoje.dia, alvo.dia);
  if (n === 0) return `hoje ${alvo.hora}`;
  if (n === 1) return `amanhã ${alvo.hora}`;
  if (n > 1 && n < 7) return `${SIGLAS_NA_TELA[alvo.semana]} ${alvo.hora}`;
  const [, mes, dia] = alvo.dia.split("-");
  return `${dia}/${mes} ${alvo.hora}`;
}

/** Um instante a partir de "AAAA-MM-DD" e "HH:MM" lidos no fuso dado (para os lembretes de tarefa). */
export function instanteNoFuso(dia: string, hora: string, fuso: string): number {
  const palpite = Date.parse(`${dia}T${hora}:00Z`);
  // corrige pelo deslocamento do fuso naquele instante (duas passadas resolvem a virada do horário de verão)
  let t = palpite;
  for (let i = 0; i < 2; i++) {
    const p = partesNoFuso(t, fuso);
    const visto = Date.parse(`${p.dia}T${p.hora}:00Z`);
    t += palpite - visto;
  }
  return t;
}
