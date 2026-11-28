import { z } from "zod";
import { TIPOS_DE_PROPOSTA } from "../contrato/servicos.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { conflito, invalido, naoAchou } from "../nucleo/erros.ts";
import { aplicarDestino, caminhoDaCaptura, capturar, listarEntrada } from "../cofre/entrada.ts";
import { prepararCofre } from "../cofre/index.ts";
import { PropostasDoBanco, aceitarProposta } from "../cofre/propostas.ts";

/**
 * Captura e triagem (prompt §5, grupo "Captura e triagem"). Capturar e triar são tipo A; as propostas nascem numa
 * execução (B ou C) por `ctx.servicos.get("propostas").criar(…)` e esperam aqui o aceite da pessoa.
 */

const Captura = z.object({
  texto: z.string().min(1, "escreva alguma coisa para capturar"),
  origem: z.enum(["chat", "captura", "email", "outro"]).optional(),
  formato: z.enum(["texto", "link", "audio", "foto"]).optional(),
  anexos: z.array(z.string()).default([]),
});

const rotas: ModuloDeRotas = (app, ctx) => {
  const { cofre } = prepararCofre(ctx, { log: app.log });
  const propostas = new PropostasDoBanco(ctx.db, ctx.eventos);
  ctx.servicos.set("propostas", propostas);

  const sugestaoDe = (caminho: string) => {
    const p = propostas.pendenteDe(caminho, "destino");
    if (!p || typeof p.dados.destino !== "string") return null;
    const alvo = typeof p.dados.alvo === "string" ? p.dados.alvo : typeof p.dados.nota === "string" ? p.dados.nota : null;
    return { destino: p.dados.destino, alvo, motivo: p.motivo, proposta: p.id };
  };

  app.post("/api/captura", async (req, res) => {
    const b = Captura.parse(req.body ?? {});
    return res.code(201).send(await capturar(cofre, ctx.config.fuso, b));
  });

  app.get("/api/entrada", async () => listarEntrada(cofre, sugestaoDe));

  app.post("/api/entrada/:id/destino", async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const b = z.object({ destino: z.string().optional(), alvo: z.string().nullable().optional() }).parse(req.body ?? {});
    const caminho = caminhoDaCaptura(id);
    if (!(await cofre.existe(caminho))) throw naoAchou("Essa captura não está mais na caixa de entrada.");
    const atual = await cofre.lerNota(caminho);
    if (atual.fm.triada === true) throw conflito("Essa captura já foi triada.");
    const proposta = propostas.pendenteDe(caminho, "destino");
    const sugerido = sugestaoDe(caminho) ?? (typeof atual.fm.destino_sugerido === "string" ? { destino: atual.fm.destino_sugerido, alvo: null } : null);
    const destino = b.destino ?? sugerido?.destino;
    if (!destino) throw invalido("Esta captura ainda não tem destino sugerido. Escolha um.");
    const alvo = b.alvo !== undefined ? b.alvo : b.destino === undefined || b.destino === sugerido?.destino ? (sugerido?.alvo ?? null) : null;
    const r = await aplicarDestino(cofre, ctx.config.fuso, caminho, { destino, alvo });
    if (proposta) {
      const aceitou = destino === proposta.dados.destino;
      propostas.resolver(proposta.id, aceitou ? "aceita" : "recusada", { destino: r.destino, criada: r.criada ?? null, alvo: r.alvo ?? null });
    }
    return r;
  });

  app.get("/api/triagem", async (req) => {
    const q = z
      .object({ estado: z.enum(["pendente", "aceita", "recusada"]).optional(), tipo: z.enum(TIPOS_DE_PROPOSTA).optional() })
      .parse(req.query ?? {});
    return propostas.listar(q);
  });

  app.post("/api/triagem/:id", async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const b = z
      .object({ acao: z.enum(["aceitar", "recusar", "editar"]), dados: z.record(z.string(), z.unknown()).optional() })
      .parse(req.body ?? {});
    const p = propostas.obter(id);
    if (!p) throw naoAchou("Essa proposta não existe.");
    if (p.estado !== "pendente") throw conflito("Essa proposta já foi resolvida.");
    if (b.acao === "recusar") {
      propostas.resolver(id, "recusada");
      return propostas.obter(id);
    }
    if (b.acao === "editar") {
      // "Ajustar": guarda o que a pessoa mudou; a proposta continua esperando o aceite
      propostas.atualizarDados(id, { ...p.dados, ...(b.dados ?? {}) });
      return propostas.obter(id);
    }
    await aceitarProposta(ctx, cofre, propostas, p, b.dados ?? {});
    return propostas.obter(id);
  });
};

export default rotas;
