/**
 * A ponte do registro no teste de ponta a ponta dos apps de projeto (`apps-projeto-real.spec.ts`): a ponte de verdade
 * (`criarServidor`), sem camada de mentira nenhuma, com uma rota só para o teste:
 *
 * - `POST /api/teste/registrar` `{ manifesto }` registra o app pelo mesmo caminho do `mcp__lifeos__app_registrar`
 *   dentro da ponte (`apps.registrar`: valida, grava o manifesto e chama `projetos.aoRegistrar`, que liga os processos).
 *
 * Fecha como a `cli.ts`: SIGTERM/SIGINT → `app.close()` (o `aoFechar` desliga os processos dos apps) → sai.
 * Rodado com `tsx`, com as variáveis LIFEOS_* de uma ponte isolada.
 */
import "../../ponte/src/nucleo/relogio.ts";
import type { ServicoApps } from "../../ponte/src/apps/servico.ts";
import { HOST, lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const config = lerConfig();
const { app, ctx } = await criarServidor({ config });
const apps = ctx.servicos.get("apps") as ServicoApps;

app.post("/api/teste/registrar", async (req) => {
  const { manifesto } = (req.body ?? {}) as { manifesto?: unknown };
  return apps.registrar(manifesto);
});

await app.listen({ host: HOST, port: config.porta });
let fechando = false;
const fechar = async () => {
  if (fechando) return;
  fechando = true;
  setTimeout(() => process.exit(0), 10_000).unref();
  await app.close().catch(() => undefined);
  process.exit(0);
};
process.on("SIGTERM", fechar);
process.on("SIGINT", fechar);
