import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cofreConfigurado } from "../cofre/index.ts";
import { FERRAMENTAS_DE_PUBLICAR } from "../contrato/aprovacao.ts";
import { PedidoDeExecucao, type Etapa, type Execucao, type Origem } from "../contrato/execucao.ts";
import type { ServicoDemonstracao, ResultadoDaSemeadura } from "../contrato/servicos.ts";
import { transacao } from "../db/index.ts";
import type { ModuloDeExecucoes } from "../execucoes/modulo.ts";
import { FERRAMENTA_PADRAO, FERRAMENTAS, fluxoDoPedido, RASCUNHOS } from "../motor/fluxos.ts";
import type { Contexto } from "../nucleo/contexto.ts";

/**
 * O estado operacional do cofre de demonstração (`.lifeos/demonstracao/loja.json`, escrito por `semente/converter.ts`)
 * gravado no SQLite: as execuções com os ids do protótipo (1037…), as aprovações das que estão paradas, as
 * notificações e a ligação de cada execução com a nota dela em `entregas/`.
 *
 * - As semeadas levam `demonstracao: true` e **não rodam**: `recuperar()` não as põe na fila nem as interrompe, e a
 *   decisão numa aprovação semeada segue o caminho de uma interrompida (a decisão fica guardada para "Rodar de novo").
 * - É idempotente: o marcador `meta.demonstracao` guarda o cofre e o `gerado_em` do `info.json`.
 * - Nunca semeia num cofre sem `loja.json`, nem por cima de execuções que não são da demonstração.
 */

const CHAVE_META = "demonstracao";
const ARQUIVO = join(".lifeos", "demonstracao", "loja.json");
const INFO = join(".lifeos", "demonstracao", "info.json");

const ORIGEM_DO_GATILHO: Record<string, Origem> = { "você": "voce", voce: "voce", rotina: "rotina", tarefa: "tarefa", "sugestão": "sugestao", sugestao: "sugestao" };
const MODELO: Record<string, "haiku" | "sonnet" | "opus" | "fable"> = { haiku: "haiku", sonnet: "sonnet", opus: "opus", fable: "fable" };

/** Uma execução como `loja.json` traz (a forma de `montar()` do protótipo). */
interface ExecucaoDoPrototipo {
  id: string;
  titulo: string;
  fluxo: string;
  gatilho: string;
  modelo: string;
  esforco?: string | null;
  estado: Execucao["estado"];
  inicio: number;
  fim?: number | null;
  custo?: number;
  custoAlvo?: number;
  tokens?: number;
  arquivos?: string[];
  nota?: string | null;
  rascunho?: string | null;
  decisao?: Execucao["decisao"];
  gerada?: boolean;
  dominio?: string | null;
  etapas: Array<Etapa & { falha?: boolean }>;
  entrega?: {
    tipo: string;
    titulo: string;
    resumo: string;
    md: string;
    onde?: Array<[string, string]>;
    quando: number;
    lida?: boolean;
    artefato?: string | null;
  } | null;
  notaCofre?: string | null;
}

interface NotificacaoDoPrototipo {
  txt: string;
  quando: number;
  lida?: boolean;
  rota?: string | null;
  tipo?: string | null;
}

interface LojaDaDemonstracao {
  execucoes: ExecucaoDoPrototipo[];
  notificacoes?: NotificacaoDoPrototipo[];
}

/** O que fica em `meta.demonstracao`: de que cofre veio e o que foi gravado (para o reinício). */
interface Marcador {
  cofre: string;
  geradoEm: string | null;
  semeadaEm: number;
  execucoes: number;
  /** O maior número de execução semeado: o que vier depois foi criado na demonstração. */
  maiorNum: number;
  /** O maior id de notificação antes de semear (o que vier depois é da demonstração). */
  notificacaoAntes: number;
}

function lerJson<T>(arquivo: string): T | null {
  try {
    return JSON.parse(readFileSync(arquivo, "utf8")) as T;
  } catch {
    return null;
  }
}

/** A frase do erro de uma execução de exemplo que falhou (a linha com "erro" da etapa que falhou). */
function erroDe(r: ExecucaoDoPrototipo): string | null {
  if (r.estado !== "erro") return null;
  const e = r.etapas.find((x) => x.estado === "erro" || x.falha);
  return e?.linhas.find((l) => /erro|falh|expir/i.test(l)) ?? (e ? `A etapa "${e.nome}" falhou.` : "A execução falhou.");
}

/** A ferramenta e a entrada que o motor simulado pede nesta etapa (assim "Rodar de novo" reaproveita a decisão). */
function acaoDaEtapa(r: ExecucaoDoPrototipo, aprova: string) {
  const { chave } = fluxoDoPedido(r.titulo);
  const ferramenta = FERRAMENTAS[chave] ?? FERRAMENTAS[r.fluxo] ?? FERRAMENTA_PADRAO;
  const entrada: Record<string, unknown> = { acao: aprova, ...(RASCUNHOS[chave] ?? RASCUNHOS[r.fluxo] ?? { texto: r.rascunho ?? aprova }) };
  return { ferramenta, entrada, tipo: FERRAMENTAS_DE_PUBLICAR.has(ferramenta) ? "publicar" : "acao" };
}

export class Demonstracao implements ServicoDemonstracao {
  constructor(
    private readonly ctx: Contexto,
    private readonly m: ModuloDeExecucoes,
  ) {}

  private get pasta(): string {
    return resolve(this.ctx.config.pastaDoCofre);
  }

  /** O cofre atual é de demonstração (configurado e com `loja.json`)? */
  ehDemonstracao(): boolean {
    return cofreConfigurado(this.ctx.config) && existsSync(join(this.pasta, ARQUIVO));
  }

  private marcador(): Marcador | null {
    const l = this.ctx.db.prepare("SELECT valor FROM meta WHERE chave = ?").get(CHAVE_META) as { valor: string } | undefined;
    if (!l) return null;
    try {
      return JSON.parse(l.valor) as Marcador;
    } catch {
      return null;
    }
  }

  semear(): ResultadoDaSemeadura {
    if (!this.ehDemonstracao()) return { semeado: false, motivo: "O cofre atual não é de demonstração." };
    const loja = lerJson<LojaDaDemonstracao>(join(this.pasta, ARQUIVO));
    if (!loja || !Array.isArray(loja.execucoes)) return { semeado: false, motivo: "O arquivo .lifeos/demonstracao/loja.json não pôde ser lido." };
    const geradoEm = lerJson<{ gerado_em?: string }>(join(this.pasta, INFO))?.gerado_em ?? null;

    const atual = this.marcador();
    if (atual && atual.cofre === this.pasta && atual.geradoEm === geradoEm) {
      return { semeado: false, motivo: "A demonstração deste cofre já está no histórico." };
    }
    // os ids do protótipo já estão em uso por execuções que não são de exemplo: nunca por cima delas
    const ids = loja.execucoes.map((r) => String(r.id));
    const ocupado = this.ctx.db.prepare("SELECT dados FROM execucoes WHERE id = ?");
    for (const id of ids) {
      const l = ocupado.get(id) as { dados: string } | undefined;
      if (l && !(JSON.parse(l.dados) as { demonstracao?: boolean }).demonstracao) {
        return { semeado: false, motivo: `O histórico já tem a execução #${id}, que não é de exemplo: a demonstração não foi gravada por cima.` };
      }
    }

    const r = transacao(this.ctx.db, () => {
      // uma demonstração anterior (outro cofre de exemplo) sai antes: os ids são os mesmos
      if (atual) this.apagar(atual);
      return this.gravar(loja, geradoEm);
    });
    this.sincronizar();
    this.avisar();
    return { semeado: true, ...r };
  }

  reiniciar(): ResultadoDaSemeadura {
    if (!this.ehDemonstracao()) return { semeado: false, motivo: "O cofre atual não é de demonstração: não há o que reiniciar." };
    // o que está rodando agora (uma reexecução da demonstração) para antes de sair do histórico
    for (const ex of this.m.execucoes.listar({ limite: 1000 })) {
      if (["fila", "rodando", "aguardando"].includes(ex.estado) && !(ex as { demonstracao?: boolean }).demonstracao) this.m.execucoes.cancelar(ex.id);
    }
    const atual = this.marcador();
    if (atual) {
      transacao(this.ctx.db, () => {
        this.apagar(atual);
        this.ctx.db.prepare("DELETE FROM meta WHERE chave = ?").run(CHAVE_META);
      });
    }
    return this.semear();
  }

  /** Tira do SQLite a demonstração e tudo o que foi criado nela depois (execuções, aprovações, entregas, avisos). */
  private apagar(m: Marcador) {
    const db = this.ctx.db;
    const alvo = (db.prepare("SELECT id, num, dados FROM execucoes").all() as Array<{ id: string; num: number; dados: string }>)
      .filter((l) => l.num > m.maiorNum || (JSON.parse(l.dados) as { demonstracao?: boolean }).demonstracao)
      .map((l) => l.id);
    const porId = (sql: string) => {
      const st = db.prepare(sql);
      for (const id of alvo) st.run(id);
    };
    porId("DELETE FROM entregas WHERE execucao = ?");
    porId("DELETE FROM aprovacoes WHERE execucao = ?");
    porId("DELETE FROM eventos_execucao WHERE execucao = ?");
    porId("DELETE FROM execucoes WHERE id = ?");
    db.prepare("DELETE FROM notificacoes WHERE id > ?").run(m.notificacaoAntes);
  }

  private gravar(loja: LojaDaDemonstracao, geradoEm: string | null): Omit<ResultadoDaSemeadura, "semeado" | "motivo"> {
    const db = this.ctx.db;
    const insExec = db.prepare(
      "INSERT INTO execucoes (id, num, titulo, fluxo, origem, estado, inicio, fim, rotina, de, pedido, extra, dados) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, '{}', ?)",
    );
    const insEnt = db.prepare(
      "INSERT INTO entregas (id, execucao, tipo, titulo, resumo, md, onde, caminho, dominio, artefato, quando, lida) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insAp = db.prepare(
      "INSERT INTO aprovacoes (id, num, execucao, tipo, ferramenta, acao, entrada, rascunho, estado, criada, decidida, editado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insNot = db.prepare("INSERT INTO notificacoes (txt, rota, tipo, quando, lida) VALUES (?, ?, ?, ?, ?)");
    let numAp = (db.prepare("SELECT MAX(num) AS m FROM aprovacoes").get() as { m: number | null }).m ?? 0;
    const notificacaoAntes = (db.prepare("SELECT MAX(id) AS m FROM notificacoes").get() as { m: number | null }).m ?? 0;

    let execucoes = 0, entregas = 0, aprovacoes = 0, maiorNum = 0;
    // da mais antiga para a mais nova: a ordem de inserção das aprovações acompanha a das execuções
    const lista = [...loja.execucoes].sort((a, b) => Number(a.id) - Number(b.id));
    for (const r of lista) {
      const id = String(r.id);
      const num = Number(id);
      if (!Number.isFinite(num)) continue;
      const origem = ORIGEM_DO_GATILHO[r.gatilho] ?? "voce";
      const etapas = r.etapas.map((e) => ({ ...e, deps: [...(e.deps ?? [])], linhas: [...(e.linhas ?? [])] }));
      const parada = etapas.find((e) => e.aprova && (e.estado === "aguardando" || r.decisao));
      const apId = parada ? `ap-${++numAp}` : null;
      const pendente = !!parada && r.estado === "aguardando" && parada.estado === "aguardando";

      const ex: Execucao & Record<string, unknown> = {
        id,
        titulo: r.titulo,
        fluxo: r.fluxo,
        origem,
        gatilho: r.gatilho,
        modelo: r.modelo,
        esforco: r.esforco ?? null,
        estado: r.estado,
        inicio: r.inicio,
        fim: r.fim ?? null,
        custo: r.custo ?? 0,
        tokens: r.tokens ?? 0,
        arquivos: [...(r.arquivos ?? [])],
        etapas,
        rascunho: r.rascunho ?? null,
        decisao: r.decisao ?? null,
        entrega: r.entrega ? id : null,
        sessao: null,
        rotina: null,
        teto: null,
        erro: erroDe(r),
        de: null,
        aprovacao: pendente ? apId : null,
        pergunta: null,
        dominio: r.dominio ?? null,
        dataDoDisparo: null,
        // o que é do protótipo e as páginas leem (o alvo de custo, a nota, o volume)
        custoAlvo: r.custoAlvo ?? null,
        nota: r.nota ?? null,
        gerada: !!r.gerada,
        demonstracao: true,
      };
      const pedido = PedidoDeExecucao.parse({ pedido: r.titulo, modelo: MODELO[r.modelo.toLowerCase()] ?? "sonnet", origem });
      insExec.run(id, num, ex.titulo, ex.fluxo, origem, ex.estado, ex.inicio, ex.fim ?? null, JSON.stringify(pedido), JSON.stringify(ex));
      execucoes++;
      maiorNum = Math.max(maiorNum, num);

      if (r.entrega) {
        const en = r.entrega;
        insEnt.run(
          id, id, en.tipo, en.titulo, en.resumo, en.md ?? "", JSON.stringify(en.onde ?? []), r.notaCofre ?? `entregas/${id}.md`,
          r.dominio ?? null, en.artefato ?? null, en.quando, en.lida ? 1 : 0,
        );
        entregas++;
      }

      if (parada && apId) {
        const { ferramenta, entrada, tipo } = acaoDaEtapa(r, parada.aprova!);
        const antes = etapas.slice(0, etapas.indexOf(parada)).reduce((s, e) => s + (e.t || e.dur || 0), 0);
        const estado = pendente ? "pendente" : r.decisao?.tipo === "aprovado" ? "aprovada" : r.decisao?.tipo === "recusado" ? "recusada" : "cancelada";
        insAp.run(
          apId, numAp, id, tipo, ferramenta, parada.aprova!, JSON.stringify(entrada), r.rascunho ?? null, estado,
          r.inicio + antes * 1000, pendente ? null : (r.decisao?.quando ?? r.fim ?? r.inicio), r.decisao?.editado ? 1 : 0,
        );
        aprovacoes++;
      }
    }

    let notificacoes = 0;
    for (const n of loja.notificacoes ?? []) {
      if (typeof n?.txt !== "string" || typeof n.quando !== "number") continue;
      insNot.run(n.txt, n.rota ?? null, n.tipo ?? null, n.quando, n.lida ? 1 : 0);
      notificacoes++;
    }

    const marcador: Marcador = { cofre: this.pasta, geradoEm, semeadaEm: Date.now(), execucoes, maiorNum, notificacaoAntes };
    db.prepare("INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor").run(CHAVE_META, JSON.stringify(marcador));
    return { execucoes, entregas, aprovacoes, notificacoes };
  }

  /** Os contadores de ids continuam depois do maior semeado. */
  private sincronizar() {
    this.m.execucoes.sincronizarContador();
    this.m.aprovacoes.sincronizarContador();
  }

  private avisar() {
    for (const recurso of ["execucoes", "entregas", "aprovacoes", "notificacoes"]) this.ctx.eventos.mudou({ recurso, op: "recarregar" });
  }
}
