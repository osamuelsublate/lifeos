import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { motivoParaRecusar } from "../../ponte/src/motor/claude/ganchos.ts";
import { decidirNaExecucao } from "../../ponte/src/motor/claude/trava.ts";

/** Achado 12: um link simbólico pendurado (o alvo ainda não existe) não pode parecer de dentro do cofre. */

let raiz: string;
let fora: string;

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-pendurado-"));
  fora = mkdtempSync(join(tmpdir(), "lifeos-pendurado-fora-"));
  mkdirSync(join(raiz, "reg"), { recursive: true });
  symlinkSync(join(fora, "alvo.jsonl"), join(raiz, "reg/x.jsonl")); // o alvo não existe
  symlinkSync(join(fora, "pasta-que-nao-existe"), join(raiz, "pendurada")); // uma pasta pendurada
  symlinkSync("../reg/nada.md", join(raiz, "reg/relativo.md")); // pendurado, mas cai dentro
});
afterAll(() => {
  rmSync(raiz, { recursive: true, force: true });
  rmSync(fora, { recursive: true, force: true });
});

function ex(origem: "voce" | "rotina" = "rotina"): ExecucaoEmCurso {
  return {
    execucao: { id: "1", titulo: "t", fluxo: "pedido avulso", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "oi", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: ["Write", "Edit"], aprovacao: [], nunca: [] },
  };
}

describe("correções do motor (12): link simbólico pendurado", () => {
  it("decidirNaExecucao nega o Write por um link pendurado que aponta para fora", () => {
    expect(decidirNaExecucao(ex(), "Write", { file_path: "reg/x.jsonl" }, raiz).veredito).toBe("negar");
    expect(decidirNaExecucao(ex(), "Write", { file_path: join(raiz, "reg/x.jsonl") }, raiz).veredito).toBe("negar");
    expect(decidirNaExecucao(ex(), "Write", { file_path: "pendurada/novo.md" }, raiz).veredito).toBe("negar");
    // num pedido seu, escrever fora do cofre vale (apps de projeto): o link é seguido até o alvo de fora
    expect(decidirNaExecucao(ex("voce"), "Write", { file_path: "reg/x.jsonl" }, raiz).veredito).toBe("liberar");
    // ...menos depois de ler um conector
    expect(decidirNaExecucao({ ...ex("voce"), leuDeConector: true }, "Write", { file_path: "reg/x.jsonl" }, raiz).veredito).toBe("esperar");
  });

  it("o gancho motivoParaRecusar recusa também", () => {
    expect(motivoParaRecusar(raiz, "reg/x.jsonl", "pedido avulso", [])).toEqual(expect.any(String));
    expect(motivoParaRecusar(raiz, "pendurada/novo.md", "pedido avulso", [])).toEqual(expect.any(String));
  });

  it("um link pendurado que cai dentro do cofre e um arquivo novo comum continuam valendo", () => {
    expect(decidirNaExecucao(ex(), "Write", { file_path: "reg/relativo.md" }, raiz).veredito).toBe("liberar");
    expect(decidirNaExecucao(ex(), "Write", { file_path: "reg/novo.md" }, raiz).veredito).toBe("liberar");
    expect(motivoParaRecusar(raiz, "reg/novo.md", "pedido avulso", [])).toBeNull();
  });
});
