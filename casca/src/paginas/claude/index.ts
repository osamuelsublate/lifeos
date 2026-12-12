// As rotas da aba Claude na casca nova (onda 7.3): a visão geral e as quatro partes (a faixa interna é da casca).
import type { PaginaNova } from "../../rotas.ts";
import { PaginaAtividade, PaginaExecucao } from "./Atividade.tsx";
import { PaginaInsights } from "./Insights.tsx";
import { PaginaRotina, PaginaRotinas } from "./Rotinas.tsx";
import { PaginaSkill, PaginaSkills } from "./Skills.tsx";
import { PaginaClaude } from "./Visao.tsx";

export const PAGINAS: PaginaNova[] = [
  { rota: "claude", area: "claude", Componente: PaginaClaude },
  { rota: "skills", area: "skills", Componente: PaginaSkills },
  { rota: "skills/:nome", area: "skills", Componente: PaginaSkill },
  { rota: "rotinas", area: "rotinas", Componente: PaginaRotinas },
  { rota: "rotinas/:id", area: "rotinas", Componente: PaginaRotina },
  { rota: "atividade", area: "atividade", Componente: PaginaAtividade },
  { rota: "atividade/:id", area: "atividade", Componente: PaginaExecucao },
  { rota: "insights", area: "insights", Componente: PaginaInsights },
];
