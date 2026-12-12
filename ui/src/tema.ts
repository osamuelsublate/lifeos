import { useEffect, useState } from "react";
import type { Tema } from "./tokens.ts";

const valido = (t: unknown): t is Tema => t === "claro" || t === "escuro";

/** Põe o tema no `<html data-tema>`. */
export function aplicarTema(tema: Tema, raiz: HTMLElement = document.documentElement) {
  raiz.setAttribute("data-tema", tema);
}

/** O tema de uma mensagem do LifeOS: `{ tipo: "tema", tema }` (o contrato dos apps) ou `{ tema }` (o das vistas). */
export function temaDaMensagem(dado: unknown): Tema | null {
  if (!dado || typeof dado !== "object") return null;
  const d = dado as { tipo?: unknown; tema?: unknown };
  if (d.tipo !== undefined && d.tipo !== "tema") return null;
  return valido(d.tema) ? d.tema : null;
}

/**
 * Segue o tema do LifeOS dentro de um iframe: começa pelo `?tema=` do endereço (ou o `data-tema` que já estiver no
 * `<html>`, ou o escuro) e troca quando a página do LifeOS (o `parent`) manda a mensagem. Devolve o tema atual.
 */
export function useTemaDoLifeOS(): Tema {
  const [tema, setTema] = useState<Tema>(() => {
    const daUrl = new URLSearchParams(location.search).get("tema");
    if (valido(daUrl)) return daUrl;
    const doHtml = document.documentElement.getAttribute("data-tema");
    return valido(doHtml) ? doHtml : "escuro";
  });
  useEffect(() => aplicarTema(tema), [tema]);
  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      const t = temaDaMensagem(e.data);
      if (t) setTema(t);
    };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, []);
  return tema;
}
