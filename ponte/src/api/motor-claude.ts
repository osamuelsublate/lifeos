import { MotorClaude } from "../motor/claude/index.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/**
 * O MotorClaude (o Agent SDK), registrado como `ctx.servicos.get("motor:claude")` para a frente execuções escolher
 * entre ele e o simulado. Construir o motor não roda nada: o Claude só é chamado em `executar`.
 *
 * `GET /api/motor`: o estado para Configurações → Servidor local e → Conectores: a versão do Claude Code, se há login
 * (só o método, nunca a conta) e os conectores do claude.ai que o último `system/init` trouxe.
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const motor = new MotorClaude({ ctx });
  ctx.servicos.set("motor:claude", motor);

  app.get("/api/motor", async () => ({ motor: ctx.config.motor, claude: await motor.estado() }));
};

export default rotas;
