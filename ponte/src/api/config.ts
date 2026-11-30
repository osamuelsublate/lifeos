import { z } from "zod";
import { gravarPermissoes, lerPermissoes } from "../config/permissoes.ts";
import {
  configDoCofre,
  configLegivel,
  fusoValido,
  gravarNoArquivoDaPonte,
  gravarSecao,
  gravarSilencio,
  lerSilencio,
  SECOES_DO_ARQUIVO,
  type SecaoDoArquivo,
} from "../config/secoes.ts";
import { Servidor, linhaDoPedido } from "../config/servidor.ts";
import type { Contexto, ModuloDeRotas } from "../nucleo/contexto.ts";
import { invalido, naoAchou } from "../nucleo/erros.ts";
import { registrarFatia } from "./estado.ts";
import { usoDe } from "./uso.ts";

/**
 * Configurações (prompt §8.11): `GET/PUT /api/config/:secao` (geral, aparencia, notificacoes, permissoes, modelos,
 * tetos), `GET /api/servidor`, `POST /api/servidor/motor`, `POST /api/servidor/reindexar` e
 * `POST /api/servidor/perigo` (a Zona de perigo, com a palavra digitada). Conectores são de `GET /api/conectores`.
 */

/** Os fusos que a tela oferece (qualquer outro IANA válido também é aceito pela API). */
export const FUSOS = [
  ["America/Sao_Paulo", "São Paulo (UTC−3)"],
  ["America/Manaus", "Manaus (UTC−4)"],
  ["America/Recife", "Recife (UTC−3)"],
  ["America/Rio_Branco", "Rio Branco (UTC−5)"],
  ["Europe/Lisbon", "Lisboa (UTC+0)"],
] as const;

const SECOES = ["geral", "aparencia", "notificacoes", "permissoes", "modelos", "tetos"] as const;
type Secao = (typeof SECOES)[number];

function servidorDe(ctx: Contexto): Servidor {
  let s = ctx.servicos.get("servidor") as Servidor | undefined;
  if (!s) {
    s = new Servidor(ctx);
    ctx.servicos.set("servidor", s);
  }
  return s;
}

const Geral = z
  .object({ nome: z.string(), chama: z.string(), idioma: z.string(), semana: z.string(), fuso: z.string(), pasta: z.unknown() })
  .partial()
  .strict();

const rotas: ModuloDeRotas = (app, ctx) => {
  const servidor = servidorDe(ctx);
  const uso = usoDe(ctx);

  app.addHook("onResponse", async (req, res) => {
    const r = linhaDoPedido(req.method, req.url, res.statusCode, res.elapsedTime);
    if (r) servidor.registros.anotar(r);
  });

  // o que a casca e as telas leem logo ao abrir: o nome, o tratamento e o modelo do chat
  registrarFatia(ctx, "config", () => {
    const c = configDoCofre(ctx);
    return { geral: c.geral, aparencia: c.aparencia, modelos: { padrao: c.modelos.padrao } };
  });

  async function ler(secao: Secao) {
    const c = configDoCofre(ctx);
    const avisoDoArquivo = configLegivel(ctx) ? null : "O .lifeos/config.json do cofre está ilegível: valem os padrões até você corrigir o arquivo.";
    switch (secao) {
      case "geral":
        return {
          ...c.geral,
          fuso: ctx.config.fuso,
          fusoDaVariavel: !!process.env.LIFEOS_FUSO,
          fusos: FUSOS.map(([id, nome]) => ({ id, nome })),
          pasta: ctx.config.pastaDoCofre,
          origemDoCofre: ctx.config.origemDoCofre ?? "variavel",
          silencio: await lerSilencio(ctx),
          avisoDoArquivo,
        };
      case "notificacoes":
        return { ...c.notificacoes, silencio: await lerSilencio(ctx), avisoDoArquivo };
      case "permissoes":
        return lerPermissoes(ctx);
      case "tetos":
        return {
          ...c.tetos,
          unidade: "pct_semana",
          uso: uso.tetos(),
          rotinasDoCofre: uso.rotinasDoAgendador().map((r) => ({ ...r, teto: uso.tetoDaRotina(r.id, c), proprio: typeof c.tetos.rotinasPct[r.id] === "number" })),
          limites: uso.limites(),
          conversao: uso.conversao(),
          avisoDoArquivo,
        };
      default:
        return { ...c[secao], avisoDoArquivo };
    }
  }

  app.get("/api/config", async () => Object.fromEntries(await Promise.all(SECOES.map(async (s) => [s, await ler(s)]))));

  app.get<{ Params: { secao: string } }>("/api/config/:secao", async (req) => {
    const secao = req.params.secao as Secao;
    if (!SECOES.includes(secao)) throw naoAchou(`Não há a seção “${req.params.secao}” em Configurações.`);
    return ler(secao);
  });

  app.put<{ Params: { secao: string } }>("/api/config/:secao", async (req) => {
    const secao = req.params.secao as Secao;
    if (!SECOES.includes(secao)) throw naoAchou(`Não há a seção “${req.params.secao}” em Configurações.`);
    const corpo = (req.body ?? {}) as Record<string, unknown>;
    if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw invalido("Mande um objeto com os campos a mudar.");
    if (secao === "permissoes") return gravarPermissoes(ctx, corpo);
    if (secao === "geral") {
      const g = Geral.parse(corpo);
      if ("pasta" in g) throw invalido("A pasta do cofre não muda aqui: use Zona de perigo → Trocar o cofre.");
      const { fuso, ...resto } = g;
      if (fuso !== undefined) {
        if (!fusoValido(fuso)) throw invalido(`“${fuso}” não é um fuso horário que eu conheça (use o nome IANA, como America/Sao_Paulo).`);
        await gravarNoArquivoDaPonte(ctx, { fuso });
        ctx.config.fuso = fuso;
        // as rotinas passam a rodar no fuso novo
        (ctx.servicos.get("agendador") as { recarregar?: (forcar?: boolean) => unknown } | undefined)?.recarregar?.(true);
        ctx.eventos.mudou({ recurso: "estado", op: "mudou", dado: { fuso } });
      }
      if (Object.keys(resto).length) await gravarSecao(ctx, "geral", resto);
      return ler("geral");
    }
    if (secao === "notificacoes") {
      const { silencio, ...resto } = corpo;
      if (silencio !== undefined) await gravarSilencio(ctx, silencio);
      if (resto.tipos !== undefined) {
        const atual = configDoCofre(ctx).notificacoes.tipos as Record<string, unknown>;
        const tipos = z.record(z.string(), z.object({ lifeos: z.boolean(), celular: z.boolean() }).partial()).parse(resto.tipos);
        const junto: Record<string, unknown> = { ...atual };
        for (const [k, v] of Object.entries(tipos)) {
          if (!(k in atual)) throw invalido(`Não há o aviso “${k}”.`);
          junto[k] = { ...(atual[k] as object), ...v };
        }
        await gravarSecao(ctx, "notificacoes", { tipos: junto });
      }
      return ler("notificacoes");
    }
    if (secao === "tetos" && corpo.rotinasPct !== undefined) {
      // as rotinas entram por cima das que já estão (`null` tira o teto próprio da rotina)
      const atual = { ...configDoCofre(ctx).tetos.rotinasPct } as Record<string, number>;
      for (const [k, v] of Object.entries(z.record(z.string(), z.number().nullable()).parse(corpo.rotinasPct))) {
        if (v === null) delete atual[k];
        else atual[k] = v;
      }
      corpo.rotinasPct = atual;
    }
    if (!(secao in SECOES_DO_ARQUIVO)) throw naoAchou("Seção desconhecida.");
    await gravarSecao(ctx, secao as SecaoDoArquivo, corpo);
    if (secao === "tetos") ctx.eventos.mudou({ recurso: "uso", op: "mudou", dado: uso.fatia() });
    return ler(secao);
  });

  // ---------------------------------------------------------------- servidor local e zona de perigo
  app.get("/api/servidor", async (req) => servidor.estado((req.query as { claude?: string } | undefined)?.claude !== "0"));
  app.post("/api/servidor/motor", async (req) => servidor.trocarMotor(req.body));
  app.post("/api/servidor/reindexar", async () => servidor.reindexar());
  app.post("/api/servidor/perigo", async (req) => servidor.perigo(req.body));
};

export default rotas;
