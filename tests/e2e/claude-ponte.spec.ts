import { expect, test, type Page } from "@playwright/test";
import { abrir, esperarCasca, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * A seção Claude ligada à ponte (frente claude, portas 7910–7919): a skill editada à mão fica no cofre, a ponte recusa
 * `model:` no cabeçalho, o horário da rotina muda a próxima, a execução anda ao vivo, e cancelar e rodar de novo.
 * Cada arquivo sobe a sua ponte isolada com o cofre de demonstração e o motor simulado (casca-ajuda.ts).
 *
 *   npx playwright test --config tests/e2e/claude.config.ts
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7917);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const toasts = (page: Page) => page.locator(".toast").allInnerTexts().then((t) => t.join(" | "));

test("editar o SKILL.md na tela: grava no cofre e continua lá depois de recarregar", async ({ page }) => {
  await abrir(page, ponte, "skills/treino");
  await page.click("#sk-ed-abrir");
  const antes = await page.inputValue("#sk-texto");
  expect(antes).toContain("name: treino");
  await page.fill("#sk-texto", antes.replace("# /treino", "# /treino\n\nAquecer 10 minutos antes de tudo."));
  await page.click("#sk-ed-salvar");
  await expect(page.locator("#sk-texto")).toHaveCount(0);
  await expect(page.locator("#sk-md")).toContainText("Aquecer 10 minutos antes de tudo.");
  // está no arquivo (a ponte lê de novo do cofre)
  expect((await ponte.api("GET", "/api/skills/treino")).texto).toContain("Aquecer 10 minutos antes de tudo.");
  await page.reload();
  await esperarCasca(page);
  await expect(page.locator("#sk-md")).toContainText("Aquecer 10 minutos antes de tudo.");
});

test("pôr model: no cabeçalho: a ponte recusa, o erro aparece e o arquivo fica como estava", async ({ page }) => {
  await abrir(page, ponte, "skills/treino");
  await page.click("#sk-ed-abrir");
  const antes = await page.inputValue("#sk-texto");
  await page.fill("#sk-texto", antes.replace("name: treino", "name: treino\nmodel: opus"));
  await page.click("#sk-ed-salvar");
  await expect(page.locator(".toast.erro")).toContainText("Skill não tem modelo");
  // o editor continua aberto com o que você escreveu, para corrigir
  await expect(page.locator("#sk-texto")).toHaveValue(/model: opus/);
  const arquivo = (await ponte.api("GET", "/api/skills/treino")).texto as string;
  expect(arquivo).not.toMatch(/^model:/m);
  expect(arquivo).toBe(antes);
  // cancelar volta ao arquivo da ponte
  await page.click("#sk-ed-cancelar");
  await page.click('#sk-cru [data-c="1"]');
  await expect(page.locator("#sk-md")).not.toContainText("model: opus");
});

test("mudar o horário de uma rotina: o arquivo muda, e depois de recarregar a próxima é a nova", async ({ page }) => {
  await abrir(page, ponte, "rotinas/resumo-do-dia");
  await expect(page.locator("#rot-proxima")).toContainText("07:00");
  await page.selectOption("#rot-hora", "06:30");
  await expect(page.locator(".toast")).toContainText("Horário salvo");
  await expect(page.locator("#rot-proxima")).toContainText("06:30");
  const r = await ponte.api("GET", "/api/rotinas/resumo-do-dia");
  expect(r.cron).toBe("30 6 * * *");
  expect(r.definicao).toContain("06:30");
  await page.reload();
  await esperarCasca(page);
  await expect(page.locator("#rot-proxima")).toContainText("06:30");
  await expect(page.locator("#rot-yml")).toContainText("06:30");
  // e "só quando você pedir" (manual) também é horário
  await page.click('#rot-freq [data-f="manual"]');
  await expect(page.locator("#rot-proxima")).toContainText("só quando você pedir");
  expect((await ponte.api("GET", "/api/rotinas/resumo-do-dia")).ag).toEqual({ freq: "manual" });
});

test("uma execução simulada: as etapas andam ao vivo na página, com os ramos paralelos e o comando equivalente", async ({ page }) => {
  await abrir(page, ponte, "atividade");
  // pede pela ponte e já abre a página dela; a página anota cada mudança do contador de etapas
  const id = await page.evaluate(async () => {
    const token = document.querySelector<HTMLMetaElement>('meta[name="lifeos-token"]')!.content;
    const r = await fetch("/api/execucoes", { method: "POST", headers: { "Content-Type": "application/json", "X-LifeOS-Token": token }, body: JSON.stringify({ pedido: "/planejar-semana", modelo: "opus" }) });
    const ex = await r.json();
    const w = window as unknown as { vistos: string[] };
    w.vistos = [];
    location.hash = `#/atividade/${ex.id}`;
    setInterval(() => { const t = document.querySelector("#ex-prog")?.textContent; if (t && w.vistos.at(-1) !== t) w.vistos.push(t); }, 20);
    return String(ex.id);
  });
  await expect(page.locator("#ex-prog")).toHaveText(/^(\d+) de \1 etapas$/, { timeout: 30_000 });
  const vistos = await page.evaluate(() => (window as unknown as { vistos: string[] }).vistos);
  expect(new Set(vistos).size, `vi: ${vistos.join(" → ")}`).toBeGreaterThanOrEqual(3);
  await expect(page.locator("#ex-st")).toContainText("Concluída");
  // os ramos paralelos (deps) aparecem na lista: uma etapa depende de duas
  await page.click('#ex-modo [data-m="lista"]');
  await expect(page.locator("#ex-pipe-lista")).toContainText(/depois de .+ \+ .+/);
  // os registros por etapa e o comando equivalente da ponte
  await expect(page.locator("#ex-log .log-passo")).not.toHaveCount(0);
  // sem teto nem limite de turnos desde 12/12 (só os lotes internos levam)
  await expect(page.locator("#ex-cmd")).toHaveText(/^claude -p '\/planejar-semana' --model opus$/);
  await expect(page.locator("#ex-uso")).toContainText("Custo estimado");
  expect((await ponte.api("GET", `/api/execucoes/${id}`)).estado).toBe("feito");
});

test("cancelar uma execução parada e rodar de novo, com a mesma origem", async ({ page }) => {
  await abrir(page, ponte, "atividade");
  const { execucao } = await ponte.api("POST", "/api/rotinas/pagar-contas/rodar", {});
  const id = String(execucao.id);
  await page.evaluate((x) => { location.hash = `#/atividade/${x}`; }, id);
  await expect(page.locator("#ex-st")).toContainText("Aguardando você", { timeout: 30_000 });
  await expect(page.locator("#ex-resumo")).toContainText("rotina agendada");
  await page.click('[data-a="cancelar"]');
  await expect(page.locator("#ex-st")).toContainText("Cancelada");
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado).toBe("cancelado");
  expect(await toasts(page)).toContain("Execução cancelada");
  await page.reload();
  await esperarCasca(page);
  await expect(page.locator("#ex-st")).toContainText("Cancelada");
  // rodar de novo: execução nova, de rotina de novo
  await page.click('[data-a="reexecutar"]');
  // a ponte devolve a execução nova e só então a página navega para ela
  await expect.poll(() => page.evaluate(() => location.hash)).toMatch(new RegExp(`^#/atividade/(?!${id}$)\\d+$`));
  const nova = (await page.evaluate(() => location.hash)).split("/").pop()!;
  expect(nova).not.toBe(id);
  expect((await ponte.api("GET", `/api/execucoes/${nova}`)).origem).toBe("rotina");
});

test("a lista da Atividade: as execuções reais com quem disparou, e a manutenção recolhida", async ({ page }) => {
  // uma execução de manutenção (o espelho da agenda) não entra na lista por padrão
  await ponte.api("POST", "/api/execucoes", { pedido: "/espelhar-agenda", modelo: "haiku" });
  await ponte.api("POST", "/api/execucoes", { pedido: "/revisar-habitos", modelo: "haiku" });
  await ponte.api("POST", "/api/rotinas/pagar-contas/rodar", {});
  await abrir(page, ponte, "atividade");
  await expect(page.locator("#at-lista")).toContainText("/revisar-habitos");
  await expect(page.locator("#at-lista")).toContainText("você pediu");
  await expect(page.locator("#at-lista")).toContainText("rotina agendada");
  await expect(page.locator("#at-lista")).not.toContainText("/espelhar-agenda");
  await expect(page.locator("#at-manut")).toContainText("de manutenção");
  await page.locator("#at-menu button", { hasText: "Ações e espelhos" }).click();
  await expect(page.locator("#at-lista")).toContainText("/espelhar-agenda");
  // o filtro de estado
  await page.locator("#at-menu button", { hasText: "Todas as execuções" }).click();
  await page.click('#at-estado [data-e="erro"]');
  await expect(page.locator("#at-lista")).not.toContainText("/revisar-habitos");
});
