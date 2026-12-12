// O estado do chat flutuante da casca nova (a lógica do chat de front/assets/app.js, sem o protótipo).
//
// - Cada envio é uma execução (`POST /api/execucoes`) na sessão da conversa (`sessao`, que volta da execução; "Nova
//   conversa" descarta). A mensagem seguinte, enquanto a anterior ainda roda, vai com `depoisDe`: a ponte espera a
//   anterior terminar e retoma a sessão em que ela acabou (a fila por sessão).
// - O texto chega aos poucos pelo SSE da execução; as etapas aparecem resumidas; uma pergunta do Claude
//   (`AskUserQuestion`) vira botões (ou a resposta escrita na barra); "Parar" cancela; o "Pronto" leva à entrega.
// - O modelo padrão é o "Modelo padrão do chat" de Configurações (`config.modelos.padrao`), senão o Opus.
// - A conversa fica guardada neste navegador (chave própria da casca nova, para não misturar com a de hoje).
import { loja } from "../loja.ts";
import { ponte } from "../ponte.ts";

export const MODELOS: Array<[string, string]> = [
  ["Sonnet", "sonnet"],
  ["Opus", "opus"],
  ["Haiku", "haiku"],
  ["Fable", "fable"],
];
const TERMINAIS = new Set(["feito", "erro", "cancelado", "interrompida"]);
export const terminal = (estado: string) => TERMINAIS.has(estado);
const CHAVE = "lifeos-casca-chat";
const CHAVE_MIN = "lifeos-casca-chat-min";

export interface Etapa {
  id: string;
  nome: string;
  estado: string;
}
export interface Pergunta {
  question: string;
  header: string;
  multiSelect: boolean;
  options: Array<{ label: string; description: string }>;
}
export interface Run {
  estado: string;
  espera: string | null;
  texto: string;
  fimTexto: string;
  etapas: Etapa[];
  pergunta: { id: string; perguntas: unknown } | null;
  escolhas: Record<number, string[]>;
  respondendo: boolean;
  respostas: string[];
  aprovacao: string | null;
  entrega: unknown;
  erro: string | null;
}
export interface Anexo {
  tipo: "arquivo" | "imagem" | "audio" | "nota";
  nome: string;
  info: string;
  url?: string | null;
  arquivo?: File;
}
export type Mensagem =
  | { quem: "v"; txt: string; ctx: string; anexos: Array<Pick<Anexo, "tipo" | "nome" | "info" | "url">> }
  | { quem: "c"; tipo: "exec"; exec: string | null; run: Run; geracao: number; comAnexos: boolean }
  | { quem: "c"; tipo: "pronto"; id: string; titulo: string; resumo: string }
  | { quem: "c"; tipo: "espelho"; html: string; ativo: boolean };
type MsgExec = Extract<Mensagem, { tipo: "exec" }>;

const novoRun = (): Run => ({ estado: "enviando", espera: null, texto: "", fimTexto: "", etapas: [], pergunta: null, escolhas: {}, respondendo: false, respostas: [], aprovacao: null, entrega: null, erro: null });

/** As perguntas do `AskUserQuestion`: `{ questions: [{ question, header, options: [{ label, description }], multiSelect }] }`. */
export function perguntasDe(p: any): Pergunta[] {
  const lista: any[] = Array.isArray(p?.questions) ? p.questions : Array.isArray(p) ? p : p?.question ? [p] : [];
  return lista.map((q) => ({
    question: String(q.question ?? q.pergunta ?? ""),
    header: q.header ? String(q.header) : "",
    multiSelect: !!q.multiSelect,
    options: (Array.isArray(q.options) ? q.options : []).map((o: any) => (typeof o === "string" ? { label: o, description: "" } : { label: String(o.label ?? ""), description: String(o.description ?? "") })),
  }));
}
function respostaEmTexto(resp: any): string {
  const a = resp?.answers ?? resp;
  if (typeof a === "string") return a;
  if (a && typeof a === "object") return Object.values(a).map((v) => (Array.isArray(v) ? v.join(", ") : String(v))).join(" · ");
  return "";
}

const ouvintes = new Set<() => void>();
let versao = 0;
let agendado = false;
function mudou() {
  if (agendado) return;
  agendado = true;
  requestAnimationFrame(() => {
    agendado = false;
    versao++;
    ouvintes.forEach((f) => f());
    guardar();
  });
}

const fontes = new Map<string, () => void>();
const doChat = new Set<string>(); // execuções criadas pelo chat que ainda não avisaram "Pronto"
let guardarT: ReturnType<typeof setTimeout> | 0 = 0;

export const chat = {
  conversa: [] as Mensagem[],
  sessao: null as string | null,
  geracao: 0,
  aberto: false,
  comTela: true,
  min: (() => {
    try {
      return localStorage.getItem(CHAVE_MIN) === "1";
    } catch {
      return false;
    }
  })(),
  modeloEscolhido: null as number | null,
  anexos: [] as Anexo[],
  /** O caminho aberto (para o `contexto` do pedido). A casca acerta a cada rota. */
  caminho: "",

  assinar(f: () => void) {
    ouvintes.add(f);
    return () => ouvintes.delete(f);
  },
  get versao() {
    return versao;
  },
  mudou,

  modelo(): number {
    if (chat.modeloEscolhido !== null) return chat.modeloEscolhido;
    const k = MODELOS.findIndex((m) => m[1] === (loja.estado?.config?.modelos?.padrao || "opus"));
    return k >= 0 ? k : 1;
  },
  nomeDoModelo: () => MODELOS[chat.modelo()]?.[0] ?? "Opus",
  trocarModelo() {
    chat.modeloEscolhido = (chat.modelo() + 1) % MODELOS.length;
    mudou();
  },

  minimizar(sim: boolean) {
    chat.min = sim;
    try {
      localStorage.setItem(CHAVE_MIN, sim ? "1" : "0");
    } catch {
      /* fica só nesta visita */
    }
    mudou();
  },

  rodando(): MsgExec | undefined {
    return [...chat.conversa].reverse().find((m): m is MsgExec => m.quem === "c" && m.tipo === "exec" && !!m.exec && !terminal(m.run.estado));
  },

  perguntaPendente(): MsgExec | undefined {
    return [...chat.conversa].reverse().find((m): m is MsgExec => m.quem === "c" && m.tipo === "exec" && !!m.run.pergunta && !m.run.respondendo);
  },

  /** Envia o que está na barra (com os anexos). Devolve falso quando não havia nada para enviar. */
  async enviar(texto: string, { contexto = "" }: { contexto?: string } = {}): Promise<boolean> {
    const anexos = chat.anexos.splice(0);
    const txt0 = String(texto || "").trim();
    const pend = !anexos.length && txt0 ? chat.perguntaPendente() : undefined;
    if (pend) {
      // o Claude perguntou: o que você escreve é a resposta
      const qs = perguntasDe(pend.run.pergunta?.perguntas);
      void chat.enviarResposta(pend, Object.fromEntries((qs.length ? qs : [{ question: "resposta" }]).map((x) => [x.question, txt0])));
      return true;
    }
    const txt = txt0 || (anexos.length ? "O que você tira disto?" : "");
    if (!txt) return false;
    const ctx = chat.comTela ? contexto : "";
    const notas = anexos.filter((a) => a.tipo === "nota" && a.info).map((a) => a.info);
    const arquivos = anexos.filter((a) => a.arquivo).map((a) => a.arquivo as File);
    chat.conversa.push({ quem: "v", txt: txt0, ctx, anexos: anexos.map(({ tipo, nome, info, url }) => ({ tipo, nome, info, url })) });
    const m: MsgExec = { quem: "c", tipo: "exec", exec: null, run: novoRun(), geracao: chat.geracao, comAnexos: arquivos.length > 0 };
    chat.conversa.push(m);
    chat.aberto = true;
    mudou();
    await loja.hidratada();
    let caminhos: string[] = [];
    if (arquivos.length) {
      try {
        const fd = new FormData();
        for (const f of arquivos) fd.append("arquivos", f, f.name || "anexo");
        caminhos = (await ponte.api<{ caminhos?: string[] }>("POST", "/api/anexos", fd))?.caminhos || [];
      } catch (e: any) {
        m.run.estado = "erro";
        m.run.erro = `os anexos não subiram (${e?.message})`;
        mudou();
        return true;
      }
    }
    // a mensagem anterior desta conversa ainda roda: a ponte espera ela terminar e retoma a sessão em que ela acabou
    const anterior = chat.conversa
      .slice(0, -1)
      .reverse()
      .find((x): x is MsgExec => x.quem === "c" && x.tipo === "exec" && !!x.exec && x.geracao === m.geracao && !terminal(x.run.estado));
    const corpo = {
      modelo: MODELOS[chat.modelo()]?.[1] ?? "opus",
      origem: "voce",
      contexto: [...(chat.comTela ? caminhosAbertos(chat.caminho) : []), ...notas],
      anexos: caminhos,
      chat: true,
      ...(ctx ? { tela: ctx } : {}),
      ...(chat.sessao ? { sessao: chat.sessao } : {}),
      ...(anterior?.exec ? { depoisDe: anterior.exec } : {}),
    };
    const x = await loja.criar(txt, corpo);
    if (!x) {
      m.run.estado = "erro";
      m.run.erro = "o pedido não chegou ao Claude.";
      mudou();
      return true;
    }
    m.exec = x.id;
    doChat.add(x.id);
    acompanhar(m);
    mudou();
    return true;
  },

  async enviarResposta(m: MsgExec, answers: Record<string, unknown>) {
    const r = m.run;
    if (!r.pergunta || r.respondendo || !m.exec) return;
    r.respondendo = true;
    mudou();
    try {
      await ponte.post(`/api/execucoes/${encodeURIComponent(m.exec)}/responder`, { pergunta: r.pergunta.id, respostas: { answers } });
    } catch (e: any) {
      r.respondendo = false;
      mudou();
      chat.aoErro?.(`A resposta não chegou ao Claude: ${e?.message}`);
    }
  },

  /** Um clique numa opção: numa pergunta simples, já responde; com escolha múltipla, marca e espera o "Responder". */
  escolher(m: MsgExec, i: number, j: number) {
    const r = m.run;
    const qs = perguntasDe(r.pergunta?.perguntas);
    const q = qs[i];
    const o = q?.options[j];
    if (!q || !o) return;
    const atual = r.escolhas[i] || [];
    r.escolhas[i] = q.multiSelect ? (atual.includes(o.label) ? atual.filter((x) => x !== o.label) : [...atual, o.label]) : [o.label];
    if (qs.some((x) => x.multiSelect) || qs.some((_, k) => !(r.escolhas[k] || []).length)) {
      mudou();
      return;
    }
    void chat.enviarResposta(m, Object.fromEntries(qs.map((x, k) => [x.question, r.escolhas[k]?.[0]])));
  },
  confirmarEscolhas(m: MsgExec) {
    const r = m.run;
    const qs = perguntasDe(r.pergunta?.perguntas);
    if (qs.some((_, k) => !(r.escolhas[k] || []).length)) {
      chat.aoErro?.("Escolha uma opção em cada pergunta.");
      return;
    }
    void chat.enviarResposta(m, Object.fromEntries(qs.map((x, k) => [x.question, x.multiSelect ? r.escolhas[k] : r.escolhas[k]?.[0]])));
  },

  cancelar(id: string) {
    void loja.cancelar(id);
  },

  /** As execuções em andamento continuam (o "Pronto" delas chega na conversa nova); a sessão do Claude é descartada. */
  novaConversa() {
    for (const id of [...fontes.keys()]) pararDeAcompanhar(id);
    chat.conversa = [];
    chat.sessao = null;
    chat.geracao++;
    chat.aberto = false;
    mudou();
    guardar({ agora: true });
  },

  /** Uma sugestão discutida numa página antiga: a conversa dela (já desenhada pela casca de hoje) entra aqui. */
  espelhar(html: string) {
    for (const m of chat.conversa) if (m.quem === "c" && m.tipo === "espelho") m.ativo = false;
    chat.conversa.push({ quem: "c", tipo: "espelho", html, ativo: true });
    chat.aberto = true;
    if (chat.min) chat.minimizar(false);
    mudou();
  },
  atualizarEspelho(html: string) {
    const m = [...chat.conversa].reverse().find((x): x is Extract<Mensagem, { tipo: "espelho" }> => x.quem === "c" && x.tipo === "espelho" && x.ativo);
    if (m && m.html !== html) {
      m.html = html;
      mudou();
    }
  },

  aoErro: null as null | ((msg: string) => void),
  /** Avisa que um pedido do chat ficou pronto com o chat minimizado (a bolinha ganha um ponto). */
  pontoNaBolinha: false,

  restaurar() {
    let g: any = null;
    try {
      g = JSON.parse(localStorage.getItem(CHAVE) || "null");
    } catch {
      /* nada guardado */
    }
    if (!g || !Array.isArray(g.conversa) || chat.conversa.length) return;
    chat.sessao = typeof g.sessao === "string" ? g.sessao : null;
    chat.conversa = g.conversa
      .filter((m: any) => m && (m.quem === "v" || (m.quem === "c" && (m.tipo === "exec" || m.tipo === "pronto"))))
      .map((m: any): Mensagem => {
        if (m.quem === "v") return { quem: "v", txt: String(m.txt || ""), ctx: String(m.ctx || ""), anexos: Array.isArray(m.anexos) ? m.anexos.map((a: any) => ({ tipo: a.tipo, nome: String(a.nome || ""), info: String(a.info || "") })) : [] };
        if (m.tipo === "pronto") return { quem: "c", tipo: "pronto", id: String(m.id || ""), titulo: String(m.titulo || ""), resumo: String(m.resumo || "") };
        return { quem: "c", tipo: "exec", exec: m.exec ? String(m.exec) : null, run: { ...novoRun(), ...m.run, escolhas: {}, respondendo: false }, geracao: chat.geracao, comAnexos: false };
      });
    for (const m of chat.conversa) if (m.quem === "c" && m.tipo === "exec" && m.exec && !terminal(m.run.estado)) {
      doChat.add(m.exec);
      acompanhar(m);
    }
    mudou();
  },

  /** A ponte voltou: as execuções que ainda rodam voltam a ser acompanhadas. */
  religar() {
    for (const m of chat.conversa) if (m.quem === "c" && m.tipo === "exec" && m.exec && !terminal(m.run.estado) && !fontes.has(m.exec)) acompanhar(m);
  },
};

function guardar({ agora = false } = {}) {
  if (guardarT && !agora) return;
  if (guardarT) clearTimeout(guardarT);
  const gravar = () => {
    guardarT = 0;
    const conversa = chat.conversa
      .slice(-60)
      .filter((m) => !(m.quem === "c" && m.tipo === "espelho"))
      .map((m) => (m.quem === "c" && m.tipo === "exec" ? { ...m, run: { ...m.run, respondendo: false } } : m.quem === "v" ? { ...m, anexos: m.anexos.map(({ tipo, nome, info }) => ({ tipo, nome, info })) } : m));
    try {
      localStorage.setItem(CHAVE, JSON.stringify({ sessao: chat.sessao, conversa }));
    } catch {
      /* fica só nesta visita */
    }
  };
  if (agora) gravar();
  else guardarT = setTimeout(gravar, 300);
}
addEventListener("pagehide", () => guardar({ agora: true }));

/** Assina o SSE da execução; ele manda o passo a passo desde o começo, então o estado da mensagem é refeito do zero. */
function acompanhar(m: MsgExec) {
  if (!m.exec || fontes.has(m.exec)) return;
  m.run = { ...novoRun(), estado: "fila" };
  fontes.set(m.exec, ponte.execucao(m.exec, (ev) => aplicar(m, ev)));
}
function pararDeAcompanhar(id: string) {
  fontes.get(id)?.();
  fontes.delete(id);
}
function etapa(r: Run, id: string, nome?: string): Etapa {
  let e = r.etapas.find((x) => x.id === id);
  if (!e) {
    e = { id, nome: nome || id, estado: "fila" };
    r.etapas.push(e);
  }
  if (nome) e.nome = nome;
  return e;
}
function aplicar(m: MsgExec, ev: any) {
  const r = m.run;
  switch (ev?.tipo) {
    case "inicio":
      if (ev.sessao && m.geracao === chat.geracao) chat.sessao = ev.sessao;
      for (const e of ev.etapas || []) etapa(r, e.id, e.nome);
      break;
    case "etapa_abriu":
      etapa(r, ev.etapa.id, ev.etapa.nome).estado = "rodando";
      break;
    case "etapa_fechou":
      etapa(r, ev.etapa).estado = ev.estado;
      break;
    case "texto":
      r.texto += ev.delta || "";
      break;
    case "pergunta": {
      r.pergunta = { id: ev.id, perguntas: ev.perguntas };
      r.escolhas = {};
      r.respondendo = false;
      const e = [...r.etapas].reverse().find((x) => x.estado === "rodando");
      if (e) e.estado = "aguardando";
      if (chat.min) chat.pontoNaBolinha = true;
      chat.aberto = true;
      break;
    }
    case "resposta": {
      r.pergunta = null;
      r.respondendo = false;
      const t = respostaEmTexto(ev.respostas);
      if (t) r.respostas.push(t);
      break;
    }
    case "aprovacao":
      r.aprovacao = ev.resumo || "uma ação fora do LifeOS";
      break;
    case "decisao":
      r.aprovacao = null;
      break;
    case "entrega":
      r.entrega = ev.entrega;
      break;
    case "erro":
      r.erro = ev.mensagem;
      break;
    case "fim":
      if (ev.sessao && m.geracao === chat.geracao) chat.sessao = ev.sessao;
      if (ev.texto) r.fimTexto = ev.texto;
      break;
    case "estado":
      r.estado = ev.estado;
      r.espera = ev.estado === "fila" ? ev.espera || null : null;
      if (ev.erro) r.erro = ev.erro;
      if (terminal(ev.estado)) {
        r.pergunta = null;
        for (const e of r.etapas) if (e.estado === "rodando" || e.estado === "aguardando") e.estado = ev.estado === "feito" ? "feito" : "erro";
        const id = m.exec;
        if (id) setTimeout(() => pararDeAcompanhar(id), 400);
      }
      break;
  }
  mudou();
}

// o pedido feito pelo chat ficou pronto: o próprio chat avisa, com o link da entrega
loja.em("entrega", (e) => {
  const d = e.detail as { id: string; entrega: { titulo: string; resumo?: string } };
  if (!d?.entrega || !doChat.has(d.id)) return;
  doChat.delete(d.id);
  chat.conversa.push({ quem: "c", tipo: "pronto", id: d.id, titulo: d.entrega.titulo, resumo: d.entrega.resumo || "" });
  chat.aberto = true;
  if (chat.min) chat.pontoNaBolinha = true;
  mudou();
});

/**
 * Os caminhos (no cofre) do que está aberto nesta tela, para o campo `contexto` do pedido: o que dá para tirar da rota
 * (a nota da Memória, o dia do Diário, a entrega, a skill, a rotina).
 */
export function caminhosAbertos(rota: string): string[] {
  const c = new Set<string>();
  const p = rota.split("/").map((x) => {
    try {
      return decodeURIComponent(x);
    } catch {
      return x;
    }
  });
  const ultimo = p[p.length - 1] ?? "";
  if (p[0] === "memoria" && p.length > 1 && p[1] !== "artefatos" && /\.(md|ya?ml|json|jsonl|csv|txt)$/i.test(ultimo)) c.add(p.slice(1).join("/"));
  if (p[0] === "diario") c.add(`diario/${/^\d{4}-\d{2}-\d{2}$/.test(p[1] || "") ? p[1] : loja.hoje()}.md`);
  if (p[0] === "entregas" && p[1]) {
    const en = loja.entrega(p[1]);
    if (en?.caminho) c.add(en.caminho);
  }
  if (p[0] === "skills" && p[1]) c.add(`.claude/skills/${p[1]}/SKILL.md`);
  if (p[0] === "rotinas" && p[1]) {
    const r = (Array.isArray(loja.estado?.rotinas) ? loja.estado.rotinas : []).find((x: any) => x?.id === p[1]);
    if (typeof r?.arquivo === "string") c.add(r.arquivo);
  }
  return [...c].filter(Boolean).slice(0, 20);
}
