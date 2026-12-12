// Só o arrastar dos widgets: o arrastado só toma o lugar do outro depois de cobrir 70% dele (para o lado e para cima).
import { test } from "@playwright/test";
import { BASE, SOBRE, Teste, chamar, caixa, igual, pastaDeSaida } from "./_comum.ts";
import { arranjoPadrao } from "./inicio-ajuda.ts";

test("widgets_troca_70", async ({ browser: b }) => {
  await arranjoPadrao(); // o arranjo também vive nas preferências do cofre: começa do padrão
  const t = new Teste("widgets_troca_70");
  const SAIDA = pastaDeSaida();
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  t.ouvir(pg, false);
  await pg.goto(BASE + "?semtour#/");
  await pg.waitForTimeout(3500);
  const cx = (id: string) => caixa(pg.locator(`.wd[data-w="${id}"]`));
  const sombra = () => caixa(pg.locator(".wd-sombra"));
  const arr = async () =>
    Object.fromEntries(
      (await pg.evaluate<Array<{ id: string; x: number; y: number }>>("JSON.parse(localStorage.getItem('lifeos-inicio-v2')).itens")).map((x) => [x.id, [x.x, x.y]]),
    ) as Record<string, [number, number]>;
  const centro = async (id: string) => {
    await pg.evaluate(`document.querySelector('.wd[data-w="${id}"]').scrollIntoView({block: 'center'})`);
    await pg.waitForTimeout(400);
  };
  // --- para o lado: Diário (9,9) sobre Uso do plano (6,9), mesma largura (pega pela alça: o título é um link)
  await centro("diario");
  const tr = await cx("diario");
  const f = await cx("uso");
  const passo = tr.x - f.x;
  await pg.mouse.move(tr.x + 16, tr.y + 18);
  await pg.mouse.down();
  await pg.mouse.move(tr.x + 8, tr.y + 18, { steps: 3 });
  await pg.mouse.move(tr.x + 16 - passo * 0.5, tr.y + 18, { steps: 12 });
  await pg.waitForTimeout(400);
  const f2 = await cx("uso");
  let s = await sombra();
  t.checa("lado, 50% coberto: Uso do plano não sai do lugar", Math.abs(f2.x - f.x) < 2 && Math.abs(s.x - tr.x) < 2);
  await pg.mouse.move(tr.x + 16 - passo * 0.62, tr.y + 18, { steps: 6 });
  await pg.waitForTimeout(400);
  t.checa("lado, 62% coberto: ainda não", Math.abs((await cx("uso")).x - f.x) < 2);
  await pg.mouse.move(tr.x + 16 - passo * 0.8, tr.y + 18, { steps: 6 });
  await pg.waitForTimeout(500);
  const f3 = await cx("uso");
  s = await sombra();
  t.checa(
    "lado, 80% coberto: Diário toma o lugar e Uso do plano vai para o lugar dele",
    Math.abs(s.x - f.x) < 2 && Math.abs(f3.x - tr.x) < 2 && Math.abs(f3.y - tr.y) < 2,
  );
  await pg.mouse.up();
  await pg.waitForTimeout(600);
  let a = await arr();
  t.checa(
    `lado: ficou gravado trocado (${JSON.stringify(a["diario"])}, ${JSON.stringify(a["uso"])})`,
    igual(a["diario"], [6, 9]) && igual(a["uso"], [9, 9]),
  );
  // --- para cima: Rotinas (0,15) sobre Hábitos (0,12)
  await centro("habitos");
  const ro = await cx("rotinas");
  const ha = await cx("habitos");
  await pg.mouse.move(ro.x + 200, ro.y + 18);
  await pg.mouse.down();
  await pg.mouse.move(ro.x + 200, ro.y + 8, { steps: 3 });
  await pg.mouse.move(ro.x + 200, ro.y + 18 - ro.height * 0.5 - 14, { steps: 10 });
  await pg.waitForTimeout(400);
  t.checa(
    "cima, uns 50% coberto: Hábitos não sai do lugar",
    Math.abs((await cx("habitos")).y - ha.y) < 2 && Math.abs((await sombra()).y - ro.y) < 2,
  );
  await pg.mouse.move(ro.x + 200, ro.y + 18 - ro.height * 0.85 - 14, { steps: 8 });
  await pg.waitForTimeout(500);
  s = await sombra();
  t.checa("cima, 85% coberto: Rotinas sobe e Hábitos desce", s.y < ro.y - 20 && (await cx("habitos")).y > s.y);
  await pg.mouse.up();
  await pg.waitForTimeout(600);
  a = await arr();
  t.checa(`cima: gravado com Rotinas acima de Hábitos (${JSON.stringify(a["rotinas"])}, ${JSON.stringify(a["habitos"])})`, a["rotinas"]![1] < a["habitos"]![1]);
  // --- lugar livre: desce para o fim da página sem empurrar ninguém
  const sobre = await chamar<string[]>(pg, SOBRE);
  t.checa(`sem sobreposição no fim (${JSON.stringify(sobre)})`, sobre.length === 0);
  await pg.screenshot({ path: SAIDA + "wd70.png", fullPage: true });
  await pg.context().close();
  t.fim(Infinity);
});
