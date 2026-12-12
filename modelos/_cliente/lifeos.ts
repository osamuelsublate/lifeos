/**
 * O cliente da API do LifeOS para os apps (docs/reestruturacao/spec.md §6.3; onda 5.3). Copie este arquivo para o
 * servidor do app (ele roda no container: Node 18+ ou Deno/Bun, sem dependências).
 *
 * O LifeOS passa ao container `LIFEOS_API` (`http://host.docker.internal:<porta>/_lifeos/v1/`) e `LIFEOS_CHAVE_APP`;
 * o compose do app precisa repassar as duas e ter `extra_hosts: ["host.docker.internal:host-gateway"]`. A API só
 * responde ao que o app pediu em `permissoes` (no `lifeos-app.json`) e a pessoa concedeu na tela do app › Permissões.
 *
 *   import { lifeos, ErroDoLifeos } from "./lifeos.ts";
 *   try { await lifeos.avisos.mandar("O backup terminou"); }
 *   catch (e) { if (e instanceof ErroDoLifeos && e.semPermissao) mostrar("Sem permissão para avisar"); else throw e; }
 */

export class ErroDoLifeos extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ErroDoLifeos";
  }
  /** 403 `sem_permissao`: o app não pediu, ou a pessoa não concedeu (a mensagem diz qual). */
  get semPermissao() {
    return this.status === 403 && this.codigo === "sem_permissao";
  }
}

export interface Nota {
  caminho: string;
  titulo: string;
  tamanho: number;
  modificada: string;
}

export interface RespostaDoClaude {
  execucao: string;
  /** `feito`, `erro`, `cancelado`, `aguardando` ou `rodando` (ainda não acabou: pergunte de novo com `claude.ver`). */
  estado: string;
  texto: string;
  erro: string | null;
}

function criar(base = process.env.LIFEOS_API ?? "", chave = process.env.LIFEOS_CHAVE_APP ?? "") {
  async function pedir<T>(metodo: "GET" | "POST", rota: string, corpo?: unknown, consulta?: Record<string, string | number | undefined>): Promise<T> {
    if (!base || !chave) throw new ErroDoLifeos(0, "sem_api", "Faltam LIFEOS_API e LIFEOS_CHAVE_APP: o app precisa rodar pelo LifeOS.");
    const url = new URL(rota, base.endsWith("/") ? base : base + "/");
    for (const [k, v] of Object.entries(consulta ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    let r: Response;
    try {
      r = await fetch(url, {
        method: metodo,
        headers: { authorization: `Bearer ${chave}`, ...(corpo === undefined ? {} : { "content-type": "application/json" }) },
        ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      });
    } catch (e) {
      throw new ErroDoLifeos(0, "sem_conexao", `O LifeOS não respondeu em ${base}: ${(e as Error).message}`);
    }
    const texto = await r.text();
    let dado: unknown = null;
    try {
      dado = texto ? JSON.parse(texto) : null;
    } catch {
      dado = texto;
    }
    if (!r.ok) {
      const e = (dado as { erro?: { codigo?: string; mensagem?: string } } | null)?.erro;
      throw new ErroDoLifeos(r.status, e?.codigo ?? "erro", e?.mensagem ?? `O LifeOS respondeu ${r.status}.`);
    }
    return dado as T;
  }

  return {
    /** O que o app pediu e o que está concedido. */
    permissoes: () => pedir<{ app: string; nome: string; permissoes: Array<{ permissao: string; nome: string; concedida: boolean }> }>("GET", ""),
    notas: {
      /** As notas das pastas concedidas (`notas:<pasta>`), ou só de `pasta`. */
      listar: (pasta?: string) => pedir<{ pastas: string[]; notas: Nota[] }>("GET", "notas", undefined, { pasta }),
      /** O texto de uma nota (`financas/2026-12.md`). */
      ler: (caminho: string) => pedir<{ caminho: string; texto: string }>("GET", "notas/ler", undefined, { caminho }),
    },
    agenda: {
      /** Os eventos entre `de` e `ate` (AAAA-MM-DD; padrão: hoje e os 7 dias seguintes). */
      listar: (o: { de?: string; ate?: string } = {}) => pedir<{ de: string; ate: string; eventos: unknown[] }>("GET", "agenda", undefined, o),
    },
    email: {
      listar: (o: { pasta?: string; q?: string; pagina?: number } = {}) => pedir<{ emails: unknown[]; total: number }>("GET", "email", undefined, o),
      obter: (id: string) => pedir<unknown>("GET", `email/${encodeURIComponent(id)}`),
      /** Guarda um rascunho (enviar, nunca: só a pessoa envia). */
      rascunho: (r: { para?: string | string[]; assunto?: string; corpo: string; em_resposta_a?: string }) => pedir<unknown>("POST", "email/rascunhos", r),
    },
    claude: {
      /** Um pedido curto ao Claude, sem ferramentas; aparece em Atividade com a origem "app <nome>". */
      pedir: (pedido: string, o: { modelo?: "haiku" | "sonnet" } = {}) => pedir<RespostaDoClaude>("POST", "claude", { pedido, ...o }),
      ver: (execucao: string) => pedir<RespostaDoClaude>("GET", `claude/${encodeURIComponent(execucao)}`),
    },
    avisos: {
      /** Um aviso no sino do LifeOS (até 300 letras; até 20 por minuto). */
      mandar: (texto: string) => pedir<{ aviso: number }>("POST", "avisos", { texto }),
    },
    memoria: {
      /** Os dados do app mudaram: a busca da Memória reindexa o app. */
      avisar: () => pedir<{ ok: true }>("POST", "memoria/avisar", {}),
    },
  };
}

export const lifeos = criar();
export const criarClienteDoLifeos = criar;
