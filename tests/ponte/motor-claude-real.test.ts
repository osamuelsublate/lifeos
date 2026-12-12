import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { MotorClaude } from "../../ponte/src/motor/claude/motor.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";

/**
 * O teste de fumaça de verdade: chama o Claude (gasta o plano). Só roda com `LIFEOS_TESTE_REAL=1`, com o login do
 * Claude Code da máquina. Haiku, teto de US$ 0,05 e dois turnos (passados em `opcoes`, como num lote interno: desde
 * 12/12 o motor não põe teto sozinho), num cofre temporário.
 *
 *   LIFEOS_TESTE_REAL=1 npx vitest run --config tests/vitest.config.ts tests/ponte/motor-claude-real.test.ts
 */
describe.skipIf(process.env.LIFEOS_TESTE_REAL !== "1")("motor-claude: fumaça com o Claude de verdade", () => {
  it("responde, abre a sessão e devolve o result com custo", async () => {
    const cofre = mkdtempSync(join(tmpdir(), "lifeos-real-"));
    const dados = mkdtempSync(join(tmpdir(), "lifeos-real-dados-"));
    writeFileSync(join(cofre, "CLAUDE.md"), "# Cofre de teste\n\nResponda curto, em português.\n");
    try {
      const config = lerConfig({ LIFEOS_COFRE: cofre, LIFEOS_DADOS: dados, LIFEOS_CONFIG: dados, LIFEOS_PORTA: "9382" });
      const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, arquivoDeEstado: null });
      const ex: ExecucaoEmCurso = {
        execucao: { id: "real-1", titulo: "Fumaça", fluxo: "pedido avulso", origem: "voce", gatilho: "você", modelo: "haiku", estado: "rodando", inicio: Date.now(), fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [], teto: 0.05 },
        pedido: { pedido: "Responda só a palavra: pronto", modelo: "haiku", contexto: [], anexos: [], origem: "voce" },
        colunas: { livre: ["Read"], aprovacao: [], nunca: [] },
        opcoes: { maxTurnos: 2, teto: 0.05 },
      };
      const ev: EventoDoMotor[] = [];
      const servicos = { pedirAprovacao: async () => ({ aprovado: false }), perguntar: async () => null };
      for await (const e of motor.executar(ex, AbortSignal.timeout(120_000), servicos)) ev.push(e);
      expect(ev[0]).toMatchObject({ tipo: "inicio", sessao: expect.any(String) });
      const fim = ev.find((e) => e.tipo === "fim") as Extract<EventoDoMotor, { tipo: "fim" }>;
      expect(fim.ok).toBe(true);
      expect(fim.texto?.toLowerCase()).toContain("pronto");
      expect(fim.resultado?.total_cost_usd).toBeGreaterThan(0);
      expect(ev.some((e) => e.tipo === "texto")).toBe(true);
    } finally {
      rmSync(cofre, { recursive: true, force: true });
      rmSync(dados, { recursive: true, force: true });
    }
  }, 180_000);
});
