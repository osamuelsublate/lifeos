// O markdown das notas com as marcações do Obsidian, sempre seguro: o texto é escapado antes de qualquer marca.
// [[ligações]] (com apelido e "nota que ainda não existe"), #tags, caixas de marcar que marcam, callouts, tabela,
// código e ![[incorporação]] (a outra nota, ou o artefato, aparece dentro desta).
import { esc } from "../../texto.ts";
import { icHtml } from "../entregas/comum.tsx";
import { arquivo, artefatoDaNota, conteudo, ehPasta, garantir, MODOS, TIPOS_ART } from "./cofre.ts";

/** Para valor de atributo. */
export const atr = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** O nome curto de uma nota (sem pasta e sem .md), como o Obsidian mostra. */
export const curto = (c: string) => {
  const n = c.split("/").pop() ?? c;
  return n === "CLAUDE.md" ? (c.includes("/") ? c.replace(/\.md$/, "") : "CLAUDE") : n.replace(/\.md$/, "");
};
/** Notas com nome de data (diario/2026-11-24) aparecem com a pasta, para não ficarem ambíguas. */
export const legivel = (c: string) => (/^\d{4}-\d{2}/.test(curto(c)) ? c.replace(/\.(md|csv)$/, "") : curto(c));
export const icArq = (c: string) => (c.endsWith("CLAUDE.md") ? "book" : c.endsWith(".csv") ? "list" : "file");
export const ic = icHtml;

const IC_CALLOUT: Record<string, string> = { note: "pencil", tip: "flame", warning: "info", info: "info", important: "flag" };
const NOME_CALLOUT: Record<string, string> = { note: "Nota", tip: "Dica", warning: "Atenção", info: "Informação", important: "Importante" };

export interface OpcoesDoMd {
  /** As caixas de marcar marcam (a nota aberta, que é sua). */
  marcavel?: boolean;
  semH1?: boolean;
  prof?: number;
  /** `[[Nome]]` sem a pasta vale pelo que o índice resolveu (as ligações da nota aberta). */
  res?: Map<string, string> | null;
}

export function md(txt: string, o: OpcoesDoMd = {}): string {
  const { marcavel = false, semH1 = false, prof = 0, res = null } = o;
  const achar = (c: string) => arquivo(c) || arquivo(res?.get(c) || "") || arquivo(c + ".md");
  const wl = (c0: string, al?: string) => {
    const a = achar(c0);
    const c = a ? a.c : c0;
    return `<a class="mem-wl ${a || ehPasta(c) ? "" : "falta"}" href="#/memoria/${atr(c)}" data-nota="${atr(c)}"${a ? "" : ' title="Esta nota ainda não existe: clique para criar"'}>${esc(al || curto(c))}</a>`;
  };
  const linha = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, "$1<i>$2</i>")
      .replace(/!?\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, c: string, al?: string) => wl(c.trim(), al))
      .replace(/(^|[\s(])#([a-zà-ú][\wà-ú-]*)/gi, (_, p: string, t: string) => `${p}<a class="mem-tag" data-tag="${t.toLowerCase()}" href="#/memoria">#${t}</a>`)
      .replace(/execução #(\d{2,})/g, '<a href="#/atividade/$1">execução #$1</a>');
  const ls = String(txt || "").replace(/\r/g, "").replace(/\s+$/, "").split("\n");
  const out: string[] = [];
  let i = 0;
  let h1 = false;
  let nh = 0;
  while (i < ls.length) {
    const l = ls[i]!;
    let m: RegExpExecArray | null;
    if (!l.trim()) {
      i++;
      continue;
    }
    if ((m = /^(#{1,3})\s+(.*)/.exec(l))) {
      i++;
      if (m[1]!.length === 1 && semH1 && !h1) {
        h1 = true;
        continue;
      }
      out.push(`<h${m[1]!.length}${prof || m[1]!.length === 1 ? "" : ` id="mem-h-${nh++}"`}>${linha(m[2]!)}</h${m[1]!.length}>`);
      continue;
    }
    if ((m = /^!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l))) {
      const a = achar(m[1]!.trim());
      i++;
      const art = a && artefatoDaNota(a.c);
      if (art && prof < 1) {
        out.push(
          `<div class="mem-embutida art"><a class="mem-embutida-cab" href="#/memoria/${atr(art.nota)}">${ic(TIPOS_ART[art.tipo]?.[1] || "board")}${esc(art.titulo)}<span class="art-chip ${atr(art.modo)}">${MODOS[art.modo]?.[0] || ""}</span></a><iframe class="art-frame mini" data-art="${atr(art.id)}" title="${atr(art.titulo)}"></iframe></div>`,
        );
        continue;
      }
      if (a && !a.carregada && prof < 1) {
        garantir([a.c]);
        out.push(`<div class="mem-embutida"><a class="mem-embutida-cab" href="#/memoria/${atr(a.c)}">${ic(icArq(a.c))}${esc(curto(a.c))}</a><p class="mem-dica">Carregando…</p></div>`);
        continue;
      }
      out.push(
        a && prof < 1
          ? `<div class="mem-embutida"><a class="mem-embutida-cab" href="#/memoria/${atr(a.c)}">${ic(icArq(a.c))}${esc(curto(a.c))}</a><div class="mem-md">${md(conteudo(a), { semH1: true, prof: prof + 1, res })}</div></div>`
          : `<p>${wl(m[1]!.trim())}</p>`,
      );
      continue;
    }
    if (l.startsWith("|")) {
      const linhas: string[] = [];
      while (i < ls.length && ls[i]!.startsWith("|")) linhas.push(ls[i++]!);
      const cels = (s: string) => s.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const corpo = linhas.filter((s, k) => !(k === 1 && /^[\s|:-]+$/.test(s)));
      out.push(
        `<div class="mem-rolagem"><table><thead><tr>${cels(corpo[0] ?? "").map((c) => `<th>${linha(c)}</th>`).join("")}</tr></thead><tbody>${corpo
          .slice(1)
          .map((s) => `<tr>${cels(s).map((c) => `<td>${linha(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      continue;
    }
    if (/^- /.test(l)) {
      const itens: string[] = [];
      while (i < ls.length && /^- /.test(ls[i]!)) {
        const t = ls[i]!.slice(2);
        const c = /^\[( |x)\]\s+(.*)/.exec(t);
        itens.push(c ? `<li class="chk"><input type="checkbox" ${marcavel ? `data-l="${i}"` : "disabled"} ${c[1] === "x" ? "checked" : ""}><span>${linha(c[2]!)}</span></li>` : `<li>${linha(t)}</li>`);
        i++;
      }
      out.push(`<ul>${itens.join("")}</ul>`);
      continue;
    }
    if (/^\d+\. /.test(l)) {
      const itens: string[] = [];
      while (i < ls.length && /^\d+\. /.test(ls[i]!)) itens.push(`<li>${linha(ls[i++]!.replace(/^\d+\. /, ""))}</li>`);
      out.push(`<ol>${itens.join("")}</ol>`);
      continue;
    }
    if (l.startsWith(">")) {
      const bloco: string[] = [];
      while (i < ls.length && ls[i]!.startsWith(">")) bloco.push(ls[i++]!.replace(/^>\s?/, ""));
      const c = /^\[!(\w+)\]\s*(.*)$/.exec(bloco[0] ?? "");
      if (c) {
        const t = c[1]!.toLowerCase();
        out.push(
          `<div class="mem-callout ${IC_CALLOUT[t] ? t : "note"}"><div class="mem-callout-t">${ic(IC_CALLOUT[t] || "pencil")}${linha(c[2] || NOME_CALLOUT[t] || "Nota")}</div>${bloco.slice(1).length ? `<p>${bloco.slice(1).map(linha).join("<br>")}</p>` : ""}</div>`,
        );
      } else out.push(`<blockquote>${bloco.map(linha).join("<br>")}</blockquote>`);
      continue;
    }
    const par: string[] = [];
    while (i < ls.length && ls[i]!.trim() && !/^(#{1,3}\s|- |\||>|\d+\. |!\[\[)/.test(ls[i]!)) par.push(linha(ls[i++]!));
    out.push(`<p>${par.join("<br>")}</p>`);
  }
  return out.join("");
}

/** Um CSV como tabela (cada célula escapada). */
export function csv(txt: string) {
  const ls = String(txt || "").trim().split("\n").map((l) => l.split(","));
  return `<div class="mem-rolagem"><table class="mem-csv"><thead><tr><th class="n"></th>${(ls[0] || []).map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${ls
    .slice(1)
    .map((l, k) => `<tr><td class="n">${k + 1}</td>${l.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

/** O que a ponte já escapou na busca: só o `<mark>` passa. */
export const marcas = (h: string) => String(h || "").replace(/<(?!\/?mark>)/g, "&lt;");

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const diaDe = (t: number) => {
  const d = new Date(t);
  const h = new Date();
  const dd = Math.round((+new Date(h.getFullYear(), h.getMonth(), h.getDate()) - +new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return `${dd === 0 ? "hoje" : dd === 1 ? "ontem" : DIAS[d.getDay()]}, ${d.getDate()} ${MESES[d.getMonth()]}`;
};
export const chaveDia = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
export const dataBr = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? `${+m[3]!} ${MESES[+m[2]! - 1]} ${m[1]}` : s || "";
};
export const dataCurta = (t: number) => {
  const d = new Date(t);
  return `${d.getDate()} ${MESES[d.getMonth()]}`;
};
export const num = (v: unknown) => (typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : String(v ?? ""));
export const pl = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`;
/** Um nome de arquivo a partir de um título (a mesma regra da ponte para a nota nova). */
export const slugDe = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
export const semLink = (x: unknown) => String(x ?? "").trim().replace(/^!?\[\[|\]\]$/g, "").split("|")[0] ?? "";
