import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Execucao, PedidoDeExecucao } from "../../ponte/src/contrato/execucao.ts";
import type { ServicoExecucoes, ServicoNotificacoes } from "../../ponte/src/contrato/servicos.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarBarramento } from "../../ponte/src/nucleo/eventos.ts";

/** Ajudantes dos testes do agendador (o `_` no nome deixa o vitest de fora). Portas da frente: 7800–7809. */

export const FUSO = "America/Sao_Paulo";

export function pastaTemporaria(prefixo = "lifeos-agendador-") {
  return mkdtempSync(join(tmpdir(), prefixo));
}

export function configDeTeste(porta = 7800) {
  return lerConfig({
    LIFEOS_PORTA: String(porta),
    LIFEOS_PORTA_ARTEFATOS: String(porta + 1),
    LIFEOS_COFRE: pastaTemporaria("lifeos-cofre-"),
    LIFEOS_DADOS: pastaTemporaria("lifeos-dados-"),
    LIFEOS_CONFIG: pastaTemporaria("lifeos-config-"),
    LIFEOS_MOTOR: "simulado",
    LIFEOS_FUSO: FUSO,
  });
}

export function escrever(raiz: string, caminho: string, texto: string) {
  const c = join(raiz, caminho);
  mkdirSync(dirname(c), { recursive: true });
  writeFileSync(c, texto);
  return c;
}

/** `teto` escreve o `teto_usd` de antes de 12/12 (aceito na leitura e ignorado); sem ele, a rotina não tem o campo. */
export function rotinaYaml(o: { nome?: string; skill?: string; hora?: string; frequencia?: string; dias?: string; ligada?: boolean; perdida?: string; modelo?: string; teto?: number } = {}) {
  return [
    "# rotina de teste",
    `nome: ${o.nome ?? "Resumo do dia"}`,
    `skill: ${o.skill ?? "/resumo-do-dia"}`,
    "quando:",
    `  frequencia: ${o.frequencia ?? "diaria"}`,
    ...(o.dias ? [`  dias: ${o.dias}`] : []),
    `  hora: "${o.hora ?? "07:00"}"`,
    `modelo: ${o.modelo ?? "sonnet"}`,
    ...(o.teto !== undefined ? [`teto_usd: ${o.teto}`] : []),
    "livre: [Read, Grep, mcp__lifeos__entregar, Ler a agenda]",
    "aprovacao: [mcp__claude_ai_Gmail__send_message]",
    "nunca: [Bash]",
    "avisa: [entrega, problema]",
    `ligada: ${o.ligada ?? true}`,
    `perdida: ${o.perdida ?? "rodar"}`,
    "",
  ].join("\n");
}

/** Um dublê de `ServicoExecucoes` que só anota o que pediram. */
export function dubleDeExecucoes() {
  const abertas: Array<{ pedido: PedidoDeExecucao; extra: Parameters<ServicoExecucoes["abrir"]>[1]; execucao: Execucao }> = [];
  const servico: ServicoExecucoes = {
    abrir(pedido, extra) {
      const execucao: Execucao = {
        id: String(1000 + abertas.length + 1),
        titulo: pedido.pedido,
        fluxo: pedido.pedido,
        origem: pedido.origem,
        gatilho: pedido.origem,
        modelo: pedido.modelo,
        estado: "feito",
        inicio: Date.now(),
        fim: Date.now() + 12_000,
        custo: 0.03,
        tokens: 100,
        arquivos: [],
        etapas: [],
        rotina: extra?.rotina ?? null,
        teto: extra?.teto ?? null,
      };
      abertas.push({ pedido, extra, execucao });
      return execucao;
    },
    obter: (id) => abertas.find((a) => a.execucao.id === id)?.execucao,
    cancelar: () => false,
    esperar: async (id) => abertas.find((a) => a.execucao.id === id)!.execucao,
  };
  return { servico, abertas };
}

export function dubleDeNotificacoes() {
  const criadas: Array<Parameters<ServicoNotificacoes["criar"]>[0]> = [];
  const servico: ServicoNotificacoes = { criar: (n) => void criadas.push(n) };
  return { servico, criadas };
}

/** Um contexto mínimo para o `Agendador`, sem servidor. */
export function contextoDeTeste() {
  const config = configDeTeste();
  return { config, db: abrirBanco(":memory:"), eventos: criarBarramento(), servicos: new Map<string, unknown>() };
}
