/**
 * Como cada ferramenta do Claude aparece na tela de uma execução: o nome da etapa, o conector e o texto curto de uma
 * aprovação. Funções puras.
 */

export const LEITURA = new Set(["Read", "Grep", "Glob", "LS"]);
export const ESCRITA = new Set(["Write", "Edit", "NotebookEdit"]);
/** As ferramentas que abrem um subagente (o nome mudou de `Task` para `Agent`; aceitamos as duas). */
export const AGENTE = new Set(["Agent", "Task"]);
/** Ferramentas de bastidor que não viram etapa (carregar esquemas de ferramentas adiadas, esperar conectores). */
export const BASTIDOR = new Set(["ToolSearch", "WaitForMcpServers"]);

export type TipoDeEtapa = "ler" | "escrever" | "conector" | "pergunta" | "agente" | "outra";

export interface Classificacao {
  tipo: TipoDeEtapa;
  nome: string;
  /** Etapas seguidas com a mesma chave viram uma só (ler, escrever). `null` = nunca agrupa. */
  chave: string | null;
  conector?: string;
}

const NOMES_DO_LIFEOS: Record<string, string> = {
  entregar: "Entregar o resultado",
  notificar: "Avisar você",
  propor: "Propor nas notas",
  tarefas_criar: "Criar tarefas",
  tarefas_atualizar: "Atualizar tarefas",
  app_registrar: "Registrar o app",
  app_novo: "Criar a pasta do app novo",
  app_ver: "Ver a tela do app",
  app_subir: "Subir o app",
  app_instalar: "Subir o app",
  app_logs: "Ler os logs do app",
  app_esquema: "Ver as tabelas do app",
  app_consultar: "Consultar os dados do app",
  app_alterar: "Mudar os dados do app",
  acao_resultado: "Confirmar as ações",
  publicar_artefato: "Publicar o artefato",
  despublicar_artefato: "Despublicar o artefato",
};

const NOMES_DE_FERRAMENTA: Record<string, string> = {
  Bash: "Rodar comando",
  WebFetch: "Ler da web",
  WebSearch: "Buscar na web",
  Skill: "Usar skill",
  TodoWrite: "Planejar os passos",
};

/** `mcp__claude_ai_Google_Calendar__list_events` → `{ servidor: "claude_ai_Google_Calendar", ferramenta: "list_events" }`. */
export function partesMcp(nome: string): { servidor: string; ferramenta: string } | null {
  if (!nome.startsWith("mcp__")) return null;
  const resto = nome.slice(5);
  const i = resto.indexOf("__");
  if (i < 0) return { servidor: resto, ferramenta: "" };
  return { servidor: resto.slice(0, i), ferramenta: resto.slice(i + 2) };
}

/** O nome que a pessoa reconhece: `claude_ai_Google_Calendar` → "Google Calendar"; `lifeos` → "LifeOS". */
export function nomeDoConector(servidor: string): string {
  if (servidor === "lifeos") return "LifeOS";
  let s = servidor;
  if (s.startsWith("claude_ai_")) s = s.slice("claude_ai_".length);
  else if (s.startsWith("plugin_")) s = s.slice("plugin_".length);
  return s.replace(/_/g, " ").trim() || servidor;
}

export function classificar(nome: string, entrada: unknown): Classificacao {
  if (LEITURA.has(nome)) return { tipo: "ler", nome: "Ler contexto", chave: "ler" };
  if (ESCRITA.has(nome)) return { tipo: "escrever", nome: "Escrever arquivos", chave: "escrever" };
  if (nome === "AskUserQuestion") return { tipo: "pergunta", nome: "Aguardar você", chave: null };
  if (AGENTE.has(nome)) {
    const e = (entrada ?? {}) as Record<string, unknown>;
    const desc = typeof e.description === "string" ? e.description : typeof e.subagent_type === "string" ? e.subagent_type : "";
    return { tipo: "agente", nome: desc ? `Subagente: ${curto(desc, 60)}` : "Subagente", chave: null };
  }
  const mcp = partesMcp(nome);
  if (mcp) {
    const conector = nomeDoConector(mcp.servidor);
    if (mcp.servidor === "lifeos") {
      const nomeLifeos = NOMES_DO_LIFEOS[mcp.ferramenta] ?? conector;
      // confirmações seguidas do lote viram uma etapa só
      return { tipo: "conector", nome: nomeLifeos, chave: mcp.ferramenta === "acao_resultado" ? "lifeos:acao_resultado" : null, conector };
    }
    return { tipo: "conector", nome: conector, chave: null, conector };
  }
  return { tipo: "outra", nome: NOMES_DE_FERRAMENTA[nome] ?? nome, chave: null };
}

export function curto(s: string, max = 120): string {
  const uma = s.replace(/\s+/g, " ").trim();
  return uma.length > max ? uma.slice(0, max - 1) + "…" : uma;
}

/** Uma linha de registro para uma chamada: "Read agenda/semana-48.md", "Bash git status". */
export function linhaDaChamada(nome: string, entrada: unknown, raiz?: string): string {
  const e = (entrada ?? {}) as Record<string, unknown>;
  const campo = ["file_path", "notebook_path", "path", "pattern", "command", "query", "url", "description", "skill"].find(
    (k) => typeof e[k] === "string" && (e[k] as string).length > 0,
  );
  let det = campo ? String(e[campo]) : "";
  if (raiz && det.startsWith(raiz + "/")) det = det.slice(raiz.length + 1);
  const mcp = partesMcp(nome);
  const rotulo = mcp ? `${nomeDoConector(mcp.servidor)} · ${mcp.ferramenta.replace(/_/g, " ")}` : nome;
  return det ? `${rotulo} ${curto(det)}` : rotulo;
}

/** O texto da aprovação ("Gmail · send message: Proposta de orçamento"), para a etapa "Aguardar você" e Aprovações. */
export function resumoDaAcao(ferramenta: string, entrada: Record<string, unknown>): string {
  const mcp = partesMcp(ferramenta);
  let rotulo: string;
  if (mcp?.servidor === "lifeos") rotulo = NOMES_DO_LIFEOS[mcp.ferramenta] ?? mcp.ferramenta;
  else if (mcp) rotulo = `${nomeDoConector(mcp.servidor)} · ${mcp.ferramenta.replace(/_/g, " ")}`;
  else rotulo = NOMES_DE_FERRAMENTA[ferramenta] ?? ferramenta;
  // por último, o alvo de um apagar (o id do evento, da conversa): a pessoa vê em Aprovações o que vai sair
  const campo = ["assunto", "subject", "titulo", "title", "summary", "slug", "para", "to", "command", "file_path", "alvo", "eventId", "event_id", "threadId", "thread_id", "messageId", "message_id", "id"].find(
    (k) => typeof entrada[k] === "string" && (entrada[k] as string).length > 0,
  );
  return campo ? `${rotulo}: ${curto(String(entrada[campo]), 100)}` : rotulo;
}
