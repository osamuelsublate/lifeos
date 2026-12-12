import { CompactoDiario, MotorClaude } from "../motor/claude/index.ts";
import type { Execucoes } from "../execucoes/execucoes.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";

/**
 * O MotorClaude (o Agent SDK), registrado como `ctx.servicos.get("motor:claude")` para a frente execuções escolher
 * entre ele e o simulado. Construir o motor não roda nada: o Claude só é chamado em `executar`.
 *
 * Também registra `conectores:descobertos` (contrato/servicos.ts): as `tools` do último `system/init`, guardadas na
 * tabela `meta` do SQLite (sobrevivem ao reinício da ponte).
 *
 * - `GET /api/motor`: o estado para Configurações → Servidor local e → Conectores: a versão do Claude Code, se há
 *   login (só o método, nunca a conta) e os conectores do claude.ai que o último `system/init` trouxe.
 * - `POST /api/motor/conectores`: relê as ferramentas dos conectores sem mandar mensagem ao modelo (roda também uma vez
 *   ao subir, com o motor do Claude, e quando um espelho não acha conector).
 *
 * Com o motor do Claude, liga também o compacto diário do chat (motor/claude/compacto.ts): o `/compact` à meia-noite
 * nas sessões do chat, e ao ligar se a ponte estava desligada à meia-noite.
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const motor = new MotorClaude({ ctx });
  ctx.servicos.set("motor:claude", motor);
  ctx.servicos.set("conectores:descobertos", motor.conectoresDescobertos());

  // os conectores do claude.ai não vêm no init das execuções: a ponte pergunta uma vez ao subir (sem chamar o modelo)
  if (ctx.config.motor === "claude" && !process.env.VITEST) {
    app.addHook("onReady", async () => {
      void motor
        .atualizarConectores()
        .then(() => ctx.eventos.mudou({ recurso: "conectores", op: "recarregar" }))
        .catch((e) => app.log.warn({ err: e }, "não consegui ler os conectores do Claude Code"));
    });
  }

  if (ctx.config.motor === "claude" && !process.env.VITEST) {
    const compacto = new CompactoDiario({
      db: ctx.db,
      fuso: () => ctx.config.fuso,
      compactar: (sessao, o) => motor.compactar(sessao, o),
      sessoes: () => ctx.servicos.get("execucoes") as Execucoes | undefined,
      log: { info: (m) => app.log.info(`[compacto] ${m}`), warn: (m) => app.log.warn(`[compacto] ${m}`) },
    });
    ctx.servicos.set("compacto", compacto);
    app.addHook("onReady", async () => compacto.ligar());
    ctx.aoFechar.push(() => compacto.desligar());
  }

  app.get("/api/motor", async () => ({ motor: ctx.config.motor, claude: await motor.estado() }));

  app.post("/api/motor/conectores", async () => {
    try {
      const r = await motor.atualizarConectores();
      ctx.eventos.mudou({ recurso: "conectores", op: "recarregar" });
      return { ferramentas: r.ferramentas, servidores: r.servidores };
    } catch (e) {
      throw new ErroDaPonte(503, "claude_indisponivel", `Não consegui falar com o Claude Code: ${e instanceof Error ? e.message : e}`);
    }
  });
};

export default rotas;
