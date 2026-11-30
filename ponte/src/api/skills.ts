import { z } from "zod";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { SKILLS_DE_MANUTENCAO } from "../contrato/execucao.ts";
import { escreverNota } from "../cofre/formato.ts";
import { skillsDe } from "../skills/servico.ts";
import { slugDaSkill } from "../skills/skills.ts";
import { registrarFatia } from "./estado.ts";

/**
 * Skills (tipo A: só lê e grava arquivos, nunca chama o modelo):
 * `GET /api/skills` · `GET /api/skills/:nome` · `PUT /api/skills/:nome`.
 *
 * O `:nome` vale com ou sem a barra (`resumo-do-dia` ou `%2Fresumo-do-dia`).
 * O `PUT` recebe o arquivo inteiro em `{ texto }` (ou `{ fm, corpo }`) e recusa `model`/`effort` no cabeçalho.
 */

const CorpoDaSkill = z.union([
  z.object({ texto: z.string() }),
  z.object({ fm: z.record(z.string(), z.unknown()), corpo: z.string() }),
]);

const rotas: ModuloDeRotas = (app, ctx) => {
  const skills = skillsDe(ctx);
  registrarFatia(ctx, "skills", () => skills.listar());

  app.get("/api/skills", async () => ({ skills: skills.listar() }));

  app.get<{ Params: { nome: string } }>("/api/skills/:nome", async (req) => skills.pagina(slugDaSkill(req.params.nome)));

  // excluir: a pasta da skill vai para a lixeira (restaurável); as três de manutenção não saem
  app.delete<{ Params: { nome: string } }>("/api/skills/:nome", async (req) => {
    const slug = slugDaSkill(req.params.nome);
    if (SKILLS_DE_MANUTENCAO.has(`/${slug}`)) throw new ErroDaPonte(403, "proibido", `/${slug} é uma skill de manutenção do LifeOS: a agenda e o e-mail dependem dela.`);
    const cofre = ctx.servicos.get("cofre") as { excluir(c: string): Promise<{ idLixeira: string }> } | undefined;
    if (!cofre) throw new ErroDaPonte(503, "indisponivel", "O cofre não está pronto.");
    const r = await cofre.excluir(`.claude/skills/${slug}`);
    ctx.eventos.mudou({ recurso: "skills", id: slug, op: "removeu" });
    return { nome: slug, removido: true, idLixeira: r.idLixeira };
  });

  app.put<{ Params: { nome: string } }>("/api/skills/:nome", async (req) => {
    const slug = slugDaSkill(req.params.nome);
    const r = CorpoDaSkill.safeParse(req.body);
    if (!r.success) throw invalido("Mande o SKILL.md inteiro em { texto }.");
    const texto = "texto" in r.data ? r.data.texto : escreverNota({ fm: r.data.fm, corpo: r.data.corpo });
    return skills.gravar(slug, texto);
  });
};

export default rotas;
