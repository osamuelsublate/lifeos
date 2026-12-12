import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance, type SdkMcpToolDefinition } from "@anthropic-ai/claude-agent-sdk";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { escapar } from "../../execucoes/forma.ts";
import type { Banco } from "../../db/index.ts";
import { RepositorioDeRotinas, regraDaAcao } from "../../agendador/rotinas.ts";
import { FERRAMENTAS_DE_TERMINAL } from "../../contrato/aprovacao.ts";
import { TIPOS_ENTREGA } from "../../contrato/notas.ts";
import type { EventoDoMotor, ExecucaoEmCurso } from "../../contrato/execucao.ts";
import { SKILLS_DE_MANUTENCAO } from "../../contrato/execucao.ts";
import {
  TIPOS_DE_PROPOSTA,
  type Autor,
  type ServicoAcoes,
  type ServicoCofre,
  type ServicoEntregas,
  type ServicoEspelhos,
  type ServicoNotificacoes,
  type ServicoPropostas,
} from "../../contrato/servicos.ts";
import type { Licencas } from "./aprovador.ts";
import { caminhoDoManifesto, escreverYaml, lerDonos, lerYaml, pastaCriadaAoRegistrar, validarManifesto, type DonoDeApp } from "./manifesto.ts";
import { REGISTROS_FIXOS } from "../../indice/ler.ts";
import { dentroDoCofre } from "./ganchos.ts";
import { publicarArtefato, type Executor } from "./publicar.ts";
import { motivoForaDaListaBranca } from "./lista-branca.ts";
import { caminhoDaSkill, ferramentasDe, NOME_DE_SKILL } from "../../skills/skills.ts";
import { analisarNota } from "../../cofre/formato.ts";
import { conferirMexer, ehClaudeMd } from "../../cofre/cofre.ts";
import { talvez, type LeitorDeFoco, type LeitorDeHabitos, type LeitorDeTarefas, type ServicoTarefas } from "./servicos.ts";
import { caminhoDaTela, claudeMdDoAjuste, gravarNoCofre, motivoDoHtmlDaTela } from "../../apps/vista.ts";
import { verApp, verPlugin, verProjeto } from "../../apps/ver.ts";
import type { ServicoAppsPlugin } from "../../apps/apps-plugin.ts";
import { NOME_DO_CONTRATO, validarContrato } from "../../apps/contrato.ts";
import { ARQUIVO_COMPOSE, prepararInfra, servicosDaInfra, type ServicoDaInfra } from "../../apps/infra.ts";
import { motivosDoProjeto, type ServicoProjetos } from "../../apps/projetos.ts";
import { baseDoProcesso, type LinhaDeLog } from "../../apps/processos.ts";
import { homedir } from "node:os";
import { mesesDasConsultas, montarEspelho, paginasQueFaltam, respostasDaTranscricao, transcricaoDaSessao, type ArquivoDoMes } from "../../integracoes/espelho-agenda.ts";
import { real as realDoCofre } from "./trava.ts";
import { alterarApp, consultarApp, esquemaDoApp, esquemaEmTexto, exigirAppSqlite, listarAppsDoClaude, tabelaEmTexto, ErroDoApp, LIMITE_DE_LINHAS, LINHAS_NA_PREVIA, type PastasDoClaude } from "../../apps/claude-app.ts";
import { criarAppNovo, emPlanejamento, etapaDoPlanejamento, pastaDosAppsDoAmbiente, slugDoNome } from "../../apps/novo-app.ts";
import { ErroDaPonte } from "../../nucleo/erros.ts";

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
  ctx: { servicos: Map<string, unknown>; db?: Banco; eventos?: { mudou(m: { recurso: string; id?: string; op: "criou" | "mudou" | "removeu" | "recarregar"; dado?: unknown }): unknown } };
  ex: ExecucaoEmCurso;
  raiz: string;
  emitir(evs: EventoDoMotor[]): void;
  licencas: Licencas;
  exec: Executor;
  /** Para a data das regras ensinadas. */
  fuso?: string;
  /** A origem isolada (`http://127.0.0.1:7731`), para o print de `app_ver`. */
  origemDosArtefatos?: string;
  /** Carrega o `playwright` para `app_ver` (os testes trocam; sem isto, o import de verdade). */
  navegador?: () => Promise<unknown>;
  /** A sessão do Claude Code desta execução (do `system/init`), para `espelho_agenda_gravar` achar a transcrição. */
  sessao?: () => string | null | undefined;
  /** Para testes: onde está a configuração do Claude Code (o padrão é `~`, com `CLAUDE_CONFIG_DIR`). */
  home?: string;
  env?: NodeJS.ProcessEnv;
  /** Onde moram as pastas de código dos apps de projeto (`LIFEOS_APPS_PASTA`); padrão `~/lifeos-apps`. */
  pastaDosApps?: string;
  /** As portas do próprio LifeOS (um processo de app não fica com elas). */
  portasDaPonte?: number[];
  /** A pasta de dados do LifeOS (`LIFEOS_DADOS`), com o banco de cada app plugin em `apps/<slug>/dados/app.db`. */
  pastaDeDados?: string;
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

  // texto puro, nunca HTML (revisão de 28/11): o Claude pode ter lido um e-mail com `<img onerror>`. A ponte escapa o
  // título e o texto e monta o HTML do sino só com o `<b>` e o `<br>` dela (a forma de `loja.notificacoes`)
  const notificar = tool(
    "notificar",
    "Cria um aviso que não é entrega (a semana do plano perto do fim, conector com erro). Resultado de trabalho vai por entregar. Texto puro: a ponte não aceita HTML.",
    {
      titulo: z.string().min(1).max(120).optional().describe("A manchete do aviso, em texto puro"),
      texto: z.string().max(500).optional().describe("Uma linha a mais, em texto puro"),
      txt: z.string().min(1).max(500).optional().describe("Antigo: o mesmo que titulo"),
      rota: z.string().optional().describe("Para onde o aviso leva, ex.: entregas/1042 ou financas"),
      tipo: z.string().optional(),
    },
    async (a) =>
      protegido(async () => {
        const titulo = (a.titulo ?? a.txt ?? "").trim();
        if (!titulo) return falha("O aviso precisa de um titulo.");
        if (a.rota !== undefined && !/^[a-z0-9][a-z0-9/_.-]*$/i.test(a.rota)) return falha("rota no formato do app, ex.: entregas/1042 ou financas.");
        if (a.tipo !== undefined && !/^[a-z0-9_-]{1,32}$/i.test(a.tipo)) return falha("tipo é uma palavra, ex.: conector.");
        const s = talvez<ServicoNotificacoes>(ctx, "notificacoes");
        if (!s) return semServico("notificacoes");
        const texto = a.texto?.trim();
        const txt = `<b>${escapar(titulo)}</b>${texto ? `<br>${escapar(texto)}` : ""}`;
        s.criar({ txt, ...(a.rota ? { rota: a.rota } : {}), ...(a.tipo ? { tipo: a.tipo } : {}) });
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
    "Valida e registra o manifesto de um app (.lifeos/apps/<slug>/app.yaml), com a tela e o widget desenhados (vista_html, widget_html). Passe o manifesto, ou só o slug se o arquivo já foi escrito. Registrar de novo um app que existe atualiza o manifesto, o CLAUDE.md da pasta, a vista e o widget. Um app de projeto (docs/apps-projeto.md) traz o bloco projeto: { pasta (absoluta, fora do cofre, já criada), processos: [{ nome, comando (usa $PORT), porta: auto, principal, caminho, saude }], ligar_sozinho, widget, tunel }; pasta, skill e tela podem faltar. Registrar liga os processos (ligar_sozinho) e reinicia os que mudaram.",
    {
      slug: z.string().min(1),
      manifesto: z.record(z.string(), z.unknown()).optional().describe("O manifesto inteiro; sem ele, a ponte lê o app.yaml do slug"),
      claude_md: z.string().optional().describe("O CLAUDE.md da pasta do app (a ponte grava; o Claude não escreve CLAUDE.md). Num app que já existe, troca o de antes e guarda as regras ensinadas"),
      vista_html: z.string().optional().describe("A tela do app: um documento HTML completo (<!doctype html>…), até 300 KB, sem CDN. Vira .lifeos/apps/<slug>/vista.html"),
      widget_html: z.string().optional().describe("O widget do Início: um documento HTML completo, até 300 KB. Vira .lifeos/apps/<slug>/widget.html"),
    },
    async (a) =>
      protegido(async () => {
        const caminho = caminhoDoManifesto(a.slug);
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug)) return falha("slug: só minúsculas, números e hífens.");
        for (const [campo, html] of [["vista_html", a.vista_html], ["widget_html", a.widget_html]] as const) {
          const motivo = html === undefined ? null : motivoDoHtmlDaTela(campo, html);
          if (motivo) return falha(`App recusado: ${motivo}`);
        }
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
        // `vista: true` quando há vista (a que vem agora ou a que já estava gravada)
        const comVista = a.vista_html !== undefined || existsSync(join(d.raiz, caminhoDaTela(a.slug, "vista")));
        if (bruto && typeof bruto === "object" && !Array.isArray(bruto)) bruto = comVista ? { ...bruto, vista: true } : bruto;
        const v = validarManifesto(bruto);
        if (!v.ok) return falha(`Manifesto recusado: ${v.motivos.join("; ")}.`);
        if (v.manifesto.slug !== a.slug) return falha(`O slug do manifesto (${v.manifesto.slug}) não é o da pasta (${a.slug}).`);
        if (v.manifesto.projeto) {
          const motivos = motivosDoProjeto(a.slug, v.manifesto.projeto, {
            pastaDosApps: d.pastaDosApps ?? join(homedir(), "lifeos-apps"),
            raizDoCofre: d.raiz,
            ...(d.portasDaPonte ? { portasDaPonte: d.portasDaPonte } : {}),
          });
          if (motivos.length) return falha(`Manifesto recusado: ${motivos.join("; ")}.`);
        }
        // a pasta do app: não toma uma pasta de notas da pessoa, e o CLAUDE.md numa pasta que já existe é só num pedido seu
        // (um app de projeto pode não ter pasta de notas: o código mora fora do cofre)
        const pasta = v.manifesto.pasta ?? "";
        const donos = await lerDonos(d.raiz);
        const jaDoApp = !!pasta && donos.some((x) => x.slug === a.slug && x.pasta.toLowerCase() === pasta.toLowerCase());
        const pastaNoDisco = pasta ? semCaixa(d.raiz, pasta) : null;
        if (pasta && !jaDoApp && pastaNoDisco && daGavetaNotas(pasta, donos) && (await temNotas(join(d.raiz, pastaNoDisco)))) {
          return falha(
            `A pasta ${pastaNoDisco}/ é da gaveta Notas e já tem notas da pessoa: um app não toma uma pasta de notas. Use uma pasta nova (ex.: ${pasta.replace(/\/$/, "")}-app/).`,
          );
        }
        const claudeNoDisco = semCaixa(d.raiz, `${pasta}CLAUDE.md`);
        if (!pasta && a.claude_md?.trim()) return falha("claude_md é o CLAUDE.md da pasta de notas do app, e este app não tem pasta (o do código vai na pasta do projeto, com o terminal).");
        if (a.claude_md?.trim() && !claudeNoDisco && pastaNoDisco && !jaDoApp && ex.execucao.origem !== "voce") {
          return falha(`A pasta ${pastaNoDisco}/ já existe: o CLAUDE.md dela só entra num pedido da pessoa. Use uma pasta nova, ou registre sem claude_md.`);
        }
        const existia = existsSync(abs);
        // `pasta_criada` é a ponte quem marca (o que vem no manifesto não vale): só a pasta que o app criou sai com ele
        const { pasta_criada: _ignorado, ...semMarca } = v.manifesto;
        const manifesto = { ...semMarca, ...(pasta && (await pastaCriadaAoRegistrar(d.raiz, a.slug, pasta)) ? { pasta_criada: true } : {}) } as typeof v.manifesto;
        const texto = escreverYaml(manifesto);
        const cofre = talvez<ServicoCofre>(ctx, "cofre");
        await gravarNoCofre(d.raiz, cofre, caminho, texto, autor);
        d.emitir([{ tipo: "arquivo", caminho, op: existia ? "mudou" : "criou" }]);
        // a vista e o widget: um ajuste troca o arquivo (o commit da execução guarda o de antes)
        for (const [tela, html] of [["vista", a.vista_html], ["widget", a.widget_html]] as const) {
          if (html === undefined) continue;
          const arq = caminhoDaTela(a.slug, tela);
          const tinha = existsSync(join(d.raiz, arq));
          await gravarNoCofre(d.raiz, cofre, arq, html, autor);
          d.emitir([{ tipo: "arquivo", caminho: arq, op: tinha ? "mudou" : "criou" }]);
        }
        let nota = "";
        if (a.claude_md?.trim()) {
          const doApp = `${v.manifesto.pasta}CLAUDE.md`;
          const absDoApp = join(d.raiz, doApp);
          if (!dentroDoCofre(d.raiz, absDoApp)) return falha("A pasta do app sai do cofre.");
          if (existsSync(absDoApp) && existia && jaDoApp) {
            // registrar de novo o mesmo app (a pasta já é dele): o CLAUDE.md novo vale, com as regras ensinadas de antes
            const atual = await readFile(absDoApp, "utf8");
            const novo = claudeMdDoAjuste(atual, a.claude_md);
            if (novo !== atual) {
              await gravarNoCofre(d.raiz, cofre, doApp, novo, autor);
              d.emitir([{ tipo: "arquivo", caminho: doApp, op: "mudou" }]);
            }
          } else if (existsSync(absDoApp)) {
            if ((await readFile(absDoApp, "utf8")) !== a.claude_md) {
              nota = ` O ${doApp} já existia e não foi trocado (para acrescentar uma regra, use mcp__lifeos__regra_ensinar).`;
            }
          } else {
            const conteudo = a.claude_md.endsWith("\n") ? a.claude_md : a.claude_md + "\n";
            await gravarNoCofre(d.raiz, cofre, doApp, conteudo, autor);
            d.emitir([{ tipo: "arquivo", caminho: doApp, op: "criou" }]);
          }
        }
        ctx.eventos?.mudou({ recurso: "apps", id: a.slug, op: existia ? "mudou" : "criou", dado: manifesto });
        const telas = [a.vista_html !== undefined ? "a vista" : "", a.widget_html !== undefined ? "o widget" : ""].filter(Boolean).join(" e ");
        const ver = telas ? ` Confira ${telas} com mcp__lifeos__app_ver.` : "";
        // um app de projeto: a ponte liga (ligar_sozinho) e reinicia o que mudou; conta como ficou
        let doProjeto = "";
        const projetos = talvez<ServicoProjetos>(ctx, "projetos");
        if (projetos) {
          const r = await projetos.aoRegistrar(a.slug);
          if (r) {
            if (r.ligados || r.reiniciados.length) await projetos.supervisor.esperarDecidir(a.slug, PRAZO_DA_FERRAMENTA_MS);
            const e = await projetos.estado(a.slug);
            doProjeto = e ? `\n${resumoDoProjeto(e)}${r.reiniciados.length ? `\nReiniciados (mudaram): ${r.reiniciados.join(", ")}.` : ""}\nConfira com mcp__lifeos__app_ver (tela: projeto) e os logs com mcp__lifeos__app_projeto (acao: logs).` : "";
          }
        } else if (v.manifesto.projeto) doProjeto = " Os processos do app não foram ligados: o serviço de projetos não está nesta ponte.";
        return ok(`App ${existia ? "atualizado" : "registrado"}: ${v.manifesto.nome} (${caminho}${telas ? `, com ${telas}` : ""}).${nota}${ver}${doProjeto}`);
      }),
  );

  // o app novo (onda 4.1): a pasta com git e o contrato inicial, para a entrevista do /spec-plan. Livre num pedido seu;
  // numa sugestão, rotina ou tarefa, para em Aprovações (NUNCA_LIVRES: muda o LifeOS)
  const appNovo = tool(
    "app_novo",
    "Cria um app novo do LifeOS para a entrevista do /spec-plan: a pasta <pasta dos apps>/<slug>/ com git próprio, o lifeos-app.json inicial (válido pelo contrato) e spec/. Devolve a pasta: a entrevista grava spec/ e plan/ dentro dela. Recusa um slug que já existe (\"Já existe um app <Nome>\") e diz se esse app está em planejamento (aí a entrevista continua nele, de onde parou).",
    {
      nome: z.string().min(1).max(60).describe("O nome do app, como a pessoa chama (ex.: Plantas)"),
      slug: z
        .string()
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens")
        .max(40)
        .optional()
        .describe("Sem ele, sai do nome (Plantas → plantas)"),
      descricao: z.string().max(300).optional().describe("Uma frase: o que o app faz"),
    },
    async (a) =>
      protegido(async () => {
        const pastaDosApps = d.pastaDosApps ?? pastaDosAppsDoAmbiente();
        // um app de notas do cofre com o mesmo slug também ocupa o nome (o portão e a lista são de todos)
        const ocupado = (slug: string) => {
          const abs = join(d.raiz, caminhoDoManifesto(slug));
          if (!existsSync(abs)) return null;
          try {
            const m = lerYaml(readFileSync(abs, "utf8")) as { nome?: unknown } | null;
            return typeof m?.nome === "string" && m.nome.trim() ? m.nome.trim() : slug;
          } catch {
            return slug;
          }
        };
        try {
          const r = await criarAppNovo({ pastaDosApps, nome: a.nome, ...(a.slug ? { slug: a.slug } : {}), ...(a.descricao ? { descricao: a.descricao } : {}), ocupado });
          ctx.eventos?.mudou({ recurso: "apps", id: r.slug, op: "criou" });
          return ok(
            `App criado: ${r.nome} (slug ${r.slug}), em planejamento.\nPasta do app: ${r.pasta}\nGrave a especificação em ${join(r.pasta, "spec")}/ e o plano em ${join(r.pasta, "plan")}/. O lifeos-app.json já vale; a entrevista não mexe nele.`,
          );
        } catch (e) {
          if (!(e instanceof ErroDaPonte) || e.status !== 409) throw e;
          const slug = a.slug ?? slugDoNome(a.nome);
          const pasta = join(pastaDosApps, slug);
          if (emPlanejamento(pasta, slug)) {
            const etapa = etapaDoPlanejamento(pasta);
            const onde = etapa > 7 ? "o plano já está pronto" : `parou na etapa ${etapa} de 7`;
            return falha(`${e.message} Ele está em planejamento (${onde}), na pasta ${pasta}. Se a pessoa quer continuar a entrevista dele, siga nessa pasta; se é outro app, peça outro nome.`);
          }
          return falha(`${e.message} Diga isso à pessoa e peça outro nome.`);
        }
      }),
  );

  // a revisão por print: só lê (abre a origem isolada num Chromium sem janela), então é livre
  const appVer = tool(
    "app_ver",
    "Tira um print da vista (1280 px de largura, até 2400 de altura) ou do widget (o tamanho da grade do Início) de um app, como a pessoa vai ver, e lista os erros do console. Com tela: plugin, o print de um app plugin no ar (a pasta dos apps, o container), pelo portão (http://127.0.0.1:<porta dos artefatos>/apps/<slug>/<caminho>), o mesmo endereço que a pessoa abre em Apps. Com tela: projeto, o print do app de projeto no ar (o processo principal). Em plugin e projeto, caminho escolhe a rota (ex.: /, /plantas). Só lê. Sem navegador na máquina, devolve um texto dizendo isso.",
    {
      slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens"),
      tela: z.enum(["vista", "widget", "projeto", "plugin"]),
      caminho: z.string().max(400).regex(/^\/[^\s]*$/, "caminho começa com / (ex.: /, /widget)").optional().describe("Só com tela: plugin ou projeto. A rota do app, relativa à base dele (padrão: /)"),
      tema: z.enum(["claro", "escuro"]).optional(),
    },
    async (a) => {
      try {
        if (a.tela === "plugin") {
          if (!d.origemDosArtefatos) return falha("A origem isolada (o portão dos apps) não está disponível nesta ponte: não dá para tirar o print. Siga sem a revisão por print.");
          const plugins = talvez<ServicoAppsPlugin>(ctx, "apps-plugin");
          let nome = a.slug;
          if (plugins) {
            const p = await plugins.obter(a.slug);
            if (!p) return falha(`O app ${a.slug} não é um app plugin (falta a pasta com o lifeos-app.json e o infra/compose.yaml).`);
            nome = p.nome;
            if (p.estado !== "ligado") return falha(`O app ${p.nome} não está no ar (${p.estado}${p.erro ? `: ${p.erro}` : ""}). Suba com mcp__lifeos__app_subir e confira os logs que ela devolve (mais linhas com mcp__lifeos__app_logs).`);
          }
          return await verPlugin({ origem: d.origemDosArtefatos, slug: a.slug, nome, ...(a.caminho ? { caminho: a.caminho } : {}), ...(d.navegador ? { carregar: d.navegador } : {}) });
        }
        if (a.tela === "projeto") {
          const projetos = talvez<ServicoProjetos>(ctx, "projetos");
          if (!projetos) return semServico("projetos");
          const p = await projetos.estado(a.slug).catch(() => null);
          if (!p) return falha(`O app ${a.slug} não é um app de projeto (ou não existe): registre com mcp__lifeos__app_registrar e o bloco projeto.`);
          const principal = p.processos.find((x) => x.principal) ?? p.processos[0];
          if (!principal || principal.estado !== "ligado" || !principal.porta) {
            return falha(
              `O processo principal (${principal?.nome ?? "?"}) não está ligado (${principal?.estado ?? "?"}${principal?.erro ? `: ${principal.erro}` : ""}). Ligue com mcp__lifeos__app_projeto (acao: ligar) e veja os logs (acao: logs).`,
            );
          }
          // pelo portão (o mesmo endereço que a pessoa abre): `caminho` é relativo ao prefixo do app
          const noPortao = principal.url ?? `${d.origemDosArtefatos ?? "http://127.0.0.1:7731"}${baseDoProcesso(a.slug, principal)}`;
          const url = a.caminho ? `${new URL(noPortao).origin}${baseDoProcesso(a.slug, principal).replace(/\/$/, "")}${a.caminho.startsWith("/") ? "" : "/"}${a.caminho}` : noPortao;
          return await verProjeto({ url, nome: a.slug, ...(d.navegador ? { carregar: d.navegador } : {}) });
        }
        return await verApp({ origem: d.origemDosArtefatos, raiz: d.raiz, slug: a.slug, tela: a.tela, ...(a.tema ? { tema: a.tema } : {}), ...(d.navegador ? { carregar: d.navegador } : {}) });
      } catch (e) {
        return falha(`Não deu para tirar o print: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  );

  // subir um app plugin da pasta dos apps (onda 4.3, a /subir-app): avalia o contrato (simples ou guarda-chuva), gera ou
  // ajusta o infra/ (infra.ts), sobe e espera a saúde. O Docker constrói a imagem com o código do app, então é como o
  // terminal (NUNCA_LIVRES e ESPERAM_DEPOIS_DE_CONECTOR): livre só num pedido seu. `app_instalar` é o apelido da 4.2.
  const formaDoSubir = {
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens"),
    reconstruir: z.boolean().optional().describe("Refaz a imagem do zero e recria os containers (os dados ficam). Padrão: só sobe, reconstruindo o que mudou"),
    apenas_infra: z.boolean().optional().describe("Só avalia o contrato e gera ou ajusta o infra/, sem subir (para conferir o compose.yaml antes)"),
  };
  const subir = (a: { slug: string; reconstruir?: boolean | undefined; apenas_infra?: boolean | undefined }) =>
    protegido(async () => {
      const plugins = talvez<ServicoAppsPlugin>(ctx, "apps-plugin");
      if (!plugins) return semServico("apps-plugin");
      return subirAppPlugin(plugins, d.pastaDosApps ?? pastaDosAppsDoAmbiente(), a);
    });
  const appSubir = tool(
    "app_subir",
    "Sobe (ou reconstrói) um app plugin da pasta dos apps (<pasta dos apps>/<slug>/, com o lifeos-app.json): confere o contrato, avalia o app (simples, um container; ou guarda-chuva, com worker, redis ou postgres, pelos servicos e dados.banco do contrato), gera ou ajusta o infra/ (compose.yaml e Dockerfiles; um infra/ escrito à mão, sem a marca \"Gerado pelo LifeOS\", ou com \"infra\": \"manual\", fica como está), prepara o banco, roda o docker compose up --build e espera a saúde. Devolve a avaliação, o estado de cada serviço, o endereço no portão e as últimas linhas do log; se não subiu, o erro do build (a saída do docker compose) e o log. Mais linhas, por serviço: mcp__lifeos__app_logs. A tela: mcp__lifeos__app_ver (tela: plugin).",
    formaDoSubir,
    async (a) => subir(a),
  );
  const appInstalar = tool("app_instalar", "Apelido antigo de mcp__lifeos__app_subir (o mesmo comportamento): prefira app_subir.", formaDoSubir, async (a) => subir(a));

  // os logs de um app plugin, por serviço: só lê (livre sempre)
  const appLogs = tool(
    "app_logs",
    "As últimas linhas do log de um app plugin (de todos os serviços, ou só de servico: app, worker, o redis…), com a lista dos serviços. Se a última subida falhou (o build, por exemplo), traz também a saída do docker compose dessa subida, que não aparece no log dos containers. Só lê.",
    {
      slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens"),
      servico: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/, "servico: o nome de um serviço do app (ex.: app, worker)").optional().describe("Sem ele, todos os serviços"),
      linhas: z.number().int().min(1).max(2000).optional().describe("Padrão: 200"),
    },
    async (a) =>
      protegido(async () => {
        const plugins = talvez<ServicoAppsPlugin>(ctx, "apps-plugin");
        if (!plugins) return semServico("apps-plugin");
        const n = a.linhas ?? 200;
        let l: Awaited<ReturnType<ServicoAppsPlugin["logs"]>>;
        try {
          l = await plugins.logs(a.slug, n, a.servico);
        } catch (e) {
          if (!a.servico) throw e;
          // um serviço que não existe: diz quais existem
          const todos = await plugins.logs(a.slug, 1).catch(() => null);
          return falha(`Não deu para ler o log de ${a.servico}: ${(e as Error).message}${todos?.servicos.length ? `\nServiços do app: ${todos.servicos.join(", ")}.` : ""}`);
        }
        const partes = [l.servicos.length ? `Serviços do app: ${l.servicos.join(", ")}.` : "O app ainda não tem container (nunca subiu, ou o build falhou)."];
        if (l.subida?.length && !a.servico) partes.push(`A última subida falhou. A saída do docker compose (build e up), últimas ${l.subida.length} linhas:\n${l.subida.join("\n")}`);
        partes.push(l.linhas.length ? `Log ${a.servico ? `de ${a.servico}` : "de todos os serviços"} (últimas ${l.linhas.length} linhas):\n${l.linhas.join("\n")}` : `Sem linhas de log ${a.servico ? `de ${a.servico}` : "dos containers"}.`);
        return ok(partes.join("\n\n"));
      }),
  );

  // os processos de um app de projeto: só liga, desliga e lê o que já foi registrado (o comando vem do manifesto), livre
  const appProjeto = tool(
    "app_projeto",
    "Os processos de um app de projeto (docs/apps-projeto.md): estado, ligar, desligar, reiniciar (um processo ou todos) e logs (as últimas linhas; padrão 120). Ligar e reiniciar esperam o processo ficar pronto (até 45 s) e contam como ficou.",
    {
      slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens"),
      acao: z.enum(["estado", "ligar", "desligar", "reiniciar", "logs"]),
      processo: z.string().regex(/^[a-z][a-z0-9-]{0,19}$/, "processo: o nome de um processo do app").optional(),
      linhas: z.number().int().min(1).max(2000).optional(),
    },
    async (a) =>
      protegido(async () => {
        const projetos = talvez<ServicoProjetos>(ctx, "projetos");
        if (!projetos) return semServico("projetos");
        if (a.acao === "logs") {
          const { linhas } = await projetos.logs(a.slug, a.processo, a.linhas ?? 120);
          return ok(linhas.length ? linhas.map(linhaDoLog).join("\n") : "Sem linhas de log ainda (o processo não rodou desde que a ponte subiu).");
        }
        if (a.acao === "estado") {
          await projetos.sincronizar(a.slug);
          return ok(resumoDoProjeto((await projetos.estado(a.slug))!));
        }
        await projetos[a.acao](a.slug, a.processo);
        if (a.acao !== "desligar") await projetos.supervisor.esperarDecidir(a.slug, PRAZO_DA_FERRAMENTA_MS, a.processo);
        const e = (await projetos.estado(a.slug))!;
        const comErro = e.processos.filter((x) => x.estado === "erro").map((x) => x.nome);
        const logs = comErro.length ? `\nÚltimas linhas de ${comErro.join(", ")}:\n${comErro.flatMap((n) => projetos.supervisor.logs(a.slug, n, 15)).map(linhaDoLog).join("\n")}` : "";
        return ok(`${resumoDoProjeto(e)}${logs}`);
      }),
  );

  // o túnel: põe um processo do app na internet (NUNCA_LIVRES: numa rotina, para em Aprovações)
  const appTunel = tool(
    "app_tunel",
    "Põe na internet (ou tira) um app pelo túnel único do ngrok, que aponta para o portão dos apps (um domínio só para todos: https://<dominio>/apps/<slug>/…). Num app plugin, saem só as rotas.publicas do lifeos-app.json, e o app confere a chave pública (LIFEOS_CHAVE_PUBLICA, no cabeçalho X-API-Key); a resposta traz os endereços e a chave. Num app de projeto, sai o processo de tunel.processo, e a proteção é do próprio app (uma chave no cabeçalho, no .env do projeto). Sem o ngrok instalado e autenticado, diz como a pessoa faz.",
    {
      slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens"),
      ligar: z.boolean(),
    },
    async (a) =>
      protegido(async () => {
        const projetos = talvez<ServicoProjetos>(ctx, "projetos");
        const plugins = talvez<ServicoAppsPlugin>(ctx, "apps-plugin");
        // um app de projeto (o manifesto com `projeto:`) segue pelo caminho dele até a fase 6; o resto é app plugin
        const deProjeto = projetos ? await projetos.estado(a.slug).catch(() => null) : null;
        if (!deProjeto && plugins) {
          const n = await plugins.mudarInternet(a.slug, a.ligar);
          if (!a.ligar) return ok(`${n.nome} saiu da internet.`);
          if (n.ligada && n.tunel.estado === "ligado")
            return ok(
              `${n.nome} está na internet. Endereços: ${n.enderecos.join(", ")}. Chave (cabeçalho X-API-Key): ${n.chave}. Só as rotas públicas saem; o resto dá 404 de fora.${n.appLigado ? "" : " O app está desligado: ligue para ele responder."}`,
            );
          return falha(`O túnel não ligou: ${n.tunel.erro ?? "sem motivo"}`);
        }
        if (!projetos) return semServico("projetos");
        const e = await projetos.tunel(a.slug, a.ligar);
        const t = e.tunel!;
        if (!a.ligar) return ok(`${a.slug} saiu da internet (túnel desligado para este app).`);
        if (t.estado === "ligado") return ok(`Túnel ligado: ${t.url} → processo ${t.processo}. Proteja o endpoint com a chave do app (cabeçalho), e diga a URL na entrega.`);
        return falha(`O túnel não ligou (${t.estado}): ${t.erro ?? "sem motivo"}`);
      }),
  );

  const skillGravar = tool(
    "skill_gravar",
    "Grava o SKILL.md de uma skill (nova ou a versão nova de uma que existe) em .claude/skills/<nome>/. A ponte confere o cabeçalho: name igual ao nome, description, sem model/effort/hooks, e allowed-tools só com o que é livre.",
    {
      nome: z.string().min(1).describe("O nome da skill: minúsculas, números e hífens (é a pasta)"),
      conteudo: z.string().min(1).describe("O SKILL.md inteiro, com o cabeçalho entre ---"),
    },
    async (a) =>
      protegido(async () => {
        const nome = a.nome.trim().replace(/^\/+/, "");
        const v = validarSkillDoClaude(nome, a.conteudo);
        if (!v.ok) return falha(`Skill recusada: ${v.motivos.join("; ")}.`);
        const cofre = talvez<ServicoCofre>(ctx, "cofre");
        if (!cofre) return semServico("cofre");
        const caminho = caminhoDaSkill(nome);
        const existia = existsSync(join(d.raiz, caminho));
        await cofre.gravarTexto(caminho, a.conteudo, autor);
        d.emitir([{ tipo: "arquivo", caminho, op: existia ? "mudou" : "criou" }]);
        ctx.eventos?.mudou({ recurso: "skills", id: nome, op: existia ? "mudou" : "criou" });
        return ok(`Skill gravada: /${nome} (${caminho}).`);
      }),
  );

  const acaoDaRotina = z.union([z.string().min(1), z.object({ txt: z.string().optional(), ferramenta: z.string().optional() })]);
  const rotinaCriar = tool(
    "rotina_criar",
    "Cria uma rotina em .lifeos/rotinas/<id>.yaml, sempre pausada (a pessoa liga quando quiser). O terminal (Bash) não entra em coluna nenhuma: numa rotina, ele sempre para em Aprovações.",
    {
      id: z.string().optional().describe("Sem ele, sai do nome"),
      nome: z.string().min(1),
      descricao: z.string().optional(),
      skill: z.string().min(1).describe("O prompt: /nome-da-skill e, se quiser, argumentos"),
      quando: z.record(z.string(), z.unknown()).describe('{ frequencia: diaria|dias_uteis|semanal|mensal, dias?, hora: "HH:MM" }'),
      modelo: z.enum(MODELOS_DE_ROTINA).optional(),
      livre: z.array(acaoDaRotina).optional(),
      aprovacao: z.array(acaoDaRotina).optional(),
      nunca: z.array(acaoDaRotina).optional(),
      avisa: z.union([z.string(), z.array(z.string())]).optional(),
      perdida: z.enum(["rodar", "pular"]).optional(),
    },
    async (a) =>
      protegido(async () => {
        for (const col of ["livre", "aprovacao", "nunca"] as const) {
          for (const acao of a[col] ?? []) {
            const regra = regraDaAcao(acao);
            if (regra && FERRAMENTAS_DE_TERMINAL.has(regra.replace(/\(.*\)$/, "").trim())) {
              return falha(`Rotina recusada: ${regra} não entra em coluna nenhuma (numa rotina, o terminal sempre para em Aprovações).`);
            }
          }
        }
        // livre só com a lista branca (lista-branca.ts): nada de curinga, conector, publicar nem escrita fora da pasta
        const largas = (a.livre ?? []).flatMap((acao) => {
          const regra = regraDaAcao(acao);
          const m = regra ? motivoForaDaListaBranca(regra) : null;
          return m ? [m] : [];
        });
        if (largas.length) return falha(`Rotina recusada: em livre, ${largas.join("; ")}.`);
        if (a.modelo !== undefined && !(MODELOS_DE_ROTINA as readonly string[]).includes(a.modelo)) {
          return falha(`Rotina recusada: o modelo é um de ${MODELOS_DE_ROTINA.join(", ")}.`);
        }
        const { id, ...campos } = a;
        const lida = new RepositorioDeRotinas(d.raiz).criar({ ...campos, ligada: false }, id);
        d.emitir([{ tipo: "arquivo", caminho: lida.arquivo, op: "criou" }]);
        ctx.eventos?.mudou({ recurso: "rotinas", id: lida.id, op: "criou", dado: lida.dado });
        return ok(`Rotina criada, pausada: ${lida.id} (${lida.arquivo}).`);
      }),
  );

  const regraEnsinar = tool(
    "regra_ensinar",
    'Acrescenta uma regra que a pessoa ensinou na seção "Regras ensinadas" do CLAUDE.md de uma pasta (ex.: email). Uma linha.',
    { pasta: z.string().min(1).describe("A pasta no cofre, ex.: email"), texto: z.string().min(1).max(300).describe("A regra, em uma linha") },
    async (a) =>
      protegido(async () => {
        const pasta = a.pasta.trim().replace(/^\.\//, "").replace(/\/+$/, "");
        if (!pasta || pasta === "." || pasta.split("/").some((p) => p === "" || p.startsWith("."))) {
          return falha("Pasta inválida: use uma pasta do cofre (ex.: email), sem pastas ocultas.");
        }
        const caminho = `${pasta}/CLAUDE.md`;
        const abs = join(d.raiz, caminho);
        const alvo = dentroDoCofre(d.raiz, abs);
        if (!alvo || alvo.relativo !== caminho) return falha("Essa pasta sai do cofre.");
        const linha = `- ${hojeEm(d.fuso)} · ${a.texto.replace(/\s+/g, " ").replace(/<!--|-->/g, "").trim()}`;
        const existia = existsSync(abs);
        const atual = existia ? await readFile(abs, "utf8") : `# ${pasta}\n`;
        const novo = acrescentarRegra(atual, linha);
        const cofre = talvez<ServicoCofre>(ctx, "cofre");
        if (cofre) await cofre.gravarTexto(caminho, novo, autor);
        else {
          await mkdir(dirname(abs), { recursive: true });
          await writeFile(abs, novo, "utf8");
        }
        d.emitir([{ tipo: "arquivo", caminho, op: existia ? "mudou" : "criou" }]);
        return ok(`Regra guardada em ${caminho}.`);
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
        // a execução que chama vai junto: a ponte só aceita as ações enviadas a ela
        s.resultado({ id: a.id, ok: a.ok, ...(a.externo_id ? { externo_id: a.externo_id } : {}), ...(a.erro ? { erro: a.erro } : {}) }, ex.execucao.id);
        return ok(`Ação ${a.id}: ${a.ok ? "aplicada" : "falhou"}.`);
      }),
  );

  const publicar = tool(
    "publicar_artefato",
    "Publica o retrato revisado de um artefato por link (gist secreto). Sempre para em Aprovações com a prévia e a revisão de privacidade, mesmo num pedido da pessoa.",
    {
      slug: z.string().min(1),
      versao: z.number().int().positive().optional(),
      html: z.string().min(1).describe("O HTML inteiro do retrato revisado: é o que a prévia de Aprovações mostra e o que sai (a ponte grava como publico-vN.html depois da aprovação)"),
      para: z.string().optional().describe('Para quem; vazio é "quem tiver o link"'),
      validade: z.string().optional().describe("7 dias, 30 dias ou sem prazo"),
      revisao: z.array(z.string()).optional().describe("A revisão de privacidade: o que saiu, o que ficou e por quê"),
    },
    async (a) =>
      protegido(async () => {
        // só passa o HTML que foi aprovado em Aprovações nesta execução (a licença é do hash dele, com o slug)
        if (typeof a.html !== "string" || !a.html.trim()) return falha("Publicar exige o HTML do retrato revisado no campo html. Nada saiu.");
        if (!d.licencas.gastar("mcp__lifeos__publicar_artefato", { slug: a.slug, html: a.html })) {
          return falha("Publicar exige a revisão aprovada em Aprovações, com este HTML exato, e ela não aconteceu. Nada saiu.");
        }
        const r = await publicarArtefato(
          { raiz: d.raiz, exec: d.exec, ...(talvez<ServicoCofre>(ctx, "cofre") ? { cofre: talvez<ServicoCofre>(ctx, "cofre") } : {}), ...(ctx.db ? { db: ctx.db } : {}), autor },
          { slug: a.slug, ...(a.versao ? { versao: a.versao } : {}), html: a.html },
        );
        d.emitir([{ tipo: "arquivo", caminho: `artefatos/${a.slug}/artefato.md`, op: "mudou" }]);
        ctx.eventos?.mudou({ recurso: "artefatos", id: a.slug, op: "mudou", dado: { publicado: r.url, publicado_versao: r.versao } });
        return ok(`Publicado: ${r.url} (v${r.versao}, ${r.arquivo}).`);
      }),
  );

  // a pessoa mandou excluir: vai para a lixeira (restaurável), pelo mesmo caminho da tela. Numa rotina, para em
  // Aprovações (NUNCA_LIVRES). Nunca um `rm`: o LifeOS não apaga de vez.
  const lixeira = tool(
    "lixeira",
    "Exclui o que a pessoa pediu para excluir, mandando para a lixeira do LifeOS (dá para restaurar em Memória › Lixeira). Use só quando ela pediu. tipo: nota ou pasta (caminho no cofre), app (slug: o app inteiro, com a pasta, a skill e as rotinas), rotina (id), skill (nome), tarefa (id), evento (id; num evento do Google, vai pela fila de ações).",
    {
      tipo: z.enum(["nota", "pasta", "app", "rotina", "skill", "tarefa", "evento"]),
      alvo: z.string().min(1).describe("O caminho, o slug, o id ou o nome"),
      escopo: z.enum(["este", "seguintes", "todos"]).optional().describe("Num evento que se repete"),
      ocorrencia: z.string().optional().describe("Num evento que se repete: a data AAAA-MM-DD da ocorrência"),
    },
    async (a) =>
      protegido(async () => {
        const alvo = a.alvo.trim().replace(/^\/+/, "");
        const cofre = talvez<ServicoCofre & { relativo?(c: string): string; donoApp?(c: string): Promise<string | null> }>(ctx, "cofre");
        if (a.tipo === "nota" || a.tipo === "pasta") {
          if (!cofre) return semServico("cofre");
          if (alvo.split("/").some((p) => p.startsWith(".") || p === "..")) return falha("Isso não é uma nota: para um app, uma rotina ou uma skill, use o tipo certo.");
          const rel = cofre.relativo ? cofre.relativo(alvo) : alvo.replace(/\/+$/, "");
          if (!rel) return falha("A raiz do cofre não vai para a lixeira.");
          // a mesma conferência da rota /api/excluir: pasta fixa e CLAUDE.md nunca saem; a nota de um app pode sair
          // (a pessoa pediu, a nota é dela), a pasta do app não (é o app inteiro: tipo app)
          if (ehClaudeMd(rel)) return falha("O CLAUDE.md é as regras da pasta: ele não vai para a lixeira por aqui. Se a pessoa quer mudar as regras, diga isso na entrega.");
          const st = await stat(cofre.resolver(rel)).catch(() => null);
          const ehPasta = st?.isDirectory() ?? false;
          if (st && ehPasta !== (a.tipo === "pasta")) return falha(ehPasta ? `${rel} é uma pasta: use o tipo pasta.` : `${rel} não é uma pasta: use o tipo nota.`);
          await conferirMexer(cofre, rel, { estrutura: true, mesmoAssim: a.tipo === "nota" });
          const r = await cofre.excluir(rel, autor);
          return ok(`Foi para a lixeira: ${rel} (item ${r.idLixeira}). Dá para restaurar em Memória › Lixeira.`);
        }
        if (a.tipo === "app") {
          const apps = talvez<{
            excluir(slug: string, autor?: unknown): Promise<{ lixeira: Array<{ caminho: string }>; notas?: number; ficaram?: Array<{ caminho: string; motivo: string }> }>;
          }>(ctx, "apps");
          if (!apps) return semServico("apps");
          const r = await apps.excluir(alvo.replace(/\/+$/, ""), autor);
          const junto = r.notas ? ` (com ${r.notas} ${r.notas === 1 ? "nota" : "notas"} da pasta)` : "";
          const ficou = r.ficaram?.length ? ` Ficaram: ${r.ficaram.map((x) => `${x.caminho} (${x.motivo})`).join("; ")}.` : "";
          return ok(`App excluído: foram para a lixeira ${r.lixeira.map((x) => x.caminho).join(", ") || "nada (já não havia arquivos)"}${junto}.${ficou} Dá para restaurar em Memória › Lixeira.`);
        }
        if (a.tipo === "rotina") {
          if (!cofre) return semServico("cofre");
          const id = alvo.replace(/\.ya?ml$/, "").split("/").pop()!;
          if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return falha("Rotina: o id em minúsculas, com hífens.");
          const arquivo = new RepositorioDeRotinas(d.raiz).arquivoNoCofre(id);
          if (!arquivo) return falha(`Não achei a rotina ${id}.`);
          const r = await cofre.excluir(arquivo, autor);
          (ctx.servicos.get("agendador") as { recarregar?: (f?: boolean) => unknown } | undefined)?.recarregar?.(true);
          ctx.eventos?.mudou({ recurso: "rotinas", id, op: "removeu" });
          return ok(`Rotina ${id} foi para a lixeira (item ${r.idLixeira}).`);
        }
        if (a.tipo === "skill") {
          if (!cofre) return semServico("cofre");
          const nome = alvo.replace(/^\//, "").split("/")[0]!;
          if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(nome)) return falha("Skill: o nome em minúsculas, com hífens.");
          if (SKILLS_DE_MANUTENCAO.has(`/${nome}`)) return falha(`/${nome} é uma skill de manutenção do LifeOS (a agenda e o e-mail dependem dela): ela não sai.`);
          const r = await cofre.excluir(`.claude/skills/${nome}`, autor);
          ctx.eventos?.mudou({ recurso: "skills", id: nome, op: "removeu" });
          return ok(`Skill /${nome} foi para a lixeira (item ${r.idLixeira}).`);
        }
        if (a.tipo === "tarefa") {
          const s = talvez<{ excluir(id: string, autor?: unknown): Promise<{ idLixeira: string }> }>(ctx, "tarefas");
          if (!s || typeof s.excluir !== "function") return semServico("tarefas");
          const r = await s.excluir(alvo, autor);
          return ok(`Tarefa ${alvo} foi para a lixeira (item ${r.idLixeira}).`);
        }
        const ag = talvez<{ excluir(id: string, op?: { escopo?: string; ocorrencia?: string }, autor?: unknown): Promise<Record<string, unknown>> }>(ctx, "agenda");
        if (!ag) return semServico("agenda");
        const r = await ag.excluir(alvo, { ...(a.escopo ? { escopo: a.escopo } : {}), ...(a.ocorrencia ? { ocorrencia: a.ocorrencia } : {}) }, autor);
        return ok(r.pendente ? `Evento ${alvo}: a exclusão foi para a fila do Google (ação ${String(r.acao)}); o LifeOS aplica e avisa.` : `Evento ${alvo} foi para a lixeira.`);
      }),
  );

  let chamadasDoEspelho = 0;
  const espelhoAgenda = tool(
    "espelho_agenda_gravar",
    "Só no /espelhar-agenda, depois de consultar o Google Agenda (list_calendars e list_events): grava o espelho em agenda/espelho/AAAA-MM.json. A ponte lê as respostas do Google desta sessão (também as guardadas em arquivo, que você não precisa ler) e converte cada evento, com o link da chamada. Não copie eventos: só chame esta ferramenta.",
    {},
    async () =>
      protegido(async () => {
        if (![ex.execucao.fluxo, ex.pedido.pedido].some((x) => (x ?? "").trim().split(/\s+/)[0] === "/espelhar-agenda"))
          return falha("Esta ferramenta é só do /espelhar-agenda.");
        // o espelho abre sempre uma sessão nova: numa conversa retomada, respostas antigas (outras janelas) entrariam junto
        if (ex.pedido.sessao) return falha("O /espelhar-agenda roda numa sessão nova; numa conversa retomada, esta ferramenta não grava.");
        const cofre = talvez<ServicoCofre>(ctx, "cofre");
        if (!cofre) return semServico("cofre");
        const sessao = d.sessao?.() ?? ex.sessaoDoClaude;
        // a pasta do projeto no Claude Code é a do caminho real do cofre (com os links resolvidos), como no gancho
        const raizReal = realDoCofre(d.raiz);
        const arquivo = sessao ? transcricaoDaSessao(raizReal, sessao, d.home, d.env) : null;
        if (!sessao || !arquivo) return falha("A ponte ainda não sabe a sessão desta execução. Não grave à mão: pare, e o espelho anterior continua valendo.");
        const fuso = d.fuso ?? "America/Sao_Paulo";
        // a transcrição está em dia quando já traz esta chamada: tudo o que veio antes dela já foi gravado
        chamadasDoEspelho++;
        let linhas: string[] = [];
        for (let i = 0; i < 20; i++) {
          linhas = existsSync(arquivo) ? readFileSync(arquivo, "utf8").split("\n") : [];
          if (linhas.filter((l) => l.includes('"name":"mcp__lifeos__espelho_agenda_gravar"')).length >= chamadasDoEspelho) break;
          await new Promise((ok) => setTimeout(ok, 250));
        }
        const r = respostasDaTranscricao(linhas, { raiz: raizReal, sessao, agora: Date.now(), fuso, ...(d.home ? { home: d.home } : {}), ...(d.env ? { env: d.env } : {}) });
        if (!r.consultas.length) return falha("Não achei nenhuma resposta do list_events nesta sessão. Consulte os eventos de cada agenda primeiro e chame esta ferramenta de novo.");
        const faltam = paginasQueFaltam(r);
        if (faltam.length)
          return falha(`Faltam páginas: ${faltam.map((f) => `${f.agenda} (pageToken ${f.pageToken})`).join("; ")}. Chame list_events de novo com esse pageToken (e a mesma janela) e depois esta ferramenta.`);
        // na fila das escritas do espelho: uma mudança ao vivo (o chat mexeu no Google) não se perde entre ler e gravar,
        // e a que veio depois desta cópia começar (ela pode ter lido o Google antes) vai por cima de novo
        const espelhos = talvez<ServicoEspelhos>(ctx, "espelhos");
        const gravar = async () => {
          const anteriores = new Map<string, ArquivoDoMes | null>();
          for (const mes of mesesDasConsultas(r, fuso)) {
            try {
              anteriores.set(mes, JSON.parse(await cofre.lerTexto(`agenda/espelho/${mes}.json`)) as ArquivoDoMes);
            } catch {
              anteriores.set(mes, null);
            }
          }
          const arquivos = montarEspelho(r, anteriores, new Date().toISOString(), fuso);
          for (const [mes, a] of arquivos) {
            const caminho = `agenda/espelho/${mes}.json`;
            await cofre.gravarTexto(caminho, JSON.stringify(a, null, 2) + "\n", autor);
            d.emitir([{ tipo: "arquivo", caminho, op: anteriores.get(mes) ? "mudou" : "criou" }]);
          }
          await espelhos?.reaplicarAoVivo?.(ex.execucao.inicio, autor);
          return arquivos;
        };
        const arquivos = espelhos?.naFilaDaAgenda ? await espelhos.naFilaDaAgenda(gravar) : await gravar();
        let eventos = 0;
        let comLink = 0;
        for (const a of arquivos.values()) {
          eventos += a.eventos.length;
          comLink += a.eventos.filter((e) => typeof e.link === "string" && e.link).length;
        }
        const agendas = new Set(r.consultas.map((c) => c.agenda)).size;
        const falhas = r.falhas.length ? ` Não deu para ler: ${[...new Set(r.falhas)].join(", ")}.` : "";
        return ok(`Espelho gravado: ${arquivos.size} mês(es) (${[...arquivos.keys()].join(", ")}), ${eventos} evento(s), ${comLink} com link de chamada, de ${agendas} agenda(s).${falhas}`);
      }),
  );

  return [entregar, notificar, propor, tarefasCriar, tarefasAtualizar, appRegistrar, appNovo, appVer, appSubir, appInstalar, appLogs, appProjeto, appTunel, skillGravar, rotinaCriar, regraEnsinar, acaoResultado, publicar, lixeira, espelhoAgenda, ...ferramentasDosDadosDeApp(d), ...ferramentasDeLeitura(d)];
}

// ------------------------------------------------------------------ o Claude dentro dos apps plugin (onda 5.1)

/** As ferramentas sobre o banco de um app plugin (a lógica está em apps/claude-app.ts). */
export const FERRAMENTAS_DOS_DADOS_DE_APP = ["app_esquema", "app_consultar", "app_alterar"];

function ferramentasDosDadosDeApp(d: DependenciasDasFerramentas): SdkMcpToolDefinition<any>[] {
  const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens").describe("O slug do app plugin");
  const pastas = (): PastasDoClaude | null => (d.pastaDosApps && d.pastaDeDados ? { pastaDosApps: d.pastaDosApps, pastaDeDados: d.pastaDeDados } : null);
  const semPastas = () => falha("A ponte não sabe onde ficam os apps plugin nesta execução. Não tente de outro jeito: diga isso na entrega.");
  const comApp = async (f: () => Promise<Resultado> | Resultado): Promise<Resultado> => {
    try {
      return await f();
    } catch (e) {
      return falha(e instanceof ErroDoApp ? e.message : `Falhou: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const appEsquema = tool(
    "app_esquema",
    "As tabelas de um app plugin (colunas e quantidade de linhas). Sem slug, lista os apps instalados e o banco de cada um. Só lê. Por enquanto, ainda só SQLite (TinyDB e Postgres vêm depois).",
    { slug: slug.optional() },
    async (a) =>
      comApp(() => {
        const p = pastas();
        if (!p) return semPastas();
        if (!a.slug) {
          const apps = listarAppsDoClaude(p);
          if (!apps.length) return ok("Nenhum app plugin instalado.");
          return ok(apps.map((x) => `- ${x.nome} (${x.slug}): banco ${x.banco}${x.banco !== "sqlite" && x.banco !== "nenhum" ? " (ainda só SQLite nas ferramentas)" : ""}. Pasta: ${x.pasta}`).join("\n"));
        }
        const app = exigirAppSqlite(p, a.slug);
        return ok(esquemaEmTexto(app, esquemaDoApp(app)));
      }),
  );

  const appConsultar = tool(
    "app_consultar",
    `Consulta o banco de um app plugin só para leitura: um SELECT (ou WITH … SELECT, ou PRAGMA table_info(tabela)), até ${LIMITE_DE_LINHAS} linhas, com tempo máximo de 5 s. Veja as tabelas antes com mcp__lifeos__app_esquema. Ainda só SQLite.`,
    { slug, sql: z.string().min(1).max(20_000).describe("Um comando SQL que só lê") },
    async (a) =>
      comApp(async () => {
        const p = pastas();
        if (!p) return semPastas();
        const app = exigirAppSqlite(p, a.slug);
        const r = await consultarApp(app, a.sql);
        const n = r.linhas.length;
        const cab = `${n} linha(s)${r.cortada ? ` (cortada em ${LIMITE_DE_LINHAS}: há mais; use LIMIT, um filtro ou count(*))` : ""}.`;
        return ok(`${cab}\n${tabelaEmTexto(r.linhas, r.colunas)}`);
      }),
  );

  // a regra de quem para em Aprovações é a da ponte (NUNCA_LIVRES e ESPERAM_DEPOIS_DE_CONECTOR): aqui o comando já passou
  const appAlterar = tool(
    "app_alterar",
    "Muda os dados de um app plugin: um INSERT, UPDATE ou DELETE (sem RETURNING), numa transação. Num pedido da pessoa, roda; numa sugestão, rotina ou tarefa, ou depois de ler um conector, para em Aprovações com a prévia das linhas afetadas. Confira as linhas antes com mcp__lifeos__app_consultar. Ainda só SQLite.",
    { slug, sql: z.string().min(1).max(20_000).describe("Um INSERT, UPDATE ou DELETE") },
    async (a) =>
      comApp(() => {
        const p = pastas();
        if (!p) return semPastas();
        const app = exigirAppSqlite(p, a.slug);
        const r = alterarApp(app, a.sql);
        const verbo = r.tipo === "INSERT" ? "entraram" : r.tipo === "UPDATE" ? "mudaram" : "saíram";
        return ok(`Feito no app ${app.nome}, tabela ${r.tabela}: ${r.afetadas} linha(s) ${verbo}.${r.afetadas ? `\n${tabelaEmTexto(r.linhas, undefined, LINHAS_NA_PREVIA)}` : ""}`);
      }),
  );

  return [appEsquema, appConsultar, appAlterar];
}

// ------------------------------------------------------------------ ler tarefas, hábitos e foco (onda 6.5)

/**
 * Desde as ondas 6.3 e 6.4, tarefas, hábitos e foco moram no banco do LifeOS (`lifeos.db`), e não mais em notas: as
 * skills leem por estas ferramentas, que só leem (`SEMPRE_LIVRES`). A lógica é a dos serviços de domínio
 * (dominio/tarefas.ts, habitos.ts e foco.ts), os mesmos da API HTTP.
 */
export const FERRAMENTAS_DE_LEITURA = ["tarefas_listar", "habitos_listar", "foco_listar"];

const dataAaaaMmDd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data no formato AAAA-MM-DD");
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const NOMES_DOS_DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

function ferramentasDeLeitura(d: DependenciasDasFerramentas): SdkMcpToolDefinition<any>[] {
  const { ctx } = d;
  const hoje = () => hojeEm(d.fuso);

  const tarefasListar = tool(
    "tarefas_listar",
    "Lista as tarefas do LifeOS (elas moram no banco, não em notas: não leia tarefas/ do cofre). Só lê. Padrão: as abertas, das com prazo mais cedo (atrasadas primeiro) às sem prazo. Cada linha traz o id, para mcp__lifeos__tarefas_atualizar.",
    {
      estado: z.enum(["abertas", "feitas", "todas"]).optional().describe("abertas (padrão), feitas ou todas; descartadas nunca entram"),
      prazo_ate: dataAaaaMmDd.optional().describe("Só as com prazo até esta data (AAAA-MM-DD), atrasadas incluídas; sem prazo ficam de fora"),
      prazo_de: dataAaaaMmDd.optional().describe("Só as com prazo a partir desta data (AAAA-MM-DD)"),
      feitas_desde: dataAaaaMmDd.optional().describe("Só as concluídas a partir desta data (AAAA-MM-DD), ex.: hoje"),
      lista: z.string().optional().describe('O id da lista (a pasta), ex.: casa; "caixa-de-entrada" para as sem lista'),
      texto: z.string().optional().describe("Procura no título, na descrição e nas tags (sem diferença de acento e maiúscula)"),
      limite: z.number().int().positive().max(500).optional().describe("Quantas no máximo (padrão 100)"),
    },
    async (a) =>
      protegido(async () => {
        const s = talvez<LeitorDeTarefas>(ctx, "tarefas");
        if (!s || typeof s.listar !== "function") return semServico("tarefas");
        const estado = a.estado ?? "abertas";
        let r = (await s.listar({ ...(a.lista ? { lista: a.lista } : {}), ...(estado === "todas" ? {} : { feita: estado === "feitas" }) })).filter((t) => !t.descartada);
        if (a.prazo_ate) r = r.filter((t) => t.data && t.data <= a.prazo_ate!);
        if (a.prazo_de) r = r.filter((t) => t.data && t.data >= a.prazo_de!);
        if (a.feitas_desde) r = r.filter((t) => t.feita && t.feita_em && t.feita_em.slice(0, 10) >= a.feitas_desde!);
        if (a.texto?.trim()) {
          const q = semAcento(a.texto.trim());
          r = r.filter((t) => semAcento([t.titulo, t.desc, ...t.tags].join(" ")).includes(q));
        }
        r.sort(
          (x, y) =>
            (x.data ?? "9999").localeCompare(y.data ?? "9999") ||
            (x.hora ?? "99").localeCompare(y.hora ?? "99") ||
            y.prioridade - x.prioridade ||
            String(x.id).localeCompare(String(y.id), "pt-BR", { numeric: true }),
        );
        if (!r.length) return ok("Nenhuma tarefa com esses filtros.");
        const limite = a.limite ?? 100;
        const h = hoje();
        const linhas = r.slice(0, limite).map((t) => {
          const partes = [`- [${t.feita ? "x" : " "}] ${t.id} · ${t.titulo || "(sem título)"}`, `lista ${t.lista}`];
          if (t.data) partes.push(`prazo ${t.data}${t.hora ? ` ${t.hora}` : ""}${t.duracao ? ` (${t.duracao} min)` : ""}${!t.feita && t.data < h ? " (atrasada)" : ""}`);
          if (t.prioridade) partes.push(`prioridade ${t.prioridade}`);
          if (t.repete) partes.push(`repete ${t.repete}`);
          if (t.tags.length) partes.push(`tags ${t.tags.join(", ")}`);
          if (t.subtarefas.length) partes.push(`subtarefas ${t.subtarefas.filter((x) => x.feita).length}/${t.subtarefas.length}`);
          if (t.skill) partes.push(`skill ${t.skill}`);
          if (t.feita && t.feita_em) partes.push(`feita em ${t.feita_em.slice(0, 16).replace("T", " ")}`);
          const desc = t.desc.replace(/\s+/g, " ").trim();
          return partes.join(" · ") + (desc ? `\n  ${desc.length > 200 ? `${desc.slice(0, 200)}…` : desc}` : "");
        });
        const cab = `${r.length} tarefa(s)${r.length > limite ? ` (mostrando ${limite}; use um filtro ou limite)` : ""}. Hoje é ${h}.`;
        return ok(`${cab}\n${linhas.join("\n")}`);
      }),
  );

  const habitosListar = tool(
    "habitos_listar",
    "Lista os hábitos do LifeOS com a sequência e os check-ins dos últimos dias (eles moram no banco, não em notas: não leia habitos/registro.jsonl). Só lê.",
    {
      dias: z.number().int().positive().max(120).optional().describe("Quantos dias de check-ins, contando hoje (padrão 7)"),
      arquivados: z.boolean().optional().describe("Incluir os arquivados (padrão: não)"),
    },
    async (a) =>
      protegido(async () => {
        const s = talvez<LeitorDeHabitos>(ctx, "habitos");
        if (!s || typeof s.listar !== "function") return semServico("habitos");
        const op = { arquivados: a.arquivados ?? false };
        const dias = a.dias ?? 7;
        const [lista, hist] = await Promise.all([s.listar(op), s.historico(dias, op)]);
        if (!lista.length) return ok("Nenhum hábito cadastrado.");
        const blocos = lista.map((x) => {
          const quando = x.dias ? x.dias.map((i) => NOMES_DOS_DIAS[i]).join(", ") : x.repete === "uteis" ? "dias úteis" : "todo dia";
          const partes = [`- ${x.nome} (${x.id})`];
          if (x.meta) partes.push(`meta ${x.meta}`);
          partes.push(quando + (x.inicio ? ` às ${x.inicio}` : ""));
          partes.push(`sequência ${x.numeros.atual} (melhor ${x.numeros.melhor})`);
          partes.push(`no mês ${x.numeros.taxa}%`);
          partes.push(`hoje: ${x.hoje ? "feito" : x.hojeEDia ? "ainda não" : "não é dia"}`);
          if (x.pausado) partes.push("pausado");
          if (x.arquivado) partes.push("arquivado");
          const ds = hist[x.id] ?? [];
          const grade = ds.map((g) => (g.valor > 0 ? "x" : g.conta ? "." : "-")).join("");
          const valores = ds.filter((g) => g.valor > 0 && (x.metaNum !== null || g.valor !== 1)).map((g) => `${g.data.slice(5)}=${g.valor}`);
          const feitos = ds.filter((g) => g.valor > 0).map((g) => g.data.slice(5));
          return [
            partes.join(" · "),
            `  ${grade}  (${ds[0]?.data ?? ""} a ${ds.at(-1)?.data ?? ""})`,
            `  feitos: ${feitos.length ? feitos.join(", ") : "nenhum"}${valores.length ? ` · valores: ${valores.join(", ")}` : ""}`,
          ].join("\n");
        });
        return ok(`${lista.length} hábito(s). Últimos ${dias} dia(s), um caractere por dia, do mais antigo a hoje: x feito, . faltou, - não era dia.\n${blocos.join("\n")}`);
      }),
  );

  const focoListar = tool(
    "foco_listar",
    "Lista as sessões de foco (pomodoro e cronômetro) num período, com os totais (elas moram no banco, não em notas: não leia foco/registro.jsonl). Só lê. Sem datas, só hoje.",
    {
      de: dataAaaaMmDd.optional().describe("Primeiro dia (AAAA-MM-DD); sem ele, o mesmo que ate, ou hoje"),
      ate: dataAaaaMmDd.optional().describe("Último dia (AAAA-MM-DD); sem ele, o mesmo que de, ou hoje"),
    },
    async (a) =>
      protegido(async () => {
        const s = talvez<LeitorDeFoco>(ctx, "foco");
        if (!s || typeof s.listar !== "function") return semServico("foco");
        if (a.de && a.ate && a.de > a.ate) return falha("de precisa ser antes de ate.");
        const de = a.de ?? a.ate ?? hoje();
        const ate = a.ate ?? a.de ?? hoje();
        const r = await s.listar(de, ate);
        const sessoes = [...r.sessoes].sort((x, y) => Date.parse(x.inicio) - Date.parse(y.inicio));
        const minutos = sessoes.reduce((t, x) => t + x.min, 0);
        const pomos = sessoes.filter((x) => x.tipo === "pomo").length;
        const porDia = new Map<string, number>();
        for (const x of sessoes) porDia.set(x.data, (porDia.get(x.data) ?? 0) + x.min);
        const periodo = de === ate ? de : `${de} a ${ate}`;
        const cab = [
          `Foco em ${periodo}: ${sessoes.length} sessão(ões), ${minutos} min, ${pomos} pomodoro(s).`,
          `Dias seguidos com foco até hoje: ${r.total.sequencia}. De sempre: ${r.total.minutos} min em ${r.total.pomos} pomodoro(s).`,
        ];
        if (!sessoes.length) return ok(cab.join("\n"));
        if (porDia.size > 1) cab.push(`Por dia: ${[...porDia].map(([dia, m]) => `${dia} ${m} min`).join(", ")}.`);
        const linhas = sessoes.map((x) => `- ${x.data} ${x.ini} · ${x.min} min · ${x.modo === "pomodoro" ? "pomodoro" : "cronômetro"}${x.tarefa ? ` · tarefa ${x.tarefa}` : ""}`);
        return ok(`${cab.join("\n")}\n${linhas.join("\n")}`);
      }),
  );

  return [tarefasListar, habitosListar, focoListar];
}

/** Quantas linhas da saída do docker compose (o erro do build) vão na resposta do `app_subir` (o resto, no `app_logs`). */
export const LINHAS_DA_SUBIDA_NA_RESPOSTA = 60;

/** Um serviço da infra em poucas palavras: `app (o servidor do app, python, com ffmpeg)`. */
function descreverServico(s: ServicoDaInfra): string {
  const extras = [s.tipo === "redis" || s.tipo === "postgres" ? s.tipo : s.estatico ? "estático" : s.runtime, s.ferramentas.length ? `com ${s.ferramentas.join(", ")}` : ""].filter(Boolean);
  return `${s.nome} (${[s.descricao, ...extras].filter(Boolean).join(", ")})`;
}

/**
 * O `app_subir` (onda 4.3): confere o contrato, avalia (simples ou guarda-chuva), gera ou ajusta o `infra/`
 * (`prepararInfra`), sobe pelo serviço `apps-plugin`, espera a saúde e conta tudo, com o erro do build se falhou.
 */
export async function subirAppPlugin(
  plugins: Pick<ServicoAppsPlugin, "ligar" | "reconstruir" | "obter" | "logs">,
  pastaDosApps: string,
  a: { slug: string; reconstruir?: boolean | undefined; apenas_infra?: boolean | undefined },
  prazoMs = PRAZO_DA_FERRAMENTA_MS,
): Promise<Resultado> {
  const pasta = join(pastaDosApps, a.slug);
  let texto: string;
  try {
    texto = readFileSync(join(pasta, NOME_DO_CONTRATO), "utf8");
  } catch {
    return falha(`Nenhum app em ${pasta} (falta o ${NOME_DO_CONTRATO}). Um app novo começa pela entrevista do /spec-plan; um projeto que já existe é copiado para essa pasta e ganha o contrato (a skill /subir-app diz como).`);
  }
  const c = validarContrato(texto, a.slug);
  if (!c.ok) return falha(`O ${NOME_DO_CONTRATO} de ${a.slug} não vale:\n- ${c.motivos.join("\n- ")}\nCorrija e chame de novo.`);
  const contrato = c.contrato;
  const ss = servicosDaInfra(contrato);
  const tipo = ss.length > 1 ? `guarda-chuva, ${ss.length} serviços: ${ss.map(descreverServico).join("; ")}` : `simples, um serviço: ${descreverServico(ss[0]!)}`;
  const banco = contrato.dados.banco === "nenhum" ? "sem banco" : `banco ${contrato.dados.banco}`;
  let infra: string;
  try {
    const r = prepararInfra(pasta, contrato);
    infra =
      r.decisao === "manter"
        ? `mantido como está (${contrato.infra === "manual" ? '"infra": "manual" no contrato' : `o ${ARQUIVO_COMPOSE} foi escrito à mão, sem a marca "Gerado pelo LifeOS"`}); o LifeOS não mexe`
        : r.escritos.length
          ? `gerado pelo LifeOS a partir do contrato (escreveu ${r.escritos.join(", ")})`
          : "gerado pelo LifeOS, já em dia com o contrato (nada mudou)";
  } catch (e) {
    return falha(`Avaliação: ${tipo}; ${banco}.\nNão deu para gerar o infra/ (${ARQUIVO_COMPOSE} e os Dockerfiles): ${(e as Error).message}. Ajuste o ${NOME_DO_CONTRATO} (ou escreva o infra/ à mão) e chame de novo.`);
  }
  const avaliacao = `Avaliação: ${tipo}; ${banco}${contrato.dados.arquivos ? ", com pasta de arquivos" : ""}.\nInfra: ${infra}.`;
  if (a.apenas_infra) return ok(`${contrato.nome}: não subiu (apenas_infra).\n${avaliacao}\nPara subir: mcp__lifeos__app_subir sem apenas_infra.`);

  const saidaDaSubida = (l: { subida?: string[] } | null) =>
    l?.subida?.length ? `\nA saída do docker compose (o erro do build ou da subida), últimas ${Math.min(l.subida.length, LINHAS_DA_SUBIDA_NA_RESPOSTA)} linhas:\n${l.subida.slice(-LINHAS_DA_SUBIDA_NA_RESPOSTA).join("\n")}` : "";
  let e: Awaited<ReturnType<ServicoAppsPlugin["ligar"]>>;
  try {
    e = a.reconstruir ? await plugins.reconstruir(a.slug, { esperar: true }) : await plugins.ligar(a.slug, { esperar: true });
  } catch (err) {
    const l = await plugins.logs(a.slug, 200).catch(() => null);
    return falha(`${contrato.nome}: não subiu. ${(err as Error).message}\n${avaliacao}${saidaDaSubida(l)}\nCorrija e chame de novo.`);
  }
  // a verificação de saúde: espera o app e cada serviço saírem de "ligando", até o prazo
  const fim = Date.now() + prazoMs;
  const ligando = (x: typeof e) => x.estado === "ligando" || (x.servicos ?? []).some((s) => s.estado === "ligando");
  while (ligando(e) && Date.now() < fim) {
    await new Promise((r) => setTimeout(r, 1000));
    e = (await plugins.obter(a.slug).catch(() => null)) ?? e;
  }
  const bem = e.estado === "ligado";
  const l = await plugins.logs(a.slug, bem ? 15 : 40).catch(() => null);
  const servicos = (e.servicos ?? []).length > 1 ? `\nServiços: ${e.servicos.map((s) => `${s.nome} ${s.estado}${s.erro ? ` (${s.erro})` : ""}`).join("; ")}.` : "";
  const log = l?.linhas.length ? `\nÚltimas linhas do log:\n${l.linhas.join("\n")}` : "\nSem linhas de log.";
  const depois = bem
    ? "\nConfira a tela com mcp__lifeos__app_ver (tela: plugin); mais linhas do log, por serviço, com mcp__lifeos__app_logs."
    : ligando(e)
      ? "\nAinda subindo depois do prazo: confira de novo com mcp__lifeos__app_logs e mcp__lifeos__app_ver em instantes."
      : "\nCorrija pelo erro acima (mais linhas, por serviço, com mcp__lifeos__app_logs) e chame de novo.";
  const textoFinal = `${e.nome}: ${e.estado}${e.erro ? ` (${e.erro})` : ""}. Endereço: ${e.url}\n${avaliacao}${servicos}${bem ? "" : saidaDaSubida(l)}${log}${depois}`;
  return bem ? ok(textoFinal) : falha(textoFinal);
}

/** Os nomes das ferramentas do servidor `lifeos` (sem o prefixo `mcp__lifeos__`). */
export const FERRAMENTAS_DO_LIFEOS = [
  "entregar",
  "notificar",
  "propor",
  "tarefas_criar",
  "tarefas_atualizar",
  "app_registrar",
  "app_novo",
  "app_ver",
  "app_subir",
  "app_instalar",
  "app_logs",
  "app_projeto",
  "app_tunel",
  "skill_gravar",
  "rotina_criar",
  "regra_ensinar",
  "acao_resultado",
  "publicar_artefato",
  "lixeira",
  "espelho_agenda_gravar",
  ...FERRAMENTAS_DOS_DADOS_DE_APP,
  ...FERRAMENTAS_DE_LEITURA,
];

/** Quanto as ferramentas dos apps de projeto esperam um processo ficar pronto antes de contar como ficou. */
export const PRAZO_DA_FERRAMENTA_MS = 45_000;

/** O estado de um app de projeto em poucas linhas, para o Claude. */
export function resumoDoProjeto(e: NonNullable<Awaited<ReturnType<ServicoProjetos["estado"]>>>): string {
  const linhas = [`Pasta: ${e.pasta}`];
  for (const p of e.processos) {
    linhas.push(`- ${p.nome}${p.principal ? " (principal)" : ""}: ${p.estado}${p.url ? `, ${p.url}` : ""}${p.porta ? ` (porta interna ${p.porta})` : ""}${p.erro ? ` — ${p.erro}` : ""}`);
  }
  if (e.tunel) linhas.push(`Túnel (${e.tunel.processo}): ${e.tunel.estado}${e.tunel.url ? `, ${e.tunel.url}` : ""}${e.tunel.erro ? ` — ${e.tunel.erro}` : ""}`);
  return linhas.join("\n");
}

const linhaDoLog = (l: LinhaDeLog) => `${l.t.slice(11, 19)} ${l.processo} ${l.fluxo === "err" ? "!" : " "} ${l.texto}`;

/** O caminho como está no disco, achando cada parte sem diferenciar maiúsculas (`Leituras/` = `leituras/`), ou `null`. */
export function semCaixa(raiz: string, rel: string): string | null {
  const partes = rel.split("/").filter(Boolean);
  const achadas: string[] = [];
  for (const p of partes) {
    let nomes: string[];
    try {
      nomes = readdirSync(join(raiz, ...achadas));
    } catch {
      return null;
    }
    const n = nomes.find((x) => x === p) ?? nomes.find((x) => x.toLowerCase() === p.toLowerCase());
    if (!n) return null;
    achadas.push(n);
  }
  return achadas.join("/");
}

/** A pasta fica na gaveta Notas (não é Registros, Artefatos nem de outro app)? */
function daGavetaNotas(pasta: string, donos: DonoDeApp[]): boolean {
  const topo = (pasta.split("/")[0] ?? "").toLowerCase();
  if (REGISTROS_FIXOS.includes(topo) || topo === "artefatos") return false;
  return !donos.some((x) => (x.pasta.split("/")[0] ?? "").toLowerCase() === topo);
}

/** A pasta tem alguma nota (`.md` que não é `CLAUDE.md`), em qualquer nível? */
async function temNotas(abs: string): Promise<boolean> {
  let itens;
  try {
    itens = await readdir(abs, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const i of itens) {
    if (i.isDirectory() && !i.name.startsWith(".") && (await temNotas(join(abs, i.name)))) return true;
    if (i.isFile() && /\.md$/i.test(i.name) && !/^CLAUDE(\.local)?\.md$/i.test(i.name)) return true;
  }
  return false;
}

/** Os modelos de uma rotina (os quatro aliases). Desde 12/12 a rotina não tem teto de uso (`teto_usd` saiu). */
export const MODELOS_DE_ROTINA = ["haiku", "sonnet", "opus", "fable"] as const;

/** As skills de manutenção da ponte: o Claude nunca as reescreve. */
export const ehSkillDeManutencao = (nome: string) => nome === "aplicar-acoes" || nome.startsWith("espelhar-");

/**
 * Confere um `SKILL.md` que o Claude quer gravar (revisão de 28/11): nome válido e fora das de manutenção; cabeçalho
 * com `name` igual ao nome e `description`; sem `model`, `effort` nem `hooks`; e `allowed-tools` só com a lista branca
 * (lista-branca.ts). Uma skill com `allowed-tools` largo, escrita por uma execução que leu um e-mail, liberaria
 * enviar sem aprovação.
 */
export function validarSkillDoClaude(nome: string, conteudo: string): { ok: true } | { ok: false; motivos: string[] } {
  if (!NOME_DE_SKILL.test(nome)) return { ok: false, motivos: ["o nome usa só minúsculas, números e hífens (ex.: compras-do-mes)"] };
  if (ehSkillDeManutencao(nome)) return { ok: false, motivos: [`/${nome} é uma skill de manutenção do LifeOS e não se reescreve`] };
  if (!/^---\r?\n/.test(conteudo)) return { ok: false, motivos: ["o SKILL.md começa pelo cabeçalho entre --- (name, description, allowed-tools)"] };
  const { fm } = analisarNota(conteudo);
  if (fm.__frontmatter_invalido) return { ok: false, motivos: ["o cabeçalho (entre ---) não é YAML válido"] };
  const motivos: string[] = [];
  if (fm.name !== nome) motivos.push(fm.name === undefined ? `falta o name (igual a ${nome})` : `o name (${String(fm.name)}) precisa ser igual ao nome (${nome})`);
  if (typeof fm.description !== "string" || !fm.description.trim()) motivos.push("falta a description: é por ela que o Claude escolhe a skill");
  for (const k of ["model", "effort", "hooks"]) if (k in fm) motivos.push(`tire \`${k}\` do cabeçalho${k === "hooks" ? "" : " (a skill não tem modelo: é de quem dispara)"}`);
  for (const regra of ferramentasDe(fm["allowed-tools"])) {
    const m = motivoForaDaListaBranca(regra);
    if (m) motivos.push(`allowed-tools: ${m}`);
  }
  return motivos.length ? { ok: false, motivos } : { ok: true };
}

/** `AAAA-MM-DD` no fuso da pessoa. */
export function hojeEm(fuso = "America/Sao_Paulo", agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/** Põe a linha no fim da seção "## Regras ensinadas" (cria a seção no fim do arquivo, se não existe). */
export function acrescentarRegra(texto: string, linha: string): string {
  const linhas = texto.replace(/\s+$/, "").split("\n");
  const i = linhas.findIndex((l) => /^##\s+Regras ensinadas\s*$/i.test(l));
  if (i < 0) return `${linhas.join("\n")}\n\n## Regras ensinadas\n\n${linha}\n`;
  let fim = linhas.findIndex((l, k) => k > i && /^#{1,2}\s/.test(l));
  if (fim < 0) fim = linhas.length;
  let pos = fim;
  while (pos - 1 > i && linhas[pos - 1]!.trim() === "") pos--;
  const antes = linhas.slice(0, pos);
  if (pos - 1 === i) antes.push("");
  const depois = fim < linhas.length ? ["", ...linhas.slice(fim)] : [];
  return [...antes, linha, ...depois].join("\n") + "\n";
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
