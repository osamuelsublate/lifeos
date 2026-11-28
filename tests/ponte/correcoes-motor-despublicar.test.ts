import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, FERRAMENTAS_DO_LIFEOS } from "../../ponte/src/motor/claude/ferramentas.ts";
import { publicarArtefato, type Executor } from "../../ponte/src/motor/claude/publicar.ts";
import { ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/**
 * Achado 8: `despublicar_artefato` apagava o gist que a nota indicasse (uma nota editada, ou escrita por uma execução,
 * apontava para qualquer gist da conta). Agora a ponte guarda o id do gist que ela criou, e despublicar é ação tipo A
 * da tela (`POST /api/artefatos/:slug/despublicar`), fora do Claude.
 */

let p: Ponte;
let exec: ReturnType<typeof vi.fn<Executor>>;
beforeEach(async () => {
  p = await ponteDeTeste({ porta: 7789 });
  exec = vi.fn<Executor>(async (_cmd, args) => ({ stdout: args[1] === "create" ? "https://gist.github.com/fulano/abc123\n" : "", stderr: "" }));
  p.ctx.servicos.set("exec:gh", exec);
  const raiz = p.config.pastaDoCofre;
  mkdirSync(join(raiz, "artefatos/gastos"), { recursive: true });
  writeFileSync(join(raiz, "artefatos/gastos/artefato.md"), "---\ntipo: artefato\ntitulo: Gastos\nformato: grafico\nversao: 2\npublicado: false\n---\n");
});
afterEach(() => p.fechar());

const companheira = () => analisarNota(readFileSync(join(p.config.pastaDoCofre, "artefatos/gastos/artefato.md"), "utf8")).fm;

describe("correções do motor (8): despublicar", () => {
  it("o Claude não tem mais despublicar_artefato", () => {
    expect(FERRAMENTAS_DO_LIFEOS).not.toContain("despublicar_artefato");
    const lista = criarFerramentas({ ctx: { servicos: new Map() }, ex: { execucao: { id: "x1", titulo: "t", origem: "voce" } } as never, raiz: p.config.pastaDoCofre, emitir: () => {}, licencas: new Licencas(), exec });
    expect(lista.map((t) => t.name)).not.toContain("despublicar_artefato");
  });

  it("publicar guarda o id do gist no SQLite; despublicar pela tela apaga só esse", async () => {
    const raiz = p.config.pastaDoCofre;
    await publicarArtefato({ raiz, exec, db: p.ctx.db }, { slug: "gastos", html: "<p>revisado</p>" });
    expect(companheira().publicado).toBe("https://gist.github.com/fulano/abc123");
    // alguém trocou o link na nota para outro gist da conta
    const caminho = join(raiz, "artefatos/gastos/artefato.md");
    writeFileSync(caminho, readFileSync(caminho, "utf8").replace("fulano/abc123", "fulano/OUTRO999"));

    const r = await p.api("POST", "/api/artefatos/gastos/despublicar");
    expect(r.status).toBe(200);
    const apagou = exec.mock.calls.filter(([, a]) => a[1] === "delete").map(([, a]) => a[2]);
    expect(apagou).toEqual(["abc123"]); // o que a ponte criou, nunca o da nota
    expect(companheira().publicado).toBe(false);
    expect(companheira().publicado_versao ?? null).toBeNull();

    // de novo: não há mais nada da ponte para apagar
    const outra = await p.api("POST", "/api/artefatos/gastos/despublicar");
    expect(outra.status).toBe(409);
    expect(exec.mock.calls.filter(([, a]) => a[1] === "delete")).toHaveLength(1);
  });

  it("um link que a ponte não criou não é apagado", async () => {
    const caminho = join(p.config.pastaDoCofre, "artefatos/gastos/artefato.md");
    writeFileSync(caminho, readFileSync(caminho, "utf8").replace("publicado: false", "publicado: https://gist.github.com/fulano/naoeh1\npublicado_versao: 2"));
    const r = await p.api("POST", "/api/artefatos/gastos/despublicar");
    expect(r.status).toBe(409);
    expect(exec).not.toHaveBeenCalled();
    expect(companheira().publicado).toBe("https://gist.github.com/fulano/naoeh1");
  });

  it("slug inválido: 400; artefato que não existe: 404", async () => {
    expect((await p.api("POST", "/api/artefatos/..%2Fx/despublicar")).status).toBe(400);
    expect((await p.api("POST", "/api/artefatos/nao-existe/despublicar")).status).toBe(404);
  });
});
