import { FERRAMENTAS_DE_PUBLICAR } from "../contrato/aprovacao.ts";
import type { Etapa, EventoDaExecucao, Execucao } from "../contrato/execucao.ts";

/**
 * Aplicar um evento (do motor ou da ponte) ao objeto `Execucao`. É a única função que muda uma execução: o que o SSE
 * manda, o que fica em `eventos_execucao` e o objeto que a API devolve saem sempre daqui, então rever o passo a passo
 * desde o começo reconstrói o mesmo objeto.
 */

const TERMINAIS = new Set(["feito", "erro", "cancelado", "interrompida"]);
export const terminal = (estado: string) => TERMINAIS.has(estado);

/** Quando cada etapa abriu (para o `t` em segundos); fica fora do objeto que vai para a API. */
const abriuEm = new WeakMap<Etapa, number>();

function etapaDe(ex: Execucao, id: string, nome = id): Etapa {
  let e = ex.etapas.find((x) => x.id === id);
  if (!e) {
    const anterior = ex.etapas[ex.etapas.length - 1];
    e = { id, nome, deps: anterior ? [anterior.id] : [], estado: "fila", t: 0, dur: 0, linhas: [] };
    ex.etapas.push(e);
  }
  return e;
}

function abrir(e: Etapa, agora: number) {
  if (e.estado === "fila") abriuEm.set(e, agora);
  if (e.estado === "fila" || e.estado === "rodando") e.estado = "rodando";
}

function segundos(e: Etapa, agora: number): number {
  const desde = abriuEm.get(e);
  return desde === undefined ? e.t : Math.round((agora - desde) / 1000);
}

/** A etapa "Aguardar você" que está esperando agora (a da aprovação ou a da pergunta). */
export function etapaEsperando(ex: Execucao): Etapa | undefined {
  return [...ex.etapas].reverse().find((e) => e.estado === "aguardando");
}

let contadorDeEspera = 0;
function etapaDeEspera(ex: Execucao, agora: number, aprova?: string): Etapa {
  // a etapa `aprova` que o motor já abriu (o simulado abre a dele); senão, uma etapa própria "Aguardar você"
  const aberta = [...ex.etapas].reverse().find((e) => (e.estado === "rodando" || e.estado === "fila") && (aprova ? e.aprova !== undefined : e.nome === "Aguardar você"));
  const e = aberta ?? etapaDe(ex, `aguardar-${++contadorDeEspera}`, "Aguardar você");
  abrir(e, agora);
  e.estado = "aguardando";
  if (aprova) e.aprova = aprova;
  return e;
}

export function aplicar(ex: Execucao, ev: EventoDaExecucao, agora = Date.now()): void {
  switch (ev.tipo) {
    case "inicio": {
      if (ev.sessao) ex.sessao = ev.sessao;
      for (const p of ev.etapas ?? []) {
        if (ex.etapas.some((x) => x.id === p.id)) continue;
        ex.etapas.push({ id: p.id, nome: p.nome, deps: [...p.deps], estado: "fila", t: 0, dur: p.dur ?? 0, linhas: [], ...(p.aprova ? { aprova: p.aprova } : {}) });
      }
      break;
    }
    case "etapa_abriu": {
      // a ponte já abriu a "Aguardar você" desta espera (o `aprovacao`/`pergunta` dela chegou antes da etapa do motor):
      // adota a etapa com o id do motor, em vez de abrir uma segunda
      if (ev.etapa.nome === "Aguardar você" && !ex.etapas.some((x) => x.id === ev.etapa.id)) {
        const daPonte = [...ex.etapas].reverse().find((x) => x.estado === "aguardando" && x.id.startsWith("aguardar-"));
        if (daPonte) {
          for (const x of ex.etapas) x.deps = x.deps.map((d) => (d === daPonte.id ? ev.etapa.id : d));
          daPonte.id = ev.etapa.id;
          if (ev.etapa.deps) daPonte.deps = [...ev.etapa.deps];
          if (ev.etapa.aprova && !daPonte.aprova) daPonte.aprova = ev.etapa.aprova;
          break;
        }
      }
      const e = etapaDe(ex, ev.etapa.id, ev.etapa.nome);
      e.nome = ev.etapa.nome;
      if (ev.etapa.deps) e.deps = [...ev.etapa.deps];
      if (ev.etapa.conector) e.conector = ev.etapa.conector;
      if (ev.etapa.aprova) e.aprova = ev.etapa.aprova;
      abrir(e, agora);
      break;
    }
    case "etapa_linha": {
      const e = etapaDe(ex, ev.etapa);
      abrir(e, agora);
      e.linhas.push(ev.linha);
      e.t = Math.max(e.t, segundos(e, agora));
      break;
    }
    case "etapa_fechou": {
      const e = etapaDe(ex, ev.etapa);
      e.t = e.dur || Math.max(e.t, segundos(e, agora));
      e.estado = ev.estado;
      break;
    }
    case "texto":
      ex.texto = (ex.texto ?? "") + ev.delta;
      break;
    case "pergunta": {
      etapaDeEspera(ex, agora);
      ex.pergunta = { id: ev.id, perguntas: ev.perguntas };
      // esperando você: a vaga da fila fica livre (como na aprovação), e a resposta põe de volta em "rodando"
      if (ex.estado === "rodando") ex.estado = "aguardando";
      break;
    }
    case "resposta": {
      const e = etapaEsperando(ex);
      if (e) {
        e.estado = "feito";
        e.linhas.push("você respondeu");
        e.t = e.dur || segundos(e, agora);
      }
      ex.pergunta = null;
      if (ex.estado === "aguardando") ex.estado = "rodando";
      break;
    }
    case "aprovacao": {
      etapaDeEspera(ex, agora, ev.resumo);
      ex.estado = "aguardando";
      ex.aprovacao = ev.id;
      ex.rascunho = rascunhoDaAcao(ev.ferramenta, ev.entrada) ?? ex.rascunho ?? null;
      break;
    }
    case "decisao": {
      const e = etapaEsperando(ex);
      const aprovado = ev.decisao === "aprovado";
      if (e) {
        e.estado = aprovado ? "feito" : "erro";
        e.linhas.push(aprovado ? (ev.editado ? "aprovado por você, com a sua edição" : "aprovado por você") : "recusado por você: nada foi enviado");
        if (ev.nota) e.linhas.push(`sua nota: ${ev.nota}`);
        e.t = e.dur || segundos(e, agora);
      }
      ex.decisao = { tipo: aprovado ? "aprovado" : "recusado", quando: agora, ...(ev.editado ? { editado: true } : {}), ...(ev.nota ? { nota: ev.nota } : {}) };
      if (ev.editado && typeof ev.rascunho === "string") {
        ex.rascunhoOriginal ??= ex.rascunho ?? null;
        ex.rascunho = ev.rascunho;
      }
      ex.aprovacao = null;
      ex.pergunta = null;
      if (aprovado && ex.estado === "aguardando") ex.estado = "rodando";
      break;
    }
    case "arquivo":
      if (!ex.arquivos.includes(ev.caminho)) ex.arquivos.push(ev.caminho);
      break;
    case "entrega":
      ex.entrega = ev.entrega;
      break;
    case "uso":
      ex.custo = ev.custo;
      ex.tokens = ev.tokens;
      break;
    case "fim":
      if (typeof ev.custo === "number") ex.custo = ev.custo;
      if (ev.sessao) ex.sessao = ev.sessao;
      if (ev.texto && !ex.texto) ex.texto = ev.texto;
      break;
    case "erro":
      ex.erro = ev.mensagem;
      break;
    case "estado": {
      const antes = ex.estado;
      ex.estado = ev.estado;
      if (ev.estado === "fila" && ev.espera) ex.espera = ev.espera;
      else delete ex.espera;
      if (ev.erro) ex.erro = ev.erro;
      if (ev.estado === "rodando" && antes === "fila") ex.inicio = agora;
      if (terminal(ev.estado)) {
        ex.fim = agora;
        for (const e of ex.etapas) {
          if (e.estado === "rodando") e.estado = ev.estado === "feito" ? "feito" : "erro";
          // a etapa parada continua "aguardando" numa interrompida: a aprovação segue visível, com o rascunho
          if (e.estado === "aguardando" && ev.estado !== "interrompida") e.estado = "erro";
        }
        if (ev.estado !== "interrompida") {
          ex.aprovacao = null;
          ex.pergunta = null;
        }
      }
      break;
    }
  }
}

// ------------------------------------------------------------------ texto

/**
 * O rascunho de uma aprovação: em publicar, **o HTML exato que vai sair** (a prévia é o retrato revisado, e é o hash
 * dele que a licença confere); nas outras, `rascunhoDe`.
 */
export function rascunhoDaAcao(ferramenta: string, entrada: unknown): string | null {
  if (FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) {
    const html = (entrada as { html?: unknown } | null)?.html;
    return typeof html === "string" ? html : null;
  }
  // mudar os dados de um app (onda 5.1): o comando e as linhas afetadas
  const previa = (entrada as { previa?: unknown } | null)?.previa;
  const sql = (entrada as { sql?: unknown } | null)?.sql;
  if (ferramenta === "mcp__lifeos__app_alterar" && typeof previa === "string") return typeof sql === "string" ? `${sql}\n\n${previa}` : previa;
  return rascunhoDe(entrada);
}

/** O texto que a tela de Aprovações mostra a partir da `entrada` da ferramenta (o corpo do e-mail, os pares do evento). */
export function rascunhoDe(entrada: unknown): string | null {
  if (!entrada || typeof entrada !== "object") return typeof entrada === "string" ? entrada : null;
  const o = entrada as Record<string, unknown>;
  for (const k of ["texto", "rascunho", "corpo", "body", "mensagem", "message", "text"]) {
    if (typeof o[k] === "string" && o[k]) return o[k] as string;
  }
  const pares = Object.entries(o).filter(([k, v]) => k !== "acao" && (typeof v === "string" || typeof v === "number"));
  return pares.length ? pares.map(([k, v]) => `${k}: ${v}`).join("\n") : null;
}

/** "mcp__claude_ai_Google_Calendar__create_event" → "Google Calendar". */
export function conectorDe(ferramenta: string): string | null {
  const m = /^mcp__(.+?)__/.exec(ferramenta);
  if (!m?.[1]) return null;
  const srv = m[1].replace(/^claude_ai_/, "");
  return srv === "lifeos" ? "LifeOS" : srv.replace(/_/g, " ");
}

/** A frase da ação ("Enviar e-mail: …") que vai para a aprovação, a etapa e o aviso. */
export function resumoDaAcao(ferramenta: string, entrada: Record<string, unknown>): string {
  for (const k of ["acao", "resumo", "titulo"]) if (typeof entrada[k] === "string" && entrada[k]) return entrada[k] as string;
  const nome = ferramenta.replace(/^mcp__.+?__/, "").replace(/_/g, " ");
  const con = conectorDe(ferramenta);
  return con ? `${con}: ${nome}` : nome;
}

export function escapar(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60)
      .replace(/-$/, "") || "entrega"
  );
}

/** AAAA-MM-DD no fuso do usuário. */
export function dataNoFuso(quando: number, fuso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(quando));
}

/** O título como `loja.criar`: cortado em 60 caracteres. */
export function tituloDoPedido(pedido: string): string {
  const t = pedido.trim().replace(/\s+/g, " ");
  return t.length > 60 ? t.slice(0, 58) + "…" : t;
}

export const NOME_DO_MODELO: Record<string, string> = { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus", fable: "Fable" };
