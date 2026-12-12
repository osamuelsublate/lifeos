// O roteador por hash da casca nova: as mesmas rotas da casca de hoje (docs/arquitetura.md §5). A rota é o que vem
// depois de `#/`; tudo depois de um `?` dentro do hash é descartado.
import type { ComponentType } from "react";
import { Agenda, casaAgenda } from "./paginas/agenda/Agenda.tsx";
import { Diario } from "./paginas/diario/Diario.tsx";
import { Email } from "./paginas/email/Email.tsx";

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

/** O que a casca passa a uma página nova. */
export interface PropsDaPagina {
  /** O caminho inteiro da rota (`agenda/dia/2026-12-12`). */
  caminho: string;
  /** O título no formato da casca de hoje (`[...item, área, 'LifeOS'].join(' · ')`): vira a trilha e o contexto do chat. */
  aoTitulo: (titulo: string) => void;
}

/**
 * As páginas já reescritas em React (a partir da onda 7.2). Uma rota que não casa com nenhuma abre a página antiga,
 * pela compatibilidade (`Compat.tsx`). `casa` diz se a página nova cuida do caminho (uma parte da área pode continuar
 * na antiga).
 */
export interface PaginaNova {
  area: string;
  casa: (caminho: string) => boolean;
  Pagina: ComponentType<PropsDaPagina>;
}
export const PAGINAS_NOVAS: PaginaNova[] = [
  { area: "agenda", casa: casaAgenda, Pagina: Agenda },
  { area: "diario", casa: (c) => c === "diario" || c.startsWith("diario/"), Pagina: Diario },
  { area: "email", casa: (c) => c === "email" || c.startsWith("email/"), Pagina: Email },
];
