import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { subirPonteDoEmail, type PonteDoEmail } from "./email-ajuda.ts";

/**
 * Criar um evento numa agenda do Google pela tela (uso real, 30/11/2026): o cartão aparecia em dobro por alguns
 * segundos. O Claude cria no Google, o espelho recebe o evento na hora (com o id do Google) e só depois ele confirma a
 * ação; nesse meio tempo a tela tinha o cartão pendente (id daqui) e o do espelho. Tem de ficar um só, sempre.
 */

let ponte: PonteDoEmail;
let hoje: string;
test.beforeAll(async () => {
  ponte = await subirPonteDoEmail(7897, { agenda: true });
  const agora = (await ponte.api("GET", "/api/estado")).agora as number;
  hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(agora));
  const pasta = join(ponte.cofre, "agenda", "espelho");
  mkdirSync(pasta, { recursive: true });
  writeFileSync(
    join(pasta, `${hoje.slice(0, 7)}.json`),
    JSON.stringify({
      tipo: "espelho-agenda",
      mes: hoje.slice(0, 7),
      atualizado: new Date().toISOString(),
      // a principal e outra (como a "Trabalho" do uso real): o evento é criado e apagado na outra
      agendas: [
        { id: "eu@exemplo.com", nome: "Pessoal", cor: "#1a73e8" },
        { id: "c_trabalho@group.calendar.google.com", nome: "Trabalho", cor: "#0b8043" },
      ],
      principal: "eu@exemplo.com",
      eventos: [],
    }),
  );
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("o evento criado na tela numa agenda do Google aparece uma vez só, antes e depois de o Claude confirmar", async ({ page }) => {
  ponte.controlar({ confirmar: 2500 }); // o "Claude" demora para confirmar depois de criar no Google
  await page.goto(`${ponte.url}/?semtour#/agenda/dia/${hoje}`);
  await page.locator("#agd-sem-rolo").waitFor();
  await page.click("#agd-cal-novo");
  await page.fill("#agd-jc-nome", "Teste do Google");
  await page.fill("#agd-jc-dia", hoje);
  await page.fill("#agd-jc-ini", "14:00");
  await page.fill("#agd-jc-fim", "15:00");
  await page.selectOption("#agd-jc-cal", "c_trabalho@group.calendar.google.com");
  await page.click("#agd-jc-ok");

  const cartoes = page.locator(".agd-bloco", { hasText: "Teste do Google" });
  await expect(cartoes).toHaveCount(1);
  await expect(cartoes.first()).toContainText("pendente");

  // até o espelho ter o evento do Google e a ação ser confirmada, contando os cartões o tempo todo
  let maximo = 0;
  let viuNoEspelhoPendente = false;
  const fim = Date.now() + 20_000;
  for (;;) {
    maximo = Math.max(maximo, await cartoes.count());
    const doGoogle = ((await ponte.api("GET", `/api/agenda/eventos?de=${hoje}&ate=${hoje}`)) as Array<{ id: string }>).some((e) => e.id.startsWith("g-google"));
    const pendentes = (await ponte.api("GET", "/api/acoes?estado=pendentes")).acoes.length;
    if (doGoogle && pendentes) viuNoEspelhoPendente = true;
    if (doGoogle && !pendentes) break;
    if (Date.now() > fim) throw new Error("o Google de mentira não criou o evento");
    await page.waitForTimeout(100);
  }
  // a janela do problema aconteceu de verdade: o espelho já tinha o evento e a ação ainda esperava o Claude
  expect(viuNoEspelhoPendente).toBe(true);
  await page.waitForTimeout(800); // a recarga da tela depois do aviso (300 ms) e o fim do lote
  maximo = Math.max(maximo, await cartoes.count());
  expect(maximo).toBe(1);
  await expect(cartoes).toHaveCount(1);
  await expect(cartoes.first()).not.toContainText("pendente");
  await expect(cartoes.first()).toContainText("14:00–15:00");

  // o cartão já é o do Google: depois de recarregar, continua um só
  await page.reload();
  await page.locator("#agd-sem-rolo").waitFor();
  await expect(cartoes).toHaveCount(1);
  await expect(cartoes.first()).toHaveAttribute("data-bloco", /^g-google/);
});

test("excluir na tela um evento de outra agenda do Google: o Claude acha o evento e ele sai", async ({ page }) => {
  ponte.controlar({});
  await page.goto(`${ponte.url}/?semtour#/agenda/dia/${hoje}`);
  await page.locator("#agd-sem-rolo").waitFor();
  const cartoes = page.locator(".agd-bloco", { hasText: "Teste do Google" });
  await expect(cartoes).toHaveCount(1);
  await cartoes.first().click();
  await page.locator("#agd-jc-excluir").click();
  // quem apaga é o Claude: a fila confirma (o Google de mentira só acha o evento com a agenda certa)
  await expect
    .poll(async () => (await ponte.api("GET", "/api/acoes")).acoes.find((a: { op: string }) => a.op === "evento.apagar")?.estado, { timeout: 20_000 })
    .toBe("aplicada");
  await expect(page.locator(".toast.erro")).toHaveCount(0);
  await expect(cartoes).toHaveCount(0);
  await page.reload();
  await page.locator("#agd-sem-rolo").waitFor();
  await expect(cartoes).toHaveCount(0);
});
