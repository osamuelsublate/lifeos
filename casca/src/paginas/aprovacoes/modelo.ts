// O modelo de Aprovações na casca nova: o que as páginas de Aprovações e de Entregas leem sobre uma parada. É a parte
// "com a ponte" de clientes/aprovacoes.js, da casca antiga em TypeScript.
//
// A fila vem das aprovações da ponte (`{ id: 'ap-<n>', execucao, tipo: 'acao' | 'pergunta' | 'publicar', ferramenta,
// conector, acao, entrada, estado, criada, decidida, entradaEditada, editado, nota, resposta }`), juntada à execução. O
// rascunho é montado a partir da `entrada` da ferramenta (`camposDe`): o e-mail, o evento, o pagamento, a publicação, a
// alteração no banco de um app (`app_alterar`, com a prévia das linhas, que não se edita). A edição fica guardada aqui
// por execução, então aprovar pela lista, pela revisão ou pela faixa da entrega manda a mesma `entradaEditada`.
import { ponte } from "../../ponte.ts";
import { decidir, exec, execucoes, garantirExec, guardarAprovacoes, listaDeAprovacoes, reexecutar, type Qualquer } from "../entregas/trabalho.ts";

const FERRAMENTAS_DE_PUBLICAR = new Set(["mcp__lifeos__publicar_artefato"]);

export interface Desc {
  tipo: string;
  acao: string;
  verbo: string;
  ic: string;
  cls: string;
  perm: string;
  conector?: string;
  memoria?: string[];
}
const D: Record<string, Desc> = {
  enviar: { tipo: "enviar", acao: "Enviar e-mail", verbo: "enviar", ic: "mail", cls: "link", perm: "Enviar: requer aprovação" },
  mensagem: { tipo: "enviar", acao: "Enviar mensagem", verbo: "enviar", ic: "send", cls: "link", perm: "Enviar: requer aprovação" },
  pagar: { tipo: "pagar", acao: "Pagar", verbo: "pagar", ic: "wallet", cls: "atencao", perm: "Pagar: sempre requer aprovação" },
  comprar: { tipo: "pagar", acao: "Comprar", verbo: "fechar o pedido", ic: "cart", cls: "atencao", perm: "Pagar: sempre requer aprovação" },
  agendar: { tipo: "agendar", acao: "Criar evento", verbo: "criar o evento", ic: "calendar", cls: "sucesso", perm: "Criar eventos: requer aprovação" },
  mover: { tipo: "agendar", acao: "Mudar evento", verbo: "mudar o evento", ic: "calendar", cls: "sucesso", perm: "Mudar eventos: requer aprovação" },
  publicar: { tipo: "publicar", acao: "Publicar por link", verbo: "publicar", ic: "globe", cls: "feito", perm: "Compartilhar: sempre requer aprovação" },
  pergunta: { tipo: "pergunta", acao: "Responder", verbo: "responder", ic: "ajuda", cls: "feito", perm: "Uma pergunta numa rotina: espera a sua resposta" },
  banco: { tipo: "outro", acao: "Mudar os dados de um app", verbo: "mudar os dados", ic: "database", cls: "atencao", perm: "Mudar os dados de um app: numa rotina, requer aprovação" },
  outro: { tipo: "outro", acao: "Agir fora do LifeOS", verbo: "seguir", ic: "shield", cls: "", perm: "Requer aprovação" },
};
/** O tipo de ação de uma skill conhecida, quando a ferramenta não diz (o protótipo: dados/agenda.js, sem as notas de exemplo). */
const ACOES: Record<string, Desc> = {
  "/triagem-email": { tipo: "enviar", acao: "Enviar e-mail", verbo: "enviar", conector: "Gmail", ic: "mail", cls: "link", perm: "Enviar: requer aprovação" },
  "/pagar-contas": { tipo: "pagar", acao: "Pagar", verbo: "pagar", conector: "Banco (API)", ic: "wallet", cls: "atencao", perm: "Pagar: sempre requer aprovação" },
  "/agendar": { tipo: "agendar", acao: "Criar evento", verbo: "criar o evento", conector: "Google Agenda", ic: "calendar", cls: "sucesso", perm: "Criar eventos: requer aprovação" },
  "/planejar-semana": { tipo: "agendar", acao: "Criar eventos", verbo: "criar os eventos", conector: "Google Agenda", ic: "calendar", cls: "sucesso", perm: "Criar eventos: requer aprovação" },
  "/compras": { tipo: "pagar", acao: "Comprar", verbo: "fechar o pedido", conector: "Mercado (navegador)", ic: "cart", cls: "atencao", perm: "Pagar: sempre requer aprovação" },
};
export const REGRAS: Array<[string, string, string]> = [
  ["Ler e-mail, agenda e extrato", "livre", "sucesso"],
  ["Escrever na memória", "livre", "sucesso"],
  ["Enviar e-mail ou mensagem", "requer aprovação", "feito"],
  ["Criar ou mudar eventos", "requer aprovação", "feito"],
  ["Pagar ou comprar", "sempre requer", "perigo"],
];

/** O tipo de ação a partir da ferramenta (`mcp__claude_ai_Gmail__send_message` → Enviar e-mail). */
export function acaoDaFerramenta(ferramenta = "", tipo = "acao", fluxo = ""): Desc {
  if (tipo === "pergunta" || ferramenta === "AskUserQuestion") return D.pergunta!;
  if (tipo === "publicar" || FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) return D.publicar!;
  if (ferramenta === "mcp__lifeos__app_alterar") return D.banco!;
  const f = ferramenta.toLowerCase();
  const nome = f.replace(/^mcp__.+?__/, "");
  const srv = (/^mcp__(.+?)__/.exec(f) || [])[1] || "";
  if (/(send|enviar|reply|responder|forward)/.test(nome)) return /(mail|gmail|email|outlook)/.test(srv + nome) ? D.enviar! : D.mensagem!;
  if (/(pay|pagar|pagamento|boleto|transfer|pix)/.test(nome)) return D.pagar!;
  if (/(order|pedido|checkout|compr|purchase|buy|carrinho)/.test(nome)) return D.comprar!;
  if (/(move|mover|update|atualizar|patch|reschedule|remarcar)/.test(nome) && /(event|evento|agenda|calendar)/.test(srv + nome)) return D.mover!;
  if (/(event|evento|agenda_criar|calendar)/.test(srv + nome)) return D.agendar!;
  return ACOES[fluxo] || ACOES[String(fluxo).split(" ")[0] ?? ""] || D.outro!;
}

// ------------------------------------------------------------------ o rascunho: os campos da `entrada`
const ROTULOS: Record<string, string> = {
  para: "Para", to: "Para", destinatario: "Para", destinatarios: "Para", recipient: "Para", recipients: "Para", cc: "Cc", bcc: "Cco", cco: "Cco",
  assunto: "Assunto", subject: "Assunto", texto: "Texto", corpo: "Texto", body: "Texto", mensagem: "Mensagem", message: "Mensagem", text: "Texto", rascunho: "Texto", conteudo: "Texto",
  summary: "Evento", titulo: "Título", title: "Título", start: "Início", inicio: "Início", end: "Fim", fim: "Fim", location: "Onde", local: "Onde",
  description: "Descrição", descricao: "Descrição", attendees: "Convidados", convidados: "Convidados", calendarid: "Agenda", agenda: "Agenda",
  datetime: "quando", date: "dia", timezone: "fuso",
  valor: "Valor", amount: "Valor", vencimento: "Vencimento", due: "Vencimento", beneficiario: "Para quem", payee: "Para quem", conta: "Conta",
  app: "App", sql: "O comando (SQL)", previa: "As linhas afetadas",
  slug: "Artefato", versao: "Versão", validade: "Validade", revisao: "A revisão de privacidade", destino: "Destino",
};
const CORPO = ["texto", "rascunho", "corpo", "body", "mensagem", "message", "text", "conteudo"];
const ENVELOPE = ["para", "to", "destinatario", "destinatarios", "recipient", "recipients", "cc", "bcc", "cco", "assunto", "subject"];
const OCULTOS = new Set(["acao", "resumo", "html"]);
// a prévia de uma alteração no banco de um app (onda 5.1) é da ponte: aparece inteira e não se edita
const FIXOS = new Set(["previa"]);
const escalar = (v: unknown) => typeof v === "string" || typeof v === "number" || typeof v === "boolean";
const rotuloDe = (k: string) => ROTULOS[k.toLowerCase()] || k;
/** Texto em que todas as linhas são "chave: valor" (o evento, o pagamento, o pedido). */
export const ehPares = (t: unknown) => {
  const l = String(t || "")
    .split("\n")
    .filter(Boolean);
  return l.length > 1 && l.every((x) => /^[^:\n]{2,26}: .+/.test(x));
};

export interface CampoDoRascunho {
  id: string;
  chave: string;
  sub?: string;
  rotulo: string;
  valor: string;
  grupo: "envelope" | "dados" | "pares" | "corpo" | "lista";
  tipo: string;
  multi?: boolean;
  fixo?: boolean;
  sep?: string;
}
/** Os campos do rascunho. O corpo em pares ("Evento: …\nQuando: …") vira um campo por linha. */
export function camposDe(entrada: Qualquer, { fixo = false } = {}): CampoDoRascunho[] {
  const out: CampoDoRascunho[] = [];
  for (const [k, v] of Object.entries(entrada || {}) as Array<[string, Qualquer]>) {
    if (OCULTOS.has(k) || v === null || v === undefined || v === "") continue;
    if (k === "slug" && "sql" in entrada && "app" in entrada) continue;
    const kl = k.toLowerCase();
    const grupo = ENVELOPE.includes(kl) ? "envelope" : "dados";
    if (FIXOS.has(kl) && typeof v === "string") {
      out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: v, grupo: "corpo", tipo: "string", multi: true, fixo: true });
      continue;
    }
    if (CORPO.includes(kl) && typeof v === "string") {
      if (ehPares(v))
        v.split("\n")
          .filter(Boolean)
          .forEach((l, i) => {
            const p = l.indexOf(": ");
            out.push({ id: `${k}#${i}`, chave: k, rotulo: l.slice(0, p), valor: l.slice(p + 2), grupo: "pares", tipo: "string", fixo });
          });
      else out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: v, grupo: "corpo", tipo: "string", multi: true, fixo });
    } else if (escalar(v)) {
      out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: String(v), grupo, tipo: typeof v, multi: typeof v === "string" && (v.includes("\n") || v.length > 90), fixo });
    } else if (Array.isArray(v) && v.every(escalar)) {
      out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: v.join(kl === "revisao" ? "\n" : ", "), grupo: kl === "revisao" ? "lista" : grupo, tipo: "lista", sep: kl === "revisao" ? "\n" : ",", multi: kl === "revisao", fixo });
    } else if (v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every(escalar)) {
      for (const [s, x] of Object.entries(v)) out.push({ id: `${k}.${s}`, chave: k, sub: s, rotulo: `${rotuloDe(k)} · ${rotuloDe(s)}`, valor: String(x), grupo: "dados", tipo: typeof x, fixo });
    } else {
      out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: JSON.stringify(v), grupo: "dados", tipo: "json", fixo: true });
    }
  }
  const ordem = { envelope: 0, dados: 1, pares: 2, lista: 3, corpo: 4 };
  const env = (c: CampoDoRascunho) => ENVELOPE.indexOf(c.chave.toLowerCase());
  return out.sort((a, b) => ordem[a.grupo] - ordem[b.grupo] || (a.grupo === "envelope" ? env(a) - env(b) : 0));
}
/** A `entrada` com os valores editados (`valores`: id do campo → texto). */
export function entradaCom(entrada: Qualquer, campos: CampoDoRascunho[], valores: Record<string, string> = {}) {
  const e = JSON.parse(JSON.stringify(entrada || {}));
  const pares: Record<string, string[]> = {};
  for (const c of campos) {
    const v = !c.fixo && Object.hasOwn(valores, c.id) ? valores[c.id]! : c.valor;
    if (c.grupo === "pares") {
      (pares[c.chave] ||= []).push(`${c.rotulo}: ${v}`);
      continue;
    }
    if (c.fixo || !Object.hasOwn(valores, c.id)) continue;
    const conv =
      c.tipo === "number"
        ? v.trim() !== "" && Number.isFinite(+v)
          ? +v
          : v
        : c.tipo === "boolean"
          ? v.trim() === "true"
          : c.tipo === "lista"
            ? v
                .split(c.sep === "\n" ? "\n" : ",")
                .map((s) => s.trim())
                .filter(Boolean)
            : v;
    if (c.sub) (e[c.chave] ||= {})[c.sub] = conv;
    else e[c.chave] = conv;
  }
  for (const [k, ls] of Object.entries(pares)) e[k] = ls.join("\n");
  return e;
}
/** As linhas que representam a entrada (para a diferença da sua edição). */
export function linhasDe(entrada: Qualquer) {
  return camposDe(entrada).flatMap((c) => (c.grupo === "corpo" ? String(c.valor).split("\n") : [`${c.rotulo}: ${c.valor}`]));
}
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------------ a edição (por execução, até a decisão)
const EDICOES = new Map<string, Record<string, string>>();
export const valoresEditados = (execucao: string) => EDICOES.get(String(execucao)) || {};
/** Guarda o que você mudou; devolve verdadeiro se a entrada ficou diferente (e sem campo editável vazio). */
export function guardarEdicao(item: Item, valores: Record<string, string>) {
  const campos = camposDe(item.entrada);
  const vazio = campos.some((c) => !c.fixo && (c.grupo === "corpo" || c.grupo === "envelope") && Object.hasOwn(valores, c.id) && !String(valores[c.id]).trim());
  const nova = entradaCom(item.entrada, campos, valores);
  if (vazio || igual(nova, item.entrada)) {
    EDICOES.delete(item.exec);
    return false;
  }
  EDICOES.set(item.exec, { ...valores });
  return true;
}
/** A `entradaEditada` que vai com a decisão, ou `undefined` se você não mudou nada. */
export function entradaEditada(item: Item) {
  const v = EDICOES.get(item.exec);
  if (!v) return undefined;
  const nova = entradaCom(item.entrada, camposDe(item.entrada), v);
  return igual(nova, item.entrada) ? undefined : nova;
}

// ------------------------------------------------------------------ o modelo de uma aprovação
export type Situacao = "pendente" | "aprovado" | "recusado" | "cancelada" | "acaminho" | "interrompida";
export interface Item {
  chave: string;
  exec: string;
  r: Qualquer | null;
  ap: Qualquer | null;
  acao: string;
  tipo: string;
  ferramenta: string | null;
  desc: Desc & { conector: string };
  sit: Situacao;
  titulo: string;
  fluxo: string;
  gatilho: string;
  criada: number;
  decidida: number | null;
  editado: boolean;
  nota: string | null;
  resposta: Qualquer;
  entrada: Qualquer;
  entradaEditada: Qualquer;
  direto?: boolean;
}
const GATILHO: Record<string, string> = { rotina: "rotina agendada", tarefa: "de uma tarefa", você: "você pediu", sugestão: "uma sugestão sua" };
export const gatilhoTxt = (g: string) => GATILHO[g] || g || "";
export const etapaAprov = (r: Qualquer) => (r?.etapas || []).find((e: Qualquer) => e.aprova);
/** O pedido feito por você passa direto pela etapa de aprovação (não é pendência nem decisão); publicar sempre para. */
export const passaDireto = (r: Qualquer) => (r.gatilho === "você" || r.gatilho === "sugestão") && !(r.revisar || r.fluxo === "/publicar-artefato");
const numDe = (ap: Qualquer) => Number(String(ap.id).replace(/^ap-/, "")) || 0;
const terminal = (r: Qualquer) => ["feito", "erro", "cancelado"].includes(r?.estado);

/** A etapa da parada desta aprovação. */
export function etapaDa(item: Item) {
  const r = item.r;
  if (!r) return null;
  const etapas: Qualquer[] = r.etapas || [];
  return etapas.find((e) => e.aprova && e.aprova === item.acao) || [...etapas].reverse().find((e) => e.estado === "aguardando") || etapaAprov(r) || null;
}
function situacao(ap: Qualquer, r: Qualquer): Situacao {
  if (ap.estado === "pendente") return r?.estado === "interrompida" ? "interrompida" : "pendente";
  return ({ aprovada: "aprovado", recusada: "recusado", cancelada: "cancelada" } as Record<string, Situacao>)[ap.estado] || "cancelada";
}
function daPonte(ap: Qualquer): Item {
  const r = exec(ap.execucao) || null;
  const desc = acaoDaFerramenta(ap.ferramenta, ap.tipo, ap.fluxo || r?.fluxo);
  return {
    chave: ap.id,
    exec: String(ap.execucao),
    r,
    ap,
    acao: ap.acao,
    tipo: ap.tipo,
    ferramenta: ap.ferramenta,
    desc: { ...desc, conector: ap.conector || desc.conector || "LifeOS" },
    sit: situacao(ap, r),
    titulo: ap.titulo || r?.titulo || "",
    fluxo: ap.fluxo || r?.fluxo || "",
    gatilho: ap.gatilho || r?.gatilho || "",
    criada: ap.criada,
    decidida: ap.decidida,
    editado: !!ap.editado,
    nota: ap.nota || null,
    resposta: ap.resposta,
    entrada: ap.entrada || {},
    entradaEditada: ap.entradaEditada || null,
  };
}
/** Uma execução que ainda vai parar (a caminho) ou que passou direto (um pedido seu), sem aprovação na ponte. */
function semAprovacao(r: Qualquer): Item | null {
  const e = etapaAprov(r);
  if (!e) return null;
  const desc = acaoDaFerramenta("", "acao", r.fluxo);
  const direto = passaDireto(r);
  if (!direto && terminal(r)) return null;
  return {
    chave: String(r.id),
    exec: String(r.id),
    r,
    ap: null,
    acao: e.aprova,
    tipo: desc.tipo === "publicar" ? "publicar" : "acao",
    ferramenta: null,
    desc: { ...desc, conector: desc.conector || "conector" },
    sit: direto ? "aprovado" : r.estado === "cancelado" ? "cancelada" : "acaminho",
    titulo: r.titulo,
    fluxo: r.fluxo,
    gatilho: r.gatilho,
    criada: r.inicio,
    decidida: null,
    editado: false,
    nota: null,
    resposta: null,
    entrada: { texto: r.rascunho || e.aprova },
    entradaEditada: null,
    direto,
  };
}

/** A fila: o que espera você (também a pergunta de uma rotina e a interrompida). */
export const pendentes = () =>
  listaDeAprovacoes()
    .filter((a) => a.estado === "pendente")
    .sort((a, b) => numDe(b) - numDe(a))
    .map(daPonte);
/** O histórico das suas decisões, da mais recente para a mais antiga. */
export const resolvidas = () =>
  listaDeAprovacoes()
    .filter((a) => a.estado === "aprovada" || a.estado === "recusada")
    .sort((a, b) => (b.decidida || 0) - (a.decidida || 0))
    .map(daPonte);
/** O que ainda vai parar para pedir o seu ok (rotina, tarefa, publicar), em andamento. */
export const aCaminho = () =>
  execucoes().filter((r) => {
    if (!(r.estado === "rodando" || r.estado === "fila")) return false;
    const e = etapaAprov(r);
    return e && !passaDireto(r) && !r.aprovacao && e.estado !== "feito" && e.estado !== "aguardando";
  });

/** A aprovação de um endereço (`#/aprovacoes/<id da execução | ap-n>`), ou `null`. */
export function itemDe(id: string): Item | null {
  const todas = listaDeAprovacoes();
  let ap = id.startsWith("ap-") ? todas.find((a) => a.id === id) : null;
  if (!ap) {
    const da = todas.filter((a) => String(a.execucao) === id).sort((a, b) => numDe(b) - numDe(a));
    ap = da.find((a) => a.estado === "pendente") || da[0];
  }
  if (ap) return daPonte(ap);
  const r = exec(id);
  return r ? semAprovacao(r) : null;
}
/** O endereço da revisão: o número da execução (o que as outras telas usam), ou o `ap-n` de uma antiga. */
export function rotaDe(item: Item) {
  if (!item.ap) return `aprovacoes/${item.exec}`;
  const mais = listaDeAprovacoes()
    .filter((a) => String(a.execucao) === item.exec)
    .sort((a, b) => numDe(b) - numDe(a));
  const principal = mais.find((a) => a.estado === "pendente") || mais[0];
  return `aprovacoes/${principal?.id === item.ap.id ? item.exec : item.ap.id}`;
}
/** Busca na ponte a aprovação (e a execução) que não está no cache. Resolve com o item, ou `null`. */
const BUSCAS = new Map<string, Promise<Item | null>>();
export function buscar(id: string): Promise<Item | null> {
  if (!/^[\w-]{1,40}$/.test(id)) return Promise.resolve(itemDe(id));
  if (!BUSCAS.has(id)) {
    BUSCAS.set(
      id,
      (async () => {
        try {
          const lista: Qualquer[] = id.startsWith("ap-") ? await ponte.get("/api/aprovacoes?limite=1000") : await ponte.get(`/api/aprovacoes?execucao=${encodeURIComponent(id)}`);
          const achadas = lista.filter((a) => a.id === id || String(a.execucao) === id);
          guardarAprovacoes(achadas);
          const e = achadas[0]?.execucao ?? (id.startsWith("ap-") ? null : id);
          if (e && !exec(e)) await garantirExec(String(e));
        } catch {
          /* a página mostra que não há aprovação */
        }
        return itemDe(id);
      })().finally(() => setTimeout(() => BUSCAS.delete(id), 3000)),
    );
  }
  return BUSCAS.get(id)!;
}

// ------------------------------------------------------------------ as decisões
/** Aprovar (com a sua edição, se houver). A pergunta de uma rotina é respondida com `resposta`. Resolve com "editou?". */
export async function aprovar(item: Item, { nota, resposta }: { nota?: string; resposta?: Qualquer } = {}) {
  const ed = item.tipo === "pergunta" ? undefined : entradaEditada(item);
  const corpo = { ...(ed ? { entradaEditada: ed } : {}), ...(nota ? { nota } : {}), ...(resposta !== undefined ? { resposta } : {}) };
  EDICOES.delete(item.exec);
  await decidir(item.exec, item.ap?.id ?? null, "aprovar", corpo);
  return !!ed;
}
/** Recusar, com a nota (vai para o Claude como o motivo). */
export async function recusar(item: Item, { nota }: { nota?: string } = {}) {
  EDICOES.delete(item.exec);
  await decidir(item.exec, item.ap?.id ?? null, "recusar", nota ? { nota } : {});
}
/** "Rodar de novo com esta decisão": a ponte reiniciou com a aprovação pendente (ou já decidida depois da queda). */
export async function rodarDeNovo(item: Item, { nota }: { nota?: string } = {}) {
  const ed = entradaEditada(item);
  const opcoes = item.sit === "interrompida" ? { decisao: "aprovar", ...(ed ? { entradaEditada: ed } : {}), ...(nota ? { nota } : {}) } : undefined;
  EDICOES.delete(item.exec);
  document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "aprovar" }));
  return reexecutar(item.exec, opcoes);
}

/** "Nos últimos 7 dias", das decisões de verdade. */
export function numerosDaSemana(agora = Date.now()) {
  const desde = agora - 7 * 864e5;
  const res = resolvidas().filter((x) => (x.decidida || 0) >= desde);
  const ap = res.filter((x) => x.sit === "aprovado");
  const tempos = res.filter((x) => x.decidida && x.criada).map((x) => x.decidida! - x.criada);
  const media = tempos.length ? tempos.reduce((s, t) => s + t, 0) / tempos.length : null;
  const min = media === null ? null : Math.round(media / 60e3);
  return {
    aprovadas: ap.length,
    editadas: ap.filter((x) => x.editado).length,
    recusadas: res.length - ap.length,
    tempo: min === null ? "—" : min < 1 ? "menos de 1 min" : min < 60 ? `${min} min` : min < 1440 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`,
  };
}
