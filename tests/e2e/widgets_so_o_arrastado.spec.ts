// Só o arrastar: mover um widget para cima ou para baixo de um maior não leva os vizinhos de linha junto.
import { test } from "@playwright/test";
import { BASE, SOBRE, Teste, chamar, caixa, igual } from "./_comum.ts";
import { arranjoPadrao } from "./inicio-ajuda.ts";

const U = BASE + "?semtour#/";

test("widgets_so_o_arrastado", async ({ browser: b }) => {
  await arranjoPadrao(); // o arranjo também vive nas preferências do cofre: começa do padrão
  const t = new Teste("widgets_so_o_arrastado");
  const pg = await (await b.newContext({ viewport: { width: 1440, height: 1300 } })).newPage();
  t.ouvir(pg, false);
  await pg.goto(U);
  await pg.waitForTimeout(3500);
  const cx = (id: string) => caixa(pg.locator(`.wd[data-w="${id}"]`));
  const arr = async () =>
    Object.fromEntries(
      (await pg.evaluate<Array<{ id: string; x: number; y: number }>>("JSON.parse(localStorage.getItem('lifeos-inicio-v2')).itens")).map((x) => [x.id, [x.x, x.y]]),
    ) as Record<string, [number, number]>;
  const sobre = () => chamar<string[]>(pg, SOBRE);
  const j = (x: unknown) => JSON.stringify(x);
  /** frac da altura do próprio widget: negativo sobe */
  const arrastar = async (id: string, frac: number) => {
    const a = await cx(id);
    await pg.mouse.move(a.x + 20, a.y + 18);
    await pg.mouse.down();
    await pg.mouse.move(a.x + 20, a.y + 18 + (frac > 0 ? 8 : -8), { steps: 3 });
    await pg.mouse.move(a.x + 20, a.y + 18 + a.height * frac, { steps: 12 });
    await pg.waitForTimeout(500);
  };
  // padrão: galáxia (0,4, 12×5); abaixo dela passos (0,9), finanças (6,9), treino (9,9)
  await arrastar("app:treino", -0.85);
  const s = await caixa(pg.locator(".wd-sombra"));
  const g = await cx("memoria");
  const f = await cx("app:financas");
  t.checa("durante o arrasto: a sombra do Treino acima da galáxia e o Finanças continua abaixo dela", s.y < g.y && f.y > g.y);
  await pg.mouse.up();
  await pg.waitForTimeout(700);
  let r = await arr();
  t.checa(
    `para cima: só o Treino subiu (treino ${j(r["app:treino"])}, galáxia ${j(r["memoria"])}, finanças ${j(r["app:financas"])}, passos ${j(r["passos"])})`,
    igual(r["app:treino"], [9, 4]) && igual(r["memoria"], [0, 7]) && igual(r["app:financas"], [6, 12]) && igual(r["passos"], [0, 12]),
  );
  t.checa(`sem sobreposição (${j(await sobre())})`, (await sobre()).length === 0);
  await arrastar("app:treino", 0.85);
  await pg.mouse.up();
  await pg.waitForTimeout(700);
  r = await arr();
  t.checa(
    `de volta para baixo: tudo como era (treino ${j(r["app:treino"])}, galáxia ${j(r["memoria"])}, finanças ${j(r["app:financas"])}, passos ${j(r["passos"])})`,
    igual(r["app:treino"], [9, 9]) && igual(r["memoria"], [0, 4]) && igual(r["app:financas"], [6, 9]) && igual(r["passos"], [0, 9]),
  );
  // para baixo: a Agenda (6,0) desce para baixo da galáxia; Entregas, Aprovações e E-mail não saem da primeira linha
  await arrastar("agenda", 0.85);
  await pg.mouse.up();
  await pg.waitForTimeout(700);
  r = await arr();
  t.checa(
    `para baixo: só a Agenda desceu (agenda ${j(r["agenda"])}, galáxia ${j(r["memoria"])}, entregas ${j(r["entregas"])}, aprovações ${j(r["aprovacoes"])}, e-mail ${j(r["email"])})`,
    igual(r["agenda"], [6, 9]) && igual(r["memoria"], [0, 4]) && igual(r["entregas"], [0, 0]) && igual(r["aprovacoes"], [9, 0]) && igual(r["email"], [9, 2]),
  );
  t.checa(`sem sobreposição (${j(await sobre())})`, (await sobre()).length === 0);
  await pg.context().close();
  t.fim(Infinity);
});
