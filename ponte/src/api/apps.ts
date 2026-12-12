import type { FastifyError } from "fastify";
import { z } from "zod";
import { criarServicoAppsPlugin } from "../apps/apps-plugin.ts";
import { tunelUnicoDe } from "../apps/internet.ts";
import { lerEmPlanejamento, lerPlano, listarEmPlanejamento } from "../apps/novo-app.ts";
import { criarServicoDePacotes, MAX_ZIP } from "../apps/pacote.ts";
import { criarServicoProjetos } from "../apps/projetos.ts";
import { criarServicoApps } from "../apps/servico.ts";
import { fatia } from "../dominio/rotas.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { lerMultipart } from "./anexos.ts";

/**
 * Apps (prompt §8.9, docs/08-apps.md). Um app é um manifesto (`.lifeos/apps/<slug>/app.yaml`), e a tela é uma lista de
 * blocos da biblioteca fixa (`ponte/src/apps/blocos.ts`), com a consulta de cada um resolvida aqui.
 *
 * - `GET /api/apps` → `{ apps: [manifesto + notas], invalidos: [{ slug, motivos }] }` (também a fatia `apps` do estado)
 * - `GET /api/apps/:slug` → `{ manifesto, blocos: [{ i, bloco, onde, config, editavel, dados | erro }], hoje, notas }`
 * - `PATCH /api/apps/:slug` `{ fixado?, posicao? }` → fixa no menu principal e muda a ordem (`apps_fixados` nas preferências)
 * - `PATCH /api/apps/:slug/registros` `{ bloco, caminho, linha? | id? | indice?, valor }` → tipo A da tela (marcar um
 *   exercício, escolher a categoria de um lançamento), só no campo que o bloco declara
 * - `POST /api/apps/:slug/importar` (multipart: `arquivo`, `conta?`) → o extrato CSV/OFX vira `lancamentos/AAAA-MM.csv`
 *
 * Apps de projeto (docs/apps-projeto.md): `GET /api/apps` e `GET /api/apps/:slug` levam `projeto` (o estado dos
 * processos e do túnel, ou `null`), e:
 * - `POST /api/apps/:slug/projeto/ligar` · `/desligar` · `/reiniciar` `{ processo? }` → o `projeto`
 * - `GET /api/apps/:slug?conferir=1` → o mesmo, detectando o ngrok de novo agora (sem o guardado de 30 s)
 * - `GET /api/apps/:slug/projeto/logs?processo=<nome>&linhas=200` → `{ linhas: [{ t, processo, fluxo, texto }] }`
 * - `POST /api/apps/:slug/projeto/tunel` `{ ligar }` → o `projeto`
 * - o SSE `app-projeto` `{ slug, projeto }` a cada mudança de estado
 *
 * Apps plugin (docs/reestruturacao/spec.md §3, §10; `apps/apps-plugin.ts`): `GET /api/apps` traz também os apps de
 * `<LIFEOS_APPS_PASTA>/*\/lifeos-app.json` com `tipo: "plugin"` e o estado vindo do Docker, e `docker` (a situação do
 * Docker, quando há algum app plugin; `null` sem nenhum). `GET /api/apps/:slug` devolve o app plugin quando não há
 * manifesto com esse slug. E:
 * - `POST /api/apps/:slug/instalar` → copia o modelo (nesta onda, só `exemplo`) para a pasta de apps e sobe
 * - `POST /api/apps/:slug/ligar` · `/desligar` · `/reiniciar` → o app plugin, com o estado (ligar e reiniciar voltam
 *   "ligando"); ligar, reiniciar e reconstruir marcam o app como ligado em `<dados>/apps/estado.json`, desligar desmarca
 * - `POST /api/apps/:slug/reconstruir` → refaz a imagem e recria o container, mantendo os dados; o app plugin "ligando"
 * - `GET /api/apps/:slug/logs?linhas=200&servico=<nome>` → `{ linhas: [texto], servicos: [nome] }` (até 2000 linhas;
 *   sem `servico`, todos os serviços)
 * - mudança de estado: o SSE `app` `{ slug, app }` (o app plugin inteiro, como no `GET`); instalar avisa também o
 *   `muda` `{ recurso: "apps", id: slug, op: "mudou" }`
 * - a ponte que escuta, ao ligar, sobe os apps marcados como ligados e ouve os eventos do Docker; ao desligar, deixa
 *   os containers de pé
 *
 * A internet dos apps plugin (onda 3.3, `apps/internet.ts`), por app (cada app liga e desliga a sua; o túnel do ngrok
 * é um só, dividido com os apps de projeto):
 * - `GET /api/apps/:slug/internet?conferir=1` → `{ slug, nome, ligada, publicas, enderecos, chave, tunel, dominio,
 *   appLigado, ngrok }` (a chave pública é gerada na primeira vez; `conferir=1` detecta o ngrok de novo agora)
 * - `POST /api/apps/:slug/internet` `{ ligar }` → o mesmo; ligar sem `rotas.publicas` no contrato dá 409
 *
 * Apps em planejamento (onda 4.1, `apps/novo-app.ts`): a pasta com o contrato e `spec/`, ainda sem `infra/`. Entram
 * em `GET /api/apps` como `tipo: "plugin"`, `estado: "planejamento"` e `planejamento: { etapa, plano }` (e não como
 * inválidos por falta do compose); `GET /api/apps/:slug` devolve o mesmo. E:
 * - `GET /api/apps/:slug/plano` → `{ slug, nome, etapa, indice }` (o texto do `plan/indice.md`, ou `null`)
 *
 * Importar e exportar (onda 4.4, `apps/pacote.ts`):
 * - `GET /api/apps/:slug/exportar?dados=1` → o `<slug>.zip` (sem `node_modules`, `.venv`, `dist`, `tela/vendor`, `.git`);
 *   com `dados=1`, o `<slug>-com-dados.zip`, com o banco e os arquivos em `.lifeos-dados/` (nunca as chaves, os
 *   segredos ou as permissões)
 * - `POST /api/apps/importar`: o zip cru (`application/zip`, até 200 MB) ou `{ pasta }` (caminho absoluto) ou `{ git }`
 *   (`https://`) → o resumo `{ id, nome, instalarComo, tipo, permissoes, internet, segredos, dados, avisos, … }`; nada é
 *   instalado ainda
 * - `POST /api/apps/importar/:id/instalar` → copia para `<LIFEOS_APPS_PASTA>/<slug>/`, git, dados, permissões
 *   desligadas, e sobe: `{ slug, nome, app, erro }`
 * - `DELETE /api/apps/importar/:id` → desiste (apaga a pasta temporária)
 */

const Slug = z.object({ slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens") });
const Fixar = z
  .object({ fixado: z.boolean().optional(), posicao: z.number().int().min(0).max(100).optional() })
  .strict()
  .refine((x) => x.fixado !== undefined || x.posicao !== undefined, "Mande fixado (verdadeiro ou falso) ou posicao.");
const Registro = z
  .object({
    bloco: z.number().int().min(0).max(200),
    caminho: z.string().min(1).max(400),
    linha: z.number().int().min(0).optional(),
    id: z.string().max(80).optional(),
    indice: z.number().int().min(0).max(1000).optional(),
    valor: z.union([z.string().max(60), z.boolean()]),
  })
  .strict();

const NomeDoProcesso = z.string().regex(/^[a-z][a-z0-9-]{0,19}$/, "processo: o nome de um processo do app");
const DoProcesso = z.object({ processo: NomeDoProcesso.optional() }).strict();
const Logs = z.object({ processo: NomeDoProcesso.optional(), linhas: z.coerce.number().int().min(1).max(2000).default(200) });
const DoTunel = z.object({ ligar: z.boolean() }).strict();
const LogsDoPlugin = z.object({
  linhas: z.coerce.number().int().min(1).max(2000).default(200),
  servico: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/, "servico: o nome de um serviço do app").optional(),
});

export const MAX_EXTRATO = 5 * 1024 * 1024;

const Importar = z
  .object({ pasta: z.string().min(1).max(1000).optional(), git: z.string().min(1).max(1000).optional() })
  .strict()
  .refine((x) => !!x.pasta !== !!x.git, "Mande o zip, ou { pasta } (o caminho inteiro), ou { git } (um endereço https://).");
const IdDaImportacao = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, "id: o da importação") });
const TIPOS_DE_ZIP = ["application/zip", "application/x-zip-compressed", "application/x-zip", "application/octet-stream"];

const motivo = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".") || "corpo"}: ${i.message}`).join("; ");
function ler<T>(s: z.ZodType<T>, v: unknown): T {
  const r = s.safeParse(v ?? {});
  if (!r.success) throw invalido(motivo(r.error));
  return r.data;
}

const rotas: ModuloDeRotas = async (app, ctx) => {
  const apps = criarServicoApps(ctx);
  ctx.servicos.set("apps", apps);
  // o túnel único do ngrok (onda 3.3): o mesmo para os apps de projeto e os apps plugin
  const tunel = tunelUnicoDe(ctx);
  const projetos = criarServicoProjetos(ctx, { tunelUnico: tunel });
  ctx.servicos.set("projetos", projetos);
  const plugins = criarServicoAppsPlugin(ctx, { tunel });
  ctx.servicos.set("apps-plugin", plugins);
  ctx.aoFechar.push(() => plugins.fechar());
  // a ponte de verdade (a que escuta) liga os apps com `ligar_sozinho`; os testes por `inject` não ligam nada
  app.addHook("onListen", async () => {
    projetos.subir().catch((e) => app.log.error(e, "apps de projeto: ligar na subida"));
    plugins.iniciar().catch((e) => app.log.error(e, "apps plugin: subir os ligados na subida"));
  });
  // desligar os processos começa já no preClose, junto com o resto do fechar: o prazo de saída (10 s) é de todos, e o
  // `aoFechar` roda em ordem inversa (os apps, registrados cedo, ficariam por último)
  let fechando: Promise<void> | null = null;
  app.addHook("preClose", async () => {
    fechando ??= projetos.fechar();
  });
  ctx.aoFechar.push(() => (fechando ??= projetos.fechar()));

  /** A lista, com o estado de cada app de projeto no lugar do bloco `projeto` do manifesto. */
  const listar = async () => {
    const [r, pl0, emPlanejamento] = await Promise.all([apps.listar(), plugins.listar(), listarEmPlanejamento(ctx.config.pastaDosApps)]);
    // o app em planejamento ainda não tem `infra/`: entra como app (em planejamento), e não como inválido
    const planejando = new Set(emPlanejamento.map((a) => a.slug));
    const pl = { ...pl0, apps: [...pl0.apps.filter((a) => !planejando.has(a.slug)), ...emPlanejamento], invalidos: pl0.invalidos.filter((x) => !planejando.has(x.slug)) };
    const deNotas: Array<Record<string, unknown>> = await Promise.all(r.apps.map(async (a) => ({ ...a, projeto: a.projeto ? await projetos.estado(a.slug, a.projeto) : null })));
    // um app plugin com o slug de um app que já existe não entra (o que existe continua valendo, também no portão)
    const ocupados = new Set(r.apps.map((a) => a.slug));
    const repetidos = pl.apps.filter((a) => ocupados.has(a.slug)).map((a) => ({ slug: a.slug, tipo: "plugin", motivos: ["já existe um app com esse slug: mude o slug (e a pasta) do app plugin"] }));
    return {
      ...r,
      apps: [...deNotas, ...pl.apps.filter((a) => !ocupados.has(a.slug))],
      invalidos: [...r.invalidos, ...pl.invalidos.map((x) => ({ ...x, tipo: "plugin" })), ...repetidos],
      docker: pl.docker,
    };
  };
  fatia(app, ctx, "apps", listar, { apps: [], invalidos: [], docker: null });

  app.get("/api/apps", listar);
  app.get("/api/apps/:slug", async (req) => {
    const { slug } = ler(Slug, req.params);
    let r: Awaited<ReturnType<typeof apps.obter>>;
    try {
      r = await apps.obter(slug);
    } catch (e) {
      // sem manifesto com esse slug: talvez seja um app plugin
      if (e instanceof ErroDaPonte && e.status === 404) {
        const emPlanejamento = await lerEmPlanejamento(ctx.config.pastaDosApps, slug);
        if (emPlanejamento) return emPlanejamento;
        const p = await plugins.obter(slug);
        if (p) return p;
      }
      throw e;
    }
    // `?conferir=1`: o ngrok é detectado de novo agora (a pessoa acabou de instalar ou autenticar)
    const conferir = (req.query as Record<string, unknown> | undefined)?.conferir === "1";
    return { ...r, projeto: r.manifesto.projeto ? await projetos.estado(r.manifesto.slug, r.manifesto.projeto, { conferir }) : null };
  });
  for (const acao of ["ligar", "desligar", "reiniciar"] as const) {
    app.post(`/api/apps/:slug/projeto/${acao}`, async (req) => {
      const { slug } = ler(Slug, req.params);
      const { processo } = ler(DoProcesso, req.body);
      return projetos[acao](slug, processo);
    });
  }
  app.get("/api/apps/:slug/projeto/logs", async (req) => {
    const { slug } = ler(Slug, req.params);
    const q = ler(Logs, req.query);
    return projetos.logs(slug, q.processo, q.linhas);
  });
  app.post("/api/apps/:slug/projeto/tunel", async (req) => projetos.tunel(ler(Slug, req.params).slug, ler(DoTunel, req.body).ligar));
  // apps plugin: instalar (só o exemplo, por enquanto), ligar, reiniciar, reconstruir, desligar e os logs
  app.post("/api/apps/:slug/instalar", async (req) => plugins.instalar(ler(Slug, req.params).slug));
  app.post("/api/apps/:slug/ligar", async (req) => plugins.ligar(ler(Slug, req.params).slug));
  app.post("/api/apps/:slug/desligar", async (req) => plugins.desligar(ler(Slug, req.params).slug));
  app.post("/api/apps/:slug/reiniciar", async (req) => plugins.reiniciar(ler(Slug, req.params).slug));
  app.post("/api/apps/:slug/reconstruir", async (req) => plugins.reconstruir(ler(Slug, req.params).slug));
  app.get("/api/apps/:slug/logs", async (req) => {
    const q = ler(LogsDoPlugin, req.query);
    return plugins.logs(ler(Slug, req.params).slug, q.linhas, q.servico);
  });
  app.get("/api/apps/:slug/internet", async (req) => plugins.internet(ler(Slug, req.params).slug, { conferir: (req.query as Record<string, unknown> | undefined)?.conferir === "1" }));
  app.post("/api/apps/:slug/internet", async (req) => plugins.mudarInternet(ler(Slug, req.params).slug, ler(DoTunel, req.body).ligar));
  // importar e exportar (onda 4.4)
  const pacotes = criarServicoDePacotes({
    pastaDosApps: ctx.config.pastaDosApps,
    pastaDeDados: ctx.config.pastaDeDados,
    plugins,
    ocupado: async (slug) => (await apps.listar()).apps.some((a) => a.slug === slug),
    aoInstalar: (slug) => ctx.eventos.mudou({ recurso: "apps", id: slug, op: "mudou" }),
  });
  ctx.servicos.set("pacotes", pacotes);
  ctx.aoFechar.push(() => pacotes.fechar());
  app.get("/api/apps/:slug/exportar", async (req, res) => {
    const { slug } = ler(Slug, req.params);
    const dados = (req.query as Record<string, unknown> | undefined)?.dados === "1";
    const { nomeDoArquivo, zip } = await pacotes.exportar(slug, dados);
    return res.type("application/zip").header("Content-Disposition", `attachment; filename="${nomeDoArquivo}"`).send(zip);
  });
  app.post("/api/apps/importar/:id/instalar", async (req) => pacotes.instalar(ler(IdDaImportacao, req.params).id));
  app.delete("/api/apps/importar/:id", async (req) => {
    await pacotes.descartar(ler(IdDaImportacao, req.params).id);
    return { ok: true };
  });
  app.get("/api/apps/:slug/plano", async (req) => lerPlano(ctx.config.pastaDosApps, ler(Slug, req.params).slug));
  app.patch("/api/apps/:slug", async (req) => apps.fixar(ler(Slug, req.params).slug, ler(Fixar, req.body)));
  // excluir o app inteiro (manifesto, pasta, skill dona, rotinas): tudo para a lixeira, restaurável
  app.delete("/api/apps/:slug", async (req) => apps.excluir(ler(Slug, req.params).slug));
  app.patch("/api/apps/:slug/registros", async (req) => apps.mudarRegistro(ler(Slug, req.params).slug, ler(Registro, req.body)));

  // o zip do app importado chega cru: um escopo próprio, com o limite do zip
  await app.register(async (escopo) => {
    escopo.addContentTypeParser(TIPOS_DE_ZIP, { parseAs: "buffer", bodyLimit: MAX_ZIP }, (_req, corpo, pronto) => pronto(null, corpo));
    escopo.setErrorHandler((e: FastifyError) => {
      if (e.code === "FST_ERR_CTP_BODY_TOO_LARGE") throw new ErroDaPonte(413, "grande_demais", `O zip passa de ${MAX_ZIP / 1024 / 1024} MB.`);
      if (e.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") throw invalido("Envie o zip do app (application/zip), ou { pasta } ou { git } em JSON.");
      throw e;
    });
    escopo.post("/api/apps/importar", async (req) => {
      if (Buffer.isBuffer(req.body)) {
        if (!req.body.length) throw invalido("O arquivo está vazio.");
        return pacotes.preparar({ zip: req.body });
      }
      const b = ler(Importar, req.body);
      return pacotes.preparar(b.pasta ? { pasta: b.pasta } : { git: b.git! });
    });
  });

  // o extrato chega em multipart: um escopo próprio, como o dos anexos
  await app.register(async (escopo) => {
    escopo.addContentTypeParser("multipart/form-data", { parseAs: "buffer", bodyLimit: MAX_EXTRATO + 64 * 1024 }, (_req, corpo, pronto) => pronto(null, corpo));
    escopo.setErrorHandler((e: FastifyError) => {
      if (e.code === "FST_ERR_CTP_BODY_TOO_LARGE") throw new ErroDaPonte(413, "grande_demais", `O extrato passa de ${MAX_EXTRATO / 1024 / 1024} MB.`);
      if (e.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") throw invalido("Envie o extrato como multipart/form-data, no campo arquivo.");
      throw e;
    });
    escopo.post("/api/apps/:slug/importar", async (req) => {
      const { slug } = ler(Slug, req.params);
      if (!Buffer.isBuffer(req.body)) throw invalido("Envie o extrato como multipart/form-data, no campo arquivo.");
      const partes = lerMultipart(req.body, String(req.headers["content-type"] ?? ""));
      const arq = partes.find((p) => p.nomeDoArquivo !== null);
      if (!arq) throw invalido("Nenhum arquivo veio no formulário: mande o extrato (CSV ou OFX) no campo arquivo.");
      if (!arq.dados.length) throw invalido("O arquivo do extrato está vazio.");
      if (!/\.(csv|ofx|txt)$/i.test(arq.nomeDoArquivo ?? "")) throw invalido("O extrato é um arquivo .csv ou .ofx.");
      const conta = partes.find((p) => p.campo === "conta" && p.nomeDoArquivo === null)?.dados.toString("utf8").trim().slice(0, 60) ?? "";
      // OFX antigo vem em latin-1: se o UTF-8 não fecha, lê como latin-1
      let texto = arq.dados.toString("utf8");
      if (texto.includes("�")) texto = arq.dados.toString("latin1");
      return apps.importarExtrato(slug, { nome: arq.nomeDoArquivo ?? "extrato.csv", texto }, conta);
    });
  });
};

export default rotas;
