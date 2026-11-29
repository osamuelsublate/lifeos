import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/** A espera sobrevive à tela, não ao processo: a ponte reinicia com uma aprovação pendente e a revisão oferece "Rodar de novo com esta decisão". */

let ponte: PonteDeTeste;
test.beforeAll(async () => {
  process.env.LIFEOS_PORTA_ARTEFATOS = "7907"; // a origem isolada dos artefatos, na faixa da frente (nunca a 7731 do usuário)
  ponte = await subirPonte(7906);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("uma execução interrompida com aprovação pendente roda de novo com a decisão (e a edição)", async ({ page }) => {
  const ex = await ponte.api("POST", "/api/execucoes", { pedido: "/agendar dentista", origem: "rotina" });
  const id = String(ex.id);
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado, { timeout: 30_000 }).toBe("aguardando");

  await ponte.derrubar();
  await ponte.subir();
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado).toBe("interrompida");

  await abrir(page, ponte, "aprovacoes");
  const linha = page.locator("#ap-lista .aprov-item", { hasText: "Dentista" });
  await expect(linha).toContainText("a ponte reiniciou");
  await expect(linha.locator('[data-a="rodar"]')).toBeVisible();
  await linha.locator("a.tit").click();
  await expect(page.locator("#ap-estado")).toContainText("Interrompida");
  await expect(page.locator("#ap-depois")).toContainText("A ponte reiniciou");

  // a edição vale também aqui: vai junto com a decisão para a execução nova
  await page.locator('#ap-decisao [data-a="editar"]').click();
  await page.locator('#ap-rasc-c input[aria-label="Lembrete"]').fill("30 minutos antes");
  await page.locator('#ap-decisao [data-a="rodar"]').click();
  await expect.poll(() => page.url()).toMatch(/#\/entregas\/\d+$/);
  const novo = page.url().split("#/entregas/")[1]!;
  expect(novo).not.toBe(id);
  const nova = await ponte.api("GET", `/api/execucoes/${novo}`);
  expect(nova.de).toBe(id);
  expect(nova.origem).toBe("rotina");
  // a nova chega na mesma parada e segue sozinha, com a decisão que você tomou
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${novo}`)).estado, { timeout: 45_000 }).toBe("feito");
  const ap = (await ponte.api("GET", `/api/aprovacoes?execucao=${novo}`))[0];
  expect(ap.estado).toBe("aprovada");
  expect(ap.entradaEditada.texto).toContain("Lembrete: 30 minutos antes");
  const velha = (await ponte.api("GET", `/api/aprovacoes?execucao=${id}`))[0];
  expect(velha.estado).toBe("aprovada");
});
