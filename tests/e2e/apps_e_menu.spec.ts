// Só a aba Apps e o menu principal: sem submenu, ajuda no "?", formatos, fixar no menu, "Mais" quando não cabe.
import { test } from "@playwright/test";
import { BASE, Teste, caixa, igual, pastaDeSaida } from "./_comum.ts";

const B = BASE + "?semtour#/apps";

test("apps_e_menu", async ({ browser: b }) => {
  const t = new Teste("apps_e_menu");
  const OUT = pastaDeSaida("apps");
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  const j = (x: unknown) => JSON.stringify(x);
  const hash = () => pg.evaluate<string>("location.hash");
  const larguraOk = () => pg.evaluate<boolean>("document.documentElement.scrollWidth <= innerWidth");
  await pg.goto(B);
  await pg.waitForTimeout(3000);
  const abas = () => pg.evaluate<string[]>("[...document.querySelectorAll('#abas a')].filter(a => !a.hidden).map(a => a.dataset.area)");
  const tx = await pg.innerText("#conteudo");
  t.checa(
    'sem o submenu, sem "Já vem no LifeOS" e sem a caixa "Do que um app é feito"',
    (await pg.locator(".apps-nav").count()) === 0 && !tx.includes("Já vem no LifeOS") && !tx.includes("Do que um app é feito"),
  );
  t.checa("sem os sugeridos; o Novo app continua", !tx.includes("Sugeridos pelo Claude") && (await pg.locator("#ap-novo").count()) === 1);
  const c = await caixa(pg.locator(".v-cartoes .apps-item").first());
  t.checa(`cartões menores (${c.width.toFixed(0)} × ${c.height.toFixed(0)})`, c.width <= 262 && c.height <= 150);
  await pg.screenshot({ path: OUT + "cartoes.png" });
  await pg.click("#ap-ajuda");
  await pg.waitForTimeout(300);
  const ajuda = (await pg.locator("#ap-ajuda-corpo").isVisible()) ? await pg.innerText("#ap-ajuda-corpo") : null;
  t.checa(
    'o "?" abre a ajuda com as três peças',
    ajuda !== null && ["Uma pasta de notas", "Uma tela", "Uma ou mais skills", "Artefato"].every((x) => ajuda.includes(x)),
  );
  await pg.click(".janela [data-fechar] >> nth=1");
  await pg.waitForTimeout(200);
  await pg.click('#ap-vista [data-v="lista"]');
  await pg.waitForTimeout(200);
  t.checa(
    "formato lista: uma linha por app",
    (await pg.locator(".v-lista .apps-item").count()) === 3 && (await caixa(pg.locator(".v-lista .apps-item").first())).height < 70,
  );
  await pg.screenshot({ path: OUT + "lista.png" });
  await pg.click('#ap-vista [data-v="icones"]');
  await pg.waitForTimeout(200);
  const i = pg.locator(".v-icones .apps-item").first();
  t.checa("formato ícones: só ícone e nome", (await caixa(i)).width <= 120 && (await i.innerText()).trim() === "Finanças");
  await pg.screenshot({ path: OUT + "icones.png" });
  await pg.reload();
  await pg.waitForTimeout(2500);
  t.checa("o formato escolhido fica guardado", (await pg.locator(".v-icones").count()) === 1);
  await pg.click('#ap-vista [data-v="cartoes"]');
  await pg.waitForTimeout(200);
  // fixar no menu principal
  t.checa("antes: nenhum app no menu", !(await abas()).includes("apps/treino"));
  await pg.locator(".apps-item", { hasText: "Treino" }).hover();
  await pg.click('[data-fixar="treino"]');
  await pg.waitForTimeout(300);
  let a = await abas();
  t.checa(`Treino fixado entra antes da aba Apps (${j(a)})`, a.includes("apps/treino") && a.indexOf("apps/treino") === a.indexOf("apps") - 1);
  await pg.click('#abas a[data-area="apps/treino"]');
  await pg.waitForTimeout(1500);
  let on = await pg.evaluate<string[]>("[...document.querySelectorAll('#abas a.on')].map(a => a.dataset.area)");
  t.checa(
    `a aba do app abre o app e fica acesa sozinha (${await hash()}, ${j(on)})`,
    (await hash()) === "#/apps/treino" && igual(on, ["apps/treino"]),
  );
  t.checa("a tela do app não tem mais o submenu", (await pg.locator(".apps-nav").count()) === 0 && (await pg.innerText("#conteudo")).length > 200);
  await pg.evaluate("location.hash = '#/apps/financas'");
  await pg.waitForTimeout(1500);
  on = await pg.evaluate<string[]>("[...document.querySelectorAll('#abas a.on')].map(a => a.dataset.area)");
  t.checa(`num app não fixado, quem acende é a aba Apps (${j(on)})`, igual(on, ["apps"]) && (await pg.innerText("#conteudo")).length > 200);
  await pg.evaluate("location.hash = '#/apps'");
  await pg.waitForTimeout(1200);
  await pg.click('[data-fixar="financas"]');
  await pg.waitForTimeout(300);
  a = await abas();
  // a[a.index('apps') - 2:a.index('apps')] do Python (índice negativo conta do fim, como lá)
  const ia = a.indexOf("apps");
  const fatia = (lista: string[], de: number, ate: number) => {
    const n = lista.length;
    const norm = (k: number) => (k < 0 ? Math.max(0, n + k) : Math.min(k, n));
    return lista.slice(norm(de), norm(ate));
  };
  t.checa(`dois fixados, na ordem em que foram fixados (${j(a)})`, igual(fatia(a, ia - 2, ia), ["apps/treino", "apps/financas"]));
  await pg.reload();
  await pg.waitForTimeout(2500);
  t.checa(
    "fixados continuam depois de recarregar",
    (await abas()).includes("apps/treino") && (await pg.getAttribute('[data-fixar="treino"]', "aria-pressed")) === "true",
  );
  await pg.screenshot({ path: OUT + "fixados.png", clip: { x: 0, y: 0, width: 1440, height: 420 } });
  t.checa("na tela larga não aparece o Mais", await pg.locator("#abas-mais").isHidden());
  // menu não cabe: o Mais
  await pg.setViewportSize({ width: 900, height: 800 });
  await pg.waitForTimeout(500);
  const vis = await abas();
  const todas = await pg.evaluate<string[]>("[...document.querySelectorAll('#abas a')].map(a => a.dataset.area)");
  t.checa(
    `em 900 px as últimas abas vão para o Mais (${vis.length} de ${todas.length} visíveis)`,
    (await pg.locator("#abas-mais").isVisible()) && vis.length < todas.length && igual(vis, todas.slice(0, vis.length)),
  );
  t.checa(
    "o menu não rola para o lado",
    (await pg.evaluate<boolean>("(() => { const n = document.querySelector('#abas'); return n.scrollWidth <= n.clientWidth + 1 })()")) && (await larguraOk()),
  );
  await pg.click("#abas-mais");
  await pg.waitForTimeout(300);
  const m = await pg.evaluate<string[]>("[...document.querySelectorAll('.menu a')].map(a => a.getAttribute('href'))");
  t.checa(`o Mais abre um menu com as que se esconderam (${j(m)})`, igual(m, todas.slice(vis.length).map((x) => "#/" + x)));
  await pg.screenshot({ path: OUT + "mais.png", clip: { x: 0, y: 0, width: 900, height: 420 } });
  await pg.click(".menu a >> nth=-1");
  await pg.waitForTimeout(1500);
  t.checa(
    `escolher no Mais navega e o Mais fica aceso (${await hash()})`,
    (await hash()) === "#/claude" && ((await pg.getAttribute("#abas-mais", "class")) ?? "").includes("on"),
  );
  await pg.setViewportSize({ width: 390, height: 800 });
  await pg.waitForTimeout(500);
  t.checa(
    `celular: poucas abas e o Mais (${(await abas()).length} visíveis)`,
    (await pg.locator("#abas-mais").isVisible()) && 1 <= (await abas()).length && (await abas()).length <= 4 && (await larguraOk()),
  );
  await pg.setViewportSize({ width: 1440, height: 900 });
  await pg.waitForTimeout(500);
  t.checa("de volta à tela larga, todas as abas voltam", (await pg.locator("#abas-mais").isHidden()) && (await abas()).length === todas.length);
  await pg.evaluate("location.hash = '#/apps'");
  await pg.waitForTimeout(1200);
  await pg.click('[data-fixar="treino"]');
  await pg.waitForTimeout(300);
  t.checa("desfixar tira a aba do menu", !(await abas()).includes("apps/treino") && (await abas()).includes("apps/financas"));
  await ctx.close();
  t.fim(8);
});
