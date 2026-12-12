// A entrada da tela: o CSS do kit (tokens + classes), o tema já certo antes do primeiro desenho (?tema= que o LifeOS
// põe no endereço) e a rota. `<base>widget` é o cartão do app no Início (a rota `widget` do lifeos-app.json); o resto
// é o App. Depois, useTemaDoLifeOS() segue as trocas que o LifeOS manda por postMessage.
import "@lifeos/ui/css";
import { aplicarTema } from "@lifeos/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Widget } from "./Widget.tsx";

const tema = new URLSearchParams(location.search).get("tema");
if (tema === "claro" || tema === "escuro") aplicarTema(tema);

const BASE = import.meta.env.BASE_URL;
const rota = (location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname.replace(/^\//, "")).replace(/\/$/, "");

createRoot(document.getElementById("raiz")!).render(<StrictMode>{rota === "widget" ? <Widget /> : <App />}</StrictMode>);
