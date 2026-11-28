import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publicarArtefato } from "../../ponte/src/motor/claude/publicar.ts";

// A skill /publicar-artefato não escreve em artefatos/: manda o HTML revisado no pedido, e a ponte grava o retrato.
describe("publicar_artefato com o HTML revisado no pedido", () => {
  const montar = () => {
    const raiz = mkdtempSync(join(tmpdir(), "lifeos-pub-"));
    mkdirSync(join(raiz, "artefatos/gastos"), { recursive: true });
    writeFileSync(join(raiz, "artefatos/gastos/artefato.md"), "---\ntipo: artefato\ntitulo: Gastos\nformato: grafico\nversao: 2\npublicado: false\n---\nOi\n");
    const chamadas: string[][] = [];
    const exec = async (cmd: string, args: string[]) => {
      chamadas.push([cmd, ...args]);
      return { stdout: "https://gist.github.com/abc123\n", stderr: "" };
    };
    return { raiz, chamadas, exec };
  };

  it("grava publico-vN.html com o HTML exato e publica esse arquivo", async () => {
    const { raiz, chamadas, exec } = montar();
    const r = await publicarArtefato({ raiz, exec }, { slug: "gastos", html: "<h1>Gastos (sem nomes)</h1>" });
    expect(r).toMatchObject({ url: "https://gist.github.com/abc123", versao: 2, arquivo: "artefatos/gastos/publico-v2.html" });
    expect(readFileSync(join(raiz, "artefatos/gastos/publico-v2.html"), "utf8")).toBe("<h1>Gastos (sem nomes)</h1>");
    expect(chamadas[0]).toEqual(["gh", "gist", "create", join(raiz, "artefatos/gastos/publico-v2.html"), "--desc", "Gastos (v2)"]);
    expect(chamadas[0]).not.toContain("--public");
    expect(readFileSync(join(raiz, "artefatos/gastos/artefato.md"), "utf8")).toMatch(/publicado: 'https:\/\/gist\.github\.com\/abc123'|publicado: https:\/\/gist\.github\.com\/abc123/);
  });
  it("HTML vazio é recusado e nada sai", async () => {
    const { raiz, chamadas, exec } = montar();
    await expect(publicarArtefato({ raiz, exec }, { slug: "gastos", html: "  " })).rejects.toThrow(/vazio/);
    expect(chamadas).toEqual([]);
  });
});
