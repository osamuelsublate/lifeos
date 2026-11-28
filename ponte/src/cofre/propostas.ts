import { randomBytes } from "node:crypto";
import { TIPOS_DE_PROPOSTA, type ServicoAcoes, type ServicoPropostas, type TipoDeProposta } from "../contrato/servicos.ts";
import type { Banco } from "../db/index.ts";
import { ErroDaPonte, conflito, invalido, naoAchou } from "../nucleo/erros.ts";
import type { Barramento } from "../nucleo/eventos.ts";
import { normalizar, slug } from "./caminhos.ts";
import type { CofreDoDisco } from "./cofre.ts";
import { aplicarDestino, partesDaData } from "./entrada.ts";

/**
 * As propostas do Claude para as notas (prompt §2, regra 7; convenção em `cofre-modelo/CLAUDE.md`, "A convenção das
 * propostas"). Nascem de uma execução (`mcp__lifeos__propor` → `ServicoPropostas.criar`) e ficam no SQLite até a
 * pessoa aceitar ou dispensar, na tela (tipo A). Aceitar escreve nas notas como "você".
 */

export interface Proposta {
  id: string;
  tipo: TipoDeProposta;
  alvo: string | null;
  motivo: string;
  dados: Record<string, unknown>;
  execucao: string;
  estado: "pendente" | "aceita" | "recusada";
  criada: number;
  resolvida: number | null;
  resultado: Record<string, unknown> | null;
}

interface Linha {
  id: string;
  tipo: TipoDeProposta;
  alvo: string | null;
  motivo: string;
  dados: string;
  execucao: string;
  estado: Proposta["estado"];
  criada: number;
  resolvida: number | null;
  resultado: string | null;
}

const daLinha = (l: Linha): Proposta => ({
  ...l,
  dados: JSON.parse(l.dados || "{}") as Record<string, unknown>,
  resultado: l.resultado ? (JSON.parse(l.resultado) as Record<string, unknown>) : null,
});

export class PropostasDoBanco implements ServicoPropostas {
  constructor(
    private readonly db: Banco,
    private readonly eventos: Barramento,
  ) {}

  criar(p: { tipo: TipoDeProposta; alvo?: string; motivo: string; dados: Record<string, unknown>; execucao: string }): string {
    if (!(TIPOS_DE_PROPOSTA as readonly string[]).includes(p.tipo)) throw invalido(`Tipo de proposta desconhecido: ${p.tipo}.`);
    const alvo = p.alvo ? normalizar(p.alvo) : null;
    const dados = JSON.stringify(p.dados ?? {});
    // um destino por captura: a sugestão nova substitui a anterior ainda pendente
    if (p.tipo === "destino" && alvo) {
      const ja = this.db
        .prepare("SELECT id FROM propostas WHERE tipo = 'destino' AND alvo = ? AND estado = 'pendente'")
        .get(alvo) as { id: string } | undefined;
      if (ja) {
        this.db.prepare("UPDATE propostas SET motivo = ?, dados = ?, execucao = ?, criada = ? WHERE id = ?").run(p.motivo ?? "", dados, p.execucao, Date.now(), ja.id);
        this.avisar(ja.id, "mudou");
        return ja.id;
      }
    }
    const id = `p-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    this.db
      .prepare("INSERT INTO propostas (id, tipo, alvo, motivo, dados, execucao, estado, criada) VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?)")
      .run(id, p.tipo, alvo, p.motivo ?? "", dados, p.execucao, Date.now());
    this.avisar(id, "criou");
    return id;
  }

  obter(id: string): Proposta | undefined {
    const l = this.db.prepare("SELECT * FROM propostas WHERE id = ?").get(id) as Linha | undefined;
    return l ? daLinha(l) : undefined;
  }

  listar(filtro: { estado?: Proposta["estado"]; tipo?: TipoDeProposta } = {}): Proposta[] {
    const onde: string[] = [];
    const args: string[] = [];
    if (filtro.estado) (onde.push("estado = ?"), args.push(filtro.estado));
    if (filtro.tipo) (onde.push("tipo = ?"), args.push(filtro.tipo));
    const sql = `SELECT * FROM propostas ${onde.length ? "WHERE " + onde.join(" AND ") : ""} ORDER BY criada DESC, id DESC LIMIT 1000`;
    return (this.db.prepare(sql).all(...args) as unknown as Linha[]).map(daLinha);
  }

  pendenteDe(alvo: string, tipo: TipoDeProposta): Proposta | undefined {
    const l = this.db
      .prepare("SELECT * FROM propostas WHERE alvo = ? AND tipo = ? AND estado = 'pendente' ORDER BY criada DESC LIMIT 1")
      .get(alvo, tipo) as Linha | undefined;
    return l ? daLinha(l) : undefined;
  }

  atualizarDados(id: string, dados: Record<string, unknown>) {
    this.db.prepare("UPDATE propostas SET dados = ? WHERE id = ?").run(JSON.stringify(dados), id);
    this.avisar(id, "mudou");
  }

  resolver(id: string, estado: "aceita" | "recusada", resultado: Record<string, unknown> | null = null) {
    this.db
      .prepare("UPDATE propostas SET estado = ?, resolvida = ?, resultado = ? WHERE id = ?")
      .run(estado, Date.now(), resultado ? JSON.stringify(resultado) : null, id);
    this.avisar(id, "mudou");
  }

  private avisar(id: string, op: "criou" | "mudou") {
    this.eventos.mudou({ recurso: "propostas", id, op, dado: this.obter(id) });
  }
}

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const semMd = (c: string) => c.replace(/\.md$/i, "");

/** Escreve `**Ver também:** [[para]]` em `de` (ou acrescenta à linha que já existe). */
async function escreverVerTambem(cofre: CofreDoDisco, de: string, para: string): Promise<boolean> {
  const n = await cofre.lerNota(de);
  const ligacao = `[[${semMd(para)}]]`;
  if (n.ligacoes.includes(para) || n.corpo.includes(ligacao)) return false;
  const linhas = n.corpo.replace(/\s+$/, "").split("\n");
  const i = linhas.findIndex((l) => l.startsWith("**Ver também:**"));
  if (i >= 0) linhas[i] = `${linhas[i]!.replace(/\s+$/, "")}, ${ligacao}`;
  else linhas.push("", `**Ver também:** ${ligacao}`);
  await cofre.gravarNota(de, { fm: n.fm, corpo: linhas.join("\n") + "\n" });
  return true;
}

async function existente(cofre: CofreDoDisco, c: unknown, rotulo: string): Promise<string> {
  const t = texto(c).replace(/^\[\[|\]\]$/g, "");
  if (!t) throw invalido(`Falta ${rotulo} na proposta.`);
  let rel = normalizar(t);
  if (!(await cofre.existe(rel))) rel = (await cofre.resolverLigacao(rel)) ?? rel;
  if (!(await cofre.existe(rel))) throw naoAchou(`A nota ${t} não existe mais.`);
  return rel;
}

/** Duas notas de uma proposta: `dados.notas: [a, b]`, ou `alvo` + `dados.para`. */
function par(p: Proposta, dados: Record<string, unknown>): [unknown, unknown] {
  if (Array.isArray(dados.notas) && dados.notas.length >= 2) return [dados.notas[0], dados.notas[1]];
  return [p.alvo ?? dados.de ?? dados.fica, dados.para ?? dados.sai ?? dados.sugerida];
}

/**
 * Aceita uma proposta: escreve nas notas (como você) e marca a proposta. Devolve o que foi escrito.
 * `dados` (opcional) é o que a pessoa ajustou antes de aceitar; vence o que o Claude propôs.
 */
export async function aceitarProposta(
  ctx: { config: { fuso: string }; servicos: Map<string, unknown> },
  cofre: CofreDoDisco,
  propostas: PropostasDoBanco,
  p: Proposta,
  ajuste: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  if (p.estado !== "pendente") throw conflito("Essa proposta já foi resolvida.");
  const dados = { ...p.dados, ...ajuste };
  const hoje = partesDaData(new Date(), ctx.config.fuso);
  let resultado: Record<string, unknown> = {};

  switch (p.tipo) {
    case "destino": {
      if (!p.alvo) throw invalido("A proposta não diz qual captura.");
      const destino = texto(dados.destino);
      if (!destino) throw invalido("A proposta não diz o destino.");
      const r = await aplicarDestino(cofre, ctx.config.fuso, p.alvo, { destino, alvo: texto(dados.alvo) || texto(dados.nota) || null });
      resultado = { captura: r.captura.caminho, destino: r.destino, criada: r.criada ?? null, alvo: r.alvo ?? null };
      break;
    }
    case "ligar":
    case "solta": {
      const [a, b] = par(p, dados);
      let de = await existente(cofre, a, "a primeira nota");
      let para = await existente(cofre, b, p.tipo === "solta" ? "a nota sugerida" : "a segunda nota");
      // a ligação é escrita na nota de Notas; um registro (nota de app) só é apontado
      if ((await cofre.donoApp(de)) && !(await cofre.donoApp(para))) [de, para] = [para, de];
      if (await cofre.donoApp(de)) throw new ErroDaPonte(403, "somente_leitura", "As duas notas são de apps: a ligação não pode ser escrita.");
      const escreveu = await escreverVerTambem(cofre, de, para);
      resultado = { em: de, para, escreveu };
      break;
    }
    case "nota_nova": {
      const titulo = texto(dados.titulo);
      const corpoDado = texto(dados.texto);
      if (!titulo || !corpoDado) throw invalido("A nota nova precisa de título e texto.");
      const pasta = texto(dados.pasta) || "ideias";
      const caminho = cofre.livre(`${normalizar(pasta)}/${slug(titulo)}.md`);
      const nasceu = (Array.isArray(dados.nasceu_de) ? dados.nasceu_de : [dados.nasceu_de]).map(texto).filter(Boolean);
      const liga = (Array.isArray(dados.liga_com) ? dados.liga_com : [dados.liga_com]).map(texto).filter(Boolean);
      const linhas = [`# ${titulo}`, "", corpoDado];
      if (texto(dados.sustenta)) linhas.push("", `**O que sustenta:** ${texto(dados.sustenta)}`);
      if (liga.length) linhas.push("", `**Liga com:** ${liga.map((l) => `[[${semMd(l.replace(/^\[\[|\]\]$/g, ""))}]]`).join(", ")}`);
      await cofre.gravarNota(caminho, {
        fm: {
          tipo: "nota",
          titulo,
          estagio: "permanente",
          tags: Array.isArray(dados.tags) ? dados.tags : ["ideias"],
          criada: hoje.data,
          ...(nasceu.length ? { nasceu_de: nasceu.map((n) => (n.startsWith("[[") ? n : `[[${semMd(n)}]]`)) } : {}),
        },
        corpo: linhas.join("\n") + "\n",
      });
      // a captura de origem, se ainda esperava na caixa de entrada, sai como "virou nota permanente"
      for (const n of nasceu) {
        const rel = normalizar(semMd(n.replace(/^\[\[|\]\]$/g, "")) + ".md");
        if (!rel.startsWith("entrada/") || !(await cofre.existe(rel))) continue;
        const c = await cofre.lerNota(rel);
        if (c.fm.triada === true) continue;
        await cofre.gravarNota(rel, { fm: { ...c.fm, triada: true, destino: "virou nota permanente" }, corpo: c.corpo });
      }
      resultado = { criada: caminho };
      break;
    }
    case "duplicada": {
      const [a, b] = par(p, dados);
      const fica = await existente(cofre, a, "a nota que fica");
      const sai = await existente(cofre, b, "a nota que sai");
      if (fica === sai) throw invalido("As duas notas são a mesma.");
      const nf = await cofre.lerNota(fica);
      const ns = await cofre.lerNota(sai);
      await cofre.gravarNota(fica, { fm: nf.fm, corpo: `${nf.corpo.replace(/\s+$/, "")}\n\n**Também anotei:** ${ns.corpo.trim()}\n` });
      const reescritas = await cofre.redirecionarLigacoes(sai, fica);
      // a segunda sai do cofre pela lixeira (dá para restaurar), e não apagada de vez como no protótipo
      const { idLixeira } = await cofre.excluir(sai);
      resultado = { fica, sai, reescritas, idLixeira };
      break;
    }
    case "continuar":
    case "rever":
      // aceitar é só abrir a nota: nada muda nas notas
      resultado = { nota: p.alvo };
      break;
    case "evento": {
      const titulo = texto(dados.titulo);
      const inicio = texto(dados.inicio);
      const fim = texto(dados.fim) || inicio;
      if (!titulo || !inicio) throw invalido("O evento proposto precisa de título e início.");
      const id = texto(dados.id) || `ev-${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
      const agenda = texto(dados.agenda) || "local";
      const acoes = ctx.servicos.get("acoes") as ServicoAcoes | undefined;
      if (agenda !== "local" && acoes) {
        const a = acoes.enfileirar({ op: "evento.criar", alvo: id, dados: { ...dados, id, agenda }, antes: {} });
        if (a.estado === "falhou") throw new ErroDaPonte(409, "sem_conector", a.erro ?? "Conecte a integração no Claude.");
        resultado = { acao: a.id, evento: id };
        break;
      }
      const caminho = `agenda/eventos/${slug(id, 80)}.md`;
      const { corpo, ...resto } = dados as Record<string, unknown> & { corpo?: unknown };
      await cofre.gravarNota(caminho, {
        fm: { ...resto, tipo: "evento", id, agenda, titulo, inicio, fim, origem: "local", proposto: false },
        corpo: typeof corpo === "string" ? corpo : "",
      });
      resultado = { criada: caminho, evento: id };
      break;
    }
  }
  propostas.resolver(p.id, "aceita", resultado);
  return resultado;
}
