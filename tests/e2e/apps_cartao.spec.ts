// O cartão de app: ícone, título, categoria e descrição, todos do mesmo tamanho.
import { test } from "@playwright/test";
import { BASE, Teste, pastaDeSaida } from "./_comum.ts";

test("apps_cartao", async ({ browser: b }) => {
  const t = new Teste("apps_cartao");
  const SAIDA = pastaDeSaida();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  await pg.goto(BASE + "?semtour#/apps");
  await pg.waitForTimeout(3000);
  const tx = await pg.innerText("#conteudo");
  t.checa("sem os sugeridos", !tx.includes("Sugeridos") && !tx.includes("Criar este app"));
  const c = pg.locator(".v-cartoes .apps-item:not(.apps-novo)");
  const txt: string[] = [];
  for (let i = 0, n = await c.count(); i < n; i++) txt.push(await c.nth(i).innerText());
  t.checa(
    `cartão: só nome, categoria e descrição (${JSON.stringify(txt)})`,
    JSON.stringify(txt[0]?.split("\n")) === JSON.stringify(["Finanças", "Finanças", "Gastos categorizados e contas a pagar"]) &&
      !txt.join("").includes("R$") &&
      !txt.join("").includes("Força"),
  );
  const cx = await pg.evaluate<number[][]>(
    "[...document.querySelectorAll('.v-cartoes .apps-item')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })",
  );
  t.checa(`todos os cartões do mesmo tamanho (${JSON.stringify(cx)})`, new Set(cx.map((x) => JSON.stringify(x))).size === 1);
  const pos = await pg.evaluate<number[][]>(
    "[...document.querySelectorAll('.v-cartoes .apps-item:not(.apps-novo)')].map(e => { const t = e.getBoundingClientRect().top; return ['.apps-topo', '.apps-cat', '.apps-desc'].map(s => Math.round(e.querySelector(s).getBoundingClientRect().top - t)) })",
  );
  t.checa(`mesmo desenho por dentro (${JSON.stringify(pos)})`, new Set(pos.map((x) => JSON.stringify(x))).size === 1);
  for (const v of ["lista", "icones", "cartoes"]) {
    await pg.click(`#ap-vista [data-v="${v}"]`);
    await pg.waitForTimeout(150);
  }
  t.checa("os outros formatos e o Novo app continuam", (await pg.locator(".v-cartoes [data-novo]").count()) === 1);
  await pg.click("[data-novo]");
  await pg.waitForTimeout(300);
  t.checa("ideias continuam na entrevista", (await pg.locator(".ent-op[data-ideia]").count()) === 4);
  await pg.keyboard.press("Escape");
  await pg.locator("#ap-grade").screenshot({ path: SAIDA + "apps_cartao.png" });
  await ctx.close();
  t.fim(5);
});
