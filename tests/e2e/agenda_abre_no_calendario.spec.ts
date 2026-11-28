// A aba Agenda abre no Calendário, na última visão usada; as Tarefas continuam no endereço delas.
import { test } from "@playwright/test";
import { BASE, Teste } from "./_comum.ts";

test("agenda_abre_no_calendario", async ({ browser: b }) => {
  const t = new Teste("agenda_abre_no_calendario");
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  const h = () => pg.evaluate<string>("location.hash");
  await pg.goto(BASE + "?semtour#/");
  await pg.waitForTimeout(3000);
  await pg.click('#abas a[data-area="agenda"]');
  await pg.waitForTimeout(1500);
  t.checa(
    `a aba Agenda abre o Calendário (${await h()})`,
    (await h()) === "#/agenda/calendario" && (await pg.evaluate("document.querySelector('#abas a.on').dataset.area")) === "agenda",
  );
  const trilho = await pg.evaluate<string[][]>(
    "[...document.querySelectorAll('.agd-trilho a, .agd-rail a, [class*=trilho] a')].map(a => [a.getAttribute('href'), a.className])",
  );
  console.log("  trilho:", JSON.stringify(trilho.slice(0, 5)));
  await pg.goBack();
  await pg.waitForTimeout(1200);
  t.checa(`voltar sai da Agenda, sem ficar preso (${await h()})`, ["#/", ""].includes(await h()));
  await pg.click('#abas a[data-area="agenda"]');
  await pg.waitForTimeout(1200);
  await pg.click('a[href="#/agenda/hoje"]');
  await pg.waitForTimeout(1200);
  t.checa(`Tarefas no menu lateral abre o Hoje (${await h()})`, (await h()) === "#/agenda/hoje" && (await pg.innerText("#conteudo")).includes("Hoje"));
  await pg.click('a[href="#/agenda/tarefas"]');
  await pg.waitForTimeout(800);
  await pg.click('a[href="#/agenda/hoje"] >> nth=-1');
  await pg.waitForTimeout(800);
  t.checa(`a lista Hoje continua abrindo (${await h()})`, (await h()) === "#/agenda/hoje");
  await pg.evaluate("location.hash = '#/agenda/semana'");
  await pg.waitForTimeout(1200);
  await pg.click('#abas a[data-area=""]');
  await pg.waitForTimeout(1000);
  await pg.click('#abas a[data-area="agenda"]');
  await pg.waitForTimeout(1200);
  t.checa(`depois de usar a semana, a aba abre na semana (${await h()})`, (await h()) === "#/agenda/semana");
  await pg.evaluate("location.hash = '#/hoje'");
  await pg.waitForTimeout(1200);
  t.checa(`o endereço antigo do Hoje continua valendo (${await h()})`, (await h()) === "#/agenda/hoje");
  await pg.evaluate("location.hash = '#/'");
  await pg.waitForTimeout(1500);
  t.checa("o widget \"Hoje na Agenda\" leva ao Hoje", (await pg.getAttribute('.wd[data-w="agenda"] .wd-nome', "href")) === "#/agenda/hoje");
  await ctx.close();
  t.fim(5);
});
