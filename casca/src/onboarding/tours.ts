// Os tours (docs/onboarding.md): cada rota tem o seu, com as regiões da tela (um seletor `data-tour="…"` ou um id, o
// que você faz, o que o Claude faz e, com a ponte, como funciona por trás). Os textos ficam em `tours.json`, sem
// repetir: as regiões numa lista só, os tours apontando para elas e cada molde de rota (`memoria/:a/:b`) para um tour.
import { loja } from "../loja.ts";
import dados from "./tours.json";

export type Tipo = "A" | "B" | "C";
export interface Regiao {
  sel: string;
  titulo: string;
  tipo: Tipo[];
  voce: string;
  claude: string;
  como?: string;
  experimente?: string;
}
export interface Tour {
  nome: string;
  resumo: string;
  regioes: Regiao[];
}

interface Dados {
  tipos: Record<Tipo, [string, string]>;
  regioes: Regiao[];
  tours: Array<{ nome: string; resumo: string; regioes: number[] }>;
  casca: number;
  rotas: Array<[string, number]>;
}
const D = dados as unknown as Dados;

/** A, B e C: só o front; você pede, o Claude faz; o Claude faz sozinho. */
export const TIPOS = D.tipos;

const montar = (k: number): Tour => {
  const t = D.tours[k]!;
  return { nome: t.nome, resumo: t.resumo, regioes: t.regioes.map((i) => D.regioes[i]!) };
};

/** O tour do que aparece em todas as telas (topo, abas, chat). Fora do modo de demonstração, sem a etiqueta dele. */
export function tourDaCasca(): Tour {
  const t = montar(D.casca);
  if (loja.motor === "simulado") return t;
  return { ...t, resumo: t.resumo.replace(" (aqui, no modo de demonstração, com o motor simulado)", ""), regioes: t.regioes.filter((r) => r.sel !== "#topo-demo") };
}

/** O tour de uma rota (o caminho depois de `#/`), pelo molde dela; `null` se a tela não tem tour. */
export function tourDaRota(caminho: string): Tour | null {
  const partes = caminho.split("/").filter(Boolean);
  for (const [rota, k] of D.rotas) {
    const molde = rota.split("/").filter(Boolean);
    if (molde.length === partes.length && molde.every((m, i) => m.startsWith(":") || m === partes[i])) return montar(k);
  }
  return null;
}
