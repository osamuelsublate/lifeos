import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * A Agenda ligada à ponte (frente agenda, porta 8260): o que você muda grava no cofre e continua depois de
 * recarregar; o evento do Google sem conector volta com o aviso; a série pergunta o alcance; e o conflito se resolve
 * pelo chat. A ponte é a de verdade, com o cofre de demonstração gerado hoje (a data real).
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
let hoje: string;
test.beforeAll(async () => {
  ponte = await subirPonte(8260);
  hoje = (await ponte.api("GET", "/api/estado")).agora;
  hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(hoje as unknown as number));
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const H0 = 7;
const ALT = 48;
interface Ev {
  id: string;
  titulo: string;
  data: string;
  ini: number;
  fim: number;
  rep: unknown;
  excecoes: string[];
  agenda: string;
}
const evento = async (id: string): Promise<Ev> => ponte.api("GET", `/api/agenda/eventos/${encodeURIComponent(id)}`);
const eventos = async (de: string, ate: string, expandir = false): Promise<Ev[]> => ponte.api("GET", `/api/agenda/eventos?de=${de}&ate=${ate}&expandir=${expandir}`);
const somar = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const segundaDe = (iso: string) => somar(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));

/** A página com a grade de horas rolada para o começo (07:00 no topo). */
async function grade(page: Page, rota: string) {
  await abrir(page, ponte, rota);
  await page.locator("#agd-sem-rolo").waitFor();
  await page.evaluate(() => {
    document.querySelector("#agd-sem-rolo")!.scrollTop = 0;
  });
}
/** O ponto da coluna (pelo índice de dia da tela) na hora dada. */
async function ponto(page: Page, col: string, hora: number): Promise<[number, number]> {
  const r = (await page.locator(`.agd-sem-col${col}`).first().boundingBox())!;
  return [r.x + r.width / 2, r.y + (hora - H0) * ALT];
}
async function arrastar(page: Page, sel: string, para: [number, number]) {
  const b = (await page.locator(sel).first().boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 6);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 30, { steps: 4 });
  await page.mouse.move(para[0], para[1] + 6, { steps: 10 });
  await page.mouse.up();
}

test("arrastar um evento local grava no cofre e continua no horário novo depois de recarregar", async ({ page }) => {
  // o "Almoço com a Ana" do cofre de demonstração cai hoje, às 13:00 (agenda Pessoal, local)
  const antes = await evento("e-almoco");
  expect(antes.data).toBe(hoje);
  expect(antes.ini).toBe(13);
  await grade(page, `agenda/dia/${hoje}`);
  await expect(page.locator('[data-bloco="e-almoco"]')).toBeVisible();
  await arrastar(page, '[data-bloco="e-almoco"]', await ponto(page, "", 16));
  await expect.poll(async () => (await evento("e-almoco")).ini).toBe(16);
  expect((await evento("e-almoco")).fim).toBe(17);
  await page.reload();
  await page.locator('[data-bloco="e-almoco"]').waitFor();
  await expect(page.locator('[data-bloco="e-almoco"] small')).toContainText("16:00–17:00");
});

test("concluir uma tarefa grava e continua concluída depois de recarregar", async ({ page }) => {
  const tarefas: Array<{ id: string; titulo: string; feita: boolean; data: string | null }> = await ponte.api("GET", "/api/tarefas?feita=false");
  const alvo = tarefas.find((t) => t.data === hoje && t.titulo === "Revisar proposta do cliente") ?? tarefas.find((t) => t.data === hoje)!;
  await abrir(page, ponte, "agenda/hoje");
  const linha = page.locator(".agd-t", { hasText: alvo.titulo }).first();
  await linha.locator("[data-chk]").click();
  await expect(page.locator(".toast", { hasText: "Concluída" })).toBeVisible();
  await expect.poll(async () => (await ponte.api("GET", `/api/tarefas/${alvo.id}`)).feita).toBe(true);
  await page.reload();
  await page.locator(".agd-rolo").waitFor();
  await expect(page.locator(".agd-t:not(.feita)", { hasText: alvo.titulo })).toHaveCount(0);
  await page.locator('[data-grupo-alt="feitas"]').click();
  await expect(page.locator(".agd-t.feita", { hasText: alvo.titulo }).first()).toBeVisible();
});

test("um evento do Google sem conector volta para o horário de antes, com o aviso", async ({ page }) => {
  // o espelho que o /espelhar-agenda grava: uma agenda do Google e um evento nela, hoje às 10:00
  const pasta = join(ponte.cofre, "agenda", "espelho");
  mkdirSync(pasta, { recursive: true });
  writeFileSync(
    join(pasta, `${hoje.slice(0, 7)}.json`),
    JSON.stringify({
      atualizado: new Date().toISOString(),
      agendas: [{ id: "google-principal", nome: "Google", cor: "#1a73e8", externo_id: "primary" }],
      eventos: [{ id: "g-reuniao", agenda: "google-principal", titulo: "Reunião no Google", inicio: `${hoje}T10:00:00-03:00`, fim: `${hoje}T10:30:00-03:00`, externo_id: "abc123" }],
    }),
  );
  await grade(page, `agenda/dia/${hoje}`);
  const bloco = page.locator('[data-bloco="g-reuniao"]');
  await expect(bloco).toBeVisible();
  await bloco.click();
  await expect(page.locator("#agd-jc-tipo")).toContainText("Google Agenda");
  await page.keyboard.press("Escape");
  await arrastar(page, '[data-bloco="g-reuniao"]', await ponto(page, "", 18));
  await expect(page.locator(".toast.erro")).toContainText("Conecte o Google Agenda");
  await expect(page.locator('[data-bloco="g-reuniao"] small')).toContainText("10:00–10:30");
  const ev = await evento("g-reuniao");
  expect(ev.ini).toBe(10);
  const acoes = await ponte.api("GET", "/api/acoes?estado=pendentes");
  expect(acoes.acoes).toEqual([]);
});

test("o link da chamada do Google aparece no cartão e abre numa aba, sem abrir o evento", async ({ page, context }) => {
  const pasta = join(ponte.cofre, "agenda", "espelho");
  mkdirSync(pasta, { recursive: true });
  writeFileSync(
    join(pasta, `${hoje.slice(0, 7)}.json`),
    JSON.stringify({
      atualizado: new Date().toISOString(),
      agendas: [{ id: "google-principal", nome: "Google", cor: "#1a73e8", externo_id: "primary" }],
      eventos: [
        // como o Google dá (o espelho antigo gravava `link: null` e o Meet ficava de fora)
        { id: "g-meet", agenda: "google-principal", titulo: "Abertura da semana", inicio: `${hoje}T14:00:00-03:00`, fim: `${hoje}T15:00:00-03:00`, externo_id: "meet1", link: null, conferenceUrl: "https://meet.google.com/abc-defg-hij" },
      ],
    }),
  );
  await grade(page, `agenda/dia/${hoje}`);
  const entrar = page.locator('[data-bloco="g-meet"] a[data-entrar]');
  await expect(entrar).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
  await expect(entrar).toHaveAttribute("target", "_blank");
  // a aba nova não sai daqui: só confere que o clique pede a aba e não abre a janela do evento
  await context.route("https://meet.google.com/**", (r) => r.fulfill({ status: 200, body: "ok" }));
  const [aba] = await Promise.all([context.waitForEvent("page"), entrar.click()]);
  await aba.close();
  await expect(page.locator("#agd-jc-tipo")).toHaveCount(0);
  // o cartão abre o evento, com o link no campo e o "Abrir"
  await page.locator('[data-bloco="g-meet"] b').click();
  await expect(page.locator("#agd-jc-link")).toHaveValue("https://meet.google.com/abc-defg-hij");
  await expect(page.locator("#agd-jc-abrir")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("mudar uma série pergunta o alcance: só este, este e os seguintes, todos", async ({ page }) => {
  const seg = segundaDe(hoje);
  const s = await ponte.api("POST", "/api/agenda/eventos", { titulo: "Corrida", agenda: "pessoal", data: seg, ini: 7, fim: 8, rep: { freq: "dia", cada: 1 } });
  await grade(page, "agenda/semana");
  const ocorrencias = page.locator(`[data-bloco="${s.id}"]`);
  await expect(ocorrencias).toHaveCount(7);

  // só este: a terça muda de nome e sai da série
  // a coluna do dia k da semana (0 = segunda): o `data-drop-hora` da casca é o dia em dias desde 1970 (UTC)
  const col = (k: number) => `[data-drop-hora="${Math.round(Date.parse(`${somar(seg, k)}T00:00:00Z`) / 864e5)}"]`;
  const ter = page.locator(`.agd-sem-col${col(1)} [data-bloco="${s.id}"]`);
  await ter.click();
  await expect(page.locator("#agd-jc-dia")).toHaveValue(somar(seg, 1));
  await page.fill("#agd-jc-nome", "Corrida leve");
  await page.click("#agd-jc-ok");
  await expect(page.locator(".janela:has(.agd-escopo)")).toBeVisible();
  await page.click('[data-escopo="este"]');
  await expect.poll(async () => (await evento(s.id)).excecoes).toEqual([somar(seg, 1)]);
  const soltos = (await eventos(seg, somar(seg, 6))).filter((e) => e.titulo === "Corrida leve");
  expect(soltos.map((e) => [e.data, e.rep])).toEqual([[somar(seg, 1), null]]);

  // este e os seguintes: a partir da quinta, uma hora mais tarde (arrastando)
  await arrastar(page, `.agd-sem-col${col(3)} [data-bloco="${s.id}"]`, await ponto(page, col(3), 8));
  await page.click('[data-escopo="seguintes"]');
  await expect.poll(async () => (await evento(s.id)).rep).toMatchObject({ ate: somar(seg, 2) });
  const novas = (await eventos(seg, somar(seg, 6))).filter((e) => e.titulo === "Corrida" && e.id !== s.id);
  expect(novas.map((e) => [e.data, e.ini, (e.rep as { freq: string }).freq])).toEqual([[somar(seg, 3), 8, "dia"]]);
  const nova = novas[0]!;

  // todos: renomear a série original pela segunda
  await page.locator(`.agd-sem-col${col(0)} [data-bloco="${s.id}"]`).click();
  await page.fill("#agd-jc-nome", "Corrida no parque");
  await page.click("#agd-jc-ok");
  await page.click('[data-escopo="todos"]');
  await expect.poll(async () => (await evento(s.id)).titulo).toBe("Corrida no parque");
  expect((await evento(s.id)).data).toBe(seg);

  // depois de recarregar, a semana mostra as três partes
  await page.reload();
  await page.locator("#agd-sem-rolo").waitFor();
  await expect(page.locator(`[data-bloco="${s.id}"]`)).toHaveCount(2); // seg e qua
  await expect(page.locator(`[data-bloco="${s.id}"]`).first()).toContainText("Corrida no parque");
  await expect(page.locator(".agd-bloco", { hasText: "Corrida leve" })).toHaveCount(1); // ter
  await expect(page.locator(`[data-bloco="${nova.id}"]`)).toHaveCount(4); // qui a dom
  await expect(page.locator(`[data-bloco="${nova.id}"]`).first()).toContainText("08:00–09:00");
});

test("um conflito se resolve pela sugestão: Aplicar muda o evento e o conflito some; o chat recebe o pedido", async ({ page }) => {
  // o cofre de demonstração traz o conflito c1 hoje: Workshop de produto (14:00–15:30) × Ligar para a Imobiliária Lar (15:00)
  const c = (await ponte.api("GET", "/api/conflitos")).find((x: { id: string }) => x.id === "c1");
  expect(c?.data).toBe(hoje);
  await abrir(page, ponte, "agenda/semana");
  const lado = page.locator("#agd-lado");
  await expect(lado.locator('[data-conf="c1"]')).toBeVisible();
  await expect(lado).toContainText("Passar “Ligar para a Imobiliária Lar” para 16:00–16:30");
  // "Resolver com o Claude" escreve o pedido no chat (quem envia é você)
  await lado.locator('[data-conf="c1"]').click();
  await expect(page.locator("#chat-in")).toHaveValue(/Resolver o conflito de hoje/);
  await page.locator("#chat-in").fill("");
  // Aplicar grava o horário da sugestão direto (tipo A), sem passar por Aprovações (foi você quem acionou)
  const pendentes = async () => ((await ponte.api("GET", "/api/aprovacoes?estado=pendente")) as unknown[]).length;
  const antes = await pendentes();
  await lado.locator('[data-conf-aplicar="c1"]').click();
  await expect(page.locator(".toast", { hasText: "agora vai das 16:00 às 16:30" })).toBeVisible();
  await expect.poll(async () => (await evento("e-imobiliaria")).ini).toBe(16);
  await expect.poll(async () => (await ponte.api("GET", "/api/conflitos")).some((x: { id: string }) => x.id === "c1")).toBe(false);
  expect(await pendentes()).toBe(antes);
  await page.reload();
  await page.locator("#agd-lado").waitFor();
  await expect(page.locator('[data-conf="c1"]')).toHaveCount(0);
});

test("a linha do agora segue o relógio da ponte; fora da grade (de madrugada), ela não aparece", async ({ page }) => {
  // achado no uso real (30/11/2026, 00:15): a linha ficava nas 10:40, a hora fixa do protótipo
  const agora = (await ponte.api("GET", "/api/estado")).agora as number;
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(agora).split(":").map(Number);
  const hora = h! + m! / 60;
  await grade(page, "agenda/semana");
  const linha = page.locator(".agd-agora");
  if (hora < 7 || hora >= 23) {
    await expect(linha).toHaveCount(0);
  } else {
    await expect(linha).toHaveCount(1);
    const top = await linha.evaluate((el) => parseFloat((el as HTMLElement).style.top));
    expect(Math.abs(top - (hora - H0) * ALT)).toBeLessThan(ALT / 2); // meia hora de folga: o teste pode virar o minuto
  }
});
