// As rotas de Entregas na casca nova (onda 7.3).
import type { PaginaNova } from "../../rotas.ts";
import { PaginaEntrega, PaginaEntregas } from "./Entregas.tsx";

export const PAGINAS: PaginaNova[] = [
  { rota: "entregas", area: "entregas", Componente: PaginaEntregas },
  { rota: "entregas/:id", area: "entregas", Componente: PaginaEntrega },
];
