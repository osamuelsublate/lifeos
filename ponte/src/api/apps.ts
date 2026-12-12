import type { FastifyError } from "fastify";
import { z } from "zod";
import { criarServicoAppsPlugin } from "../apps/apps-plugin.ts";
import { tunelUnicoDe } from "../apps/internet.ts";
import { lerEmPlanejamento, lerPlano, listarEmPlanejamento } from "../apps/novo-app.ts";
import { criarServicoDePacotes, MAX_ZIP } from "../apps/pacote.ts";
import { emFila } from "../dominio/comum.ts";
import { criarServicoPreferencias } from "../dominio/preferencias.ts";
import { fatia } from "../dominio/rotas.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido, naoAchou } from "../nucleo/erros.ts";

/**
 * Apps (docs/08-apps.md). Um jeito só de fazer app desde a onda 6.2: o app plugin (docs/reestruturacao/spec.md §3), uma
 * pasta em `<LIFEOS_APPS_PASTA>/<slug>/` com o contrato `lifeos-app.json`, que roda no Docker atrás do portão. Os apps
 * de notas (manifestos `.lifeos/apps/<slug>/app.yaml` com blocos) e os apps de projeto (processos soltos) saíram; um
 * app de notas antigo vira app plugin pelo conversor (`apps/converter-notas.ts`).
 *
 * - `PATCH /api/apps/:slug` `{ fixado?, posicao? }` → fixa no menu principal e muda a ordem (`apps_fixados` nas
 *   preferências); vale para um app plugin e para um em planejamento
 *
 * Apps plugin (docs/reestruturacao/spec.md §3, §10; `apps/apps-plugin.ts`): `GET /api/apps` → `{ apps, invalidos,
 * docker }`, com os apps de `<LIFEOS_APPS_PASTA>/*\/lifeos-app.json` (`tipo: "plugin"` e o estado vindo do Docker) e
 * `docker` (a situação do Docker, quando há algum app plugin; `null` sem nenhum). `GET /api/apps/:slug` devolve o app
 * plugin (ou o em planejamento); 404 no resto. E:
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
 * é um só, dividido pelos apps):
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
const DoTunel = z.object({ ligar: z.boolean() }).strict();
const LogsDoPlugin = z.object({
  linhas: z.coerce.number().int().min(1).max(2000).default(200),
  servico: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/, "servico: o nome de um serviço do app").optional(),
});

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

const PREF = "apps_fixados";

const rotas: ModuloDeRotas = async (app, ctx) => {
  const tunel = tunelUnicoDe(ctx);
  const plugins = criarServicoAppsPlugin(ctx, { tunel });
  ctx.servicos.set("apps-plugin", plugins);
  ctx.aoFechar.push(() => plugins.fechar());
  const prefs = criarServicoPreferencias(ctx);
  // a ponte de verdade (a que escuta) sobe os apps marcados como ligados; os testes por `inject` não ligam nada
  app.addHook("onListen", async () => {
    plugins.iniciar().catch((e) => app.log.error(e, "apps plugin: subir os ligados na subida"));
  });

  /** A lista: os apps plugin e os em planejamento (a pasta com o contrato e `spec/`, ainda sem `infra/`). */
  const listar = async () => {
    const [pl, emPlanejamento] = await Promise.all([plugins.listar(), listarEmPlanejamento(ctx.config.pastaDosApps)]);
    // o app em planejamento ainda não tem `infra/`: entra como app (em planejamento), e não como inválido
    const planejando = new Set(emPlanejamento.map((a) => a.slug));
    return {
      apps: [...pl.apps.filter((a) => !planejando.has(a.slug)), ...emPlanejamento],
      invalidos: pl.invalidos.filter((x) => !planejando.has(x.slug)).map((x) => ({ ...x, tipo: "plugin" })),
      docker: pl.docker,
    };
  };
  fatia(app, ctx, "apps", listar, { apps: [], invalidos: [], docker: null });

  const obter = async (slug: string) => (await lerEmPlanejamento(ctx.config.pastaDosApps, slug)) ?? (await plugins.obter(slug));

  app.get("/api/apps", listar);
  app.get("/api/apps/:slug", async (req) => {
    const { slug } = ler(Slug, req.params);
    const a = await obter(slug);
    if (!a) throw naoAchou("Esse app não existe.");
    return a;
  });

  // fixar no menu (preferências, chave apps_fixados)
  app.patch("/api/apps/:slug", async (req) => {
    const { slug } = ler(Slug, req.params);
    const o = ler(Fixar, req.body);
    if (!(await obter(slug))) throw naoAchou("Esse app não existe.");
    return emFila("apps-fixados", async () => {
      const atual = await prefs.ler();
      const antes = Array.isArray(atual[PREF]) ? (atual[PREF] as unknown[]).filter((x): x is string => typeof x === "string") : [];
      const estava = antes.includes(slug);
      const lista = antes.filter((x) => x !== slug);
      if (o.fixado ?? estava) {
        // sem posição nova, um app que já estava fixado fica onde estava
        const pos = o.posicao === undefined ? (estava ? antes.indexOf(slug) : lista.length) : Math.max(0, Math.min(lista.length, Math.trunc(o.posicao)));
        lista.splice(pos, 0, slug);
      }
      await prefs.gravar({ [PREF]: lista });
      return { apps_fixados: lista };
    });
  });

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
};

export default rotas;
