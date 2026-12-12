// Só o arrastar: o de cima toma o lugar de um widget maior embaixo (e não volta), sem ficar indo e voltando; o conteúdo (#conteudo, que é o que rola na casca) rola sozinho na borda.
import { test, type Page } from "@playwright/test";
import { BASE, SOBRE, Teste, chamar, caixa, igual } from "./_comum.ts";
import { arranjoPadrao } from "./inicio-ajuda.ts";

const U = BASE + "?semtour#/";

test("widgets_maior_e_rolagem", async ({ browser: b }) => {
  const t = new Teste("widgets_maior_e_rolagem");
  const nova = async () => {
    await arranjoPadrao(); // o arranjo também vive nas preferências do cofre: cada navegador novo começa do padrão
    const pg = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    t.ouvir(pg, false);
    await pg.goto(U);
    await pg.waitForTimeout(3500);
    return pg;
  };
  const cx = (pg: Page, id: string) => caixa(pg.locator(`.wd[data-w="${id}"]`));
  const arr = async (pg: Page) =>
    Object.fromEntries(
      (await pg.evaluate<Array<{ id: string; x: number; y: number }>>("JSON.parse(localStorage.getItem('lifeos-inicio-v2')).itens")).map((x) => [x.id, [x.x, x.y]]),
    ) as Record<string, [number, number]>;
  const sobre = (pg: Page) => chamar<string[]>(pg, SOBRE);
  const scrollY = (pg: Page) => pg.evaluate<number>("document.getElementById('conteudo').scrollTop");

  // --- 1) Agenda (6,0, 3×4) para baixo, sobre a Galáxia (0,4, 12×5)
  let pg = await nova();
  let a = await cx(pg, "agenda");
  let g = await cx(pg, "memoria");
  await pg.mouse.move(a.x + 20, a.y + 18);
  await pg.mouse.down();
  await pg.mouse.move(a.x + 20, a.y + 30, { steps: 3 });
  await pg.mouse.move(a.x + 20, a.y + 18 + a.height * 0.5, { steps: 10 });
  await pg.waitForTimeout(400);
  t.checa("50% dentro da galáxia: nada troca", Math.abs((await cx(pg, "memoria")).y - g.y) < 2);
  await pg.mouse.move(a.x + 20, a.y + 18 + a.height * 0.8, { steps: 8 });
  await pg.waitForTimeout(500);
  const g2 = await cx(pg, "memoria");
  const s = await caixa(pg.locator(".wd-sombra"));
  t.checa("80% dentro: a Agenda vai para baixo da galáxia, que fica onde está", Math.abs(g2.y - g.y) < 2 && s.y > g2.y + g2.height - 4);
  // parado ou tremendo no mesmo ponto: não fica indo e voltando
  const ys: number[] = [];
  for (const d of [2, -2, 3, -3, 1, -1]) {
    await pg.mouse.move(a.x + 20 + d, a.y + 18 + a.height * 0.8 + d);
    await pg.waitForTimeout(120);
    ys.push(Math.round((await cx(pg, "memoria")).y));
  }
  t.checa(`tremendo no mesmo ponto não fica indo e voltando (${JSON.stringify([...new Set(ys)])})`, new Set(ys).size === 1);
  await pg.mouse.up();
  await pg.waitForTimeout(700);
  let r = await arr(pg);
  t.checa(
    `soltou: a Agenda ficou abaixo da galáxia e não voltou (agenda ${JSON.stringify(r["agenda"])}, galáxia ${JSON.stringify(r["memoria"])})`,
    igual(r["memoria"], [0, 4]) && igual(r["agenda"], [6, 9]),
  );
  t.checa(`sem sobreposição (${JSON.stringify(await sobre(pg))})`, (await sobre(pg)).length === 0);
  // e de volta para cima: Agenda sobre a galáxia (agora acima dela)
  await pg.evaluate(`document.querySelector('.wd[data-w="agenda"]').scrollIntoView({block: 'center'})`);
  await pg.waitForTimeout(500);
  a = await cx(pg, "agenda");
  g = await cx(pg, "memoria");
  await pg.mouse.move(a.x + 20, a.y + 18);
  await pg.mouse.down();
  await pg.mouse.move(a.x + 20, a.y + 8, { steps: 3 });
  await pg.mouse.move(a.x + 20, a.y + 18 - a.height * 0.85, { steps: 10 });
  await pg.waitForTimeout(500);
  await pg.mouse.up();
  await pg.waitForTimeout(700);
  r = await arr(pg);
  t.checa(
    `para cima: a Agenda volta para cima da galáxia (agenda ${JSON.stringify(r["agenda"])}, galáxia ${JSON.stringify(r["memoria"])})`,
    r["agenda"]![1] < r["memoria"]![1],
  );
  await pg.context().close();

  // --- 2) a página rola sozinha ao arrastar perto do fim (e do topo) da janela
  pg = await nova();
  a = await cx(pg, "aprovacoes");
  await pg.mouse.move(a.x + 20, a.y + 18);
  await pg.mouse.down();
  await pg.mouse.move(a.x + 20, a.y + 40, { steps: 3 });
  await pg.mouse.move(a.x + 20, 880, { steps: 12 });
  await pg.waitForTimeout(1500);
  const y1 = await scrollY(pg);
  const d = await cx(pg, "aprovacoes");
  t.checa(`no fim da janela a página rola sozinha (scrollY ${y1.toFixed(0)})`, y1 > 300);
  t.checa(`o widget continua preso ao ponteiro (${d.y.toFixed(0)})`, Math.abs(d.y - (880 - 18)) < 6 && Math.abs(d.x - a.x) < 6);
  await pg.mouse.move(a.x + 20, 120, { steps: 12 });
  await pg.waitForTimeout(900);
  const y2 = await scrollY(pg);
  t.checa(`no topo ela rola de volta (${y2.toFixed(0)})`, y2 < y1 - 150);
  await pg.mouse.move(a.x + 20, 500, { steps: 6 });
  await pg.waitForTimeout(300);
  const y3 = await scrollY(pg);
  await pg.waitForTimeout(400);
  t.checa("no meio da janela a página fica parada", (await scrollY(pg)) === y3);
  await pg.mouse.up();
  await pg.waitForTimeout(700);
  t.checa(`soltou sem sobreposição (${JSON.stringify(await sobre(pg))})`, (await sobre(pg)).length === 0);
  const y4 = await scrollY(pg);
  await pg.waitForTimeout(400);
  t.checa("depois de soltar a rolagem para", (await scrollY(pg)) === y4);
  await pg.context().close();
  t.fim(Infinity);
});
