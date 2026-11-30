// O Início ligado à ponte: o arranjo mexido continua depois de recarregar e aparece igual em outro navegador (vai
// para `.lifeos/preferencias.json`); a galáxia mostra as notas do cofre real; o artefato que virou widget
// (`widgets_extra`) entra no topo; o Uso do plano não inventa percentual.
import { test, type Browser, type Page } from "@playwright/test";
import { BASE, Teste } from "./_comum.ts";
import { api, arranjoPadrao } from "./inicio-ajuda.ts";

type Item = { id: string; x: number; y: number; w: number; h: number };
const CHAVE = "lifeos-inicio-v2";

async function abrir(b: Browser, t: Teste): Promise<Page> {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, false);
  await pg.goto(BASE + "?semtour#/");
  await pg.waitForSelector('.wd[data-w="email"]');
  await pg.waitForTimeout(2500);
  return pg;
}
const itemDe = (pg: Page, id: string) =>
  pg.evaluate<Item | undefined, string>((i) => JSON.parse(localStorage.getItem("lifeos-inicio-v2") || "{}").itens?.find((x: Item) => x.id === i), id);

test("inicio-arranjo", async ({ browser: b }) => {
  const t = new Teste("inicio-arranjo");
  await arranjoPadrao();
  try {
    // ---- mexer no arranjo pelo teclado: E-mail fica uma linha mais alto (Shift + seta para baixo)
    const pg = await abrir(b, t);
    const antes = await pg.evaluate(() => document.querySelector('.wd[data-w="email"]')!.getBoundingClientRect().height);
    await pg.focus('.wd[data-w="email"] .wd-alca');
    await pg.keyboard.press("Shift+ArrowDown");
    await pg.waitForTimeout(400);
    const depois = await pg.evaluate(() => document.querySelector('.wd[data-w="email"]')!.getBoundingClientRect().height);
    t.checa(`E-mail cresceu na tela (${antes.toFixed(0)} → ${depois.toFixed(0)})`, depois > antes + 40);
    t.checa("E-mail com 3 linhas neste navegador", (await itemDe(pg, "email"))?.h === 3);
    await pg.waitForTimeout(1500); // a cópia para as preferências sai meio segundo depois do último gesto
    const prefs = await api<Record<string, { itens: Item[]; quando: number }>>("GET", "/api/preferencias");
    t.checa("o arranjo foi para .lifeos/preferencias.json", prefs[CHAVE]?.itens?.find((x) => x.id === "email")?.h === 3 && typeof prefs[CHAVE]?.quando === "number");

    // ---- recarregar: continua
    await pg.reload();
    await pg.waitForSelector('.wd[data-w="email"]');
    await pg.waitForTimeout(1500);
    t.checa("recarregou e E-mail continua com 3 linhas", (await itemDe(pg, "email"))?.h === 3);
    t.checa("com 3 linhas, o E-mail lista os que precisam de você", (await pg.locator('.wd[data-w="email"] .wd-linha').count()) >= 1);

    // ---- outro navegador (nada no localStorage): abre com o mesmo arranjo
    const pg2 = await abrir(b, t);
    t.checa("outro navegador abre com E-mail de 3 linhas", (await itemDe(pg2, "email"))?.h === 3);

    // ---- mudou no outro navegador: chega ao primeiro sem recarregar (SSE das preferências)
    await pg2.focus('.wd[data-w="email"] .wd-alca');
    await pg2.keyboard.press("Shift+ArrowDown");
    await pg2.waitForTimeout(2500);
    t.checa("a mudança do outro navegador chegou ao primeiro", (await itemDe(pg, "email"))?.h === 4);
    await pg2.context().close();

    // ---- a galáxia: as notas do cofre real (o índice), não as de exemplo
    const gx = await api<{ corpos: Array<{ id: string; tipo: string }> }>("GET", "/api/galaxia");
    await pg.evaluate(() => document.querySelector('.wd[data-w="memoria"]')!.scrollIntoView({ block: "center" }));
    await pg.waitForFunction(() => (document.querySelector("#ini-gx") as HTMLElement & { gx?: unknown } | null)?.gx, null, { timeout: 20000 }).catch(() => {});
    const naTela = await pg.evaluate<string[]>("(document.querySelector('#ini-gx').gx?.corpos || []).map(c => c.id)");
    const notas = gx.corpos.filter((c) => c.tipo === "nota").map((c) => c.id);
    t.checa(`a galáxia tem os ${gx.corpos.length} corpos do índice (${naTela.length} na tela)`, naTela.length === gx.corpos.length && gx.corpos.length > 10);
    t.checa(`as notas do cofre estão na galáxia (${notas.length})`, notas.length > 0 && notas.every((id) => naTela.includes(id)));
    t.checa("uma nota de verdade do cofre de demonstração", naTela.includes("nota:casa/apartamentos.md"));
    const legenda = await pg.innerText('.gx-leg[data-tipo="nota"] small');
    t.checa(`a legenda conta as notas do cofre (${legenda})`, Number(legenda) === notas.length);

    // ---- Uso do plano: sem o dado do limite, o campo fica vazio, com o porquê
    const uso = pg.locator('.wd[data-w="uso"]');
    // o rótulo "(≈ % da semana)" pode aparecer; um número de % sem leitura do plano, não
    t.checa("uso: nenhum percentual inventado", !/\d\s*%/.test(await uso.innerText()));
    t.checa("uso: os campos vazios explicam o porquê", (await uso.locator(".wd-pl-sem[title]").count()) >= 2);

    // ---- um artefato que virou widget (a chave widgets_extra, da frente de artefatos) entra no topo
    await api("PUT", "/api/preferencias", { widgets_extra: [{ id: "teste-do-inicio", titulo: "Artefato do teste" }] });
    await pg.reload();
    await pg.waitForSelector('.wd[data-w="email"]');
    await pg.waitForTimeout(1500);
    const art = await itemDe(pg, "artefato:teste-do-inicio");
    t.checa(`o artefato de widgets_extra entrou no topo (${JSON.stringify(art)})`, art?.x === 0 && art?.y === 0);
    t.checa("com o nome que veio nas preferências", (await pg.innerText('.wd[data-w="artefato:teste-do-inicio"] .wd-nome')) === "Artefato do teste");
    await pg.context().close();
  } finally {
    await api("PUT", "/api/preferencias", { widgets_extra: null });
    await arranjoPadrao(); // o próximo teste abre o Início no arranjo padrão
  }
  t.fim();
});
