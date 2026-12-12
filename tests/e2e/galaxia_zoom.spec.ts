// Só o zoom da galáxia: sem clicar a roda rola a página; depois de clicar dentro dá zoom; clicar fora volta a rolar.
import { test } from "@playwright/test";
import { BASE, Teste, caixa } from "./_comum.ts";
import { arranjoPadrao } from "./inicio-ajuda.ts";

test("galaxia_zoom", async ({ browser: b }) => {
  await arranjoPadrao(); // o arranjo também vive nas preferências do cofre: começa do padrão
  const t = new Teste("galaxia_zoom");
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  t.ouvir(pg, false);
  const scrollY = () => pg.evaluate<number>("document.getElementById('conteudo').scrollTop");
  const centrar = () => pg.evaluate(`document.querySelector('.wd[data-w="memoria"]').scrollIntoView({block: 'center'})`);
  await pg.goto(BASE + "?semtour#/");
  await pg.waitForTimeout(3500);
  await centrar();
  await pg.waitForTimeout(800);
  let cb = await caixa(pg.locator("#ini-gx"));
  let cx = cb.x + cb.width * 0.75;
  let cy = cb.y + cb.height * 0.4;
  const z = () =>
    pg.evaluate<string>("(() => { const g = document.querySelector('#ini-gx').gx; const p = g.tela('claude'); return Math.round(p.x) + ',' + Math.round(p.y) })()");
  await pg.mouse.move(cx, cy);
  const y0 = await scrollY();
  await z(); // z0, que o protótipo lia e não usava
  await pg.mouse.wheel(0, 300);
  await pg.waitForTimeout(600);
  t.checa("sem clicar: a roda rola a página", (await scrollY()) > y0);
  t.checa("sem clicar: aparece o aviso", await pg.locator(".gx-aviso").isVisible());
  await centrar();
  await pg.waitForTimeout(500);
  cb = await caixa(pg.locator("#ini-gx"));
  cx = cb.x + cb.width * 0.75;
  cy = cb.y + cb.height * 0.4;
  await pg.click('[data-gx="centro"]');
  await pg.waitForTimeout(300);
  t.checa("clicar num vazio não sai da Início", ["#/", ""].includes(await pg.evaluate<string>("location.hash")));
  await pg.mouse.move(cx, cy);
  const y1 = await scrollY();
  const a = await z();
  for (let i = 0; i < 3; i++) {
    await pg.mouse.wheel(0, -200);
    await pg.waitForTimeout(80);
  }
  await pg.waitForTimeout(700);
  t.checa("depois de clicar: a roda dá zoom sem rolar", (await scrollY()) === y1 && (await z()) !== a);
  await pg.click('.gx-leg[data-tipo="nota"]');
  await pg.click('.gx-leg[data-tipo="nota"]');
  await pg.mouse.move(cx, cy);
  const y2 = await scrollY();
  await pg.mouse.wheel(0, -200);
  await pg.waitForTimeout(500);
  t.checa("clicar na legenda não desliga o zoom", (await scrollY()) === y2);
  await pg.locator('.wd[data-w="passos"] .wd-cab').click({ position: { x: 330, y: 12 } }); // fora: o cabeçalho de outro widget
  await pg.waitForTimeout(300);
  await centrar();
  await pg.waitForTimeout(500);
  await pg.mouse.move(cx, cy);
  const y3 = await scrollY();
  await pg.mouse.wheel(0, 300);
  await pg.waitForTimeout(600);
  t.checa("clicar fora: a roda volta a rolar a página", (await scrollY()) > y3);
  await pg.context().close();
  t.fim(Infinity);
});
