// O arranjo do Início (12 colunas; linhas de 76 px): onde fica cada widget e de que tamanho. As mesmas regras de
// front/assets/paginas/_widgets.js: guardado neste navegador (`lifeos-inicio-v2`) e nas preferências do cofre (a mesma
// chave), valendo o mais novo; o que existe e você não tirou entra sozinho (um app novo, no topo, marcado "novo").
import { arranjoDasPreferencias, guardarArranjo, widgetsExtra } from "./dados.ts";

export const COLS = 12;
export interface Item {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  novo?: boolean;
}
export interface Arranjo {
  itens: Item[];
  fora: string[];
  vistos: unknown[];
  quando?: number;
}
/** O mínimo do catálogo que o arranjo precisa saber de um widget. */
export interface NoCatalogo {
  id: string;
  de: "lifeos" | "app" | "artefato";
  tam: [number, number];
}

export const PADRAO: Item[] = [
  { id: "entregas", x: 0, y: 0, w: 6, h: 4 },
  { id: "agenda", x: 6, y: 0, w: 3, h: 4 },
  { id: "aprovacoes", x: 9, y: 0, w: 3, h: 2 },
  { id: "email", x: 9, y: 2, w: 3, h: 2 },
  { id: "memoria", x: 0, y: 4, w: 12, h: 5 },
  { id: "passos", x: 0, y: 9, w: 6, h: 3 },
  { id: "app:financas", x: 6, y: 9, w: 3, h: 3 },
  { id: "app:treino", x: 9, y: 9, w: 3, h: 3 },
  { id: "habitos", x: 0, y: 12, w: 8, h: 3 },
  { id: "diario", x: 8, y: 12, w: 4, h: 3 },
  { id: "rotinas", x: 0, y: 15, w: 4, h: 2 },
  { id: "uso", x: 0, y: 17, w: 4, h: 4 },
  { id: "artefato:guardar-lisboa", x: 4, y: 15, w: 8, h: 6 },
];
const CHAVE = "lifeos-inicio-v2";
export const colide = (a: Item, b: Item) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Assenta o arranjo: `fixo` (o que você está arrastando) fica onde está. Cada um dos outros sobe até encostar em quem
 * está em cima dele, sem atravessar ninguém. Quem está em lugar ocupado desce até caber. `antes`: quem ganha o empate
 * na mesma linha (o que acabou de trocar de lugar).
 */
export function arrumar(itens: Item[], fixo: Item | null = null, cols = COLS, antes: Item | null = null) {
  for (const it of itens) {
    it.w = Math.min(it.w, cols);
    it.x = Math.max(0, Math.min(it.x, cols - it.w));
    it.y = Math.max(0, it.y);
  }
  const ordem = [...itens].sort((a, b) => (a === fixo ? -1 : b === fixo ? 1 : 0) || a.y - b.y || (a === antes ? -1 : b === antes ? 1 : 0) || a.x - b.x);
  const postos: Item[] = [];
  const bate = (it: Item) => postos.some((p) => colide(p, it));
  for (const it of ordem) {
    if (it !== fixo) {
      while (bate(it)) it.y++;
      while (it.y > 0) {
        it.y--;
        if (bate(it)) {
          it.y++;
          break;
        }
      }
    }
    postos.push(it);
  }
  return itens;
}

let tinhaLocal = false; // este navegador já tinha um arranjo seu (senão, o das preferências vale)
function carregar(): Arranjo {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) || "null");
    if (s?.itens) {
      tinhaLocal = true;
      return { fora: [], vistos: [], ...s };
    }
  } catch {
    /* começa do padrão */
  }
  try {
    // o arranjo de antes da galáxia: mantém o seu, e a Memória vira uma faixa de ponta a ponta
    const v1 = JSON.parse(localStorage.getItem("lifeos-inicio-v1") || "null");
    if (v1?.itens) {
      const m = v1.itens.find((x: Item) => x.id === "memoria");
      if (m) Object.assign(m, { x: 0, w: COLS, h: 5 });
      arrumar(v1.itens, m || null);
      arrumar(v1.itens);
      return { fora: [], vistos: [], ...v1 };
    }
  } catch {
    /* começa do padrão */
  }
  return { itens: PADRAO.map((x) => ({ ...x })), fora: [], vistos: [] };
}
export const arranjo: Arranjo = carregar();

const gravarLocal = () => {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(arranjo));
  } catch {
    /* sem armazenamento: vale só nesta visita */
  }
};
let aoFalharGuardar: (msg: string) => void = () => {};
export const quandoFalharGuardar = (f: (msg: string) => void) => (aoFalharGuardar = f);
/** Guarda o arranjo neste navegador e, com a ponte, nas preferências do cofre. */
export function salvar() {
  arranjo.quando = Date.now();
  tinhaLocal = true;
  gravarLocal();
  guardarArranjo(arranjo, (m) => aoFalharGuardar(m));
}

/** Junta o arranjo deste navegador com o das preferências (vale o mais novo). Devolve `true` quando mudou. */
export function sincronizarArranjo(): boolean {
  const p = arranjoDasPreferencias();
  if (p && (!tinhaLocal || (p.quando || 0) > (arranjo.quando || 0))) {
    if (JSON.stringify(p.itens) === JSON.stringify(arranjo.itens) && JSON.stringify(p.fora || []) === JSON.stringify(arranjo.fora)) {
      arranjo.quando = p.quando;
      return false;
    }
    arranjo.itens = p.itens
      .filter((x: any) => x && typeof x.id === "string")
      .map((x: any) => ({ id: x.id, x: +x.x || 0, y: +x.y || 0, w: Math.max(1, +x.w || 1), h: Math.max(1, +x.h || 1), ...(x.novo ? { novo: true } : {}) }));
    arranjo.fora = Array.isArray(p.fora) ? p.fora.filter((x: unknown) => typeof x === "string") : [];
    arranjo.vistos = Array.isArray(p.vistos) ? p.vistos : [];
    arranjo.quando = p.quando || 0;
    tinhaLocal = true;
    arrumar(arranjo.itens);
    gravarLocal();
    return true;
  }
  if (tinhaLocal && (!p || (arranjo.quando || 0) > (p.quando || 0))) {
    arranjo.quando ||= Date.now();
    guardarArranjo(arranjo, (m) => aoFalharGuardar(m));
  }
  return false;
}

export const lerPassos = (): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem("lifeos-passos") || "{}");
  } catch {
    return {};
  }
};
export const gravarPassos = (s: Record<string, unknown>) => {
  try {
    localStorage.setItem("lifeos-passos", JSON.stringify(s));
  } catch {
    /* ok */
  }
};

/** Tudo que existe e você não tirou entra no Início (um app novo chega no topo, marcado como novo). */
export function completar(cat: NoCatalogo[]): boolean {
  const ids = new Set(cat.map((x) => x.id));
  arranjo.itens = arranjo.itens.filter((x) => ids.has(x.id));
  arranjo.vistos ||= [];
  let mudou = false;
  // os artefatos que viraram widget entram no topo, uma vez
  const extras = new Set(widgetsExtra().map((x) => "artefato:" + x.id));
  for (const w of cat) {
    if ((w.de === "artefato" && !extras.has(w.id)) || arranjo.fora.includes(w.id) || arranjo.itens.some((x) => x.id === w.id)) continue;
    if (w.id === "passos" && lerPassos().fechado) continue;
    const novo = (w.de === "app" || w.de === "artefato") && !PADRAO.some((p) => p.id === w.id);
    const it: Item = { id: w.id, x: 0, y: novo ? 0 : 999, w: w.tam[0], h: w.tam[1], ...(novo ? { novo: true } : {}) };
    arranjo.itens.push(it);
    arrumar(arranjo.itens, novo ? it : null);
    mudou = true;
  }
  if (mudou) {
    arrumar(arranjo.itens);
    salvar();
  }
  return mudou;
}
export function tirar(id: string) {
  arranjo.itens = arranjo.itens.filter((x) => x.id !== id);
  if (!arranjo.fora.includes(id)) arranjo.fora.push(id);
  arrumar(arranjo.itens);
  salvar();
}
export function por(w: NoCatalogo) {
  if (arranjo.itens.some((x) => x.id === w.id)) return;
  arranjo.fora = arranjo.fora.filter((x) => x !== w.id);
  const it: Item = { id: w.id, x: 0, y: 0, w: w.tam[0], h: w.tam[1] };
  arranjo.itens.push(it);
  arrumar(arranjo.itens, it);
  arrumar(arranjo.itens);
  salvar();
}
export function restaurar(cat: NoCatalogo[]) {
  arranjo.itens = PADRAO.map((x) => ({ ...x }));
  arranjo.fora = [];
  completar(cat);
  arrumar(arranjo.itens);
  salvar();
}
