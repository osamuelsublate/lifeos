// Só os nomes: Jardinagem → Triagem (Memória, skill, rotina, widget) e o widget Galáxia → Memória.
import { test } from "@playwright/test";
import { BASE, Teste } from "./_comum.ts";

const B = BASE + "?semtour#/";

test("nomes", async ({ browser: b }) => {
  const t = new Teste("nomes");
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  const ir = async (r: string, espera = 1500) => {
    await pg.evaluate(`location.hash = '#/${r}'`);
    await pg.waitForTimeout(espera);
  };
  const hash = () => pg.evaluate<string>("location.hash");
  const resto: string[] = [];
  const sobra = async (onde: string) => {
    const tx = await pg.innerText("body");
    if (tx.includes("ardinagem") || tx.includes("Galáxia")) resto.push(onde);
  };
  await pg.goto(B);
  await pg.waitForTimeout(3500);
  const w = pg.locator('.wd[data-w="memoria"]');
  t.checa("widget se chama Memória", (await w.locator(".wd-nome").innerText()).trim() === "Memória");
  t.checa("chip do widget diz Triagem", (await w.locator("#ini-gx-chips").innerText()).includes("Triagem"));
  await sobra("inicio");
  await w.locator("#ini-gx-chips a", { hasText: "Triagem" }).click();
  await pg.waitForTimeout(1800);
  t.checa(`o chip abre a triagem (${await hash()})`, (await hash()) === "#/memoria/triagem");
  t.checa(
    "a tela da triagem monta com as propostas",
    (await pg.locator('[data-tour="mem.jardim"]').count()) >= 1 && (await pg.innerText("#conteudo")).includes("proposta"),
  );
  await sobra("memoria/triagem");
  await ir("memoria/jardim");
  t.checa(`o link antigo cai na triagem (${await hash()})`, (await hash()) === "#/memoria/triagem");
  await ir("memoria");
  t.checa("fundo do cofre fala em triagem", (await pg.innerText("#conteudo")).toLowerCase().includes("triagem"));
  await sobra("memoria");
  await ir("skills/triagem");
  t.checa(
    "a skill /triagem abre",
    (await pg.innerText("#conteudo")).includes("/triagem") && !(await pg.innerText("#conteudo")).toLowerCase().includes("não encontrad"),
  );
  await sobra("skills/triagem");
  await ir("skills");
  await sobra("skills");
  t.checa("lista de skills tem /triagem", (await pg.innerText("#conteudo")).includes("/triagem"));
  await ir("rotinas/triagem-das-notas");
  t.checa("a rotina Triagem das notas abre", (await pg.innerText("#conteudo")).includes("Triagem das notas"));
  await sobra("rotinas/triagem-das-notas");
  await ir("rotinas");
  await sobra("rotinas");
  await ir("entregas");
  await sobra("entregas");
  await ir("atividade");
  await sobra("atividade");
  // rodar a triagem pela tela
  await ir("memoria/triagem");
  const bt = pg.locator("#conteudo button", { hasText: "Rodar" });
  if (await bt.count()) {
    await bt.first().click();
    await pg.waitForTimeout(1200);
  }
  t.checa(
    "rodar a triagem cria a execução /triagem",
    await pg.evaluate("window.__lifeos.loja.execucoes.some((r) => r.fluxo === '/triagem' || String(r.pedido || '').includes('/triagem'))"),
  );
  t.checa(`nenhum "Jardinagem" ou "Galáxia" sobrou nas telas (${JSON.stringify(resto)})`, resto.length === 0);
  await ctx.close();
  t.fim(8);
});
