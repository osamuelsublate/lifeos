import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance, type SdkMcpToolDefinition } from "@anthropic-ai/claude-agent-sdk";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { TIPOS_ENTREGA } from "../../contrato/notas.ts";
import type { EventoDoMotor, ExecucaoEmCurso } from "../../contrato/execucao.ts";
import {
  TIPOS_DE_PROPOSTA,
  type Autor,
  type ServicoAcoes,
  type ServicoCofre,
  type ServicoEntregas,
  type ServicoNotificacoes,
  type ServicoPropostas,
} from "../../contrato/servicos.ts";
import type { Licencas } from "./aprovador.ts";
import { caminhoDoManifesto, escreverYaml, lerYaml, validarManifesto } from "./manifesto.ts";
import { despublicarArtefato, publicarArtefato, type Executor } from "./publicar.ts";
import { talvez, type ServicoTarefas } from "./servicos.ts";

/**
 * O servidor MCP em processo `lifeos` (prompt §6.5), conferido em
 * https://code.claude.com/docs/en/agent-sdk/custom-tools.md (28/11/2026): `tool(nome, descrição, forma, handler,
 * extras?)`, onde a forma é **um objeto de campos zod** (não `z.object`); o handler devolve
 * `{ content: [{ type: "text", text }], isError? }`; as ferramentas aparecem como `mcp__lifeos__<nome>`.
 *
 * Os serviços são de outras frentes: cada handler pega o seu com `talvez()` e, se ainda não existe, devolve um erro
 * claro ao Claude (`isError`), em vez de lançar.
 */

export interface DependenciasDasFerramentas {
  ctx: { servicos: Map<string, unknown>; eventos?: { mudou(m: { recurso: string; id?: string; op: "criou" | "mudou" | "removeu" | "recarregar"; dado?: unknown }): unknown } };
  ex: ExecucaoEmCurso;
  raiz: string;
  emitir(evs: EventoDoMotor[]): void;
  licencas: Licencas;
  exec: Executor;
}

type Resultado = { content: Array<{ type: "text"; text: string }>; isError?: boolean };
const ok = (text: string): Resultado => ({ content: [{ type: "text", text }] });
const falha = (text: string): Resultado => ({ content: [{ type: "text", text }], isError: true });
const semServico = (nome: string) => falha(`O serviço "${nome}" do LifeOS ainda não está disponível nesta ponte. Não tente de outro jeito: diga isso na entrega.`);

function autorDe(ex: ExecucaoEmCurso): Extract<Autor, { tipo: "execucao" }> {
  return { tipo: "execucao", id: ex.execucao.id, titulo: ex.execucao.titulo };
}

async function protegido(f: () => Promise<Resultado>): Promise<Resultado> {
  try {
    return await f();
  } catch (e) {
    return falha(e instanceof Error ? e.message : String(e));
  }
}

export function criarFerramentas(d: DependenciasDasFerramentas): SdkMcpToolDefinition<any>[] {
  const { ctx, ex } = d;
  const autor = autorDe(ex);

  const entregar = tool(
    "entregar",
    "Entrega o resultado deste trabalho à pessoa, em Entregas. Toda skill termina chamando isto uma vez.",
    {
      tipo: z.enum(TIPOS_ENTREGA).describe("plano, resumo, achado, relatorio, rascunho, resposta, criado ou problema"),
      titulo: z.string().min(1).describe("A manchete: o resultado, em uma frase"),
      resumo: z.string().min(1).describe("Uma linha com o essencial"),
      md: z.string().describe("O texto completo, em Markdown simples"),
      onde: z.array(z.tuple([z.string(), z.string()])).optional().describe("Pares [rótulo, rota]; o primeiro é o destino principal"),
      artefato: z.string().optional().describe("O slug de um artefato para mostrar embutido"),
      dominio: z.string().optional(),
    },
    async (a) =>
      protegido(async () => {
        const s = talvez<ServicoEntregas>(ctx, "entregas");
        if (!s) return semServico("entregas");
        const r = await s.criar({
          execucao: ex.execucao.id,
          tipo: a.tipo,
          titulo: a.titulo,
          resumo: a.resumo,
          md: a.md,
          ...(a.onde ? { onde: a.onde as Array<[string, string]> } : {}),
          ...(a.artefato ? { artefato: a.artefato } : {}),
          ...(a.dominio ? { dominio: a.dominio } : {}),
        });
        d.emitir([{ tipo: "entrega", entrega: r.id }]);
        return ok(`Entrega gravada (${r.caminho}).`);
      }),
  );

  const notificar = tool(
    "notificar",
    "Cria um aviso que não é entrega (teto perto do fim, conector com erro). Resultado de trabalho vai por entregar.",
    { txt: z.string().min(1), rota: z.string().optional(), tipo: z.string().optional() },
    async (a) =>
      protegido(async () => {
        const s = talvez<ServicoNotificacoes>(ctx, "notificacoes");
        if (!s) return semServico("notificacoes");
        s.criar({ txt: a.txt, ...(a.rota ? { rota: a.rota } : {}), ...(a.tipo ? { tipo: a.tipo } : {}) });
        return ok("Aviso criado.");
      }),
  );

  const propor = tool(
    "propor",
    "Propõe mudanças nas notas da pessoa (destino de uma captura, ligar notas, nota nova, duplicada, solta, continuar, rever, evento). Nada muda até ela aceitar.",
    {
      propostas: z
        .array(
          z.object({
            tipo: z.enum(TIPOS_DE_PROPOSTA),
            alvo: z.string().optional().describe("O caminho da nota principal"),
            motivo: z.string().min(1).describe("Por quê, em uma frase"),
            dados: z.record(z.string(), z.unknown()).optional(),
          }),
        )
        .min(1),
    },
    async (a) =>
      protegido(async () => {
        const s = talvez<ServicoPropostas>(ctx, "propostas");
        if (!s) return semServico("propostas");
        const ids = a.propostas.map((p) =>
          s.criar({ tipo: p.tipo, ...(p.alvo ? { alvo: p.alvo } : {}), motivo: p.motivo, dados: p.dados ?? {}, execucao: ex.execucao.id }),
        );
        return ok(`${ids.length} proposta(s) criada(s): ${ids.join(", ")}.`);
      }),
  );

  const camposDeTarefa = {
    titulo: z.string().min(1),
    lista: z.string().optional().describe('O nome da pasta da lista; "caixa-de-entrada" quando não tem lista'),
    prioridade: z.union([z.string(), z.number(), z.null()]).optional(),
    data: z.string().nullable().optional().describe("AAAA-MM-DD"),
    hora: z.string().nullable().optional().describe("HH:MM"),
    duracao: z.number().int().positive().nullable().optional().describe("Minutos"),
    repete: z.unknown().optional(),
    lembrete: z.unknown().optional(),
    tags: z.array(z.string()).optional(),
    subtarefas: z.array(z.object({ texto: z.string(), feita: z.boolean().optional() })).optional(),
    skill: z.string().nullable().optional(),
    descricao: z.string().optional().describe("O corpo da tarefa, em Markdown simples"),
  };

  const tarefasCriar = tool("tarefas_criar", "Cria uma tarefa (valida o formato de tarefas/CLAUDE.md).", camposDeTarefa, async (a) =>
    protegido(async () => {
      const s = talvez<ServicoTarefas>(ctx, "tarefas");
      if (!s) return semServico("tarefas");
      const r = await s.criar({ ...a, criada_por: ex.execucao.id }, autor);
      return ok(`Tarefa criada: ${r.id}.`);
    }),
  );

  const tarefasAtualizar = tool(
    "tarefas_atualizar",
    "Muda uma tarefa que já existe (concluir é feita: true; descartar é descartada: true; nada se apaga).",
    { id: z.string().min(1), mudancas: z.record(z.string(), z.unknown()) },
    async (a) =>
      protegido(async () => {
        const s = talvez<ServicoTarefas>(ctx, "tarefas");
        if (!s) return semServico("tarefas");
        const r = await s.atualizar(a.id, a.mudancas, autor);
        return ok(`Tarefa atualizada: ${r.id}.`);
      }),
  );

  const appRegistrar = tool(
    "app_registrar",
    "Valida e registra o manifesto de um app (.lifeos/apps/<slug>/app.yaml). Passe o manifesto, ou só o slug se o arquivo já foi escrito.",
    {
      slug: z.string().min(1),
      manifesto: z.record(z.string(), z.unknown()).optional().describe("O manifesto inteiro; sem ele, a ponte lê o app.yaml do slug"),
    },
    async (a) =>
      protegido(async () => {
        const caminho = caminhoDoManifesto(a.slug);
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug)) return falha("slug: só minúsculas, números e hífens.");
        const abs = join(d.raiz, caminho);
        let bruto: unknown = a.manifesto;
        if (!bruto) {
          if (!existsSync(abs)) return falha(`Não achei ${caminho}. Passe o manifesto ou escreva o arquivo antes.`);
          try {
            bruto = lerYaml(await readFile(abs, "utf8"));
          } catch (e) {
            return falha(`O ${caminho} não é YAML válido: ${e instanceof Error ? e.message : e}.`);
          }
        }
        const v = validarManifesto(bruto);
        if (!v.ok) return falha(`Manifesto recusado: ${v.motivos.join("; ")}.`);
        if (v.manifesto.slug !== a.slug) return falha(`O slug do manifesto (${v.manifesto.slug}) não é o da pasta (${a.slug}).`);
        const existia = existsSync(abs);
        const texto = escreverYaml(v.manifesto);
        const cofre = talvez<ServicoCofre>(ctx, "cofre");
        if (cofre) await cofre.gravarTexto(caminho, texto, autor);
        else {
          await mkdir(dirname(abs), { recursive: true });
          await writeFile(abs, texto, "utf8");
        }
        d.emitir([{ tipo: "arquivo", caminho, op: existia ? "mudou" : "criou" }]);
        ctx.eventos?.mudou({ recurso: "apps", id: a.slug, op: existia ? "mudou" : "criou", dado: v.manifesto });
        return ok(`App registrado: ${v.manifesto.nome} (${caminho}).`);
      }),
  );

  const acaoResultado = tool(
    "acao_resultado",
    "Confirma o resultado de uma ação do lote /aplicar-acoes: { id, ok: true, externo_id } ou { id, ok: false, erro }.",
    { id: z.string().min(1), ok: z.boolean(), externo_id: z.string().optional(), erro: z.string().optional() },
    async (a) =>
      protegido(async () => {
        const s = talvez<ServicoAcoes>(ctx, "acoes");
        if (!s) return semServico("acoes");
        s.resultado({ id: a.id, ok: a.ok, ...(a.externo_id ? { externo_id: a.externo_id } : {}), ...(a.erro ? { erro: a.erro } : {}) });
        return ok(`Ação ${a.id}: ${a.ok ? "aplicada" : "falhou"}.`);
      }),
  );

  const publicar = tool(
    "publicar_artefato",
    "Publica o retrato revisado de um artefato por link (gist secreto). Sempre para em Aprovações com a prévia e a revisão de privacidade, mesmo num pedido da pessoa.",
    {
      slug: z.string().min(1),
      versao: z.number().int().positive().optional(),
      arquivo: z.string().optional().describe("O retrato revisado, ex.: artefatos/<slug>/publico-v2.html"),
      para: z.string().optional().describe('Para quem; vazio é "quem tiver o link"'),
      validade: z.string().optional().describe("7 dias, 30 dias ou sem prazo"),
      revisao: z.array(z.string()).optional().describe("A revisão de privacidade: o que saiu, o que ficou e por quê"),
    },
    async (a) =>
      protegido(async () => {
        // só passa quem foi aprovado em Aprovações nesta execução (o canUseTool concede a licença)
        if (!d.licencas.gastar("mcp__lifeos__publicar_artefato")) {
          return falha("Publicar exige a revisão aprovada em Aprovações, e ela não aconteceu. Nada saiu.");
        }
        const r = await publicarArtefato(
          { raiz: d.raiz, exec: d.exec, ...(talvez<ServicoCofre>(ctx, "cofre") ? { cofre: talvez<ServicoCofre>(ctx, "cofre") } : {}), autor },
          { slug: a.slug, ...(a.versao ? { versao: a.versao } : {}), ...(a.arquivo ? { arquivo: a.arquivo } : {}) },
        );
        d.emitir([{ tipo: "arquivo", caminho: `artefatos/${a.slug}/artefato.md`, op: "mudou" }]);
        ctx.eventos?.mudou({ recurso: "artefatos", id: a.slug, op: "mudou", dado: { publicado: r.url, publicado_versao: r.versao } });
        return ok(`Publicado: ${r.url} (v${r.versao}, ${r.arquivo}).`);
      }),
  );

  const despublicar = tool(
    "despublicar_artefato",
    "Tira do ar o link publicado de um artefato (apaga o gist).",
    { slug: z.string().min(1) },
    async (a) =>
      protegido(async () => {
        const r = await despublicarArtefato(
          { raiz: d.raiz, exec: d.exec, ...(talvez<ServicoCofre>(ctx, "cofre") ? { cofre: talvez<ServicoCofre>(ctx, "cofre") } : {}), autor },
          a.slug,
        );
        d.emitir([{ tipo: "arquivo", caminho: `artefatos/${a.slug}/artefato.md`, op: "mudou" }]);
        ctx.eventos?.mudou({ recurso: "artefatos", id: a.slug, op: "mudou", dado: { publicado: false } });
        return ok(`Despublicado: ${r.url} não abre mais.`);
      }),
  );

  return [entregar, notificar, propor, tarefasCriar, tarefasAtualizar, appRegistrar, acaoResultado, publicar, despublicar];
}

/** As ferramentas que nunca passam por `allowedTools`: publicar sempre pergunta (`permission_policy: "always_ask"`). */
export const SEMPRE_PERGUNTAR = ["publicar_artefato"];

/**
 * O servidor `lifeos` pronto para `mcpServers`. `permission_policy: "always_ask"` (SDK ≥ 0.3.301, conferido em
 * custom-tools.md) faz o `allowedTools` e as regras `allow` deixarem de aprovar a ferramenta: publicar sempre chega
 * ao `canUseTool`.
 */
export function criarServidorLifeos(d: DependenciasDasFerramentas, versao = "0.1.0"): McpSdkServerConfigWithInstance {
  const s = createSdkMcpServer({ name: "lifeos", version: versao, tools: criarFerramentas(d) });
  return { ...s, tools: SEMPRE_PERGUNTAR.map((name) => ({ name, permission_policy: "always_ask" as const })) } as McpSdkServerConfigWithInstance;
}
