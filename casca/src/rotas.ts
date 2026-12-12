// O roteador por hash da casca nova: as mesmas rotas da casca de hoje (docs/arquitetura.md §5). A rota é o que vem
// depois de `#/`; tudo depois de um `?` dentro do hash é descartado.
import type { ComponentType } from "react";
import { Agenda, casaAgenda } from "./paginas/agenda/Agenda.tsx";
import { PAGINAS as PAGINAS_APROVACOES } from "./paginas/aprovacoes/index.ts";
import { PAGINAS as PAGINAS_CLAUDE } from "./paginas/claude/index.ts";
import { Diario } from "./paginas/diario/Diario.tsx";
import { Email } from "./paginas/email/Email.tsx";
import { AreaApps, casaApps } from "./paginas/apps/index.ts";
import { Inicio } from "./paginas/inicio/index.ts";
import { PAGINAS as PAGINAS_ENTREGAS } from "./paginas/entregas/index.ts";

export interface Area {
  id: string;
  nome: string;
  ic: string;
  /** Pinta o contador de laranja (o que pede você). */
  marca?: boolean;
  /** Fora da linha de abas (Configurações fica no menu do perfil). */
  oculta?: boolean;
}

export const AREAS: Area[] = [
  { id: "", nome: "Início", ic: "home" },
  { id: "agenda", nome: "Agenda", ic: "calcheck" },
  { id: "diario", nome: "Diário", ic: "notebook" },
  { id: "email", nome: "E-mail", ic: "mail" },
  { id: "entregas", nome: "Entregas", ic: "box", marca: true },
  { id: "aprovacoes", nome: "Aprovações", ic: "inbox", marca: true },
  { id: "memoria", nome: "Memória", ic: "book" },
  { id: "apps", nome: "Apps", ic: "apps" },
  { id: "claude", nome: "Claude", ic: "sparkle" },
  { id: "config", nome: "Configurações", ic: "gear", oculta: true },
];

/** As partes da aba Claude (cada uma com a sua rota). */
export const SUB_CLAUDE: Array<[string, string, string]> = [
  ["claude", "Visão geral", "sparkle"],
  ["skills", "Skills", "zap"],
  ["rotinas", "Rotinas", "clock"],
  ["atividade", "Atividade", "play"],
  ["insights", "Insights", "bars"],
];
export const naClaude = (area: string) => SUB_CLAUDE.some(([id]) => id === area);

/** Endereços de antes da reorganização continuam funcionando. */
export const MUDOU: Array<[RegExp, string]> = [
  [/^hoje$/, "agenda/hoje"],
  [/^hoje\/(.+)$/, "agenda/item/$1"],
  [/^apps\/agenda$/, "agenda/semana"],
  [/^apps\/email(\/.*)?$/, "email$1"],
  [/^apps\/diario(\/.*)?$/, "diario$1"],
  [/^config\/tetos$/, "config/uso"],
];

/** O caminho do endereço atual (sem `#/` e sem o `?…` de dentro do hash). */
export const caminhoAtual = (hash = location.hash) => hash.replace(/^#\/?/, "").split("?")[0] ?? "";

/** Se o caminho é um endereço antigo, o novo; senão `null`. */
export function redirecionar(caminho: string): string | null {
  for (const [de, para] of MUDOU) if (de.test(caminho)) return caminho.replace(de, para).replace(/undefined$/, "");
  return null;
}

/** A área de um caminho: o primeiro segmento (as cinco partes do Claude acendem a aba Claude). */
export function areaDe(caminho: string): string {
  return caminho.split("/")[0] ?? "";
}

export function ir(caminho: string) {
  location.hash = "#/" + String(caminho).replace(/^#?\/?/, "");
}

/** O caminho de uma rota da casca de hoje: só caminhos do app (`entregas/1051`), nunca um endereço de fora. */
export const rotaSegura = (r: unknown) => (typeof r === "string" && /^[\w\-/.%À-ÿ ]*$/.test(r) && !r.includes("//") ? r : "");

/** O que a casca passa a uma área nova inteira (onda 7.4: agenda, diário, e-mail), que cuida das próprias sub-rotas. */
export interface PropsDaArea {
  /** O caminho inteiro da rota (`agenda/dia/2026-12-12`). */
  caminho: string;
  /** O título no formato da casca de hoje (`[...item, área, 'LifeOS'].join(' · ')`): vira a trilha e o contexto do chat. */
  aoTitulo: (titulo: string) => void;
}

/**
 * As páginas já reescritas em React (a partir da onda 7.3). Uma rota que não casa com nenhuma abre a página antiga,
 * pela compatibilidade (`Compat.tsx`). O molde é o da casca de hoje (`entregas/:id`); cada pasta de `paginas/`
 * exporta as suas.
 */
export interface PropsDaPagina {
  /** Os pedaços `:nome` do molde, já decodificados. */
  params: Record<string, string>;
  /** O nome do item aberto, para a trilha e o título (`["Plano da semana"]`). */
  trilha: (itens: string[]) => void;
}
export interface PaginaNova {
  rota: string;
  area: string;
  Componente: ComponentType<PropsDaPagina>;
}
export const PAGINAS_NOVAS: PaginaNova[] = [...PAGINAS_ENTREGAS, ...PAGINAS_APROVACOES, ...PAGINAS_CLAUDE];

/** `decodeURIComponent` sem quebrar a tela: um `%` malformado no hash fica como veio. */
const decodificar = (x: string) => {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
};
/** A página nova de um caminho (com os `:params`), ou `null` (vai pela compatibilidade). */
export function casarPagina(caminho: string): { pagina: PaginaNova; params: Record<string, string> } | null {
  const partes = caminho.split("/").filter(Boolean);
  for (const pagina of PAGINAS_NOVAS) {
    const molde = pagina.rota.split("/").filter(Boolean);
    if (molde.length !== partes.length) continue;
    const params: Record<string, string> = {};
    if (molde.every((m, i) => (m.startsWith(":") ? ((params[m.slice(1)] = decodificar(partes[i]!)), true) : m === partes[i]))) return { pagina, params };
  }
  return null;
}

/**
 * As áreas novas que cuidam das próprias sub-rotas (onda 7.4). `casa` diz se a área nova cuida do caminho (uma parte
 * da área pode continuar na antiga). Vêm depois das páginas por molde (`casarPagina`).
 */
export interface AreaNova {
  area: string;
  casa: (caminho: string) => boolean;
  Pagina: ComponentType<PropsDaArea>;
}
export const AREAS_NOVAS: AreaNova[] = [
  { area: "agenda", casa: casaAgenda, Pagina: Agenda },
  { area: "diario", casa: (c) => c === "diario" || c.startsWith("diario/"), Pagina: Diario },
  { area: "email", casa: (c) => c === "email" || c.startsWith("email/"), Pagina: Email },
  // onda 7.2: o Início (a rota vazia) e Apps (a lista, os apps plugin e os em planejamento; os outros, pela antiga)
  { area: "", casa: (c) => c === "", Pagina: Inicio },
  { area: "apps", casa: casaApps, Pagina: AreaApps },
];
/** A área nova de um caminho, ou `undefined`. */
export const casarArea = (caminho: string) => AREAS_NOVAS.find((p) => p.area === areaDe(caminho) && p.casa(caminho));
/** O caminho tem página nova (por molde ou por área)? */
export const temPaginaNova = (caminho: string) => !!casarPagina(caminho) || !!casarArea(caminho);
