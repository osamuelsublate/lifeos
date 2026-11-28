/**
 * Datas do cofre de demonstração. O protótipo vive em 26/11/2026; o cofre gerado vive no dia da geração (ou em --hoje).
 * Tudo é escrito primeiro na data do protótipo e deslocado no fim, num passe só sobre o texto e os caminhos:
 * datas ISO (AAAA-MM-DD), data e hora ISO, meses (AAAA-MM) e nomes de arquivo datados andam o mesmo número de dias.
 */

export const HOJE_PROTOTIPO = "2026-11-26";
/** São Paulo não tem horário de verão desde 2019: o fuso é fixo. */
export const OFFSET = "-03:00";
const OFFSET_MS = -3 * 36e5;
const DIA = 864e5;

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
/** Os dias na ordem do protótipo (0 = segunda). */
export const DIAS_SEG = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const;

const utc = (iso: string) => Date.parse(iso + "T12:00:00Z");
export const isoDeUtc = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Quantos dias separam o "hoje" do protótipo do "hoje" pedido. */
export function deslocamentoAte(hoje: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoje) || Number.isNaN(utc(hoje))) throw new Error(`data inválida: ${hoje} (use AAAA-MM-DD)`);
  return Math.round((utc(hoje) - utc(HOJE_PROTOTIPO)) / DIA);
}

/** A data local (São Paulo) de agora, AAAA-MM-DD. */
export function hojeLocal(agora = Date.now()): string {
  return isoDeUtc(agora + OFFSET_MS);
}

export const somarDias = (iso: string, dias: number) => isoDeUtc(utc(iso) + dias * DIA);

/** Um instante (ms) como data e hora ISO no fuso de São Paulo: 2026-11-26T09:05:00-03:00. */
export function isoLocal(ms: number): string {
  return new Date(ms + OFFSET_MS).toISOString().slice(0, 19) + OFFSET;
}
/** Um instante (ms) como data local, AAAA-MM-DD. */
export const dataLocal = (ms: number) => isoDeUtc(ms + OFFSET_MS);
/** Horas decimais (9.5) como HH:MM. */
export function hhmm(h: number): string {
  const m = Math.round(h * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
/** Uma data e uma hora (HH:MM) como data e hora ISO local. */
export const quandoLocal = (iso: string, hora: string) => `${iso}T${hora.length === 5 ? hora + ":00" : hora}${OFFSET}`;

export const diaDaSemana = (iso: string) => SEMANA[new Date(utc(iso)).getUTCDay()];

/** A semana ISO de uma data: "2026-48". */
export function semanaIso(iso: string): string {
  const d = new Date(utc(iso));
  const dia = (d.getUTCDay() + 6) % 7; // seg = 0
  d.setUTCDate(d.getUTCDate() - dia + 3); // a quinta da semana decide o ano
  const ano = d.getUTCFullYear();
  const n = 1 + Math.floor(Math.floor((d.getTime() - Date.UTC(ano, 0, 1)) / DIA) / 7);
  return `${ano}-${String(n).padStart(2, "0")}`;
}

/** Gira um dia da semana (0 = segunda) pelo deslocamento, para uma repetição semanal continuar caindo no mesmo dia relativo. */
export const girarDia = (d: number, dias: number) => (((d + dias) % 7) + 7) % 7;

const RE_DATA = /(?<!\d)(\d{4})-(\d{2})(?:-(\d{2}))?(?!\d)/g;

/**
 * Desloca toda data ISO de um texto pelo número de dias. Um mês sozinho (AAAA-MM) anda um número inteiro de meses: o mês
 * do "hoje" do protótipo vira o mês do "hoje" pedido (somar dias a um mês não seria uma troca de um para um).
 */
export function deslocarTexto(texto: string, dias: number): string {
  if (!dias) return texto;
  const alvo = somarDias(HOJE_PROTOTIPO, dias);
  const meses = (+alvo.slice(0, 4) * 12 + +alvo.slice(5, 7)) - (+HOJE_PROTOTIPO.slice(0, 4) * 12 + +HOJE_PROTOTIPO.slice(5, 7));
  return texto.replace(RE_DATA, (todo, a: string, m: string, d?: string) => {
    const ano = +a, mes = +m;
    if (ano < 1990 || ano > 2100 || mes < 1 || mes > 12) return todo;
    if (d !== undefined) {
      const dia = +d;
      if (dia < 1 || dia > 31) return todo;
      return somarDias(`${a}-${m}-${d}`, dias);
    }
    const k = ano * 12 + (mes - 1) + meses;
    return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
  });
}

/** Marcadores que só podem ser calculados depois do deslocamento (a data de dentro já foi deslocada). */
export function resolverMarcadores(texto: string): string {
  return texto
    .replace(/⟪semana:(\d{4}-\d{2}-\d{2})⟫/g, (_, iso: string) => semanaIso(iso))
    .replace(/⟪dsem:(\d{4}-\d{2}-\d{2})⟫/g, (_, iso: string) => diaDaSemana(iso))
    .replace(/⟪extenso:(\d{4}-\d{2}-\d{2})⟫/g, (_, iso: string) => porExtenso(iso));
}
const SEMANA_LONGA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "Quinta, 26 de novembro", como o protótipo escreve o título da nota do dia. */
export function porExtenso(iso: string): string {
  const d = new Date(utc(iso));
  return `${SEMANA_LONGA[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES_LONGOS[d.getUTCMonth()]}`;
}
export const marcaExtenso = (iso: string) => `⟪extenso:${iso}⟫`;
export const marcaSemana = (iso: string) => `⟪semana:${iso}⟫`;
export const marcaDiaDaSemana = (iso: string) => `⟪dsem:${iso}⟫`;

/** Um instante (ms) do protótipo deslocado. */
export const deslocarMs = (ms: number | null | undefined, dias: number) => (typeof ms === "number" ? ms + dias * DIA : ms ?? null);

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "25 nov" (o jeito do protótipo nas telas de Finanças e Treino) como data ISO, no ano de 2026. */
export function dataDeRotulo(rotulo: string, ano = 2026): string | null {
  const m = /(\d{1,2})\s+([a-zç]{3})/i.exec(rotulo);
  if (!m) return null;
  const k = MESES.indexOf(m[2]!.toLowerCase());
  if (k < 0) return null;
  return `${ano}-${String(k + 1).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
}
