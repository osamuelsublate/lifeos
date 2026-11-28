import type { ServicoNotificacoes } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";

/** Uma notificação do sino, na forma de `loja.notificacoes`: `{ txt (HTML), quando, lida, rota }`. */
export interface Notificacao {
  id: number;
  txt: string;
  quando: number;
  lida: boolean;
  rota: string | null;
  tipo: string | null;
}

interface Linha {
  id: number;
  txt: string;
  rota: string | null;
  tipo: string | null;
  quando: number;
  lida: number;
}

const daLinha = (l: Linha): Notificacao => ({ id: l.id, txt: l.txt, quando: l.quando, lida: !!l.lida, rota: l.rota, tipo: l.tipo });

/**
 * O sino. O aviso fala do resultado ("Seu plano da semana está pronto"), nunca de "a skill rodou": quem chama já manda
 * o texto pronto, em HTML, com o que veio de fora escapado.
 */
export class Notificacoes implements ServicoNotificacoes {
  constructor(private readonly ctx: Contexto) {}

  criar(n: { txt: string; rota?: string; tipo?: string }): Notificacao {
    const quando = Date.now();
    const r = this.ctx.db
      .prepare("INSERT INTO notificacoes (txt, rota, tipo, quando, lida) VALUES (?, ?, ?, ?, 0)")
      .run(n.txt, n.rota ?? null, n.tipo ?? null, quando);
    const notif: Notificacao = { id: Number(r.lastInsertRowid), txt: n.txt, quando, lida: false, rota: n.rota ?? null, tipo: n.tipo ?? null };
    this.ctx.eventos.emitir("notif", notif);
    this.ctx.eventos.mudou({ recurso: "notificacoes", id: String(notif.id), op: "criou", dado: notif });
    return notif;
  }

  listar(op: { limite?: number; naoLidas?: boolean } = {}): Notificacao[] {
    const sql = `SELECT * FROM notificacoes ${op.naoLidas ? "WHERE lida = 0" : ""} ORDER BY quando DESC, id DESC LIMIT ?`;
    return (this.ctx.db.prepare(sql).all(op.limite ?? 50) as unknown as Linha[]).map(daLinha);
  }

  naoLidas(): number {
    return (this.ctx.db.prepare("SELECT COUNT(*) AS n FROM notificacoes WHERE lida = 0").get() as { n: number }).n;
  }

  /** Abrir o sino marca todas como lidas; `ids` marca só essas. */
  marcarLidas(ids?: number[]): number {
    let n: number;
    if (ids?.length) {
      const st = this.ctx.db.prepare("UPDATE notificacoes SET lida = 1 WHERE id = ? AND lida = 0");
      n = ids.reduce((s, id) => s + Number(st.run(id).changes), 0);
    } else {
      n = Number(this.ctx.db.prepare("UPDATE notificacoes SET lida = 1 WHERE lida = 0").run().changes);
    }
    if (n) this.ctx.eventos.mudou({ recurso: "notificacoes", op: "recarregar" });
    return n;
  }
}
