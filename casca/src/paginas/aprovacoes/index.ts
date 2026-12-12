// As rotas de Aprovações na casca nova (onda 7.3).
import type { PaginaNova } from "../../rotas.ts";
import { PaginaAprovacao, PaginaAprovacoes } from "./Aprovacoes.tsx";

export const PAGINAS: PaginaNova[] = [
  { rota: "aprovacoes", area: "aprovacoes", Componente: PaginaAprovacoes },
  { rota: "aprovacoes/:id", area: "aprovacoes", Componente: PaginaAprovacao },
];
