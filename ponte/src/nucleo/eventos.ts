import { EventEmitter } from "node:events";

/**
 * O barramento global de mudanças. Tudo o que muda emite aqui, e o SSE de `/api/eventos` repassa ao front.
 *
 * `canal` é o nome do evento SSE: `muda` (um recurso mudou), `entrega`, `notif`, `execucao`, `aprovacao` e
 * `app-projeto` (`{ slug, projeto }`: um processo ou o túnel de um app de projeto mudou de estado) e `app`
 * (`{ slug, app }`: um app plugin mudou de estado; `app` é o mesmo de `GET /api/apps/:slug`).
 * Em `muda`, o dado segue o envelope `{ recurso, id, op, dado }`; a loja do front aplica no cache e dispara `muda`.
 */
export type Canal = "muda" | "entrega" | "notif" | "execucao" | "aprovacao" | "app-projeto" | "app";
export type Operacao = "criou" | "mudou" | "removeu" | "recarregar";

export interface Mudanca<T = unknown> {
  recurso: string;
  id?: string;
  op: Operacao;
  dado?: T;
}

export interface EventoGlobal {
  canal: Canal;
  dado: unknown;
  /** Número crescente; o SSE usa como `id:` para retomar com `Last-Event-ID`. */
  seq: number;
}

class Barramento {
  private emissor = new EventEmitter().setMaxListeners(0);
  private seq = 0;
  private recentes: EventoGlobal[] = [];

  emitir(canal: Canal, dado: unknown): EventoGlobal {
    const ev = { canal, dado, seq: ++this.seq };
    this.recentes.push(ev);
    if (this.recentes.length > 500) this.recentes.shift();
    this.emissor.emit("evento", ev);
    return ev;
  }

  /** Atalho para o caso comum: um recurso mudou. */
  mudou<T>(m: Mudanca<T>) {
    return this.emitir("muda", m);
  }

  /** Os eventos depois de `seq` (para quem reconecta). */
  depoisDe(seq: number): EventoGlobal[] {
    return this.recentes.filter((e) => e.seq > seq);
  }

  ouvir(f: (e: EventoGlobal) => void): () => void {
    this.emissor.on("evento", f);
    return () => this.emissor.off("evento", f);
  }
}

export type { Barramento };
export const criarBarramento = () => new Barramento();
