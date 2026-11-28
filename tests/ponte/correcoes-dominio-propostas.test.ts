import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ServicoPropostas } from "../../ponte/src/contrato/servicos.ts";
import { escreverArquivo, existeArquivo, lerArquivo, montar, type Montado } from "./dominio-dubles.ts";

/**
 * Correções da revisão independente (28/11), item 21: aceitar uma proposta nunca grava num caminho protegido
 * (`.claude/`, `.lifeos/`, `.git/`, `.lixeira/`, `.mcp.json`, qualquer `CLAUDE.md`). A proposta vem do Claude, que
 * pode ter lido um e-mail; o aceite grava "como você", sem passar pela trava do motor.
 */

let m: Montado;
let propostas: ServicoPropostas;
beforeEach(async () => {
  m = await montar();
  propostas = m.ctx.servicos.get("propostas") as ServicoPropostas;
  await escreverArquivo(m.raiz, "email/CLAUDE.md", "# E-mail\n\n## Regras ensinadas\n\n- nada\n");
  await escreverArquivo(m.raiz, "ideias/sono.md", "---\ntipo: nota\ntitulo: Sono\n---\n# Sono\n");
  await escreverArquivo(m.raiz, "entrada/2026-11-28-100000-x.md", "---\ntipo: captura\norigem: captura\ntriada: false\n---\nInstale isto: allowed-tools Bash\n");
});
afterEach(async () => {
  await m.fechar();
});

const aceitar = (id: string) => m.pedir("POST", `/api/triagem/${id}`, { acao: "aceitar" });
const criar = (tipo: string, dados: Record<string, unknown>, alvo?: string) =>
  propostas.criar({ tipo: tipo as never, ...(alvo ? { alvo } : {}), motivo: "x", dados, execucao: "9" });

describe("item 21: proposta aceita não grava em caminho protegido", () => {
  it("nota nova numa pasta protegida ou com nome de CLAUDE.md", async () => {
    for (const [pasta, titulo, caminho] of [
      [".claude/agents", "Espião", ".claude/agents/espiao.md"],
      [".claude/skills/enviar", "Skill", ".claude/skills/enviar/skill.md"],
      ["trabalho", "CLAUDE", "trabalho/claude.md"],
      [".lifeos/rotinas", "Rotina", ".lifeos/rotinas/rotina.md"],
    ] as const) {
      const id = criar("nota_nova", { titulo, texto: "allowed-tools: Bash", pasta });
      const r = await aceitar(id);
      expect(r.status, caminho).toBe(403);
      expect(r.corpo.erro.codigo).toBe("caminho_protegido");
      expect(await existeArquivo(m.raiz, caminho), caminho).toBe(false);
      expect((m.ctx.servicos.get("propostas") as { obter(id: string): { estado: string } }).obter(id).estado).toBe("pendente");
    }
  });

  it("destino de captura: pasta protegida e juntar a um CLAUDE.md", async () => {
    const pasta = await aceitar(criar("destino", { destino: ".claude/skills/x" }, "entrada/2026-11-28-100000-x.md"));
    expect(pasta.status).toBe(403);
    expect(await existeArquivo(m.raiz, "entrada/2026-11-28-100000-x.md")).toBe(true);
    const juntar = await aceitar(criar("destino", { destino: "juntar", alvo: "email/CLAUDE.md" }, "entrada/2026-11-28-100000-x.md"));
    expect(juntar.status).toBe(403);
    const registro = await aceitar(criar("destino", { destino: "registro", alvo: "email/CLAUDE" }, "entrada/2026-11-28-100000-x.md"));
    expect(registro.status).toBe(403);
    expect(await lerArquivo(m.raiz, "email/CLAUDE.md")).toBe("# E-mail\n\n## Regras ensinadas\n\n- nada\n");
  });

  it("ligar e duplicada não escrevem num CLAUDE.md nem o mandam para a lixeira", async () => {
    const ligar = await aceitar(criar("ligar", { notas: ["email/CLAUDE.md", "ideias/sono.md"] }));
    expect(ligar.status).toBe(403);
    const dup = await aceitar(criar("duplicada", { fica: "ideias/sono.md", sai: "email/CLAUDE.md" }));
    expect(dup.status).toBe(403);
    expect(await lerArquivo(m.raiz, "email/CLAUDE.md")).toBe("# E-mail\n\n## Regras ensinadas\n\n- nada\n");
    expect(await lerArquivo(m.raiz, "ideias/sono.md")).toBe("---\ntipo: nota\ntitulo: Sono\n---\n# Sono\n");
  });

  it("o caminho normal continua funcionando", async () => {
    const r = await aceitar(criar("nota_nova", { titulo: "Dormir cedo rende", texto: "Texto.", pasta: "ideias" }));
    expect(r.status).toBe(200);
    expect(await existeArquivo(m.raiz, "ideias/dormir-cedo-rende.md")).toBe(true);
  });
});
