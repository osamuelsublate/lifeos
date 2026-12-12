// Só o widget da galáxia no Início: monta, ocupa a largura, passa o cursor, clica, zoom, legenda, temas, celular.
import { test } from "@playwright/test";
import { BASE, Teste, caixa, pastaDeSaida } from "./_comum.ts";
import { arranjoPadrao } from "./inicio-ajuda.ts";

const B = BASE + "?semtour";

test("galaxia", async ({ browser: b }) => {
  await arranjoPadrao(); // o arranjo também vive nas preferências do cofre: começa do padrão
  const t = new Teste("galaxia");
  const OUT = pastaDeSaida("gx");
  const hash = (pg: import("@playwright/test").Page) => pg.evaluate<string>("location.hash");
  for (const tema of ["escuro", "claro"]) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(`try { localStorage.setItem('lifeos-tema', '${tema}') } catch (e) {}`);
    const pg = await ctx.newPage();
    t.ouvir(pg, true);
    await pg.goto(B + "#/");
    await pg.waitForTimeout(3500);
    let w = pg.locator('.wd[data-w="memoria"]');
    await w.scrollIntoViewIfNeeded();
    await pg.waitForTimeout(800);
    const bw = await caixa(w);
    const g = await caixa(pg.locator("#wgrade"));
    t.checa(
      `[${tema}] galáxia de ponta a ponta (${bw.width.toFixed(0)} de ${g.width.toFixed(0)})`,
      Math.abs(bw.width - g.width) < 4 && bw.width > 2.5 * bw.height,
    );
    t.checa(`[${tema}] canvas montado`, (await pg.locator("#ini-gx canvas").count()) === 1);
    const n = await pg.evaluate<Record<string, number>>(
      "(() => { const g = document.querySelector('#ini-gx').gx; const c = {}; g.corpos.forEach(x => c[x.tipo] = (c[x.tipo] || 0) + 1); return c; })()",
    );
    console.log("  corpos:", JSON.stringify(n));
    t.checa(`[${tema}] tem todos os tipos`, ["claude", "skill", "rotina", "app", "appnota", "artefato", "nota"].every((x) => (n[x] ?? 0) > 0));
    await pg.locator("#ini-gx").screenshot({ path: OUT + `gx-${tema}.png` });
    let cb = await caixa(pg.locator("#ini-gx"));
    const tela = (id: string) => pg.evaluate<{ x: number; y: number }>(`document.querySelector('#ini-gx').gx.tela(${JSON.stringify(id)})`);
    const passar = async (id: string) => {
      cb = await caixa(pg.locator("#ini-gx"));
      let pos = await tela(id);
      await pg.mouse.move(cb.x + pos.x, cb.y + pos.y);
      await pg.waitForTimeout(250);
      pos = await tela(id); // orbita: corrige
      await pg.mouse.move(cb.x + pos.x, cb.y + pos.y);
      await pg.waitForTimeout(250);
      return pos;
    };
    await passar("claude");
    t.checa(
      `[${tema}] cursor no centro mostra o Claude`,
      (await pg.locator("#ini-gx-dica").isVisible()) && (await pg.innerText("#ini-gx-dica")).includes("Claude"),
    );
    await passar("app:Agenda");
    const tx = (await pg.locator("#ini-gx-dica").isVisible()) ? await pg.innerText("#ini-gx-dica") : "";
    t.checa(`[${tema}] cursor num app mostra nome e descrição (${JSON.stringify(tx.slice(0, 40))})`, tx.includes("Agenda") && tx.includes("Calendário"));
    await pg.screenshot({ path: OUT + `gx-dica-${tema}.png`, clip: { x: bw.x, y: bw.y, width: bw.width, height: bw.height } });
    if (tema === "escuro") {
      // zoom com a roda: aproxima e os rótulos das skills aparecem
      await pg.click('[data-gx="centro"]');
      await pg.waitForTimeout(200); // o zoom só vale depois de clicar dentro do widget
      await pg.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
      const y0 = await pg.evaluate("document.getElementById('conteudo').scrollTop");
      for (let i = 0; i < 6; i++) {
        await pg.mouse.wheel(0, -240);
        await pg.waitForTimeout(80);
      }
      await pg.waitForTimeout(700);
      t.checa("roda dá zoom sem rolar a página", (await pg.evaluate("document.getElementById('conteudo').scrollTop")) === y0);
      const vis = await pg.evaluate<number>("[...document.querySelectorAll('.gx-rot-skill')].filter(s => !s.hidden).length");
      t.checa(`de perto aparecem os nomes das skills (${vis})`, vis > 0);
      await pg.locator("#ini-gx").screenshot({ path: OUT + "gx-zoom.png" });
      // arrastar gira
      await pg.mouse.move(cb.x + 300, cb.y + 200);
      await pg.mouse.down();
      await pg.mouse.move(cb.x + 500, cb.y + 230, { steps: 10 });
      await pg.mouse.up();
      await pg.waitForTimeout(500);
      t.checa("depois de arrastar continua na Início", ["#/", ""].includes(await hash(pg)));
      await pg.click('[data-gx="centro"]');
      await pg.waitForTimeout(1200);
      // legenda esconde as notas
      await pg.click('.gx-leg[data-tipo="nota"]');
      await pg.waitForTimeout(300);
      t.checa("legenda desliga as notas", (await pg.getAttribute('.gx-leg[data-tipo="nota"]', "aria-pressed")) === "false");
      await pg.locator("#ini-gx").screenshot({ path: OUT + "gx-sem-notas.png" });
      await pg.click('.gx-leg[data-tipo="nota"]');
      await pg.waitForTimeout(300);
      // clicar numa skill abre a skill
      await passar("skill:/diario");
      let pos = await tela("skill:/diario");
      const dica = (await pg.locator("#ini-gx-dica").isVisible()) && (await pg.innerText("#ini-gx-dica")).slice(0, 30);
      const debaixo = await pg.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [cb.x + pos.x, cb.y + pos.y]);
      console.log("  dica antes do clique:", dica, JSON.stringify(pos), debaixo);
      await pg.mouse.click(cb.x + pos.x, cb.y + pos.y);
      await pg.waitForTimeout(900);
      t.checa(`clicar na skill abre a skill (${await hash(pg)})`, (await hash(pg)) === "#/skills/diario");
      await pg.goBack();
      await pg.waitForTimeout(2500);
      w = pg.locator('.wd[data-w="memoria"]');
      await w.scrollIntoViewIfNeeded();
      await pg.waitForTimeout(700);
      cb = await caixa(pg.locator("#ini-gx"));
      const nota = await pg.evaluate<string>("document.querySelector('#ini-gx').gx.corpos.find(c => c.tipo === 'nota').id");
      await passar(nota);
      pos = await tela(nota);
      await pg.mouse.click(cb.x + pos.x, cb.y + pos.y);
      await pg.waitForTimeout(900);
      t.checa(`clicar numa nota abre a nota (${await hash(pg)})`, (await hash(pg)) === "#/memoria/" + nota.slice(5));
    }
    await ctx.close();
  }
  // celular
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage();
  t.ouvir(pg, false);
  await pg.goto(B + "#/");
  await pg.waitForTimeout(3500);
  const w = pg.locator('.wd[data-w="memoria"]');
  await w.scrollIntoViewIfNeeded();
  await pg.waitForTimeout(800);
  t.checa("celular: sem rolagem lateral", await pg.evaluate("document.documentElement.scrollWidth <= innerWidth && document.getElementById('conteudo').scrollWidth <= innerWidth"));
  const leg = await caixa(pg.locator("#ini-gx-leg"));
  const bw = await caixa(w);
  t.checa("celular: legenda cabe no widget", leg.x >= bw.x - 1 && leg.x + leg.width <= bw.x + bw.width + 1);
  await w.screenshot({ path: OUT + "gx-celular.png" });
  await ctx.close();
  t.fim(10);
});
