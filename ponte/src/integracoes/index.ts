import { registrarFatia } from "../api/estado.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { FilaDeAcoes } from "./acoes.ts";
import { Conectores, ORIENTACAO } from "./conectores.ts";
import { CaixaDeEmail } from "./email.ts";
import { Espelhos } from "./espelhos.ts";

export interface Integracoes {
  conectores: Conectores;
  acoes: FilaDeAcoes;
  espelhos: Espelhos;
  email: CaixaDeEmail;
}

export const CHAVE_DAS_INTEGRACOES = "integracoes";

/**
 * Monta a frente integrações no contexto: os serviços (`acoes`, `espelhos`), as fatias de `GET /api/estado`
 * (`acoes`, `email`, `conectores`) e os timers (lote, adiados). As rotas ficam em `api/integracoes.ts`.
 */
export function montarIntegracoes(ctx: Contexto): Integracoes {
  const ja = ctx.servicos.get(CHAVE_DAS_INTEGRACOES) as Integracoes | undefined;
  if (ja) return ja;

  const conectores = new Conectores(ctx);
  const acoes = new FilaDeAcoes(ctx, conectores);
  const espelhos = new Espelhos(ctx, conectores);
  const email = new CaixaDeEmail(ctx, conectores, espelhos, acoes);
  const it: Integracoes = { conectores, acoes, espelhos, email };

  ctx.servicos.set(CHAVE_DAS_INTEGRACOES, it);
  ctx.servicos.set("acoes", acoes);
  ctx.servicos.set("espelhos", espelhos);

  registrarFatia(ctx, "acoes", () => acoes.pendentes());
  registrarFatia(ctx, "email", () => email.fatia());
  registrarFatia(ctx, "conectores", () => resumoDosConectores(conectores));

  acoes.recuperar();
  // os adiados que venceram com a ponte desligada voltam no `onReady` (api/integracoes.ts): devolver passa pela fila,
  // que precisa de `conectores:descobertos`, e o motor-claude só o registra depois deste módulo
  ctx.aoFechar.push(() => {
    acoes.fecharTudo();
    email.fecharTudo();
  });
  return it;
}

export function resumoDosConectores(c: Conectores) {
  const lista = c.listar();
  const agenda = c.servidorPara("agenda");
  const email = c.servidorPara("email");
  return {
    total: lista.length,
    ligados: lista.filter((x) => x.ligado).length,
    comErro: lista.filter((x) => x.estado === "com_erro" || x.estado === "precisa_autorizar").length,
    agenda: agenda ? { id: agenda.id, nome: agenda.nome } : null,
    email: email ? { id: email.id, nome: email.nome } : null,
    descobertoEm: c.descobertas().atualizadoEm,
    orientacao: agenda && email ? null : ORIENTACAO,
  };
}
