// A Memória (onda 7.5): a área inteira (`memoria` e `memoria/*`), com as próprias sub-rotas.
import type { AreaNova } from "../../rotas.ts";
import { Memoria } from "./Memoria.tsx";

export const AREA_MEMORIA: AreaNova = { area: "memoria", casa: (c) => c === "memoria" || c.startsWith("memoria/"), Pagina: Memoria };
