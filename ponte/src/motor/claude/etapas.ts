import type { SDKMessage, SDKRateLimitEvent, SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import type { EventoDoMotor, ResultadoDoMotor } from "../../contrato/execucao.ts";
import { BASTIDOR, classificar, curto, linhaDaChamada, partesMcp, type Classificacao } from "./nomes.ts";

/**
 * Do stream do Agent SDK para os `EventoDoMotor` (prompt §6.6). Sem E/S: recebe mensagens, devolve eventos, e é o que
 * os testes alimentam com streams gravados.
 *
 * - `system/init` → `inicio` (sessão, skills) e guarda os conectores descobertos (`tools` que começam com
 *   `mcp__claude_ai_`).
 * - `tool_use` de `assistant` abre uma etapa; o `tool_result` de `user` a fecha. Agrupa: leituras seguidas viram
 *   "Ler contexto", escritas seguidas "Escrever arquivos"; `mcp__x__y` é uma etapa com o nome do conector;
 *   `AskUserQuestion` e as aprovações são "Aguardar você"; subagentes abertos ao mesmo tempo são ramos paralelos
 *   (mesmas `deps`), e a etapa seguinte depende de todos eles.
 * - As chamadas de dentro de um subagente (`parent_tool_use_id`) viram linhas do ramo, para o grafo continuar legível.
 * - `stream_event` (`text_delta`) → `texto`.
 * - `rate_limit_event` → guardado inteiro, vai em `uso.limite` (o último de cada `rateLimitType`).
 * - `result` (achado pelo `type`, não por ser o último) → `uso` + `fim`. Numa sessão retomada o `result` traz o custo
 *   **acumulado** da sessão: o `custo` emitido é a diferença para o acumulado anterior.
 */

export interface Acumulado {
  custo: number;
  tokens: number;
}

export interface ServidorMcp {
  name: string;
  status: string;
  source?: string;
}

interface EtapaViva {
  id: string;
  nome: string;
  tipo: Classificacao["tipo"];
  chave: string | null;
  pendentes: Set<string>;
  membros: number;
  erros: number;
  aberta: boolean;
}

export class TradutorDoStream {
  sessao: string | null = null;
  versaoDoClaude: string | null = null;
  raiz: string | undefined;
  skills: string[] = [];
  /** Todas as `tools` do init. */
  ferramentas: string[] = [];
  /** Nomes completos das ferramentas de conectores do claude.ai que o init trouxe. */
  conectores: string[] = [];
  servidores: ServidorMcp[] = [];
  /** O acumulado da sessão depois do `result` (para a próxima execução que retomar). */
  acumulado: Acumulado | null = null;
  terminou = false;

  private etapas = new Map<string, EtapaViva>();
  private ordem: EtapaViva[] = [];
  /** `tool_use_id` → etapa (as de bastidor ficam de fora). */
  private porChamada = new Map<string, string>();
  /** `tool_use_id` da aprovação → etapa "Aguardar você". */
  private aguardando = new Map<string, string>();
  private atual: EtapaViva | null = null;
  private fronteira: string[] = [];
  private baseParalela: string[] | null = null;
  private ramos: string[] = [];
  private seq = 0;
  private limites = new Map<string, SDKRateLimitEvent>();
  private iniciou = false;

  constructor(private readonly anterior: Acumulado = { custo: 0, tokens: 0 }) {}

  /** Traduz uma mensagem do stream. */
  mensagem(m: SDKMessage): EventoDoMotor[] {
    if (this.terminou) return []; // o que vem depois do result (notificações de tarefa) não muda a execução
    switch (m.type) {
      case "system":
        return m.subtype === "init" ? this.init(m) : [];
      case "assistant":
        return this.assistente(m);
      case "user":
        return this.usuario(m);
      case "stream_event":
        return this.parcial(m);
      case "rate_limit_event":
        this.limites.set(m.rate_limit_info?.rateLimitType ?? "desconhecido", m);
        return [];
      case "result":
        return this.resultado(m);
      default:
        return [];
    }
  }

  /** O `canUseTool` decidiu esperar: abre "Aguardar você" depois da etapa da ferramenta. */
  aprovacaoPedida(toolUseId: string, resumo: string): EventoDoMotor[] {
    if (this.terminou) return [];
    const ev: EventoDoMotor[] = [];
    const daFerramenta = this.porChamada.get(toolUseId);
    this.fecharAtualSeOcioso(ev);
    const deps = daFerramenta ? [daFerramenta] : [...this.fronteira];
    const e = this.nova({ tipo: "pergunta", nome: "Aguardar você", chave: null }, deps, ev, { aprova: resumo });
    e.pendentes.add(toolUseId);
    e.membros = 1;
    this.aguardando.set(toolUseId, e.id);
    this.baseParalela = null;
    this.fronteira = [e.id];
    this.atual = e;
    return ev;
  }

  aprovacaoDecidida(toolUseId: string, aprovado: boolean, _nota?: string): EventoDoMotor[] {
    const id = this.aguardando.get(toolUseId);
    const e = id ? this.etapas.get(id) : undefined;
    if (!e || !e.aberta) return [];
    this.aguardando.delete(toolUseId);
    // a linha da decisão ("aprovado por você", a sua nota) é da ponte, no evento `decisao`: aqui só fecha a etapa
    const ev: EventoDoMotor[] = [];
    e.pendentes.clear();
    if (!aprovado) e.erros = e.membros;
    this.fechar(e, ev);
    return ev;
  }

  /** O stream acabou sem `result` (cancelado, erro do processo). Fecha o que ficou aberto e emite o `fim`. */
  encerrar(motivo: { cancelado?: boolean; erro?: string }): EventoDoMotor[] {
    if (this.terminou) return [];
    this.terminou = true;
    const ev: EventoDoMotor[] = [];
    this.fecharTudo(ev, "erro");
    if (motivo.erro) ev.push({ tipo: "erro", mensagem: motivo.erro });
    if (this.limites.size) ev.push({ tipo: "uso", custo: 0, tokens: 0, limite: [...this.limites.values()] });
    ev.push({ tipo: "fim", ok: false, subtipo: motivo.cancelado ? "cancelado" : "erro", ...(this.sessao ? { sessao: this.sessao } : {}) });
    return ev;
  }

  // ── por tipo de mensagem ──────────────────────────────────────────────────────────────────────────────────────

  private init(m: Extract<SDKMessage, { type: "system"; subtype: "init" }>): EventoDoMotor[] {
    this.sessao = m.session_id ?? this.sessao;
    this.versaoDoClaude = m.claude_code_version ?? this.versaoDoClaude;
    this.raiz = m.cwd ?? this.raiz;
    this.skills = Array.isArray(m.skills) ? m.skills : this.skills;
    if (Array.isArray(m.tools)) {
      this.ferramentas = [...m.tools];
      this.conectores = m.tools.filter((t) => t.startsWith("mcp__claude_ai_"));
    }
    if (Array.isArray(m.mcp_servers)) this.servidores = m.mcp_servers;
    if (this.iniciou) return []; // inits repetidos só atualizam o estado
    this.iniciou = true;
    return [{ tipo: "inicio", ...(this.sessao ? { sessao: this.sessao } : {}), skills: this.skills }];
  }

  private assistente(m: Extract<SDKMessage, { type: "assistant" }>): EventoDoMotor[] {
    const blocos = Array.isArray(m.message?.content) ? (m.message.content as unknown as Array<Record<string, unknown>>) : [];
    const ev: EventoDoMotor[] = [];
    for (const b of blocos) {
      if (b.type !== "tool_use") continue;
      const id = String(b.id);
      const nome = String(b.name);
      if (m.parent_tool_use_id) {
        // dentro de um subagente: vira linha do ramo
        const ramo = this.porChamada.get(m.parent_tool_use_id);
        if (ramo) ev.push({ tipo: "etapa_linha", etapa: ramo, linha: linhaDaChamada(nome, b.input, this.raiz) });
        continue;
      }
      if (BASTIDOR.has(nome)) continue;
      this.abrirChamada(id, nome, b.input, ev);
    }
    return ev;
  }

  private usuario(m: Extract<SDKMessage, { type: "user" }>): EventoDoMotor[] {
    if (m.parent_tool_use_id) return [];
    const conteudo = m.message?.content;
    if (!Array.isArray(conteudo)) return [];
    const ev: EventoDoMotor[] = [];
    for (const b of conteudo as unknown as Array<Record<string, unknown>>) {
      if (b.type !== "tool_result") continue;
      const chamada = String(b.tool_use_id);
      const id = this.porChamada.get(chamada);
      const e = id ? this.etapas.get(id) : undefined;
      if (!e || !e.aberta) continue;
      e.pendentes.delete(chamada);
      if (b.is_error) {
        e.erros++;
        ev.push({ tipo: "etapa_linha", etapa: e.id, linha: `falhou: ${curto(textoDoResultado(b.content), 160)}` });
      }
      if (e.pendentes.size === 0 && (e !== this.atual || e.chave === null)) this.fechar(e, ev);
    }
    return ev;
  }

  private parcial(m: Extract<SDKMessage, { type: "stream_event" }>): EventoDoMotor[] {
    if (m.parent_tool_use_id) return [];
    const e = m.event as unknown as { type?: string; delta?: { type?: string; text?: string } };
    if (e?.type === "content_block_delta" && e.delta?.type === "text_delta" && e.delta.text) return [{ tipo: "texto", delta: e.delta.text }];
    return [];
  }

  private resultado(m: SDKResultMessage): EventoDoMotor[] {
    this.terminou = true;
    const ev: EventoDoMotor[] = [];
    const ok = m.subtype === "success" && !m.is_error;
    this.fecharTudo(ev, ok ? "feito" : "erro");
    this.sessao = m.session_id ?? this.sessao;

    const totalCusto = Number(m.total_cost_usd) || 0;
    const totalTokens = somarTokens(m.modelUsage, m.usage);
    // retomada: o result traz o acumulado da sessão; grave a diferença (se o total caiu, a sessão recomeçou a conta)
    const custo = totalCusto >= this.anterior.custo ? totalCusto - this.anterior.custo : totalCusto;
    const tokens = totalTokens >= this.anterior.tokens ? totalTokens - this.anterior.tokens : totalTokens;
    // um total zerado (o processo voltou de um crash sem a conta) não vira o acumulado: gravá-lo faria a próxima
    // retomada contar a sessão inteira de novo. O registro também guarda o maior valor (registro.ts)
    this.acumulado = totalCusto > 0 || totalTokens > 0 ? { custo: totalCusto, tokens: totalTokens } : null;

    ev.push({
      tipo: "uso",
      custo: arredondar(custo),
      tokens,
      modelUsage: m.modelUsage,
      ...(this.limites.size ? { limite: [...this.limites.values()] } : {}),
    });
    const resultado: ResultadoDoMotor = {
      subtype: m.subtype,
      is_error: m.is_error,
      total_cost_usd: totalCusto,
      usage: m.usage,
      modelUsage: m.modelUsage,
      num_turns: m.num_turns,
      duration_ms: m.duration_ms,
      permission_denials: m.permission_denials,
      stop_reason: m.stop_reason,
      ...("errors" in m && Array.isArray(m.errors) ? { errors: m.errors } : {}),
    };
    ev.push({
      tipo: "fim",
      ok,
      ...(m.subtype === "success" && typeof m.result === "string" ? { texto: m.result } : {}),
      subtipo: m.subtype,
      custo: arredondar(custo),
      ...(this.sessao ? { sessao: this.sessao } : {}),
      negadas: m.permission_denials ?? [],
      resultado,
    });
    return ev;
  }

  // ── etapas ────────────────────────────────────────────────────────────────────────────────────────────────────

  private abrirChamada(toolUseId: string, nome: string, entrada: unknown, ev: EventoDoMotor[]) {
    const c = classificar(nome, entrada);
    const linha = linhaDaChamada(nome, entrada, this.raiz);

    if (c.tipo === "agente") {
      const algumRamoAberto = this.ramos.some((id) => this.etapas.get(id)?.aberta);
      if (!this.baseParalela || !algumRamoAberto) {
        this.fecharAtualSeOcioso(ev);
        this.baseParalela = [...this.fronteira];
        this.ramos = [];
      }
      this.atual = null;
      const e = this.nova(c, this.baseParalela, ev);
      this.membro(e, toolUseId, linha, ev);
      this.ramos.push(e.id);
      this.fronteira = [...this.ramos];
      return;
    }

    if (c.chave && this.atual && this.atual.aberta && this.atual.chave === c.chave) {
      this.membro(this.atual, toolUseId, linha, ev);
      return;
    }
    this.fecharAtualSeOcioso(ev);
    this.baseParalela = null;
    const e = this.nova(c, [...this.fronteira], ev);
    this.membro(e, toolUseId, linha, ev);
    this.fronteira = [e.id];
    this.atual = e;
  }

  private nova(c: Pick<Classificacao, "tipo" | "nome" | "chave" | "conector">, deps: string[], ev: EventoDoMotor[], extra: { aprova?: string } = {}) {
    const e: EtapaViva = { id: `e${++this.seq}`, nome: c.nome, tipo: c.tipo, chave: c.chave, pendentes: new Set(), membros: 0, erros: 0, aberta: true };
    this.etapas.set(e.id, e);
    this.ordem.push(e);
    ev.push({
      tipo: "etapa_abriu",
      etapa: { id: e.id, nome: e.nome, deps, ...(c.conector ? { conector: c.conector } : {}), ...(extra.aprova ? { aprova: extra.aprova } : {}) },
    });
    return e;
  }

  private membro(e: EtapaViva, toolUseId: string, linha: string, ev: EventoDoMotor[]) {
    e.pendentes.add(toolUseId);
    e.membros++;
    this.porChamada.set(toolUseId, e.id);
    ev.push({ tipo: "etapa_linha", etapa: e.id, linha });
  }

  private fecharAtualSeOcioso(ev: EventoDoMotor[]) {
    const a = this.atual;
    if (a && a.aberta && a.pendentes.size === 0) this.fechar(a, ev);
  }

  private fechar(e: EtapaViva, ev: EventoDoMotor[], forcar?: "feito" | "erro") {
    if (!e.aberta) return;
    e.aberta = false;
    // num grupo, uma leitura que falhou não derruba a etapa; numa etapa de uma chamada só, derruba
    const estado = forcar ?? (e.membros > 0 && e.erros >= e.membros ? "erro" : "feito");
    ev.push({ tipo: "etapa_fechou", etapa: e.id, estado });
  }

  private fecharTudo(ev: EventoDoMotor[], padrao: "feito" | "erro") {
    for (const e of this.ordem) {
      if (!e.aberta) continue;
      // o que ainda esperava resposta quando tudo acabou não terminou bem
      this.fechar(e, ev, e.pendentes.size > 0 ? "erro" : padrao === "erro" ? "erro" : undefined);
    }
    this.atual = null;
  }
}

function textoDoResultado(c: unknown): string {
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((x) => (x && typeof x === "object" && "text" in x ? String((x as { text: unknown }).text) : "")).join(" ");
  return "";
}

/** Tokens de uma execução: entrada + saída + cache, somados por modelo (o `modelUsage` inclui os subagentes). */
export function somarTokens(modelUsage: unknown, usage?: unknown): number {
  let total = 0;
  if (modelUsage && typeof modelUsage === "object") {
    for (const u of Object.values(modelUsage as Record<string, Record<string, unknown>>)) {
      total += num(u.inputTokens) + num(u.outputTokens) + num(u.cacheReadInputTokens) + num(u.cacheCreationInputTokens);
    }
    if (total > 0) return total;
  }
  const u = (usage ?? {}) as Record<string, unknown>;
  return num(u.input_tokens) + num(u.output_tokens) + num(u.cache_read_input_tokens) + num(u.cache_creation_input_tokens);
}

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const arredondar = (x: number) => Math.round(x * 1e6) / 1e6;

/** Os conectores descobertos, agrupados por servidor, com o estado do `mcp_servers` do init. */
export function conectoresDescobertos(ferramentas: string[], servidores: ServidorMcp[]) {
  const porServidor = new Map<string, string[]>();
  for (const f of ferramentas) {
    const p = partesMcp(f);
    if (!p) continue;
    porServidor.set(p.servidor, [...(porServidor.get(p.servidor) ?? []), f]);
  }
  const normal = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");
  return [...porServidor].map(([servidor, lista]) => {
    const st = servidores.find((s) => normal(s.name) === servidor);
    return { servidor, nome: servidor.replace(/^claude_ai_/, "").replace(/_/g, " "), ferramentas: lista, estado: st?.status ?? "desconhecido" };
  });
}
