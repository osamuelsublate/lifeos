// A casca nova do LifeOS (fase 7, onda 7.1), servida pela ponte em /nova/ até a onda 7.5 trocar a padrão.
import { ProvedorDeAvisos } from "@lifeos/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../ui/src/tokens.css";
import "../../ui/src/kit.css";
import "./casca.css";
import { Casca } from "./Casca.tsx";

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <ProvedorDeAvisos>
      <Casca />
    </ProvedorDeAvisos>
  </StrictMode>,
);
