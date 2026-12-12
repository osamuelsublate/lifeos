// A casca do LifeOS em React, servida pela ponte em 127.0.0.1:7730/.
import { ProvedorDeAvisos } from "@lifeos/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../ui/src/tokens.css";
import "../../ui/src/kit.css";
import "./casca.css";
import { Casca } from "./Casca.tsx";
import { chat } from "./chat/estado.ts";
import { loja } from "./loja.ts";

// para os testes de tela e para depurar no console: o estado que a casca lê (nada que a página já não tenha)
declare global {
  interface Window {
    __lifeos?: { loja: typeof loja; chat: typeof chat };
  }
}
window.__lifeos = { loja, chat };

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <ProvedorDeAvisos>
      <Casca />
    </ProvedorDeAvisos>
  </StrictMode>,
);
