// O que as páginas do trabalho do Claude (Entregas, Aprovações e a aba Claude) dividem: os ícones, o estado de uma
// execução, os tempos, o uso do plano em % (as mesmas regras de clientes/uso.js da casca antiga e claude.js) e o Markdown
// seguro das entregas. Texto de fora nunca entra como HTML cru: tudo é escapado antes das marcas.
import { DESENHOS } from "../../desenhos.ts";
import { esc } from "../../texto.ts";
import { DESENHOS_DO_TRABALHO } from "./desenhos.ts";
import { usoAtual, type Qualquer } from "./trabalho.ts";
import "./trabalho.css";

/** Um ícone de linha do LifeOS (os desenhos são constantes do código). */
export function Ic({ n, className, title }: { n: string; className?: string; title?: string }) {
  const svg = (
    <svg
      className={className ? `ic ${className}` : "ic"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: DESENHOS_DO_TRABALHO[n] ?? DESENHOS[n] ?? DESENHOS.hex ?? "" }}
    />
  );
  return title ? <span title={title}>{svg}</span> : svg;
}
/** O mesmo ícone, como texto HTML (para os pedaços montados com `esc`). */
export const icHtml = (n: string, cls = "") =>
  `<svg class="ic${cls ? " " + esc(cls) : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DESENHOS_DO_TRABALHO[n] ?? DESENHOS[n] ?? ""}</svg>`;

export const ESTADOS: Record<string, [string, string, string]> = {
  feito: ["okc", "sucesso", "Concluída"],
  rodando: ["giro", "atencao gira", "Rodando"],
  fila: ["pontoc", "neutro", "Na fila"],
  erro: ["xc", "perigo", "Falhou"],
  aguardando: ["relc", "feito", "Aguardando você"],
  cancelado: ["parc", "neutro", "Cancelada"],
  interrompida: ["parc", "atencao", "Interrompida"],
};
/** O ícone do estado de uma execução ou etapa. */
export function St({ e }: { e: string }) {
  const [ic, cls, nome] = ESTADOS[e] || ESTADOS.fila!;
  return <Ic n={ic} className={"st " + cls} title={nome} />;
}

export const ha = (t: number) => {
  const m = Math.round((Date.now() - t) / 60e3);
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};
export const dur = (r: Qualquer) => {
  const s = Math.max(0, Math.round(((r.fim || Date.now()) - r.inicio) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
export const GATILHO: Record<string, string> = { rotina: "rotina agendada", tarefa: "de uma tarefa", você: "você pediu", sugestão: "de uma sugestão" };
const MANUTENCAO = /^\/(aplicar-acoes|espelhar-[a-z0-9-]+)$/;
/** O lote das ações e os espelhos: não são trabalho seu, ficam recolhidos. */
export const ehManutencao = (r: Qualquer) => MANUTENCAO.test(String(r?.fluxo || "").trim()) || MANUTENCAO.test(String(r?.titulo || "").trim().split(/\s+/)[0] ?? "");
/** O começo da semana (segunda, 00:00) no relógio do navegador. */
export function inicioDaSemana() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
export const ir = (caminho: string) => {
  location.hash = "#/" + String(caminho).replace(/^#?\/?/, "");
};

// ------------------------------------------------------------------ o uso: em % da semana do plano (o US$ é secundário)
export const numPct = (v: unknown) => String(Math.round((Number(v) || 0) * 10) / 10).replace(".", ",");
export function dinheiro(v: unknown) {
  const n = Number(v) || 0;
  if (n > 0 && n < 0.01) return "< US$ 0,01";
  return `US$ ${n.toFixed(2).replace(".", ",")}`;
}
export function usdTxt(v: unknown) {
  const n = Number(v) || 0;
  if (n <= 0) return "US$ 0";
  if (n < 0.01) return "<US$ 0,01";
  return "US$ " + n.toFixed(n < 100 ? 2 : 0).replace(".", ",");
}
export const tokensTxt = (n: unknown) => `${((Number(n) || 0) / 1000).toFixed(1).replace(".", ",")}K`;
function pctDoCusto(usd: unknown) {
  const r = Number(usoAtual()?.usdPorPct);
  const v = Number(usd);
  return r > 0 && Number.isFinite(v) ? v / r : null;
}
/** O uso de uma execução, em % da semana: o medido; sem medida, o custo convertido pela média do histórico; senão "—". */
export function usoDaExecucao(r: Qualquer): { txt: string; titulo: string } {
  const custo = Number(r?.custo) || 0;
  const usd = custo ? ` · custo estimado ${dinheiro(custo)} (a preço de lista, não é cobrança)` : "";
  if (typeof r?.pctSemana === "number") return { txt: `≈${numPct(r.pctSemana)}%`, titulo: `≈${numPct(r.pctSemana)}% da semana do plano: a diferença do /usage antes e depois desta execução (outras sessões do Claude no mesmo período contam junto)${usd}` };
  const p = pctDoCusto(custo);
  if (p !== null && custo > 0) return { txt: `≈${numPct(p)}%`, titulo: `≈${numPct(p)}% da semana do plano, convertido do custo pela média do seu histórico (esta execução não foi medida)${usd}` };
  return { txt: "—", titulo: `Sem medida do plano para esta execução (ela roda sem o motor do Claude, ou ainda não houve leitura do /usage)${usd}` };
}
/** Um valor em US$ (soma, média) em ≈% da semana, com o US$ no título; "—" sem histórico. */
export function usoDoCusto(usd: unknown): { txt: string; titulo: string } {
  const v = Number(usd) || 0;
  const p = pctDoCusto(v);
  const sec = `custo estimado ${dinheiro(v)} (a preço de lista, não é cobrança)`;
  if (!v) return { txt: "0%", titulo: sec };
  return p === null ? { txt: "—", titulo: `Ainda não há histórico para converter o custo em % da semana · ${sec}` } : { txt: `≈${numPct(p)}%`, titulo: `≈${numPct(p)}% da semana do plano, pela média do seu histórico · ${sec}` };
}
/** "em 2 h 14 min", "amanhã, 09:00" ou "qua, 09:00": quando uma janela do plano reinicia. */
export function reiniciaTxt(t: unknown, agora = Date.now()) {
  if (typeof t === "string" && t.trim()) return t;
  if (typeof t !== "number" || !Number.isFinite(t)) return null;
  const falta = Math.max(0, t - agora);
  if (falta < 12 * 36e5) {
    const h = Math.floor(falta / 36e5);
    const m = Math.round((falta % 36e5) / 6e4);
    return `em ${h ? `${h} h ` : ""}${m} min`;
  }
  const d = new Date(t);
  const hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const amanha = new Date(agora + 864e5).toDateString() === d.toDateString();
  return amanha ? `amanhã, ${hm}` : `${d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}, ${hm}`;
}
/** O uso de uma execução, num `<span>` mono com a explicação no título. */
export function Uso({ r, sufixo = "", className = "mono" }: { r: Qualquer; sufixo?: string; className?: string }) {
  const u = usoDaExecucao(r);
  return (
    <span className={className} title={u.titulo}>
      {u.txt}
      {sufixo && u.txt !== "—" ? sufixo : ""}
    </span>
  );
}

/** HTML já montado com `esc` (nunca texto cru de fora). */
export function Html({ html, className, id, como = "div" }: { html: string; className?: string; id?: string; como?: "div" | "span" | "article" | "pre" | "ul" | "p" }) {
  const T = como;
  return <T className={className} id={id} dangerouslySetInnerHTML={{ __html: html }} />;
}

// ------------------------------------------------------------------ os domínios (as listas da Agenda)
const CORES: Record<string, string> = { azul: "var(--link)", verde: "var(--sucesso)", amarelo: "var(--atencao)", roxo: "var(--feito)", laranja: "var(--marca)", vermelho: "var(--perigo)", rosa: "#e87ba4", água: "#1baf7a", cinza: "var(--fg-suave)" };
const PADRAO = [
  { id: "trabalho", nome: "Trabalho", ic: "laptop" },
  { id: "saude", nome: "Saúde", ic: "heartpulse" },
  { id: "casa", nome: "Casa", ic: "home" },
  { id: "financas", nome: "Finanças", ic: "wallet" },
  { id: "pessoas", nome: "Pessoas", ic: "users" },
  { id: "estudos", nome: "Estudos", ic: "grad" },
  { id: "lazer", nome: "Lazer", ic: "plane" },
];
export interface Dominio {
  id: string;
  nome: string;
  ic: string;
  cor?: string;
}
/** As listas da Agenda (cada lista é um domínio); sem elas, os sete de sempre. */
export function dominios(estado: Qualquer): Dominio[] {
  const listas = Array.isArray(estado?.listas) ? estado.listas.filter((l: Qualquer) => l && !l.arquivada && l.id) : [];
  if (!listas.length) return PADRAO;
  return listas.map((l: Qualquer) => ({ id: String(l.id), nome: String(l.nome ?? l.id), ic: String(l.icone || l.ic || "list"), cor: typeof l.cor === "string" ? CORES[l.cor] || (/^(#[0-9a-f]{3,8}|var\(--[\w-]+\))$/i.test(l.cor) ? l.cor : undefined) : undefined }));
}
const idSeguro = (s: string) => String(s).replace(/[^\w-]/g, "");
/** A pílula do domínio (`.dom`); com `aoClicar`, filtra por ele. */
export function PilulaDominio({ id, lista, aoClicar }: { id: string | null | undefined; lista: Dominio[]; aoClicar?: (id: string) => void }) {
  const d = id ? lista.find((x) => x.id === id) : null;
  if (!d) return null;
  return (
    <span
      className={`dom ${idSeguro(d.id)}`}
      style={d.cor ? ({ "--dc": d.cor } as Record<string, string>) : undefined}
      data-lente={aoClicar ? idSeguro(d.id) : undefined}
      role={aoClicar ? "button" : undefined}
      title={aoClicar ? `Ver só ${d.nome}` : undefined}
      onClick={aoClicar ? () => aoClicar(d.id) : undefined}
    >
      {d.nome}
    </span>
  );
}

// ------------------------------------------------------------------ o Markdown das entregas (as marcas do leitor da Memória)
/**
 * `##`/`###`, tabelas, listas, `- [ ]`, `**`, `*`, `` ` `` e `[[nota|apelido]]`. **Sem HTML cru**: cada linha é escapada
 * antes de qualquer marca, e os links só apontam para `#/memoria/…`.
 */
export function markdownDaEntrega(txt: string) {
  const acharNota = (n: string) => {
    if (/(^|\/)\.\.(\/|$)/.test(n) || n.startsWith("/")) return null;
    return /\.[a-z0-9]+$/i.test(n) ? n : n + ".md";
  };
  const linha = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, n: string, ap?: string) => {
        const bruto = n.trim().replace(/&lt;/g, "<").replace(/&amp;/g, "&");
        const c = acharNota(bruto);
        const rot = ap || (n.split("/").pop() ?? n).replace(/\.md$/, "");
        return c ? `<a href="#/memoria/${esc(c)}">${rot}</a>` : `<i>${rot}</i>`;
      })
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/\*([^*]+)\*/g, "<i>$1</i>");
  const ls = String(txt || "").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < ls.length) {
    const l = ls[i] ?? "";
    let m: RegExpExecArray | null;
    if (!l.trim()) {
      i++;
      continue;
    }
    if ((m = /^(#{2,3})\s+(.*)/.exec(l))) {
      const n = m[1]!.length;
      out.push(`<h${n}>${linha(m[2] ?? "")}</h${n}>`);
      i++;
      continue;
    }
    if (/^#\s+/.test(l)) {
      out.push(`<h2>${linha(l.replace(/^#\s+/, ""))}</h2>`);
      i++;
      continue;
    }
    if (l.startsWith("|")) {
      const linhas: string[] = [];
      while (i < ls.length && (ls[i] ?? "").startsWith("|")) linhas.push(ls[i++] ?? "");
      const cels = (s: string) =>
        s
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      const corpo = linhas.filter((s, k) => !(k === 1 && /^[\s|:-]+$/.test(s)));
      const cab = cels(corpo[0] ?? "");
      out.push(
        `<div class="mem-rolagem"><table>${cab.some(Boolean) ? `<thead><tr>${cab.map((c) => `<th>${linha(c)}</th>`).join("")}</tr></thead>` : ""}<tbody>${corpo
          .slice(1)
          .map((s) => `<tr>${cels(s).map((c) => `<td>${linha(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      continue;
    }
    if (/^(- |\* |\d+\. )/.test(l)) {
      const ord = /^\d/.test(l);
      const itens: string[] = [];
      while (i < ls.length && /^(- |\* |\d+\. )/.test(ls[i] ?? "")) {
        const s = (ls[i++] ?? "").replace(/^(- |\* |\d+\. )/, "");
        const c = /^\[( |x)\]\s+(.*)/.exec(s);
        itens.push(c ? `<li class="chk"><input type="checkbox" aria-label="Marcar" ${c[1] === "x" ? "checked" : ""}><span>${linha(c[2] ?? "")}</span></li>` : `<li>${linha(s)}</li>`);
      }
      out.push(`<${ord ? "ol" : "ul"}>${itens.join("")}</${ord ? "ol" : "ul"}>`);
      continue;
    }
    out.push(`<p>${linha(l)}</p>`);
    i++;
  }
  return out.join("");
}
