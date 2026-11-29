import { z } from "zod";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, conflito, invalido, naoAchou } from "../nucleo/erros.ts";
import { analisarNota } from "../cofre/formato.ts";
import { partesDaData } from "../cofre/entrada.ts";
import { prepararCofre } from "../cofre/index.ts";

/**
 * O modo Edição da Memória (docs/07-memoria.md §4.15): o arquivo inteiro, com o frontmatter em YAML de verdade.
 *
 * `GET /api/nota/fonte?c=` devolve o texto do arquivo; `PUT /api/nota/fonte?c=` recebe o texto editado, lê o
 * frontmatter e grava pela mesma porta das outras escritas (`gravarNota`: valida pelo tipo, emite `muda`, entra no
 * commit agrupado do usuário). Um bloco de propriedades que não se lê (YAML quebrado) é recusado e nada muda: a tela
 * continua na edição com o texto. Uma nota que não passa no schema do tipo é gravada mesmo assim e volta com a
 * `validacao` (o aviso e o motivo aparecem na nota e ela entra em "Para rever").
 */

const Consulta = z.object({ c: z.string().min(1, "diga a nota em ?c=").max(1000) });
const Corpo = z.object({
  texto: z.string().max(2_000_000),
  /** O `mtime` que a tela leu: se a nota mudou depois (fora do app), a gravação é recusada. */
  mtime: z.number().optional(),
  /** "Editar o arquivo mesmo assim", numa nota de app. */
  mesmoAssim: z.boolean().optional(),
});

const rotas: ModuloDeRotas = (app, ctx) => {
  const { cofre } = prepararCofre(ctx, { log: app.log });

  const nota = (q: unknown) => {
    const rel = cofre.relativo(Consulta.parse(q ?? {}).c);
    if (!/\.md$/i.test(rel)) throw invalido("Só uma nota (.md) abre no modo Edição.");
    return rel;
  };

  app.get("/api/nota/fonte", async (req) => {
    const rel = nota(req.query);
    const texto = await cofre.lerTexto(rel);
    const { mtime, donoApp } = await cofre.lerNota(rel);
    return { caminho: rel, texto, mtime, donoApp: donoApp ?? null };
  });

  app.put("/api/nota/fonte", async (req) => {
    const rel = nota(req.query);
    const b = Corpo.parse(req.body ?? {});
    if (!(await cofre.existe(rel))) throw naoAchou("Essa nota não existe mais. Para criar, use Nova nota.");
    const atual = await cofre.lerNota(rel);
    if (atual.donoApp && !b.mesmoAssim) {
      throw new ErroDaPonte(403, "somente_leitura", `Esta nota é do app ${atual.donoApp}: mude por lá ou peça ao Claude.`);
    }
    if (b.mtime !== undefined && Math.abs(atual.mtime - b.mtime) >= 1) {
      throw conflito("A nota mudou fora do app enquanto você editava. Copie o que escreveu e abra de novo para ver a versão nova.");
    }
    const lida = analisarNota(b.texto.replace(/\r\n?/g, "\n"));
    if (lida.fm.__frontmatter_invalido) {
      throw invalido("O bloco de propriedades (entre as linhas ---) não pôde ser lido: confira os dois-pontos, as aspas e a indentação. Nada foi salvo.");
    }
    const fm = { ...lida.fm };
    if ("atualizada" in fm) fm.atualizada = partesDaData(new Date(), ctx.config.fuso).data;
    return cofre.gravarNota(rel, { fm, corpo: lida.corpo }, { tipo: "voce" });
  });
};

export default rotas;
