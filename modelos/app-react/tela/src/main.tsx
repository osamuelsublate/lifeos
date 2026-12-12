// A entrada da tela: o CSS do kit (tokens + classes), o tema já certo antes do primeiro desenho (?tema= que o LifeOS
// põe no endereço) e o App. Depois, useTemaDoLifeOS() segue as trocas que o LifeOS manda por postMessage.
import "@lifeos/ui/css";
import { aplicarTema } from "@lifeos/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

const tema = new URLSearchParams(location.search).get("tema");
if (tema === "claro" || tema === "escuro") aplicarTema(tema);

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
