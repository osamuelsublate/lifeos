import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import type { ColunasDePermissao, ExecucaoDaLoja, Origem } from "../../ponte/src/contrato/execucao.ts";
import { validarFrontmatter } from "../../ponte/src/contrato/notas.ts";
import { etapa, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

// A tabela de origem × coluna (prompt §6.4) de ponta a ponta, com o MotorSimulado: a etapa "Aguardar você" de
// /triagem-email chama mcp__claude_ai_Gmail__send_message, e a coluna dela decide o que acontece.
const FERRAMENTA = "mcp__claude_ai_Gmail__send_message";
const COLUNAS: Record<"livre" | "aprovacao" | "nunca", ColunasDePermissao> = {
  livre: { livre: [FERRAMENTA], aprovacao: [], nunca: [] },
  aprovacao: { livre: [], aprovacao: [FERRAMENTA], nunca: [] },
  nunca: { livre: [], aprovacao: [], nunca: [FERRAMENTA] },
};
// passa direto → feito; para → aguardando; nunca → erro (com a entrega de problema)
const ESPERADO: Record<Origem, Record<keyof typeof COLUNAS, "feito" | "aguardando" | "erro">> = {
  voce: { livre: "feito", aprovacao: "feito", nunca: "erro" },
  sugestao: { livre: "feito", aprovacao: "feito", nunca: "erro" },
  rotina: { livre: "feito", aprovacao: "aguardando", nunca: "erro" },
  tarefa: { livre: "feito", aprovacao: "aguardando", nunca: "erro" },
};

let p: Ponte;
beforeAll(async () => {
  p = await ponteDeTeste({ porta: 7770 });
});
afterAll(() => p.fechar());

describe("origem × coluna, de ponta a ponta com o simulado", () => {
  for (const [origem, linha] of Object.entries(ESPERADO) as Array<[Origem, (typeof ESPERADO)[Origem]]>) {
    for (const col of ["livre", "aprovacao", "nunca"] as const) {
      it(`${origem} × ${col} → ${linha[col]}`, async () => {
        const ex = p.execucoes.abrir({ pedido: "/triagem-email", modelo: "haiku", origem, contexto: [], anexos: [] }, { colunas: COLUNAS[col] });
        const esperado = linha[col];
        if (esperado === "aguardando") {
          await p.ate(ex.id, "aguardando");
          expect(etapa(p.execucoes.obter(ex.id)!, "aprova")!.estado).toBe("aguardando");
          expect(p.aprovacoes.achar(ex.id)!.estado).toBe("pendente");
          p.execucoes.cancelar(ex.id); // limpa para a próxima linha da tabela
          await p.execucoes.esperar(ex.id);
          return;
        }
        const fim = await p.execucoes.esperar(ex.id);
        expect(fim.estado).toBe(esperado);
        expect(p.aprovacoes.listar({ execucao: ex.id })).toHaveLength(0); // nada entrou em Aprovações
        if (esperado === "erro") expect(p.entregas.achar(ex.id)!.tipo).toBe("problema");
        else expect(etapa(fim, "envia")!.estado).toBe("feito");
      });
    }
  }
});

describe("o seu pedido já é o ok", () => {
  it("você → a etapa de aprovação passa direto, sem Pendentes nem aviso de ok", async () => {
    const ex = await p.pedir("/triagem-email", { modelo: "haiku" });
    expect(ex.gatilho).toBe("você");
    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("feito");
    const ap = etapa(fim, "aprova")!;
    expect(ap.estado).toBe("feito");
    expect(ap.linhas.at(-1)).toBe("o seu pedido já é o ok: seguiu sem passar por Aprovações");
    expect(fim.decisao ?? null).toBeNull();
    expect(p.aprovacoes.listar({ execucao: ex.id })).toHaveLength(0);
    const avisos = p.notificacoes.listar({ limite: 500 }).filter((n) => n.rota === `aprovacoes/${ex.id}`);
    expect(avisos).toHaveLength(0);
    // o aviso fala do resultado, nunca de "a skill rodou"
    const aviso = p.notificacoes.listar({ limite: 500 }).find((n) => n.rota === `entregas/${ex.id}`)!;
    expect(aviso.txt).toBe("<b>Sua caixa está triada: 3 e-mails precisam de você</b><br>23 e-mails lidos, 2 rascunhos de resposta prontos");
  });

  it("publicar um artefato para sempre, mesmo pedido por você (a revisão de privacidade)", async () => {
    const ex = await p.pedir("/publicar-artefato lisboa-roteiro");
    await p.ate(ex.id, "aguardando");
    const ap = p.aprovacoes.achar(ex.id)!;
    expect(ap).toMatchObject({ tipo: "publicar", estado: "pendente", ferramenta: "mcp__lifeos__publicar_artefato", acao: "Publicar por link" });
    await p.api("POST", `/api/aprovacoes/${ap.id}`, { decisao: "aprovar" });
    expect((await p.execucoes.esperar(ex.id)).estado).toBe("feito");
  });
});

describe("rotina: para, aprova com edição, vira entrega", () => {
  let ex: ExecucaoDaLoja;
  it("para em Aprovações com o rascunho, a entrega já publicada e o aviso 'Falta o seu ok'", async () => {
    ex = (await p.execucoes.abrir({ pedido: "/triagem-email", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] }, { rotina: "Triagem da manhã" })) as unknown as ExecucaoDaLoja;
    await p.ate(ex.id, "aguardando");

    const { corpo: lista } = await p.api("GET", "/api/aprovacoes?estado=pendente");
    const ap = lista.find((a: { execucao: string }) => a.execucao === ex.id);
    expect(ap).toMatchObject({ estado: "pendente", acao: "Enviar e-mail: Contrato do apartamento", conector: "Gmail", gatilho: "rotina" });
    expect(ap.rascunho).toMatch(/^Olá, equipe da Imobiliária Lar!/);
    expect(ap.entrada).toMatchObject({ para: "imobiliaria@exemplo.com.br", assunto: "Re: Contrato do apartamento" });

    const { corpo: e } = await p.api<ExecucaoDaLoja>("GET", `/api/execucoes/${ex.id}`);
    expect(e.estado).toBe("aguardando");
    expect(e.aprovacao).toBe(ap.id);
    expect(e.rascunho).toBe(ap.rascunho);
    expect(etapa(e, "envia")!.estado).toBe("fila"); // nada saiu ainda
    // a entrega é publicada na parada, antes do aviso (docs/06 §2.7)
    expect(e.entrega).toMatchObject({ id: ex.id, tipo: "resumo", titulo: "Sua caixa está triada: 3 e-mails precisam de você", lida: false });

    const aviso = p.notificacoes.listar().find((n) => n.rota === `aprovacoes/${ex.id}`)!;
    expect(aviso.txt).toBe("<b>Sua caixa está triada: 3 e-mails precisam de você</b><br>Falta o seu ok: Enviar e-mail: Contrato do apartamento");
    expect(p.globais.some((g) => g.canal === "aprovacao" && (g.dado as { id: string }).id === ap.id)).toBe(true);
  });

  it("aprovar com edição: a ação segue com o texto editado e a execução termina", async () => {
    const ap = p.aprovacoes.achar(ex.id)!;
    const editada = { ...ap.entrada, texto: "Olá! Recebi o contrato. Assino hoje e envio até sexta." };
    const r = await p.api("POST", `/api/aprovacoes/${ex.id}`, { decisao: "aprovar", entradaEditada: editada });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ estado: "aprovada", editado: true, interrompida: false, rascunho: editada.texto });

    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("feito");
    expect(fim.decisao).toMatchObject({ tipo: "aprovado", editado: true });
    expect(fim.rascunho).toBe(editada.texto);
    expect(fim.rascunhoOriginal).toMatch(/^Olá, equipe da Imobiliária Lar!/);
    expect(etapa(fim, "aprova")!.linhas.at(-1)).toBe("aprovado por você, com a sua edição");
    expect(etapa(fim, "envia")!.estado).toBe("feito");

    // depois do seu ok, o aviso diz o que foi feito
    const feito = p.notificacoes.listar().find((n) => n.rota === `entregas/${ex.id}`)!;
    expect(feito.txt).toBe("<b>Feito: Enviar e-mail: Contrato do apartamento</b><br>Sua caixa está triada: 3 e-mails precisam de você");

    // a entrega é uma nota válida do cofre, com a decisão
    const en = p.entregas.achar(ex.id)!;
    expect(en.caminho).toMatch(/^entregas\/\d{4}-\d{2}-\d{2}-sua-caixa-esta-triada-3-e-mails-precisam-de-voce(-\d+)?\.md$/); // as linhas da tabela acima tiveram a mesma manchete

    const arq = join(p.config.pastaDoCofre, en.caminho);
    expect(existsSync(arq)).toBe(true);
    await new Promise((r) => setTimeout(r, 50)); // a decisão é regravada na nota sem bloquear a resposta
    const nota = analisarNota(readFileSync(arq, "utf8"));
    expect(validarFrontmatter(nota.fm)).toMatchObject({ ok: true, tipo: "entrega" });
    expect(nota.fm).toMatchObject({ tipo_entrega: "resumo", execucao: ex.id, dominio: "trabalho", decisao: { tipo: "aprovado", editado: true } });

    expect((await p.api("GET", `/api/aprovacoes/${ex.id}`)).corpo.estado).toBe("aprovada");
    expect((await p.api("GET", "/api/aprovacoes?estado=resolvidas")).corpo.some((a: { execucao: string }) => a.execucao === ex.id)).toBe(true);
  });

  it("decidir de novo é recusado com 409", async () => {
    const r = await p.api("POST", `/api/aprovacoes/${ex.id}`, { decisao: "recusar" });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toBe("Esta aprovação já foi decidida.");
  });
});

describe("recusar", () => {
  it("encerra como cancelado: as etapas seguintes nunca rodam e nenhuma entrega de sucesso sai depois", async () => {
    const ex = p.execucoes.abrir({ pedido: "/agendar dentista", modelo: "haiku", origem: "tarefa", contexto: [], anexos: [] });
    await p.ate(ex.id, "aguardando");
    const avisosAntes = p.notificacoes.listar({ limite: 500 }).length;
    const r = await p.api("POST", `/api/aprovacoes/${ex.id}`, { decisao: "recusar", nota: "agora não" });
    expect(r.corpo).toMatchObject({ estado: "recusada", nota: "agora não" });

    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("cancelado");
    expect(fim.decisao).toMatchObject({ tipo: "recusado", nota: "agora não" });
    expect(etapa(fim, "aprova")!).toMatchObject({ estado: "erro" });
    expect(etapa(fim, "aprova")!.linhas).toContain("recusado por você: nada foi enviado");
    expect(etapa(fim, "evento")!.estado).toBe("fila"); // "Criar evento" nunca rodou
    // a entrega que já existia (o achado da parada) continua, marcada "você recusou"; nada novo foi publicado
    const entregas = p.entregas.listar({ execucao: ex.id });
    expect(entregas).toHaveLength(1);
    expect(entregas[0]!.decisao).toMatchObject({ tipo: "recusado" });
    // não há aviso de recusa nem de "Feito"
    expect(p.notificacoes.listar({ limite: 500 }).length).toBe(avisosAntes);
    expect(p.notificacoes.listar({ limite: 500 }).some((n) => n.txt.includes("Feito: Criar evento: Dentista"))).toBe(false);
  });
});
