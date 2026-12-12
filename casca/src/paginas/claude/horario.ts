// O horário das rotinas (frase, cron, ocorrências na semana e a próxima) e os nomes das ferramentas em português: as
// mesmas regras de dados/skills.js da casca antiga e clientes/claude.js. Com a ponte, o cron, a frase e a próxima vêm do
// agendador; estas só valem enquanto a resposta dele não chega (a escrita otimista).
import type { Qualquer } from "../entregas/trabalho.ts";

export const DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const DIAS_LONGOS = ["toda segunda", "toda terça", "toda quarta", "toda quinta", "toda sexta", "todo sábado", "todo domingo"];
const diasDaSemana = (ag: Qualquer): number[] => (Array.isArray(ag.dias) && ag.dias.length ? ag.dias : [ag.dia ?? 0]);
const diasDoMes = (ag: Qualquer): number[] => (Array.isArray(ag.dias) && ag.dias.length ? ag.dias : [ag.dia ?? 1]);
export const hojeIdx = () => (new Date().getDay() + 6) % 7; // seg = 0

export function cron(ag: Qualquer) {
  if (ag.freq === "manual") return "";
  if (ag.freq === "horas") return ag.inicio ? `0 ${Array.from({ length: 24 / ag.cada }, (_, i) => ag.inicio + i * ag.cada).join(",")} * * *` : `0 */${ag.cada} * * *`;
  const [h, m] = String(ag.hora || "09:00")
    .split(":")
    .map(Number);
  if (ag.freq === "mes") return `${m} ${h} ${diasDoMes(ag).join(",")} * *`;
  return `${m} ${h} * * ${ag.freq === "dia" ? "*" : ag.freq === "uteis" ? "1-5" : diasDaSemana(ag).map((d) => (d + 1) % 7).join(",")}`;
}
export function frase(ag: Qualquer) {
  if (ag.freq === "manual") return "só quando você pedir";
  if (ag.freq === "horas") return `a cada ${ag.cada} h`;
  if (ag.freq === "mes") return `todo dia ${diasDoMes(ag).join(", ")} do mês às ${ag.hora}`;
  if (ag.freq === "semana" && diasDaSemana(ag).length > 1) return `${diasDaSemana(ag).map((d) => DIAS[d]).join(", ")} às ${ag.hora}`;
  return `${ag.freq === "dia" ? "todo dia" : ag.freq === "uteis" ? "dias úteis" : DIAS_LONGOS[diasDaSemana(ag)[0] ?? 0]} às ${ag.hora}`;
}
/** `[{ dia: 0..6, hora: 'HH:MM' }]` na semana. */
export function ocorrencias(ag: Qualquer): Array<{ dia: number; hora: string }> {
  if (!ag || ag.freq === "manual") return [];
  let dias = ag.freq === "uteis" ? [0, 1, 2, 3, 4] : ag.freq === "semana" ? diasDaSemana(ag) : [0, 1, 2, 3, 4, 5, 6];
  if (ag.freq === "mes") {
    const seg = new Date();
    seg.setDate(seg.getDate() - hojeIdx());
    dias = dias.filter((d) => {
      const x = new Date(seg);
      x.setDate(seg.getDate() + d);
      return diasDoMes(ag).includes(x.getDate());
    });
  }
  const horas = ag.freq === "horas" ? Array.from({ length: 24 / ag.cada }, (_, i) => String((ag.inicio || 0) + i * ag.cada).padStart(2, "0") + ":00") : [String(ag.hora)];
  return dias.flatMap((dia) => horas.map((hora) => ({ dia, hora })));
}
export function proxima(ag: Qualquer) {
  if (!ag || ag.freq === "manual") return "só quando você pedir";
  if (ag.freq === "mes") {
    const agora = new Date();
    const [h, m] = String(ag.hora).split(":").map(Number);
    for (let d = 0; d < 62; d++) {
      const x = new Date(agora);
      x.setDate(agora.getDate() + d);
      x.setHours(h ?? 0, m ?? 0, 0, 0);
      if (x > agora && diasDoMes(ag).includes(x.getDate())) return `${d === 0 ? "hoje" : d === 1 ? "amanhã" : `${x.getDate()}/${x.getMonth() + 1}`} ${ag.hora}`;
    }
    return "—";
  }
  const oc0 = ocorrencias(ag);
  if (!oc0.length) return "—";
  const agora = new Date();
  const hoje = hojeIdx();
  const min = agora.getHours() * 60 + agora.getMinutes();
  const oc = oc0
    .map((o) => {
      const [h, m] = o.hora.split(":").map(Number);
      let d = o.dia - hoje;
      if (d < 0 || (d === 0 && (h ?? 0) * 60 + (m ?? 0) <= min)) d += 7;
      return { ...o, d, t: d * 1440 + (h ?? 0) * 60 + (m ?? 0) };
    })
    .sort((a, b) => a.t - b.t)[0]!;
  return `${oc.d === 0 ? "hoje" : oc.d === 1 ? "amanhã" : DIAS[oc.dia]} ${oc.hora}`;
}

// ------------------------------------------------------------------ as ferramentas, em português (igual a skills/skills.ts da ponte)
const ACOES: Record<string, string> = {
  Read: "Ler as notas",
  Grep: "Buscar nas notas",
  Glob: "Achar arquivos nas notas",
  Edit: "Editar notas",
  Write: "Escrever notas",
  Bash: "Rodar comandos no terminal",
  WebFetch: "Abrir páginas da web",
  WebSearch: "Pesquisar na web",
  TodoWrite: "Anotar os passos",
  mcp__lifeos__entregar: "Publicar o resultado em Entregas",
  mcp__lifeos__notificar: "Notificar você",
  mcp__lifeos__propor: "Propor mudanças nas notas",
  mcp__lifeos__publicar_artefato: "Publicar um artefato",
  mcp__lifeos__acao_resultado: "Confirmar uma ação na agenda ou no e-mail",
  mcp__lifeos__tarefas_criar: "Criar tarefas",
};
const CONECTORES: Record<string, string> = { google_calendar: "Google Agenda", "google-calendar": "Google Agenda", gcal: "Google Agenda", gmail: "Gmail", telegram: "Telegram", playwright: "Navegador", navegador: "Navegador", browser: "Navegador", "claude-in-chrome": "Navegador" };
export function acaoDaFerramenta(f: string) {
  const nome = String(f).replace(/\(.*\)$/, "");
  if (ACOES[f]) return ACOES[f]!;
  if (ACOES[nome]) return f === nome ? ACOES[nome]! : `${ACOES[nome]}: ${f.slice(nome.length + 1, -1)}`;
  const m = /^mcp__.+?__(.+)$/.exec(f);
  if (m) return m[1]!.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  return f;
}
export function conectorDaFerramenta(f: string) {
  const m = /^mcp__(.+?)(?:__.*)?$/.exec(f);
  if (!m) return "Memória";
  const s = m[1]!.replace(/^claude_ai_/, "");
  if (s === "lifeos") return "Memória";
  return CONECTORES[s.toLowerCase()] || s.replace(/[_-]+/g, " ").trim();
}
/** `allowed-tools` vem como lista YAML ou como texto ("Read, Grep, Bash(git log *)"). */
export function ferramentasDe(v: unknown): string[] {
  if (Array.isArray(v)) return v.flatMap(ferramentasDe);
  if (typeof v !== "string") return [];
  const saida: string[] = [];
  let atual = "";
  let fundo = 0;
  for (const c of v) {
    if (c === "(") fundo++;
    if (c === ")") fundo = Math.max(0, fundo - 1);
    if (fundo === 0 && (c === "," || /\s/.test(c))) {
      if (atual.trim()) saida.push(atual.trim());
      atual = "";
      continue;
    }
    atual += c;
  }
  if (atual.trim()) saida.push(atual.trim());
  return saida;
}
const PARECE_FERRAMENTA = /^(mcp__[\w-]+(__[\w*-]+)?|[A-Z][A-Za-z]+(\(.*\))?)$/;
export const pareceFerramenta = (t: string) => PARECE_FERRAMENTA.test(String(t).trim());
/** Troca (ou tira, com lista vazia) a chave `chave:` do cabeçalho por uma lista YAML; o resto do arquivo fica igual. */
export function trocarListaNoCabecalho(texto: string, chave: string, lista: string[]) {
  const linhas = texto.split("\n");
  if (linhas[0]?.trim() !== "---") return texto;
  const fim = linhas.findIndex((l, k) => k > 0 && l.trim() === "---");
  if (fim < 0) return texto;
  const cab = linhas.slice(1, fim);
  const ini = cab.findIndex((l) => new RegExp(`^${chave}\\s*:`).test(l));
  const bloco = lista.length ? [`${chave}:`, ...lista.map((x) => `  - ${x}`)] : [];
  if (ini < 0) cab.push(...bloco);
  else {
    let k = ini + 1;
    while (k < cab.length && (/^\s+\S/.test(cab[k]!) || /^\s*-\s/.test(cab[k]!))) k++;
    cab.splice(ini, k - ini, ...bloco);
  }
  return ["---", ...cab, ...linhas.slice(fim)].join("\n");
}
export const CONECTOR_IC: Record<string, string> = { "Google Agenda": "calendar", Gmail: "mail", Banco: "wallet", Telegram: "send", Navegador: "globe", Memória: "book", Conectores: "link" };
export const REGRAS_DA_SKILL: Record<string, [string, string, string]> = { livre: ["Livre", "sucesso", "faz sem perguntar"], aprova: ["Pede aprovação", "feito", "para e espera o seu ok"], nunca: ["Nunca", "perigo", "bloqueado nesta skill"] };
