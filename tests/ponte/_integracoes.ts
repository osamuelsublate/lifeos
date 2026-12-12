// Ajudantes dos testes da frente integrações: uma ponte isolada (cofre em pasta temporária, banco em memória),
// um relógio falso, e dublês das execuções e da lista de ferramentas descobertas. Nada fala com o Claude.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Execucao, PedidoDeExecucao } from "../../ponte/src/contrato/execucao.ts";
import type { ServicoExecucoes } from "../../ponte/src/contrato/servicos.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import type { Integracoes } from "../../ponte/src/integracoes/index.ts";
import { CHAVE_DO_RELOGIO, type Relogio } from "../../ponte/src/integracoes/relogio.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

export const PORTA = 7830;
export const TOKEN = "t".repeat(64);
export const INICIO = Date.parse("2026-11-26T14:00:00Z"); // quinta, 11:00 em São Paulo

export const GMAIL = [
  "mcp__claude_ai_Gmail__search_threads",
  "mcp__claude_ai_Gmail__get_thread",
  "mcp__claude_ai_Gmail__list_labels",
  "mcp__claude_ai_Gmail__list_drafts",
  "mcp__claude_ai_Gmail__create_draft",
  "mcp__claude_ai_Gmail__modify_thread_labels",
  "mcp__claude_ai_Gmail__send_message",
  "mcp__claude_ai_Gmail__delete_thread",
];
export const AGENDA = [
  "mcp__claude_ai_Google_Calendar__list_calendars",
  "mcp__claude_ai_Google_Calendar__list_events",
  "mcp__claude_ai_Google_Calendar__get_event",
  "mcp__claude_ai_Google_Calendar__find_free_time",
  "mcp__claude_ai_Google_Calendar__create_event",
  "mcp__claude_ai_Google_Calendar__update_event",
  "mcp__claude_ai_Google_Calendar__delete_event",
];
export const INTERNAS = ["Read", "Write", "Edit", "mcp__lifeos__entregar", "mcp__lifeos__acao_resultado"];

export interface RelogioFalso extends Relogio {
  avancar(ms: number): Promise<void>;
  vivos(): number;
}

export function relogioFalso(inicio = INICIO): RelogioFalso {
  let agora = inicio;
  const timers: Array<{ quando: number; f: () => void; vivo: boolean; ordem: number }> = [];
  let ordem = 0;
  return {
    agora: () => agora,
    depois(ms, f) {
      const t = { quando: agora + Math.max(0, ms), f, vivo: true, ordem: ordem++ };
      timers.push(t);
      return () => {
        t.vivo = false;
      };
    },
    async avancar(ms) {
      const alvo = agora + ms;
      for (;;) {
        const prox = timers.filter((t) => t.vivo && t.quando <= alvo).sort((a, b) => a.quando - b.quando || a.ordem - b.ordem)[0];
        if (!prox) break;
        agora = prox.quando;
        prox.vivo = false;
        prox.f();
        await new Promise((r) => setImmediate(r));
      }
      agora = alvo;
      await new Promise((r) => setImmediate(r));
    },
    vivos: () => timers.filter((t) => t.vivo).length,
  };
}

export interface ExecucaoAberta {
  ex: Execucao;
  pedido: PedidoDeExecucao;
  extra: { teto?: number; maxTurnos?: number; ferramentas?: string[] } | undefined;
  terminar(estado?: Execucao["estado"]): Promise<void>;
}

export function dubleDeExecucoes(): ServicoExecucoes & { abertas: ExecucaoAberta[] } {
  const abertas: ExecucaoAberta[] = [];
  const promessas = new Map<string, Promise<Execucao>>();
  return {
    abertas,
    abrir(pedido, extra) {
      const id = String(1000 + abertas.length);
      const ex: Execucao = {
        id,
        titulo: pedido.pedido.split("\n")[0]!,
        fluxo: pedido.pedido.split(/\s/)[0]!,
        origem: pedido.origem,
        gatilho: "você",
        modelo: pedido.modelo,
        estado: "fila",
        inicio: Date.now(),
        fim: null,
        custo: 0,
        tokens: 0,
        arquivos: [],
        etapas: [],
        teto: extra?.teto ?? null,
      };
      let resolver!: (e: Execucao) => void;
      promessas.set(id, new Promise((r) => (resolver = r)));
      abertas.push({
        ex,
        pedido,
        extra,
        async terminar(estado = "feito") {
          ex.estado = estado;
          ex.fim = Date.now();
          resolver(ex);
          await new Promise((r) => setImmediate(r));
        },
      });
      return ex;
    },
    obter: (id) => abertas.find((a) => a.ex.id === id)?.ex,
    cancelar: () => false,
    esperar: (id) => promessas.get(id) ?? Promise.reject(new Error("execução desconhecida")),
  };
}

export async function ponteDeTeste() {
  const cofre = mkdtempSync(join(tmpdir(), "lifeos-integracoes-"));
  const config = {
    ...lerConfig({}),
    porta: PORTA,
    portaArtefatos: PORTA + 1,
    pastaDoCofre: join(cofre, "cofre"),
    pastaDeDados: join(cofre, "dados"),
    pastaDeConfig: join(cofre, "config"),
    motor: "simulado" as const,
  };
  mkdirSync(config.pastaDoCofre, { recursive: true });
  const relogio = relogioFalso();
  const db = abrirBanco(":memory:");
  const { app, ctx } = await criarServidor({ config, db, token: TOKEN, registrar: false });
  ctx.servicos.set(CHAVE_DO_RELOGIO, relogio);
  const execucoes = dubleDeExecucoes();
  ctx.servicos.set("execucoes", execucoes);
  const descobertos = { lista: [] as string[], atualizadoEm: null as number | null, ferramentas() { return this.lista; } };
  ctx.servicos.set("conectores:descobertos", descobertos);
  // as outras frentes podem ter registrado as delas: os testes daqui usam só os dublês
  ctx.servicos.delete("notificacoes");
  ctx.servicos.delete("tarefas");

  const eventos: EventoGlobal[] = [];
  ctx.eventos.ouvir((e) => eventos.push(e));

  const pedir = async (method: "GET" | "POST", url: string, payload?: unknown) => {
    const r = await app.inject({
      method,
      url,
      ...(payload !== undefined ? { payload: payload as object } : {}),
      headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN },
    });
    return { status: r.statusCode, corpo: r.json() as any };
  };

  const gravar = (rel: string, dado: unknown) => {
    const arq = join(config.pastaDoCofre, rel);
    mkdirSync(dirname(arq), { recursive: true });
    writeFileSync(arq, typeof dado === "string" ? dado : JSON.stringify(dado, null, 2));
  };

  return {
    app,
    ctx,
    db,
    cofre: config.pastaDoCofre,
    relogio,
    execucoes,
    descobertos,
    eventos,
    pedir,
    gravar,
    it: ctx.servicos.get("integracoes") as Integracoes,
    /** Liga os conectores (como se o `system/init` tivesse trazido as ferramentas). */
    conectar(...listas: string[][]) {
      descobertos.lista = [...INTERNAS, ...listas.flat()];
      descobertos.atualizadoEm = relogio.agora();
    },
    async fechar() {
      await app.close();
      rmSync(cofre, { recursive: true, force: true });
    },
  };
}

export type PonteDeTeste = Awaited<ReturnType<typeof ponteDeTeste>>;

/** Um espelho no formato que `/espelhar-email` grava (cofre-modelo/.claude/skills/espelhar-email). */
export function espelhoDaCaixa(mensagens: Array<Record<string, unknown>>) {
  return { tipo: "espelho-email", atualizado: new Date(INICIO - 60_000).toISOString(), mensagens };
}

export const MENSAGENS = [
  {
    id: "18c1a",
    conversa: "t-18c1a",
    de: "Imobiliária Lar <contratos@imobiliarialar.exemplo.com.br>",
    assunto: "Contrato do apartamento",
    trecho: "Segue o contrato de renovação para assinatura.",
    data: "2026-11-26T08:04:00-03:00",
    pasta: "entrada",
    lido: false,
    estrela: true,
    marcadores: ["INBOX", "UNREAD", "STARRED"],
    grupo: "precisa de você",
    resumo: "Pedem o contrato assinado até sexta.",
    dominio: "casa",
  },
  {
    id: "18c1b",
    conversa: "t-18c1b",
    de: "Pedro Almeida <pedro.almeida@exemplo.com>",
    assunto: "Futebol domingo, fechou?",
    trecho: "Quadra reservada das 14h às 15h30.",
    data: "2026-11-25T22:10:00-03:00",
    pasta: "entrada",
    lido: true,
    estrela: false,
    marcadores: ["INBOX"],
    grupo: "pessoal",
    resumo: "Falta um jogador.",
  },
  {
    id: "18c1c",
    de: "Semana em Dados <oi@semanaemdados.exemplo.com>",
    assunto: "#142: o gráfico que mente",
    trecho: "Eixos cortados.",
    data: "2026-11-20T06:00:00-03:00",
    pasta: "entrada",
    lido: true,
    estrela: false,
    marcadores: ["INBOX", "CATEGORY_PROMOTIONS"],
    grupo: null,
    resumo: null,
  },
  {
    id: "18c0z",
    de: "Você <voce@exemplo.com>",
    para: "Escola Aurora",
    assunto: "Re: Reunião de pais",
    trecho: "Confirmo a presença.",
    data: "2026-11-25T09:12:00-03:00",
    pasta: "enviados",
    lido: true,
    marcadores: ["SENT"],
  },
];

/** A caixa de demonstração no formato do protótipo (`dados/email.js` da casca antiga). */
export const DEMONSTRACAO = {
  grupos: [],
  emails: [
    { id: "imobiliaria-lar", de: "Imobiliária Lar", end: "contratos@imobiliarialar.exemplo.com.br", assunto: "Contrato do apartamento", trecho: "Segue o contrato.", grupo: "precisa", hora: "08:04", dia: "hoje", lido: false, feito: false, arquivado: false, dominio: "casa", corpo: ["Olá, tudo bem?", "Segue o contrato."], resumo: "Pedem o contrato assinado." },
    { id: "pedro-futebol", de: "Pedro Almeida", end: "pedro.almeida@exemplo.com", assunto: "Futebol domingo, fechou?", trecho: "Quadra reservada.", grupo: "pessoal", hora: "ontem 22:10", dia: "ontem", lido: true, feito: false, arquivado: false, dominio: "lazer" },
  ],
  enviados: [{ id: "escola", para: "Escola Aurora", assunto: "Re: Reunião de pais: pauta", trecho: "Olá!", hora: "qua 09:12" }],
};
