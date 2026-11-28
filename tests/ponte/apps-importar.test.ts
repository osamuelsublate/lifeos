import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dataDoExtrato, lerExtrato, valorDoExtrato } from "../../ponte/src/apps/importar.ts";
import { escrever, formulario, montar, type Ponte } from "./apps-ajuda.ts";

/** Finanças: importar o extrato (CSV ou OFX) grava `financas/lancamentos/AAAA-MM.csv`, sem repetir, e a tela vê. */

const MANIFESTO = `nome: Finanças
slug: financas
icone: wallet
categoria: Finanças
descricao: Gastos categorizados e contas a pagar
pasta: financas/
skill: /check-financas
tela:
  - bloco: importar
    formato: extrato
    fonte: lancamentos/*.csv
  - bloco: tabela-notas
    id: lancamentos
    estilo: lista
    consulta: { fonte: lancamentos/*.csv, ordenar: -data }
    lista: { data: data, titulo: descricao, etiqueta: categoria, valor: valor }
    editar: { campo: categoria, sugestao: sugestao, opcoes: [Mercado, Educação], regra: true }
`;
const CABECA = "id,data,descricao,categoria,valor,conta,sugestao,porque";

let p: Ponte;
beforeEach(async () => {
  p = await montar();
  escrever(p.cofre, ".lifeos/apps/financas/app.yaml", MANIFESTO);
  escrever(p.cofre, "financas/CLAUDE.md", "# Finanças\n\n## Regras de categoria ensinadas\n\n<!-- uma por linha -->\n");
  escrever(p.cofre, "financas/lancamentos/2026-11.csv", `${CABECA}\nl-2026-11-001,2026-11-24,PAG*LIVRARIA,,-89.90,Cartão final 0000,Educação,"livraria; as 3 compras anteriores"\n`);
});
afterEach(() => p.fechar());

const importar = async (nome: string, conteudo: string, campos: Record<string, string> = {}) => {
  const f = await formulario({ nome, conteudo }, campos);
  return p.pedir("POST", "/api/apps/financas/importar", f.corpo, { "content-type": f.tipo });
};
const ler = (mes: string) => readFileSync(join(p.cofre, `financas/lancamentos/${mes}.csv`), "utf8");

describe("importar o extrato", () => {
  it("um CSV de banco (ponto e vírgula, data dd/mm/aaaa, vírgula decimal) entra no mês certo, no formato do CLAUDE.md", async () => {
    const csv = "Data;Histórico;Valor\n25/11/2026;Mercado Bom Dia;-214,37\n26/11/2026;PIX recebido Ana;150,00\n02/12/2026;Padaria Estação;-23,80\n";
    const r = await importar("extrato.csv", csv, { conta: "Conta final 4821" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ formato: "csv", lidos: 3, importados: 3, repetidos: 0, meses: ["2026-11", "2026-12"] });
    const nov = ler("2026-11").trim().split("\n");
    expect(nov[0]).toBe(CABECA);
    expect(nov).toContain("l-2026-11-002,2026-11-25,Mercado Bom Dia,,-214.37,Conta final 4821,,");
    expect(nov).toContain("l-2026-11-003,2026-11-26,PIX recebido Ana,,150.00,Conta final 4821,,");
    // o que já estava continua, com a sugestão do Claude
    expect(nov[1]).toBe('l-2026-11-001,2026-11-24,PAG*LIVRARIA,,-89.90,Cartão final 0000,Educação,"livraria; as 3 compras anteriores"');
    expect(ler("2026-12")).toBe(`${CABECA}\nl-2026-12-001,2026-12-02,Padaria Estação,,-23.80,Conta final 4821,,\n`);
    expect(p.mudancas("apps").some((m) => m.id === "financas")).toBe(true);

    // importar de novo o mesmo extrato não repete nada
    const de_novo = await importar("extrato.csv", csv, { conta: "Conta final 4821" });
    expect(de_novo.corpo).toMatchObject({ importados: 0, repetidos: 3 });
    expect(ler("2026-11").trim().split("\n")).toHaveLength(4);

    // e a tela vê os lançamentos novos
    const t = await p.pedir("GET", "/api/apps/financas");
    expect(t.corpo.blocos[0].dados).toMatchObject({ linhas: 4, ultima_data: "2026-12-02" });
    expect(t.corpo.blocos[1].dados.linhas[0]).toMatchObject({ descricao: "Padaria Estação", valor: -23.8 });
  });

  it("o CSV do próprio LifeOS e um OFX", async () => {
    const proprio = `${CABECA}\nx,2026-11-20,Spotify,Assinaturas,-21.90,Cartão,,\n`;
    expect((await importar("lancamentos.csv", proprio)).corpo).toMatchObject({ importados: 1 });
    expect(ler("2026-11")).toContain("2026-11-20,Spotify,Assinaturas,-21.90,Cartão,,");
    const ofx = `OFXHEADER:100\nDATA:OFXSGML\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><ACCTID>12344821</BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261123120000[-3:BRT]<TRNAMT>-64.20<FITID>1<MEMO>Farmácia São João
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261122<TRNAMT>1200.00<FITID>2<NAME>Salário
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const r = await importar("banco.ofx", ofx);
    expect(r.corpo).toMatchObject({ formato: "ofx", importados: 2 });
    expect(ler("2026-11")).toContain("2026-11-23,Farmácia São João,,-64.20,Conta ····4821,,");
    expect(ler("2026-11")).toContain("2026-11-22,Salário,,1200.00,Conta ····4821,,");
  });

  it("recusa o que não é extrato, com o motivo, e não grava nada", async () => {
    const antes = ler("2026-11");
    const sem = await importar("x.csv", "nome,idade\nAna,30\n");
    expect(sem.status).toBe(400);
    expect(sem.corpo.erro.mensagem).toMatch(/data, descrição e valor/);
    expect((await importar("x.csv", "Data;Descrição;Valor\nontem;x;abc\n")).status).toBe(400);
    expect((await importar("foto.png", "x")).status).toBe(400);
    const vazio = await p.pedir("POST", "/api/apps/financas/importar", { a: 1 });
    expect(vazio.status).toBe(400);
    expect(ler("2026-11")).toBe(antes);
    expect(existsSync(join(p.cofre, "financas/lancamentos/2026-12.csv"))).toBe(false);
  });

  it("um app sem o bloco importar não importa", async () => {
    escrever(p.cofre, ".lifeos/apps/casa/app.yaml", "nome: Casa\nslug: casa\nicone: home\ncategoria: Casa\ndescricao: x\npasta: casa/\nskill: /casa\ntela:\n  - bloco: texto\n");
    const f = await formulario({ nome: "e.csv", conteudo: "Data;Descrição;Valor\n01/11/2026;x;-1\n" });
    expect((await p.pedir("POST", "/api/apps/casa/importar", f.corpo, { "content-type": f.tipo })).status).toBe(403);
  });

  it("escolher a categoria grava a linha do CSV e a regra no CLAUDE.md da pasta", async () => {
    const r = await p.pedir("PATCH", "/api/apps/financas/registros", { bloco: 1, caminho: "financas/lancamentos/2026-11.csv", id: "l-2026-11-001", valor: "Educação" });
    expect(r.status).toBe(200);
    expect(r.corpo.regra).toBe("financas/CLAUDE.md");
    expect(ler("2026-11")).toContain("l-2026-11-001,2026-11-24,PAG*LIVRARIA,Educação,-89.90,");
    expect(readFileSync(join(p.cofre, "financas/CLAUDE.md"), "utf8")).toMatch(/- \d{4}-\d{2}-\d{2} · "PAG\*LIVRARIA" → Educação\n$/);
  });
});

describe("os leitores do extrato", () => {
  it("datas e valores dos bancos", () => {
    expect(dataDoExtrato("24/11/2026")).toBe("2026-11-24");
    expect(dataDoExtrato("4/1/26")).toBe("2026-01-04");
    expect(dataDoExtrato("20261124093000")).toBe("2026-11-24");
    expect(dataDoExtrato("31/02/2026")).toBeNull();
    expect(valorDoExtrato("-1.234,56")).toBe(-1234.56);
    expect(valorDoExtrato("R$ 89,90")).toBe(89.9);
    expect(valorDoExtrato("(89,90)")).toBe(-89.9);
    expect(valorDoExtrato("89,90 D")).toBe(-89.9);
    expect(valorDoExtrato("1234.5")).toBe(1234.5);
    expect(valorDoExtrato("1.234")).toBe(1234);
    expect(valorDoExtrato("abc")).toBeNull();
  });

  it("débito e crédito em colunas separadas, e texto de extrato é só texto", () => {
    const r = lerExtrato("e.csv", 'Data,Descrição,Débito,Crédito\n2026-11-02,"Loja, ""centro""",50,\n2026-11-03,Estorno <script>,,10\n');
    expect(r.lancamentos.map((l) => [l.descricao, l.valor])).toEqual([
      ['Loja, "centro"', -50],
      ["Estorno <script>", 10],
    ]);
  });
});
