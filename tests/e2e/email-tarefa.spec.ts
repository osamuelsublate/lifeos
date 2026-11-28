// E-mail: "Virar tarefa" cria a tarefa "Responder: (assunto)" na Agenda pela ponte; a segunda vez só avisa.
import { expect, test } from "@playwright/test";
import { abrir, subirPonteDoEmail, type PonteDoEmail } from "./email-ajuda.ts";

let ponte: PonteDoEmail;
test.beforeAll(async () => {
  ponte = await subirPonteDoEmail(7893);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("virar tarefa", async ({ page }) => {
  await abrir(page, ponte, "email/marina-proposta");
  await expect(page.locator(".gm-assunto")).toContainText("Proposta revisada");
  await page.locator('[data-a="tarefa"]').click();
  await expect(page.locator("#toasts")).toContainText("Tarefa criada na Agenda.");
  await expect(page.locator('#toasts a[href="#/agenda/tarefas"]').first()).toBeVisible();
  const lista = await ponte.api("GET", "/api/tarefas");
  const tarefas = Array.isArray(lista) ? lista : (lista.tarefas ?? []);
  const t = tarefas.find((x: { titulo?: string; txt?: string }) => (x.titulo ?? x.txt) === "Responder: Proposta revisada: conseguimos fechar até sexta?");
  expect(t, "a tarefa está na Agenda").toBeTruthy();
  // de novo: não duplica
  await page.locator('[data-a="tarefa"]').click();
  await expect(page.locator("#toasts")).toContainText("Essa tarefa já existe na Agenda.");
});
