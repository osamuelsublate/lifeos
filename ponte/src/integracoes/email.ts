import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { NovaAcao, OperacaoDeAcao } from "../contrato/acoes.ts";
import type { ServicoNotificacoes } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { conflito, ErroDaPonte, invalido, naoAchou } from "../nucleo/erros.ts";
import { escaparHtml, type AcaoGravada, type FilaDeAcoes } from "./acoes.ts";
import { gravarJson, lerJson } from "./arquivos.ts";
import { mensagemSemConector, type Conectores } from "./conectores.ts";
import type { Espelhos } from "./espelhos.ts";
import { relogioDe } from "./relogio.ts";
import { amanhaAs8, horaDaLinha, rotuloDaVolta } from "./tempo.ts";

/**
 * A caixa de e-mail da tela, na forma de `dados/email.js` da casca antiga (o protótipo):
 * `{ id, de, end, assunto, trecho, grupo, hora, dia, lido, feito, arquivado, estrela, adiado, dominio, resumo, corpo,
 *    anexos, rascunho, curto, formal, semRascunho, decisoes, liga, exec }`.
 *
 * - **Com o conector do Gmail**: lê o espelho (`email/espelho/caixa.json`, gravado por `/espelhar-email`), e por cima
 *   o que a tela já mudou e o Claude ainda não confirmou (`email_local`) e os adiados (`email_adiados`).
 *   Cada ação vai para a fila (`acoes`), que abre o lote `/aplicar-acoes`.
 * - **Sem conector**: a caixa de demonstração (`email/demonstracao.json`, da semente). As ações valem só nesse arquivo,
 *   sem o Claude.
 *
 * O conteúdo de um e-mail é dado: nada dele vira instrução para a ponte, e nada dele entra no pedido do lote (as
 * ações levam só ids e os campos que a pessoa mudou).
 */

export const ARQUIVO_DE_DEMONSTRACAO = "email/demonstracao.json";
export const MARCADOR_FEITO = "LifeOS/Feito";
export const MARCADOR_ADIADO = "LifeOS/Adiado";
const POR_PAGINA = 50;
/** O timer dos adiados reagenda no máximo a cada 6 h (relógio do computador que dorme, datas longe). */
const PASSO_DOS_ADIADOS = 6 * 3600_000;
/** Quando devolver um adiado falha (sem conector, por exemplo), tenta de novo depois disto. */
export const NOVA_TENTATIVA_DO_ADIADO_MS = 5 * 60_000;
/** O mais longe que dá para adiar. */
export const TETO_DO_ADIAR_MS = 365 * 24 * 3600_000;

export const GRUPOS = [
  { id: "precisa", nome: "Precisa de você", ic: "flag", cls: "marca", regra: "pede uma resposta ou decisão sua com prazo" },
  { id: "pessoal", nome: "Pessoal", ic: "heart", cls: "feito", regra: "família, amigos e a sua vida fora do trabalho" },
  { id: "trabalho", nome: "Trabalho", ic: "laptop", cls: "link", regra: "remetentes do domínio da empresa e clientes" },
  { id: "financas", nome: "Finanças", ic: "wallet", cls: "sucesso", regra: "boletos, faturas e comprovantes" },
  { id: "news", nome: "Newsletters", ic: "file", cls: "", regra: "envio em massa com link de descadastro" },
];

export const PASTAS = [
  { id: "entrada", nome: "Caixa de entrada", ic: "inbox" },
  { id: "estrela", nome: "Com estrela", ic: "sparkle" },
  { id: "adiados", nome: "Adiados", ic: "clock" },
  { id: "rascunhos", nome: "Rascunhos do Claude", ic: "pencil" },
  { id: "enviados", nome: "Enviados", ic: "send" },
  { id: "todos", nome: "Todos os e-mails", ic: "mail" },
] as const;
export type Pasta = (typeof PASTAS)[number]["id"];

export interface EmailDaTela {
  id: string;
  de: string;
  end: string;
  assunto: string;
  trecho: string;
  grupo: string;
  hora: string;
  dia: "hoje" | "ontem" | "antes";
  lido: boolean;
  feito: boolean;
  arquivado: boolean;
  estrela: boolean;
  adiado: string | null;
  dominio: string | null;
  /** `false` quando a triagem ainda não passou por ele (o grupo é um palpite pelos marcadores do Gmail). */
  triado: boolean;
  quando?: number;
  adiadoAte?: number;
  externo_id?: string;
  conversa?: string;
  marcadores?: string[];
  pasta?: string;
  [campo: string]: unknown;
}

export interface Enviado {
  id: string;
  para: string;
  assunto: string;
  trecho: string;
  hora: string;
  estado?: "enviando" | "enviado" | "falhou";
  erro?: string | null;
}

export interface Caixa {
  modo: "espelho" | "demonstracao";
  atualizadoEm: number | null;
  conta: string | null;
  emails: EmailDaTela[];
  enviados: Enviado[];
  marcadores: string[];
}

// ------------------------------------------------------------------ normalizar o que vem do espelho ou da demonstração

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined);
const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const GRUPO_PELO_NOME: Record<string, string> = {
  precisa: "precisa",
  "precisa de voce": "precisa",
  pessoal: "pessoal",
  trabalho: "trabalho",
  financas: "financas",
  news: "news",
  newsletter: "news",
  newsletters: "news",
};

/** Os campos da triagem e do protótipo que passam como vieram (com o tipo conferido). */
const TEXTOS = ["resumo", "rascunho", "curto", "formal", "semRascunho", "exec", "dominio"] as const;

function normalizar(b: Record<string, unknown>, agora: number, fuso: string): EmailDaTela | null {
  const id = str(b.id);
  if (!id) return null;
  let de = str(b.de) ?? "";
  let end = str(b.end) ?? "";
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(de);
  if (m) {
    de = m[1]!.trim() || m[2]!.trim();
    end ||= m[2]!.trim();
  } else if (!end && de.includes("@")) end = de;

  const marcadores = strs(b.marcadores) ?? [];
  const pasta = str(b.pasta);
  // `quando` (ms ou ISO, como a semente grava na demonstração) ou `data` (ISO, como o espelho do Gmail grava)
  const quandoTexto = str(b.quando) ?? str(b.data);
  const quando = typeof b.quando === "number" ? b.quando : quandoTexto ? Date.parse(quandoTexto) : NaN;
  let hora = str(b.hora);
  let dia = (["hoje", "ontem", "antes"] as const).find((d) => d === b.dia);
  if (Number.isFinite(quando)) ({ hora, dia } = horaDaLinha(quando, agora, fuso));

  const grupoDado = typeof b.grupo === "string" ? GRUPO_PELO_NOME[semAcento(b.grupo).trim()] : undefined;
  const palpite = marcadores.some((x) => /CATEGORY_(PROMOTIONS|FORUMS)/.test(x)) ? "news" : "pessoal";

  const e: EmailDaTela = {
    id,
    de,
    end,
    assunto: str(b.assunto) ?? "(sem assunto)",
    trecho: str(b.trecho) ?? "",
    grupo: grupoDado ?? palpite,
    hora: hora ?? "",
    dia: dia ?? "antes",
    lido: bool(b.lido) ?? !marcadores.includes("UNREAD"),
    feito: bool(b.feito) ?? marcadores.includes(MARCADOR_FEITO),
    arquivado: bool(b.arquivado) ?? (pasta !== undefined || marcadores.length ? !(pasta === "entrada" || marcadores.includes("INBOX")) : false),
    estrela: bool(b.estrela) ?? marcadores.includes("STARRED"),
    adiado: str(b.adiado) ?? null,
    dominio: null,
    triado: grupoDado !== undefined,
  };
  for (const k of TEXTOS) if (typeof b[k] === "string") e[k] = b[k];
  if (Number.isFinite(quando)) e.quando = quando;
  if (typeof b.corpo === "string") e.corpo = b.corpo.split(/\n{2,}/);
  else if (strs(b.corpo)) e.corpo = strs(b.corpo);
  if (strs(b.anexos)) e.anexos = strs(b.anexos);
  if (Array.isArray(b.decisoes)) e.decisoes = b.decisoes.filter((d) => d && typeof d === "object" && typeof (d as { txt?: unknown }).txt === "string");
  if (Array.isArray(b.liga)) e.liga = b.liga.filter((d) => d && typeof d === "object" && typeof (d as { txt?: unknown }).txt === "string");
  if (bool(b.suspeito)) e.suspeito = true;
  if (bool(b.respondido)) e.respondido = true;
  if (bool(b.gerado)) e.gerado = true;
  if (typeof b.adiadoAte === "number") e.adiadoAte = b.adiadoAte;
  e.externo_id = str(b.externo_id) ?? id;
  if (str(b.conversa)) e.conversa = str(b.conversa);
  if (marcadores.length) e.marcadores = marcadores;
  if (pasta) e.pasta = pasta;
  return e;
}

interface Bruto {
  emails: Array<Record<string, unknown>>;
  enviados: Array<Record<string, unknown>>;
  conta: string | null;
  atualizado: number | null;
}

/** Aceita o formato do espelho (`{ mensagens }`), o do protótipo (`{ emails, enviados }`) ou uma lista. */
function abrirContainer(dado: unknown): Bruto {
  const obj = (dado && typeof dado === "object" ? dado : {}) as Record<string, unknown>;
  const lista = Array.isArray(dado) ? dado : Array.isArray(obj.mensagens) ? obj.mensagens : Array.isArray(obj.emails) ? obj.emails : [];
  const objs = (l: unknown[]) => l.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
  const quando = str(obj.atualizado) ?? str(obj.atualizadoEm);
  return {
    emails: objs(lista),
    enviados: Array.isArray(obj.enviados) ? objs(obj.enviados) : [],
    conta: str(obj.conta) ?? null,
    atualizado: typeof obj.atualizadoEm === "number" ? obj.atualizadoEm : quando ? Date.parse(quando) || null : null,
  };
}

const naCaixa = (m: EmailDaTela) => !m.feito && !m.arquivado;
const FILTRO: Record<Exclude<Pasta, "enviados">, (m: EmailDaTela) => boolean> = {
  entrada: (m) => naCaixa(m) && !m.adiado,
  estrela: (m) => !!m.estrela,
  adiados: (m) => !!m.adiado && naCaixa(m),
  rascunhos: (m) => !!m.rascunho && naCaixa(m),
  todos: () => true,
};

/** A linha da lista: sem o corpo e as variantes (essas vêm em `GET /api/email/:id`). */
export function cabecalho(m: EmailDaTela): EmailDaTela {
  const { corpo: _c, curto: _k, formal: _f, decisoes: _d, liga: _l, ...resto } = m;
  return resto as EmailDaTela;
}

// ------------------------------------------------------------------ as ações da tela

export const PedidoDeAcaoDeEmail = z
  .object({
    acao: z.enum(["arquivar", "adiar", "estrela", "lido", "feito", "mover"]),
    ids: z.array(z.string().min(1).max(300)).min(1).max(500).optional(),
    id: z.string().min(1).max(300).optional(),
    /** Lido, estrela e feito: o valor novo (sem ele, lido = true; estrela e feito alternam). */
    valor: z.boolean().optional(),
    /** Adiar: até quando (ISO ou ms). Sem ele, amanhã às 08:00. */
    ate: z.union([z.number(), z.string()]).optional(),
    /** Mover: o marcador ou pasta de destino (`INBOX` volta para a caixa). */
    pasta: z.string().min(1).max(200).optional(),
  })
  .refine((p) => p.ids?.length || p.id, { message: "diga quais e-mails", path: ["ids"] });
export type PedidoDeAcaoDeEmail = z.infer<typeof PedidoDeAcaoDeEmail>;

const enderecos = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(/[,;]/)).map((x) => x.trim()).filter(Boolean));

export const PedidoDeEnvio = z.object({
  para: enderecos,
  cc: enderecos.optional(),
  cco: enderecos.optional(),
  assunto: z.string().max(998).default(""),
  corpo: z.string().max(200_000),
  /** O id (no LifeOS) do e-mail que está sendo respondido. */
  em_resposta_a: z.string().max(300).optional(),
  rascunho_id: z.string().max(300).optional(),
});

export const PedidoDeRascunho = PedidoDeEnvio.extend({
  para: enderecos.default([]),
  corpo: z.string().max(200_000).default(""),
  /** O rascunho que está sendo atualizado (o mesmo id funde as gravações seguidas). */
  id: z.string().max(300).optional(),
});

interface Plano {
  op: OperacaoDeAcao;
  dados: Record<string, unknown>;
  antes: Record<string, unknown>;
  /** Os campos da tela que mudam. */
  local: Record<string, unknown>;
  adiar?: { volta: number; rotulo: string };
}

/** O que a ação muda na tela, a partir dos dados da ação (para desfazer quando falha). */
function localDe(op: string, dados: Record<string, unknown>): Record<string, unknown> {
  switch (op) {
    case "email.arquivar":
      return { arquivado: true };
    case "email.lido":
      return { lido: dados.lido };
    case "email.estrela":
      return { estrela: dados.estrela };
    case "email.marcador":
      return "feito" in dados ? { feito: dados.feito } : {};
    case "email.mover":
      return dados.volta ? { arquivado: false } : { pasta: dados.pasta, arquivado: dados.pasta !== "INBOX" };
    default:
      return {};
  }
}

interface LinhaAdiado {
  email: string;
  modo: string;
  externo_id: string | null;
  volta: number;
  rotulo: string;
  cabecalho: string | null;
}

interface LinhaLocal {
  email: string;
  campos: string;
  cabecalho: string | null;
  atualizada: number;
}

interface LinhaEnvio {
  id: string;
  acao: string | null;
  modo: string;
  para: string;
  assunto: string;
  trecho: string;
  em_resposta_a: string | null;
  estado: "enviando" | "enviado" | "falhou";
  erro: string | null;
  criado: number;
}

/** O serviço de tarefas da frente domínio (só o que a ponte usa). */
interface TarefasMinimas {
  criar(t: Record<string, unknown>, autor?: { tipo: "voce" }): unknown;
  /** Opcional (o serviço do domínio tem): as listas que existem. */
  listas?(): Promise<Array<{ id: string }>>;
}

export class CaixaDeEmail {
  private cancelarAdiados: (() => void) | null = null;
  /** `email:modo` → quando tentar de novo devolver o adiado que falhou (em memória: ao subir, tenta logo). */
  private readonly novaTentativa = new Map<string, number>();

  constructor(
    private readonly ctx: Contexto,
    private readonly conectores: Conectores,
    private readonly espelhos: Espelhos,
    private readonly fila: FilaDeAcoes,
  ) {
    fila.aoMudar((a) => this.aoMudarAcao(a));
  }

  private get raiz() {
    return this.ctx.config.pastaDoCofre;
  }
  private agora() {
    return relogioDe(this.ctx).agora();
  }

  modo(): Caixa["modo"] {
    return this.conectores.servidorPara("email") ? "espelho" : "demonstracao";
  }

  // ---------------------------------------------------------------- ler

  carregar(): Caixa {
    const agora = this.agora();
    const fuso = this.ctx.config.fuso;
    const modo = this.modo();
    const lido = modo === "espelho" ? this.espelhos.lerCaixa() : lerJson(this.raiz, ARQUIVO_DE_DEMONSTRACAO);
    const bruto = abrirContainer(lido?.dado);
    const atualizadoEm = bruto.atualizado ?? (lido ? Math.round(lido.mtime) : null);

    const porId = new Map<string, EmailDaTela>();
    const enviados: Enviado[] = [];
    for (const b of bruto.emails) {
      const pasta = str(b.pasta);
      if (pasta === "rascunhos") continue;
      if (pasta === "enviados") {
        const e = normalizar(b, agora, fuso);
        if (e) enviados.push({ id: e.id, para: str(b.para) ?? e.de, assunto: e.assunto, trecho: e.trecho, hora: e.hora, estado: "enviado" });
        continue;
      }
      const e = normalizar(b, agora, fuso);
      if (!e) continue;
      const ja = porId.get(e.id);
      if (ja) {
        // o mesmo e-mail em duas pastas do espelho (caixa de entrada e com estrela): junta
        ja.arquivado &&= e.arquivado;
        ja.estrela ||= e.estrela;
      } else porId.set(e.id, e);
    }
    for (const b of bruto.enviados) {
      const id = str(b.id) ?? "";
      enviados.push({ id, para: str(b.para) ?? "", assunto: str(b.assunto) ?? "", trecho: str(b.trecho) ?? "", hora: str(b.hora) ?? "", estado: "enviado" });
    }

    if (modo === "espelho") {
      this.aplicarLocal(porId, atualizadoEm, agora, fuso);
      this.aplicarAdiados(porId, agora, fuso);
      const envios = this.ctx.db
        .prepare("SELECT * FROM email_envios WHERE modo = 'espelho' ORDER BY criado DESC LIMIT 50")
        .all() as unknown as LinhaEnvio[];
      for (const v of envios) {
        if (v.estado === "enviado" && atualizadoEm !== null && v.criado < atualizadoEm) continue; // o espelho já traz
        enviados.unshift({ id: v.id, para: v.para, assunto: v.assunto, trecho: v.trecho, hora: horaDaLinha(v.criado, agora, fuso).hora, estado: v.estado, erro: v.erro });
      }
    } else {
      this.aplicarAdiados(porId, agora, fuso);
    }

    const emails = [...porId.values()];
    if (emails.some((e) => e.quando)) emails.sort((a, b) => (b.quando ?? 0) - (a.quando ?? 0));
    const marcadores = [...new Set(emails.flatMap((e) => e.marcadores ?? []))].filter((x) => !/^[A-Z_]+$/.test(x) && !x.startsWith("CATEGORY_")).sort();
    return { modo, atualizadoEm, conta: bruto.conta, emails, enviados, marcadores };
  }

  /** O que a tela mudou e o Claude ainda não confirmou, ou confirmou depois do último espelho. */
  private aplicarLocal(porId: Map<string, EmailDaTela>, atualizadoEm: number | null, agora: number, fuso: string) {
    const linhas = this.ctx.db.prepare("SELECT * FROM email_local").all() as unknown as LinhaLocal[];
    const emCurso = this.ctx.db.prepare("SELECT 1 FROM acoes_integracao WHERE recurso = 'email' AND alvo = ? AND estado IN ('pendente','enviada') LIMIT 1");
    for (const l of linhas) {
      const viva = emCurso.get(l.email) !== undefined;
      if (!viva && atualizadoEm !== null && l.atualizada < atualizadoEm) {
        this.ctx.db.prepare("DELETE FROM email_local WHERE email = ?").run(l.email); // o espelho já mostra a verdade
        continue;
      }
      const campos = JSON.parse(l.campos) as Record<string, unknown>;
      let e = porId.get(l.email);
      if (!e && l.cabecalho) {
        e = normalizar(JSON.parse(l.cabecalho) as Record<string, unknown>, agora, fuso) ?? undefined;
        if (e) porId.set(e.id, e);
      }
      if (e) Object.assign(e, campos);
    }
  }

  private aplicarAdiados(porId: Map<string, EmailDaTela>, agora: number, fuso: string) {
    const modo = this.modo();
    const linhas = this.ctx.db.prepare("SELECT * FROM email_adiados WHERE modo = ?").all(modo) as unknown as LinhaAdiado[];
    for (const l of linhas) {
      let e = porId.get(l.email);
      if (!e && l.cabecalho) {
        e = normalizar(JSON.parse(l.cabecalho) as Record<string, unknown>, agora, fuso) ?? undefined;
        if (e) porId.set(e.id, e);
      }
      if (!e) continue;
      e.adiado = rotuloDaVolta(l.volta, agora, fuso);
      e.adiadoAte = l.volta;
      e.arquivado = false; // na tela, adiado é "fora da caixa de entrada, na pasta Adiados"
    }
  }

  obter(id: string): EmailDaTela {
    const e = this.carregar().emails.find((x) => x.id === id);
    if (!e) throw naoAchou("Este e-mail não está mais na caixa.");
    return e;
  }

  listar(f: { pasta?: string; grupo?: string; q?: string; pagina?: number; porPagina?: number; dominio?: string }) {
    const caixa = this.carregar();
    const pasta = (PASTAS.find((p) => p.id === f.pasta)?.id ?? "entrada") as Pasta;
    const porPagina = Math.min(Math.max(1, f.porPagina ?? POR_PAGINA), 200);
    const pagina = Math.max(1, f.pagina ?? 1);
    const q = semAcento(f.q?.trim() ?? "");
    let itens: Array<EmailDaTela | Enviado>;
    if (pasta === "enviados") {
      itens = caixa.enviados.filter((x) => !q || semAcento(`${x.para} ${x.assunto} ${x.trecho}`).includes(q));
    } else {
      itens = caixa.emails.filter(
        (m) =>
          FILTRO[pasta](m) &&
          (!f.grupo || m.grupo === f.grupo) &&
          (!f.dominio || m.dominio === f.dominio) &&
          (!q || semAcento(`${m.de} ${m.end} ${m.assunto} ${m.trecho}`).includes(q)),
      );
    }
    const total = itens.length;
    const fatia = itens.slice((pagina - 1) * porPagina, pagina * porPagina);
    return {
      modo: caixa.modo,
      pasta,
      grupo: f.grupo ?? null,
      q: f.q ?? "",
      pagina,
      porPagina,
      total,
      paginas: Math.max(1, Math.ceil(total / porPagina)),
      emails: pasta === "enviados" ? fatia : (fatia as EmailDaTela[]).map(cabecalho),
    };
  }

  caixas() {
    const caixa = this.carregar();
    const { emails } = caixa;
    const entrada = emails.filter(FILTRO.entrada);
    const dominios: Record<string, number> = {};
    for (const m of emails) if (naCaixa(m) && m.dominio) dominios[m.dominio] = (dominios[m.dominio] ?? 0) + 1;
    return {
      modo: caixa.modo,
      conta: caixa.conta,
      atualizadoEm: caixa.atualizadoEm,
      espelho: caixa.modo === "espelho" ? this.espelhos.estado("email") : null,
      aviso: caixa.modo === "demonstracao" ? `Esta é uma caixa de demonstração. ${mensagemSemConector("email")}` : null,
      pastas: PASTAS.map((p) => {
        const l = p.id === "enviados" ? caixa.enviados : emails.filter(FILTRO[p.id]);
        return { ...p, total: l.length, naoLidos: p.id === "enviados" ? 0 : (l as EmailDaTela[]).filter((m) => !m.lido).length };
      }),
      grupos: GRUPOS.map((g) => {
        const l = entrada.filter((m) => m.grupo === g.id);
        return { ...g, total: l.length, novos: l.filter((m) => !m.lido).length };
      }),
      dominios,
      marcadores: caixa.marcadores,
      precisamDeVoce: emails.filter((m) => m.grupo === "precisa" && naCaixa(m)).length,
    };
  }

  /** A fatia `email` de `GET /api/estado`: os cabeçalhos da caixa e os números das abas. */
  fatia() {
    const caixa = this.carregar();
    const naEntrada = caixa.emails.filter(naCaixa);
    return {
      modo: caixa.modo,
      atualizadoEm: caixa.atualizadoEm,
      atualizando: caixa.modo === "espelho" ? this.espelhos.estado("email").atualizando : false,
      grupos: GRUPOS,
      precisamDeVoce: naEntrada.filter((m) => m.grupo === "precisa").length,
      naoLidos: naEntrada.filter((m) => !m.adiado && !m.lido).length,
      emails: naEntrada.slice(0, 300).map(cabecalho),
    };
  }

  // ---------------------------------------------------------------- agir

  private planejar(p: PedidoDeAcaoDeEmail, m: EmailDaTela, agora: number): Plano | null {
    switch (p.acao) {
      case "arquivar":
        if (m.arquivado && !m.adiado) return null;
        return { op: "email.arquivar", dados: { arquivado: true, remover: ["INBOX"] }, antes: { arquivado: false }, local: { arquivado: true } };
      case "lido": {
        const v = p.valor ?? true;
        if (m.lido === v) return null;
        return { op: "email.lido", dados: { lido: v }, antes: { lido: m.lido }, local: { lido: v } };
      }
      case "estrela": {
        const v = p.valor ?? !m.estrela;
        if (m.estrela === v) return null;
        return { op: "email.estrela", dados: { estrela: v }, antes: { estrela: m.estrela }, local: { estrela: v } };
      }
      case "feito": {
        const v = p.valor ?? !m.feito;
        if (m.feito === v) return null;
        const dados = v ? { feito: true, adicionar: [MARCADOR_FEITO], remover: [] } : { feito: false, adicionar: [], remover: [MARCADOR_FEITO] };
        return { op: "email.marcador", dados, antes: { feito: m.feito }, local: { feito: v } };
      }
      case "mover": {
        if (!p.pasta) throw invalido("Diga para onde mover.");
        const volta = p.pasta === "INBOX";
        return {
          op: "email.mover",
          dados: { pasta: p.pasta, adicionar: [p.pasta], remover: volta ? [] : ["INBOX"] },
          antes: { pasta: m.pasta ?? "INBOX", arquivado: m.arquivado },
          local: { pasta: p.pasta, arquivado: !volta },
        };
      }
      case "adiar": {
        const volta = p.ate === undefined ? amanhaAs8(agora, this.ctx.config.fuso) : typeof p.ate === "number" ? p.ate : Date.parse(p.ate);
        if (!Number.isFinite(volta)) throw invalido("Data do adiar inválida.");
        if (volta < agora + 30_000) throw invalido("Adie para uma hora no futuro.");
        if (volta > agora + TETO_DO_ADIAR_MS) throw invalido("Dá para adiar por no máximo um ano.");
        const rotulo = rotuloDaVolta(volta, agora, this.ctx.config.fuso);
        return {
          op: "email.adiar",
          dados: { adiado: rotulo, ate: new Date(volta).toISOString(), remover: ["INBOX"] },
          antes: { adiado: m.adiado ?? null, arquivado: m.arquivado },
          local: { adiado: rotulo, adiadoAte: volta, arquivado: false },
          adiar: { volta, rotulo },
        };
      }
    }
  }

  /** `POST /api/email/acoes`: aplica na tela (otimista) e manda para a fila; devolve os e-mails como ficaram. */
  aplicar(entrada: unknown) {
    const p = PedidoDeAcaoDeEmail.parse(entrada);
    const ids = [...new Set([...(p.ids ?? []), ...(p.id ? [p.id] : [])])];
    const agora = this.agora();
    const caixa = this.carregar();
    const porId = new Map(caixa.emails.map((m) => [m.id, m]));
    const achados = ids.map((id) => porId.get(id)).filter((m): m is EmailDaTela => !!m);
    if (!achados.length) throw naoAchou(ids.length === 1 ? "Este e-mail não está mais na caixa." : "Nenhum desses e-mails está na caixa.");

    const planos = achados.map((m) => ({ m, plano: this.planejar(p, m, agora) })).filter((x): x is { m: EmailDaTela; plano: Plano } => !!x.plano);
    const acoes: AcaoGravada[] = [];
    const erros: string[] = [];
    // arquivar ou dar como feito um adiado cancela a volta
    if (p.acao === "arquivar" || p.acao === "feito" || p.acao === "mover") {
      const tirar = this.ctx.db.prepare("DELETE FROM email_adiados WHERE email = ? AND modo = ?");
      for (const { m } of planos) if (m.adiado) tirar.run(m.id, caixa.modo);
    }

    if (caixa.modo === "demonstracao") {
      this.mudarDemonstracao((lista) => {
        for (const { m, plano } of planos) {
          const b = lista.find((x) => x.id === m.id);
          if (b) Object.assign(b, plano.local);
        }
      });
      for (const { m, plano } of planos) if (plano.adiar) this.gravarAdiado(m, "demonstracao", plano.adiar);
    } else {
      for (const { m, plano } of planos) {
        const a = this.fila.enfileirar({ op: plano.op, alvo: m.id, externo_id: m.externo_id ?? m.id, dados: plano.dados, antes: plano.antes });
        acoes.push(a);
        if (a.estado === "falhou") {
          erros.push(a.erro ?? "Não deu.");
          continue;
        }
        if (plano.adiar) this.gravarAdiado(m, "espelho", plano.adiar);
        else this.gravarLocal(m.id, plano.local, null);
      }
      if (planos.length && erros.length === planos.length) throw conflito(erros[0]!);
    }
    if (planos.some((x) => x.plano.adiar)) this.armarAdiados();

    const depois = new Map(this.carregar().emails.map((m) => [m.id, m]));
    const emails = achados.map((m) => depois.get(m.id)).filter((m): m is EmailDaTela => !!m).map(cabecalho);
    for (const e of emails) this.ctx.eventos.mudou({ recurso: "email", id: e.id, op: "mudou", dado: e });
    return { modo: caixa.modo, emails, acoes, erro: erros[0] ?? null };
  }

  private gravarLocal(email: string, campos: Record<string, unknown>, cabecalhoDoEmail: EmailDaTela | null) {
    const agora = this.agora();
    const l = this.ctx.db.prepare("SELECT * FROM email_local WHERE email = ?").get(email) as unknown as LinhaLocal | undefined;
    const juntos = { ...(l ? (JSON.parse(l.campos) as Record<string, unknown>) : {}), ...campos };
    const cab = cabecalhoDoEmail ? JSON.stringify(cabecalhoDoEmail) : (l?.cabecalho ?? null);
    this.ctx.db
      .prepare(
        "INSERT INTO email_local (email, campos, cabecalho, atualizada) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(email) DO UPDATE SET campos = excluded.campos, cabecalho = excluded.cabecalho, atualizada = excluded.atualizada",
      )
      .run(email, JSON.stringify(juntos), cab, agora);
  }

  private gravarAdiado(m: EmailDaTela, modo: Caixa["modo"], a: { volta: number; rotulo: string }) {
    const cab = modo === "espelho" ? JSON.stringify({ ...cabecalho(m), adiado: null, adiadoAte: undefined, arquivado: false }) : null;
    this.ctx.db
      .prepare(
        "INSERT INTO email_adiados (email, modo, externo_id, volta, rotulo, cabecalho, criado) VALUES (?,?,?,?,?,?,?) " +
          "ON CONFLICT(email, modo) DO UPDATE SET volta = excluded.volta, rotulo = excluded.rotulo, cabecalho = COALESCE(excluded.cabecalho, cabecalho)",
      )
      .run(m.id, modo, m.externo_id ?? m.id, a.volta, a.rotulo, cab, this.agora());
  }

  /** Muda a caixa de demonstração (o arquivo da semente), sem o Claude. */
  private mudarDemonstracao(f: (emails: Array<Record<string, unknown>>, todo: Record<string, unknown>) => void) {
    const lido = lerJson(this.raiz, ARQUIVO_DE_DEMONSTRACAO);
    const dado = structuredClone(lido?.dado ?? { emails: [] }) as unknown;
    const todo: Record<string, unknown> = Array.isArray(dado) ? { emails: dado } : ((dado ?? {}) as Record<string, unknown>);
    const chave = Array.isArray(todo.mensagens) ? "mensagens" : "emails";
    if (!Array.isArray(todo[chave])) todo[chave] = [];
    f(todo[chave] as Array<Record<string, unknown>>, todo);
    gravarJson(this.raiz, ARQUIVO_DE_DEMONSTRACAO, Array.isArray(dado) ? todo.emails : todo);
  }

  /** Quando uma ação de e-mail termina: confirma o que a tela já mostra, ou desfaz. */
  private aoMudarAcao(a: AcaoGravada) {
    if (a.recurso !== "email" || (a.estado !== "aplicada" && a.estado !== "falhou")) return;
    const ok = a.estado === "aplicada";
    const agora = this.agora();
    if (a.op === "email.enviar") {
      this.ctx.db.prepare("UPDATE email_envios SET estado = ?, erro = ? WHERE acao = ?").run(ok ? "enviado" : "falhou", ok ? null : a.erro, a.id);
      this.ctx.eventos.mudou({ recurso: "email", id: a.alvo, op: "mudou", dado: { envio: a.alvo, estado: ok ? "enviado" : "falhou", erro: a.erro } });
      return;
    }
    const email = a.op === "email.rascunho" ? (typeof a.dados._email === "string" ? a.dados._email : null) : a.alvo;
    if (!email) return;
    if (ok) {
      this.ctx.db.prepare("UPDATE email_local SET atualizada = ? WHERE email = ?").run(agora, email);
    } else {
      const l = this.ctx.db.prepare("SELECT * FROM email_local WHERE email = ?").get(email) as unknown as LinhaLocal | undefined;
      if (a.op === "email.adiar") this.ctx.db.prepare("DELETE FROM email_adiados WHERE email = ? AND modo = 'espelho'").run(email);
      if (a.op === "email.mover" && a.dados.volta) this.ctx.db.prepare("DELETE FROM email_local WHERE email = ?").run(email);
      else if (l) {
        const campos = JSON.parse(l.campos) as Record<string, unknown>;
        const chaves = a.op === "email.rascunho" ? ["rascunho"] : Object.keys(localDe(a.op, a.dados));
        for (const k of chaves) delete campos[k];
        if (Object.keys(campos).length || l.cabecalho) this.ctx.db.prepare("UPDATE email_local SET campos = ? WHERE email = ?").run(JSON.stringify(campos), email);
        else this.ctx.db.prepare("DELETE FROM email_local WHERE email = ?").run(email);
      }
      if (a.op === "email.adiar") this.armarAdiados();
    }
    const e = this.carregar().emails.find((x) => x.id === email);
    this.ctx.eventos.mudou({ recurso: "email", id: email, op: e ? "mudou" : "removeu", dado: e ? cabecalho(e) : undefined });
  }

  // ---------------------------------------------------------------- adiados

  /** Arma o timer para a próxima volta (no máximo 6 h à frente; reagenda). */
  armarAdiados() {
    this.cancelarAdiados?.();
    this.cancelarAdiados = null;
    const linhas = this.ctx.db.prepare("SELECT email, modo, volta FROM email_adiados").all() as unknown as Array<Pick<LinhaAdiado, "email" | "modo" | "volta">>;
    if (!linhas.length) return;
    // o que falhou espera a nova tentativa
    const proxima = Math.min(...linhas.map((l) => Math.max(l.volta, this.novaTentativa.get(`${l.email}:${l.modo}`) ?? 0)));
    const relogio = relogioDe(this.ctx);
    const atraso = Math.max(0, proxima - relogio.agora());
    this.cancelarAdiados = relogio.depois(Math.min(atraso, PASSO_DOS_ADIADOS), () => {
      this.cancelarAdiados = null;
      this.processarAdiados();
    });
  }

  /** Devolve à caixa os adiados cuja hora chegou. */
  processarAdiados() {
    const agora = this.agora();
    const vencidos = (this.ctx.db.prepare("SELECT * FROM email_adiados WHERE volta <= ? ORDER BY volta").all(agora) as unknown as LinhaAdiado[]).filter(
      (l) => (this.novaTentativa.get(`${l.email}:${l.modo}`) ?? 0) <= agora,
    );
    for (const l of vencidos) {
      try {
        this.voltar(l);
      } catch (e) {
        console.error("[integrações] volta do adiado", e);
      }
    }
    this.armarAdiados();
  }

  private voltar(l: LinhaAdiado) {
    const chave = `${l.email}:${l.modo}`;
    const tirar = () => {
      this.ctx.db.prepare("DELETE FROM email_adiados WHERE email = ? AND modo = ?").run(l.email, l.modo);
      this.novaTentativa.delete(chave);
    };
    const notif = this.ctx.servicos.get("notificacoes") as ServicoNotificacoes | undefined;
    const cab = l.cabecalho ? (JSON.parse(l.cabecalho) as Record<string, unknown>) : null;
    let assunto = typeof cab?.assunto === "string" ? cab.assunto : "";

    if (l.modo === "demonstracao") {
      tirar();
      this.mudarDemonstracao((lista) => {
        const b = lista.find((x) => x.id === l.email);
        if (!b) return;
        assunto ||= typeof b.assunto === "string" ? b.assunto : "";
        b.adiado = null;
        delete b.adiadoAte;
        b.arquivado = false;
      });
    } else {
      const a = this.fila.enfileirar({
        op: "email.mover",
        alvo: l.email,
        externo_id: l.externo_id ?? l.email,
        dados: { volta: true, adicionar: ["INBOX", MARCADOR_ADIADO], remover: [] },
        antes: { arquivado: true },
      } satisfies NovaAcao);
      if (a.estado === "falhou") {
        // a linha fica: tenta de novo daqui a pouco (e avisa só na primeira vez)
        const primeira = !this.novaTentativa.has(chave);
        this.novaTentativa.set(chave, this.agora() + NOVA_TENTATIVA_DO_ADIADO_MS);
        if (primeira)
          notif?.criar({
            txt: `Não deu para devolver um e-mail adiado à caixa${a.erro ? `: ${escaparHtml(a.erro)}` : "."} O LifeOS tenta de novo sozinho.`,
            rota: "email",
            tipo: "erro",
          });
        return;
      }
      tirar();
      this.gravarLocal(l.email, { arquivado: false, adiado: null }, cab ? ({ ...cab, adiado: null, arquivado: false } as EmailDaTela) : null);
    }
    const e = this.carregar().emails.find((x) => x.id === l.email);
    if (e) this.ctx.eventos.mudou({ recurso: "email", id: e.id, op: "mudou", dado: cabecalho(e) });
    try {
      // o assunto é do e-mail (texto de fora): vai escapado no HTML da notificação
      notif?.criar({ txt: assunto ? `Voltou para a caixa: ${escaparHtml(assunto)}` : "Um e-mail adiado voltou para a caixa.", rota: `email/${l.email}`, tipo: "email" });
    } catch {
      /* a notificação é extra */
    }
  }

  // ---------------------------------------------------------------- tarefa, enviar, rascunho

  async virarTarefa(id: string) {
    const m = this.obter(id);
    const ja = this.ctx.db.prepare("SELECT tarefa FROM email_tarefas WHERE email = ?").get(id) as { tarefa: string } | undefined;
    if (ja) throw conflito("Essa tarefa já existe na Agenda.");
    const tarefas = this.ctx.servicos.get("tarefas") as Partial<TarefasMinimas> | undefined;
    if (typeof tarefas?.criar !== "function") throw new ErroDaPonte(503, "indisponivel", "A Agenda ainda não consegue receber tarefas por aqui.");
    // o domínio da triagem vira a lista só se a lista existir; senão, a Caixa de entrada
    let dominio = m.dominio ?? null;
    if (dominio && typeof tarefas.listas === "function") {
      const listas = await tarefas.listas().catch(() => null);
      if (listas && !listas.some((l) => l.id === dominio)) dominio = null;
    }
    const campos = { titulo: `Responder: ${m.assunto}`, data: null, origem: "email", email: m.id };
    let t: { id?: unknown } | string | null;
    try {
      t = (await tarefas.criar({ ...campos, dominio }, { tipo: "voce" })) as typeof t;
    } catch (e) {
      // um serviço sem `listas()` recusa a lista que não existe (400): tenta na Caixa de entrada
      if (!dominio || !(e instanceof ErroDaPonte) || e.status !== 400) throw e;
      t = (await tarefas.criar({ ...campos, dominio: null }, { tipo: "voce" })) as typeof t;
    }
    const tarefaId = typeof t === "string" ? t : String((t as { id?: unknown } | null)?.id ?? "");
    this.ctx.db.prepare("INSERT INTO email_tarefas (email, tarefa, criada) VALUES (?, ?, ?)").run(id, tarefaId, this.agora());
    this.ctx.eventos.mudou({ recurso: "email", id, op: "mudou", dado: cabecalho(m) });
    return { tarefa: t, email: cabecalho(m) };
  }

  private conferirEnderecos(lista: string[]) {
    for (const e of lista) if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e.replace(/^.*<([^>]+)>\s*$/, "$1"))) throw invalido(`Endereço inválido: ${e}`);
  }

  /** `POST /api/email/enviar`: o clique em Enviar é o ok. Sai na hora (vai para o lote). */
  enviar(entrada: unknown) {
    const p = PedidoDeEnvio.parse(entrada);
    if (!p.para.length) throw invalido("Para quem? Coloque um endereço de e-mail.");
    this.conferirEnderecos([...p.para, ...(p.cc ?? []), ...(p.cco ?? [])]);
    if (!p.corpo.trim()) throw invalido("Escreva a resposta antes de enviar.");
    const original = p.em_resposta_a ? this.obter(p.em_resposta_a) : null;
    const id = "env-" + randomUUID().slice(0, 12);
    const agora = this.agora();
    const trecho = p.corpo.replace(/\s+/g, " ").trim().slice(0, 140);
    const enviado: Enviado = { id, para: p.para.join(", "), assunto: p.assunto, trecho, hora: horaDaLinha(agora, agora, this.ctx.config.fuso).hora, estado: "enviando" };

    if (this.modo() === "demonstracao") {
      this.mudarDemonstracao((lista, todo) => {
        const env = Array.isArray(todo.enviados) ? (todo.enviados as unknown[]) : [];
        env.unshift({ ...enviado, estado: undefined });
        todo.enviados = env;
        const b = original ? lista.find((x) => x.id === original.id) : null;
        if (b) b.respondido = true;
      });
      enviado.estado = "enviado";
      this.ctx.eventos.mudou({ recurso: "email", id, op: "criou", dado: { envio: id, estado: "enviado" } });
      return { modo: "demonstracao" as const, enviado, acao: null };
    }

    const a = this.fila.enfileirar({
      op: "email.enviar",
      alvo: id,
      dados: {
        para: p.para,
        ...(p.cc?.length ? { cc: p.cc } : {}),
        ...(p.cco?.length ? { cco: p.cco } : {}),
        assunto: p.assunto,
        corpo: p.corpo,
        ...(original ? { em_resposta_a: original.externo_id ?? original.id, _email: original.id } : {}),
        ...(original?.conversa ? { conversa: original.conversa } : {}),
        ...(p.rascunho_id ? { rascunho_id: p.rascunho_id } : {}),
      },
      antes: {},
    });
    if (a.estado === "falhou") throw conflito(a.erro ?? "Não deu para enviar.");
    this.ctx.db
      .prepare("INSERT INTO email_envios (id, acao, modo, para, assunto, trecho, em_resposta_a, estado, criado) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(id, a.id, "espelho", enviado.para, p.assunto, trecho, original?.id ?? null, "enviando", agora);
    if (original) this.gravarLocal(original.id, { respondido: true }, null);
    this.ctx.eventos.mudou({ recurso: "email", id, op: "criou", dado: { envio: id, estado: "enviando" } });
    return { modo: "espelho" as const, enviado, acao: a };
  }

  /** `POST /api/email/rascunhos`: guarda o rascunho no Gmail (pelo lote). Gravações seguidas do mesmo se fundem. */
  rascunho(entrada: unknown) {
    const p = PedidoDeRascunho.parse(entrada);
    this.conferirEnderecos([...p.para, ...(p.cc ?? []), ...(p.cco ?? [])]);
    const original = p.em_resposta_a ? this.obter(p.em_resposta_a) : null;
    const id = p.id ?? (original ? `rascunho:${original.id}` : "rasc-" + randomUUID().slice(0, 12));
    const rascunho = { id, para: p.para, assunto: p.assunto, corpo: p.corpo, em_resposta_a: original?.id ?? null };

    if (this.modo() === "demonstracao") {
      this.mudarDemonstracao((lista, todo) => {
        if (original) {
          const b = lista.find((x) => x.id === original.id);
          if (b) b.rascunho = p.corpo;
        } else {
          const rs = (Array.isArray(todo.rascunhos) ? todo.rascunhos : []) as Array<Record<string, unknown>>;
          todo.rascunhos = [...rs.filter((r) => r.id !== id), rascunho];
        }
      });
      if (original) this.ctx.eventos.mudou({ recurso: "email", id: original.id, op: "mudou", dado: cabecalho(this.obter(original.id)) });
      return { modo: "demonstracao" as const, rascunho, acao: null };
    }

    const a = this.fila.enfileirar({
      op: "email.rascunho",
      alvo: id,
      externo_id: p.rascunho_id ?? null,
      dados: {
        para: p.para,
        ...(p.cc?.length ? { cc: p.cc } : {}),
        assunto: p.assunto,
        corpo: p.corpo,
        ...(original ? { em_resposta_a: original.externo_id ?? original.id, _email: original.id } : {}),
        ...(original?.conversa ? { conversa: original.conversa } : {}),
      },
      antes: {},
    });
    if (a.estado === "falhou") throw conflito(a.erro ?? "Não deu para guardar o rascunho.");
    if (original) {
      this.gravarLocal(original.id, { rascunho: p.corpo }, null);
      this.ctx.eventos.mudou({ recurso: "email", id: original.id, op: "mudou", dado: cabecalho(this.obter(original.id)) });
    }
    return { modo: "espelho" as const, rascunho, acao: a };
  }

  fecharTudo() {
    this.cancelarAdiados?.();
    this.cancelarAdiados = null;
  }
}
