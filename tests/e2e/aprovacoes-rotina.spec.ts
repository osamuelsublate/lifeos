import { expect, test, type Page } from "@playwright/test";
import { abrir, contador, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Aprovações ligadas à ponte: uma rotina simulada para, a revisão monta o rascunho a partir da `entrada` da
 * ferramenta, e a decisão (aprovar com edição, recusar com nota, responder a pergunta) chega à ponte e à entrega.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7902);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

/** Roda um pedido como se fosse uma rotina e espera a aprovação pendente dele. */
async function pararNumaRotina(pedido: string) {
  const ex = await ponte.api("POST", "/api/execucoes", { pedido, origem: "rotina" });
  const id = String(ex.id);
  let ap: any;
  await expect
    .poll(async () => (ap = (await ponte.api("GET", "/api/aprovacoes?estado=pendente")).find((a: any) => a.execucao === id)), { timeout: 30_000 })
    .toBeTruthy();
  return { id, ap };
}
/**
 * A linha da aprovação desta execução (pelo endereço dela): o cofre de demonstração já semeia outras paradas, uma
 * delas também do /agendar dentista.
 */
const linhaDe = (page: Page, id: string) => page.locator("#ap-lista .aprov-item", { has: page.locator(`a.tit[href="#/aprovacoes/${id}"]`) });

test("uma rotina para em Aprovações; aprovar com o texto editado faz a entrega mostrar a decisão editada", async ({ page }) => {
  const { id, ap } = await pararNumaRotina("/agendar dentista");
  await abrir(page, ponte, "aprovacoes");
  const linha = linhaDe(page, id);
  await expect(linha).toBeVisible();
  await expect(linha).toContainText(ap.acao);
  // o contador da aba conta esta parada (e as que a demonstração já trouxe): aprovar desce um
  const pendentes = await contador(page, "aprovacoes");
  expect(pendentes).toBeGreaterThan(0);
  await linha.locator("a.tit").click();
  await expect(page).toHaveURL(new RegExp(`#/aprovacoes/${id}$`));

  // o rascunho vem da `entrada` da ferramenta: o evento em pares
  const rasc = page.locator("#ap-rasc-c");
  await expect(rasc).toContainText("Clínica Sorriso");
  await expect(rasc).toContainText("1 hora antes");

  // editar: os campos abrem, muda o lembrete, clica fora, e aprova
  await page.locator('#ap-decisao [data-a="editar"]').click();
  const lembrete = rasc.locator('input[aria-label="Lembrete"]');
  await lembrete.fill("2 horas antes");
  await page.locator("#ap-antes").click();
  await expect(rasc).toContainText("Você editou este texto");
  await page.locator('#ap-abas [data-aba="efeito"]').click();
  await expect(page.locator("#ap-efeito .diff .mais", { hasText: "Lembrete: 2 horas antes" })).toBeVisible();
  await expect(page.locator("#ap-efeito .diff .menos", { hasText: "Lembrete: 1 hora antes" })).toBeVisible();
  await page.locator('#ap-abas [data-aba="conversa"]').click();
  await page.locator('#ap-decisao [data-a="aprovar"]').click();

  // a ponte recebeu a entrada editada
  await expect.poll(async () => (await ponte.api("GET", `/api/aprovacoes/${ap.id}`)).estado).toBe("aprovada");
  const gravada = await ponte.api("GET", `/api/aprovacoes/${ap.id}`);
  expect(gravada.editado).toBe(true);
  expect(gravada.entradaEditada.texto).toContain("Lembrete: 2 horas antes");
  expect(gravada.entradaEditada.texto).toContain("Clínica Sorriso"); // o resto do evento ficou igual
  await expect(page.locator("#ap-estado")).toContainText("Aprovada");
  await expect(page.locator("#ap-depois")).toContainText("aprovou depois de editar o texto");
  await expect.poll(() => contador(page, "aprovacoes")).toBe(pendentes - 1);

  // a entrega mostra a decisão editada, e continua assim depois de recarregar
  await page.goto(`${ponte.url}/?semtour#/entregas/${id}`);
  await expect(page.locator("#en-decisao")).toContainText("Você aprovou, com a sua edição");
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado, { timeout: 30_000 }).toBe("feito");
  await page.reload();
  await expect(page.locator("#en-decisao")).toContainText("com a sua edição");
  await expect(page.locator("#en-decisao")).toContainText("Já foi feito");

  // e aparece em Resolvidas, com "você editou antes"
  await page.goto(`${ponte.url}/?semtour#/aprovacoes`);
  await page.locator('#ap-cab [data-aba="resolvidas"]').click();
  await expect(linhaDe(page, id)).toContainText("você editou antes");
});

test("recusar com nota: a nota chega à ponte e a entrega diz que você recusou", async ({ page }) => {
  const { id, ap } = await pararNumaRotina("/triagem-email");
  await abrir(page, ponte, `aprovacoes/${id}`);
  // o e-mail: destinatário, assunto e corpo a partir da entrada
  await expect(page.locator("#ap-rasc-c")).toContainText("imobiliaria@exemplo.com.br");
  await expect(page.locator("#ap-rasc-c")).toContainText("Re: Contrato do apartamento");
  await page.locator("#ap-coment").fill("Ainda não li o contrato inteiro.");
  await page.locator('#ap-decisao [data-a="recusar"]').click();
  await expect.poll(async () => (await ponte.api("GET", `/api/aprovacoes/${ap.id}`)).estado).toBe("recusada");
  expect((await ponte.api("GET", `/api/aprovacoes/${ap.id}`)).nota).toBe("Ainda não li o contrato inteiro.");
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado).toBe("cancelado");
  await expect(page.locator("#ap-depois")).toContainText("Ainda não li o contrato inteiro.");
  await expect(page.locator("#ap-decisao")).toContainText("Recusada por você");

  await page.goto(`${ponte.url}/?semtour#/entregas/${id}`);
  await expect(page.locator("#en-decisao")).toContainText("Você recusou");
  await expect(page.locator("#en-decisao")).toContainText("Ainda não li o contrato inteiro.");
});

test("aprovar um e-mail com o assunto e o corpo editados manda a entrada editada", async ({ page }) => {
  const { id, ap } = await pararNumaRotina("/triagem-email");
  await abrir(page, ponte, `aprovacoes/${id}`);
  await page.locator('#ap-decisao [data-a="editar"]').click();
  await page.locator('#ap-rasc-c input[aria-label="Assunto"]').fill("Re: Contrato assinado");
  await page.locator('#ap-rasc-c textarea[aria-label="Texto"]').fill("Olá! Contrato assinado e enviado hoje.");
  // aprovar direto, com o campo ainda aberto: a edição vale
  await page.locator('#ap-decisao [data-a="aprovar"]').click();
  await expect.poll(async () => (await ponte.api("GET", `/api/aprovacoes/${ap.id}`)).estado).toBe("aprovada");
  const g = await ponte.api("GET", `/api/aprovacoes/${ap.id}`);
  expect(g.entradaEditada).toMatchObject({ para: "imobiliaria@exemplo.com.br", assunto: "Re: Contrato assinado", texto: "Olá! Contrato assinado e enviado hoje." });
});

test("a pergunta de uma rotina é respondida em Aprovações", async ({ page }) => {
  const { id, ap } = await pararNumaRotina("/criar-app leituras");
  expect(ap.tipo).toBe("pergunta");
  await abrir(page, ponte, "aprovacoes");
  const linha = linhaDe(page, id);
  await expect(linha).toContainText("Para que você quer o app?");
  await linha.locator("a.ok").click();
  await expect(page).toHaveURL(new RegExp(`#/aprovacoes/${id}$`));
  await page.locator("#ap-rasc-c button", { hasText: "Organizar uma coleção" }).click();
  await page.locator('#ap-decisao [data-a="responder"]').click();
  await expect.poll(async () => (await ponte.api("GET", `/api/aprovacoes/${ap.id}`)).estado).toBe("aprovada");
  expect((await ponte.api("GET", `/api/aprovacoes/${ap.id}`)).resposta).toEqual({ answers: { "Para que você quer o app?": "Organizar uma coleção" } });
  await expect(page.locator("#ap-estado")).toContainText("Respondida");
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado, { timeout: 30_000 }).not.toBe("aguardando");
});

test("publicar para mesmo pedido por você, e a revisão mostra a prévia exata da origem isolada", async ({ page }) => {
  const ex = await ponte.api("POST", "/api/execucoes", { pedido: "/publicar-artefato preco-passagem", origem: "voce" });
  const id = String(ex.id);
  let ap: any;
  await expect.poll(async () => (ap = (await ponte.api("GET", "/api/aprovacoes?estado=pendente")).find((a: any) => a.execucao === id)), { timeout: 30_000 }).toBeTruthy();
  expect(ap.tipo).toBe("publicar");
  await abrir(page, ponte, `aprovacoes/${id}`);
  const previa = page.locator(`[data-tour="rev.artefato"] iframe[data-art-previa="${ap.id}"]`);
  await expect(previa).toHaveCount(1);
  await expect(previa).toHaveAttribute("sandbox", "allow-scripts");
  await expect.poll(() => previa.getAttribute("src")).toMatch(new RegExp(`^${ponte.artefatos.replace(/\./g, "\\.")}/previa/aprovacao/`));
  // não há como editar o que sai: o retrato revisado é o que vai
  await expect(page.locator('#ap-decisao [data-a="editar"]')).toHaveCount(0);
  await expect(page.locator('#ap-decisao [data-a="aprovar"]')).toContainText("Aprovar e publicar");
});
