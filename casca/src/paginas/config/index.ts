// Configurações e o Guia de estilo (onda 7.5): `config`, `config/:sec` e `guia`.
import type { AreaNova } from "../../rotas.ts";
import { Configuracoes } from "./Configuracoes.tsx";
import { Guia } from "./Guia.tsx";

export const AREA_CONFIG: AreaNova = { area: "config", casa: (c) => c === "config" || c.startsWith("config/"), Pagina: Configuracoes };
export const AREA_GUIA: AreaNova = { area: "guia", casa: (c) => c === "guia", Pagina: Guia };
