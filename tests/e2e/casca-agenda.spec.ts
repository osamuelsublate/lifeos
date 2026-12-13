import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { esperarCasca, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * A Agenda em React (onda 7.4) na casca, numa ponte de teste (motor simulado, cofre de demonstração, porta 9671):
 * a semana abre sem a compatibilidade (nenhum iframe), criar um evento pela janela do cartão grava na ponte e aparece
 * na grade, editar e excluir também; uma tarefa com prazo pela adição rápida e concluída; o check-in de um hábito; o
 * foco; e as rotas (a aba abre na última visão). Sem erro no console.
 *
 *   npx playwright test --config tests/e2e/casca.config.ts casca-agenda
 */

test.describe.configure({ mode: "serial" });
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  execFileSync(process.execPath, [join(RAIZ, "casca", "construir-se-preciso.mjs")], { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000 });
  ponte = await subirPonte(9671);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

function vigiarConsole(page: Page) {
  const erros: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") erros.push(m.text());
  });
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}
async function abrir(page: Page, rota: string) {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await esperarCasca(page); // as abas e a loja hidratada (o primeiro /api/estado de um cofre novo demora)
  await expect(page.locator("#agd")).toBeVisible();
  await expect(page.locator("#agd-centro")).toBeVisible();
}
/** "Hoje" no relógio e no fuso da ponte (AAAA-MM-DD), mais `k` dias. */
async function dia(k = 0) {
  const e = await ponte.api("GET", "/api/estado");
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: e.fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(e.agora);
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + k);
  return d.toISOString().slice(0, 10);
}
const eventosDe = async (de: string, ate: string) => (await ponte.api("GET", `/api/agenda/eventos?de=${de}&ate=${ate}&expandir=false`)) as Array<{ id: string; titulo: string; ini: number; fim: number; data: string; local?: string }>;

test("a semana abre na página nova (sem a compatibilidade) e o calendário navega", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "agenda/semana");
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  await expect(page.locator("#agd.v-cal .agd-sem")).toBeVisible();
  await expect(page.locator(".agd-sem-cab a")).toHaveCount(7);
  await expect(page.locator("#trilha")).toContainText("Semana");
  await expect(page.locator('#abas a[data-area="agenda"]')).toHaveClass(/on/);
  // os eventos da ponte estão na grade
  const hoje = await dia();
  const evs = await eventosDe(hoje, hoje);
  const comHora = evs.find((e) => e.ini !== null && e.ini >= 7 && e.fim <= 23);
  if (comHora) await expect(page.locator(".agd-bloco.evento", { hasText: comHora.titulo }).first()).toBeVisible();
  // Mês e Dia, e a aba abre na última visão usada
  await page.locator('.seg a[href="#/agenda/calendario"]').click();
  await expect(page.locator(".agd-mes-g")).toBeVisible();
  await expect(page.locator("#trilha")).toContainText("Calendário");
  await page.locator(".seg a", { hasText: "Dia" }).click();
  await expect(page).toHaveURL(/#\/agenda\/dia\/\d{4}-\d{2}-\d{2}$/);
  await expect(page.locator(".agd-sem-cab a")).toHaveCount(1);
  await page.locator('[title="Próximo"]').click();
  await expect(page).toHaveURL(new RegExp(`#/agenda/dia/${await dia(1)}$`));
  await page.locator('.seg a[href="#/agenda/semana"]').click();
  await expect(page.locator(".agd-sem-cab a")).toHaveCount(7);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("lifeos-agenda-cal"))).toBe("semana");
  await page.goto(`${ponte.url}/?semtour#/agenda`);
  await expect(page).toHaveURL(/#\/agenda\/semana$/);
  expect(erros).toEqual([]);
});

test("criar um evento pela janela: aparece na grade e na ponte; editar e excluir também", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "agenda/semana");
  const hoje = await dia();
  await page.locator("#agd-cal-novo").click();
  const j = page.locator(".janela:has(#agd-jc)");
  await expect(j).toBeVisible();
  await expect(j.locator("#agd-jc-tipo")).toContainText("Novo evento");
  await j.locator("#agd-jc-nome").fill("Revisão da casca nova");
  await j.locator("#agd-jc-dia").fill(hoje);
  await j.locator("#agd-jc-ini").fill("15:00");
  await j.locator("#agd-jc-fim").fill("16:30");
  await j.locator("#agd-jc-onde").fill("Sala de testes");
  await j.locator("#agd-jc-pessoa").fill("Ana, Bruno");
  await j.locator("#agd-jc-pessoa").press("Enter");
  await expect(j.locator(".agd-jc-p")).toHaveCount(2);
  await j.locator("#agd-jc-ok").click();
  await expect(j).toBeHidden();
  await expect(page.locator(".toast", { hasText: "Revisão da casca nova" })).toBeVisible();
  const bloco = page.locator(".agd-bloco.evento", { hasText: "Revisão da casca nova" });
  await expect(bloco).toBeVisible();
  await expect(bloco).toContainText("15:00–16:30");
  // gravado na ponte (no cofre)
  await expect.poll(async () => (await eventosDe(hoje, hoje)).find((e) => e.titulo === "Revisão da casca nova")?.ini).toBe(15);
  const criado = (await eventosDe(hoje, hoje)).find((e) => e.titulo === "Revisão da casca nova")!;
  expect(criado.fim).toBe(16.5);
  expect(criado.local).toBe("Sala de testes");

  // recarregar: vem da ponte
  await page.reload();
  await expect(page.locator(".agd-bloco.evento", { hasText: "Revisão da casca nova" })).toBeVisible();

  // editar: o título e o local
  await page.locator(".agd-bloco.evento", { hasText: "Revisão da casca nova" }).click();
  await expect(j.locator("#agd-jc-tipo")).toContainText("Evento");
  await expect(j.locator("#agd-jc-nome")).toHaveValue("Revisão da casca nova");
  await j.locator("#agd-jc-nome").fill("Revisão da casca nova (editada)");
  await j.locator("#agd-jc-ok").click();
  await expect(page.locator(".agd-bloco.evento", { hasText: "(editada)" })).toBeVisible();
  await expect.poll(async () => (await ponte.api("GET", `/api/agenda/eventos/${criado.id}`)).titulo).toBe("Revisão da casca nova (editada)");

  // excluir (com Desfazer no aviso)
  await page.locator(".agd-bloco.evento", { hasText: "(editada)" }).click();
  await j.locator("#agd-jc-excluir").click();
  await expect(page.locator(".toast", { hasText: "excluído" })).toBeVisible();
  await expect(page.locator(".agd-bloco.evento", { hasText: "(editada)" })).toHaveCount(0);
  await expect.poll(async () => (await eventosDe(hoje, hoje)).some((e) => e.id === criado.id)).toBe(false);
  expect(erros).toEqual([]);
});

test("criar um evento arrastando na grade e mover o cartão", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, `agenda/dia/${await dia(1)}`);
  const col = page.locator(".agd-sem-col").first();
  await col.scrollIntoViewIfNeeded();
  const r = (await col.boundingBox())!;
  // 48 px por hora a partir das 07:00: das 19:00 às 20:00
  await page.locator("#agd-sem-rolo").evaluate((n) => (n.scrollTop = 11 * 48));
  const r2 = (await col.boundingBox())!;
  await page.mouse.move(r2.x + 40, r2.y + 12 * 48 + 2);
  await page.mouse.down();
  await page.mouse.move(r2.x + 40, r2.y + 13 * 48 - 2, { steps: 6 });
  await page.mouse.up();
  const j = page.locator(".janela:has(#agd-jc)");
  await expect(j).toBeVisible();
  await expect(j.locator("#agd-jc-ini")).toHaveValue("19:00");
  await expect(j.locator("#agd-jc-fim")).toHaveValue("20:00");
  await j.locator("#agd-jc-nome").fill("Arrastado na grade");
  await j.locator("#agd-jc-nome").press("Enter");
  const bloco = page.locator(".agd-bloco.evento", { hasText: "Arrastado na grade" });
  await expect(bloco).toBeVisible();
  const amanha = await dia(1);
  await expect.poll(async () => (await eventosDe(amanha, amanha)).find((e) => e.titulo === "Arrastado na grade")?.ini).toBe(19);
  // mover uma hora para baixo (19:00 → 20:00), mantendo a duração
  const b = (await bloco.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 20, b.y + 10 + 48, { steps: 8 });
  await page.mouse.up();
  await expect(bloco).toContainText("20:00–21:00");
  await expect.poll(async () => (await eventosDe(amanha, amanha)).find((e) => e.titulo === "Arrastado na grade")?.ini).toBe(20);
  void r;
  expect(erros).toEqual([]);
});

test("esticar pela alça muda só o fim; no mês, clicar num dia cria naquele dia e arrastar muda o dia", async ({ page }) => {
  // (o que o calendario.spec.ts da casca antiga conferia sobre os dados do protótipo, agora com um evento da ponte)
  const erros = vigiarConsole(page);
  const mes = (await dia()).slice(0, 7);
  const d10 = `${mes}-10`;
  const d12 = `${mes}-12`;
  const d14 = `${mes}-14`;
  const ag = (await ponte.api("GET", "/api/agendas")) as Array<{ id: string; tipo?: string; cor: string }>;
  const local = ag.find((a) => (a.tipo || "local") === "local")!;
  const ev = await ponte.api("POST", "/api/agenda/eventos", { titulo: "Esticar no teste", agenda: local.id, data: d10, ini: 15, fim: 16 });
  await abrir(page, `agenda/dia/${d10}`);
  await page.locator("#agd-sem-rolo").evaluate((n) => (n.scrollTop = 7 * 48));
  const bloco = page.locator(`[data-bloco="${ev.id}"]`);
  await expect(bloco).toContainText("15:00–16:00");
  // o cartão usa a cor da agenda
  expect(await bloco.evaluate((n) => getComputedStyle(n).getPropertyValue("--dc").trim())).toBeTruthy();
  const alca = (await bloco.locator("[data-alca]").boundingBox())!;
  await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
  await page.mouse.down();
  await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2 + 20, { steps: 4 });
  await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2 + 2 * 48, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => {
    const x = await ponte.api("GET", `/api/agenda/eventos/${ev.id}`);
    return `${x.ini}–${x.fim}`;
  }).toBe("15–18");
  await expect(page.locator(".janela:has(#agd-jc)")).toHaveCount(0); // esticar não abre a janela

  // no mês: clicar no vazio de um dia abre a criação naquele dia
  await page.goto(`${ponte.url}/?semtour#/agenda/calendario`);
  const cel = (iso: string) => page.locator(`.agd-mes-d[data-drop-dia="${Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5)}"]`);
  await expect(page.locator(".agd-mes-g")).toBeVisible();
  const cx = (await cel(d14).boundingBox())!;
  await cel(d14).click({ position: { x: cx.width - 6, y: cx.height - 6 } }); // o canto de baixo, longe dos cartões
  const j = page.locator(".janela:has(#agd-jc)");
  await expect(j).toBeVisible();
  await expect(j.locator("#agd-jc-dia")).toHaveValue(d14);
  await page.keyboard.press("Escape");
  await expect(j).toHaveCount(0);
  // arrastar o evento para outro dia muda o dia e mantém o horário
  await cel(d10).locator(".agd-chip.ev", { hasText: "Esticar no teste" }).dragTo(cel(d12));
  await expect.poll(async () => {
    const x = await ponte.api("GET", `/api/agenda/eventos/${ev.id}`);
    return `${x.data} ${x.ini}–${x.fim}`;
  }).toBe(`${d12} 15–18`);
  expect(erros).toEqual([]);
});

test("uma tarefa com prazo pela adição rápida, o detalhe e concluir", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "agenda/hoje");
  await expect(page.locator("#agd-cab h1")).toContainText("Hoje");
  await page.locator("#agd-rap").fill("Comprar pilhas da casca amanhã 9h !alta #teste");
  await expect(page.locator("#agd-rap-fichas .agd-ficha")).toHaveCount(4);
  await page.locator("#agd-rap").press("Enter");
  await expect(page.locator(".toast", { hasText: "Criada em" })).toBeVisible();
  const amanha = await dia(1);
  let id = "";
  await expect
    .poll(async () => {
      const t = ((await ponte.api("GET", "/api/tarefas")) as any[]).find((x) => x.titulo === "Comprar pilhas da casca");
      id = t?.id ?? "";
      return t ? `${t.data} ${t.hora} ${t.prioridade} ${t.tags.join(",")}` : "";
    })
    .toBe(`${amanha} 09:00 3 teste`);
  // aparece em Amanhã; o detalhe abre
  await page.locator('.agd-li[href="#/agenda/lista/amanha"]').click();
  const linha = page.locator(".agd-t", { hasText: "Comprar pilhas da casca" });
  await expect(linha).toBeVisible();
  await linha.locator(".agd-t-tit").click();
  await expect(page).toHaveURL(new RegExp(`#/agenda/item/${id}$`));
  await expect(page.locator("#agd-tit")).toHaveValue("Comprar pilhas da casca");
  await expect(page.locator("#trilha")).toContainText("Comprar pilhas da casca");
  // uma subtarefa
  await page.locator("#agd-sub-novo").fill("Pilhas AA");
  await page.locator("#agd-sub-novo").press("Enter");
  await expect.poll(async () => (await ponte.api("GET", `/api/tarefas/${id}`)).subtarefas?.map((s: any) => s.txt).join()).toBe("Pilhas AA");
  // concluir pela lista
  await linha.locator(".agd-chk").click();
  await expect(page.locator(".toast", { hasText: "Concluída" })).toBeVisible();
  await expect.poll(async () => (await ponte.api("GET", `/api/tarefas/${id}`)).feita).toBe(true);
  expect(erros).toEqual([]);
});

test("uma tarefa com horário pela janela do calendário aparece na grade", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "agenda/semana");
  await page.locator("#agd-cal-novo").click();
  const j = page.locator(".janela:has(#agd-jc)");
  await j.locator("#agd-jc-seg button", { hasText: "Tarefa" }).click();
  await expect(j.locator("#agd-jc-tipo")).toContainText("Nova tarefa");
  await j.locator("#agd-jc-nome").fill("Entregar o relatório da casca");
  await j.locator("#agd-jc-dia").fill(await dia());
  await j.locator("#agd-jc-ini").fill("18:00");
  await j.locator("#agd-jc-fim").fill("18:30");
  await j.locator("#agd-jc-prio").selectOption("2");
  await j.locator("#agd-jc-ok").click();
  await expect(page.locator(".agd-bloco.tarefa", { hasText: "Entregar o relatório da casca" })).toBeVisible();
  await expect
    .poll(async () => {
      const t = ((await ponte.api("GET", "/api/tarefas")) as any[]).find((x) => x.titulo === "Entregar o relatório da casca");
      return t ? `${t.data} ${t.hora} ${t.fim} ${t.prioridade}` : "";
    })
    .toBe(`${await dia()} 18:00 18:30 2`);
  expect(erros).toEqual([]);
});

test("hábitos: o check-in de hoje; foco: começar e parar", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "agenda/habitos");
  const hs = (await ponte.api("GET", "/api/habitos")) as any[];
  const h = hs.find((x) => !x.hoje && x.hojeEDia !== false && !x.semanal);
  expect(h).toBeTruthy();
  await page.locator(`[data-habchk="${h.id}"]`).click();
  await expect(page.locator(`[data-habchk="${h.id}"]`)).toHaveClass(/on/);
  await expect.poll(async () => (await ponte.api("GET", `/api/habitos/${h.id}`)).hoje).toBe(true);
  // o detalhe do hábito
  await page.locator(`[data-hab="${h.id}"] .agd-hab-t`).click();
  await expect(page.locator(".agd-hab-nome")).toHaveText(h.nome);

  await page.locator('#agd-trilho a[title="Foco"]').click();
  await expect(page).toHaveURL(/#\/agenda\/foco$/);
  await page.locator("#agd-foco-vai").click();
  await expect(page.locator("#agd-foco-pausa")).toBeVisible();
  await expect(page.locator('#agd-trilho a[title="Foco"] em')).toHaveText("•");
  await page.locator("#agd-foco-para").click();
  await expect(page.locator("#agd-foco-vai")).toBeVisible();
  expect(erros).toEqual([]);
});
