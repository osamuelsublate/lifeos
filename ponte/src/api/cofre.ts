import { stat } from "node:fs/promises";
import { z } from "zod";
import { registrarFatia } from "./estado.ts";
import type { Contexto, ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, conflito, invalido } from "../nucleo/erros.ts";
import { PASTAS_FIXAS, juntar, nomeDe, pastaDe, slug } from "../cofre/caminhos.ts";
import { ehClaudeDaRaiz, ehClaudeMd, type CofreDoDisco } from "../cofre/cofre.ts";
import { partesDaData } from "../cofre/entrada.ts";
import { prepararCofre } from "../cofre/index.ts";

/**
 * As rotas do cofre (prompt §5, grupo "Cofre"), todas tipo A. `/api/arvore`, `/api/busca` e `/api/ligacoes` são da
 * frente índice. Toda escrita devolve o objeto gravado; o SSE recebe o `muda` pelo serviço.
 */

const PREFERENCIAS = ".lifeos/preferencias.json";

const somenteLeitura = (app: string) =>
  new ErroDaPonte(403, "somente_leitura", `Esta nota é do app ${app}: mude por lá ou peça ao Claude.`);

/** O que a API do usuário não mexe: notas de app, pastas fixas, `CLAUDE.md`. */
async function conferirMexer(cofre: CofreDoDisco, rel: string, o: { estrutura?: boolean; mesmoAssim?: boolean } = {}) {
  const dono = await cofre.donoApp(rel);
  if (dono && !o.mesmoAssim) throw somenteLeitura(dono);
  if (o.estrutura) {
    if (PASTAS_FIXAS.has(rel)) {
      const qual = rel === "entrada" ? "A caixa de entrada" : "A pasta ideias";
      throw new ErroDaPonte(403, "proibido", `${qual} é do sistema: não sai do lugar nem pode ser excluída. As notas dentro dela podem.`);
    }
    if (ehClaudeMd(rel)) throw new ErroDaPonte(403, "proibido", "O CLAUDE.md é as regras da pasta: ele não sai do lugar.");
  }
}

async function lerPreferencias(cofre: CofreDoDisco): Promise<Record<string, unknown>> {
  try {
    const p = JSON.parse(await cofre.lerTexto(PREFERENCIAS)) as unknown;
    return p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function favoritos(cofre: CofreDoDisco): Promise<string[]> {
  const f = (await lerPreferencias(cofre)).favoritos;
  return Array.isArray(f) ? f.filter((x): x is string => typeof x === "string") : [];
}

async function gravarFavoritos(ctx: Contexto, cofre: CofreDoDisco, lista: string[]) {
  const prefs = await lerPreferencias(cofre);
  const nova = [...new Set(lista)];
  await cofre.gravarTexto(PREFERENCIAS, JSON.stringify({ ...prefs, favoritos: nova }, null, 2) + "\n", { tipo: "voce" });
  ctx.eventos.mudou({ recurso: "favoritos", op: "mudou", dado: nova });
  return nova;
}

/** Favoritos acompanham o que foi movido (`de` → `para`) e saem com o que foi excluído (`para` = null). */
async function acompanharFavoritos(ctx: Contexto, cofre: CofreDoDisco, de: string, para: string | null) {
  const atuais = await favoritos(cofre);
  const novos = atuais.flatMap((f) => {
    if (f !== de && !f.startsWith(de + "/")) return [f];
    return para === null ? [] : [para + f.slice(de.length)];
  });
  if (novos.join("\n") !== atuais.join("\n")) await gravarFavoritos(ctx, cofre, novos);
}

const Caminho = z.string().min(1, "diga o caminho");
const CorpoDaNota = z.object({
  fm: z.record(z.string(), z.unknown()).default({}),
  corpo: z.string().default(""),
  /** O `mtime` que o front leu: se a nota mudou depois (fora do app), a gravação é recusada. */
  mtime: z.number().optional(),
  /** "Editar o arquivo mesmo assim" (docs/07-memoria.md §4.18), numa nota de app. */
  mesmoAssim: z.boolean().optional(),
});
const NovaNota = z.object({
  caminho: z.string().optional(),
  pasta: z.string().optional(),
  nome: z.string().optional(),
  fm: z.record(z.string(), z.unknown()).optional(),
  corpo: z.string().optional(),
});

const rotas: ModuloDeRotas = (app, ctx) => {
  const { cofre, git } = prepararCofre(ctx, { log: app.log });

  registrarFatia(ctx, "favoritos", async () => {
    try {
      return await favoritos(cofre);
    } catch {
      return [];
    }
  });

  const c = (q: unknown) => Caminho.parse((q as { c?: unknown } | undefined)?.c);

  app.get("/api/nota", async (req) => {
    const rel = cofre.relativo(c(req.query));
    if (/\.md$/i.test(rel)) return cofre.lerNota(rel);
    const texto = await cofre.lerTexto(rel);
    const { mtimeMs } = await stat(cofre.resolver(rel));
    return { caminho: rel, texto, mtime: mtimeMs, donoApp: await cofre.donoApp(rel) };
  });

  app.put("/api/nota", async (req) => {
    const rel = cofre.relativo(c(req.query));
    const b = CorpoDaNota.parse(req.body ?? {});
    await conferirMexer(cofre, rel, { mesmoAssim: b.mesmoAssim });
    if (!(await cofre.existe(rel))) throw new ErroDaPonte(404, "nao_encontrado", "Essa nota não existe. Para criar, use Nova nota.");
    if (b.mtime !== undefined) {
      const atual = await cofre.lerNota(rel);
      if (Math.abs(atual.mtime - b.mtime) >= 1) throw conflito("A nota mudou fora do app enquanto você editava. Recarregue para ver a versão nova.");
    }
    const fm = { ...b.fm };
    if ("atualizada" in fm) fm.atualizada = partesDaData(new Date(), ctx.config.fuso).data;
    return cofre.gravarNota(rel, { fm, corpo: b.corpo }, { tipo: "voce" });
  });

  app.post("/api/nota", async (req, res) => {
    const b = NovaNota.parse(req.body ?? {});
    let rel: string;
    let fm = b.fm;
    let corpo = b.corpo;
    if (b.caminho) {
      rel = cofre.relativo(b.caminho);
      if (!/\.[a-z0-9]+$/i.test(nomeDe(rel))) rel += ".md";
    } else {
      const nome = (b.nome ?? "").trim();
      if (!nome) throw invalido("Dê um nome para a nota.");
      const pasta = cofre.relativo((b.pasta ?? "entrada").trim() || "entrada");
      rel = juntar(pasta, `${slug(nome)}.md`);
      const hoje = partesDaData(new Date(), ctx.config.fuso).data;
      fm ??= { tipo: "nota", titulo: nome, tags: [nomeDe(pasta) || "notas"], criada: hoje, atualizada: hoje };
      corpo ??= `# ${nome}\n`;
    }
    await conferirMexer(cofre, rel);
    if (await cofre.existe(rel)) throw conflito(`Já existe uma nota ${nomeDe(rel)} em ${pastaDe(rel) || "a raiz do cofre"}.`);
    const nota = await cofre.gravarNota(rel, { fm: fm ?? {}, corpo: corpo ?? "" }, { tipo: "voce" });
    return res.code(201).send(nota);
  });

  const mover = async (de: string, para: string) => {
    await conferirMexer(cofre, de, { estrutura: true });
    await conferirMexer(cofre, para);
    const r = await cofre.mover(de, para, { tipo: "voce" });
    await acompanharFavoritos(ctx, cofre, de, para);
    const nota = /\.md$/i.test(para) ? await cofre.lerNota(para).catch(() => null) : null;
    return { de, para, reescritas: r.reescritas, nota };
  };

  app.post("/api/mover", async (req) => {
    const b = z.object({ de: Caminho, para: z.string().optional(), pasta: z.string().optional() }).parse(req.body ?? {});
    const de = cofre.relativo(b.de);
    if (b.para === undefined && b.pasta === undefined) throw invalido("Diga para onde mover.");
    const para = b.para !== undefined ? cofre.relativo(b.para) : juntar(cofre.relativo(b.pasta ?? ""), nomeDe(de));
    if (!para) throw invalido("Diga para onde mover.");
    if (/\.md$/i.test(de) && !pastaDe(para) && b.pasta !== undefined) throw invalido("Uma nota fica sempre dentro de uma pasta de Notas.");
    return mover(de, para);
  });

  app.post("/api/renomear", async (req) => {
    const b = z.object({ c: Caminho, nome: z.string() }).parse(req.body ?? {});
    const de = cofre.relativo(b.c);
    let nome = b.nome.trim().replace(/[/\\]/g, "-");
    if (!nome) throw invalido("Dê um nome novo.");
    if (/\.md$/i.test(de) && !/\.md$/i.test(nome)) nome += ".md";
    const para = juntar(pastaDe(de), nome);
    if (para === de) return { de, para, reescritas: [], nota: /\.md$/i.test(de) ? await cofre.lerNota(de) : null };
    return mover(de, para);
  });

  app.post("/api/pasta", async (req, res) => {
    const b = z.object({ caminho: z.string().optional(), pai: z.string().optional(), nome: z.string().optional() }).parse(req.body ?? {});
    const nome = (b.nome ?? "").trim().replace(/[/\\]/g, "-");
    const rel = b.caminho ? cofre.relativo(b.caminho) : juntar(cofre.relativo(b.pai ?? ""), nome);
    if (!rel) throw invalido("Dê um nome para a pasta.");
    await conferirMexer(cofre, rel);
    return res.code(201).send(await cofre.criarPasta(rel, { tipo: "voce" }));
  });

  app.post("/api/excluir", async (req) => {
    const b = z.object({ c: Caminho }).parse(req.body ?? {});
    const rel = cofre.relativo(b.c);
    if (!ehClaudeDaRaiz(rel)) await conferirMexer(cofre, rel, { estrutura: true });
    const r = await cofre.excluir(rel, { tipo: "voce" });
    await acompanharFavoritos(ctx, cofre, rel, null);
    const item = (await cofre.listarLixeira()).find((i) => i.id === r.idLixeira) ?? null;
    return { idLixeira: r.idLixeira, caminho: rel, item };
  });

  app.get("/api/lixeira", async () => cofre.listarLixeira());

  app.post("/api/restaurar", async (req) => {
    const b = z.object({ id: z.string().min(1, "diga o item da lixeira") }).parse(req.body ?? {});
    const r = await cofre.restaurar(b.id, { tipo: "voce" });
    const nota = /\.md$/i.test(r.caminho) ? await cofre.lerNota(r.caminho).catch(() => null) : null;
    return { caminho: r.caminho, nota };
  });

  app.get("/api/historico", async (req) => {
    const q = z.object({ c: z.string().optional(), limite: z.coerce.number().int().positive().max(1000).optional() }).parse(req.query ?? {});
    const caminho = q.c ? cofre.relativo(q.c) : undefined;
    return git.log(caminho || undefined, q.limite ?? 100);
  });

  app.get("/api/historico/:commit", async (req) => {
    const { commit } = z.object({ commit: z.string() }).parse(req.params);
    return git.mostrar(commit);
  });

  app.post("/api/favoritos", async (req) => {
    const b = z
      .object({ c: z.string().optional(), favorito: z.boolean().optional(), favoritos: z.array(z.string()).optional() })
      .parse(req.body ?? {});
    if (b.favoritos) return { favoritos: await gravarFavoritos(ctx, cofre, b.favoritos.map((f) => cofre.relativo(f))) };
    if (!b.c) throw invalido("Diga qual nota.");
    const rel = cofre.relativo(b.c);
    const atuais = await favoritos(cofre);
    const quer = b.favorito ?? !atuais.includes(rel);
    const nova = quer ? [...atuais.filter((f) => f !== rel), rel] : atuais.filter((f) => f !== rel);
    return { favoritos: await gravarFavoritos(ctx, cofre, nova), favorito: quer };
  });
};

export default rotas;
