import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O microfone do chat ligado ao gravador da casca (casca/src/chat/gravador.ts): gravando (com o nível), transcrevendo, o texto na barra,
 * baixando o modelo (a %) e sem permissão. O microfone é o falso do Chromium; a transcrição (o Whisper, ~250 MB) é
 * trocada por uma resposta pronta, para o teste não baixar o modelo.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(8256);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

test.describe("com o microfone liberado", () => {
  test("grava com o nível, transcreve e o texto entra na barra para revisar", async ({ page, context }) => {
    await context.grantPermissions(["microphone"]);
    let recebeu = 0;
    await page.route("**/api/voz/preparar", (r) => r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ estado: "pronto", modelo: "teste", baixado: true }) }));
    await page.route("**/api/voz/transcrever", async (r) => {
      recebeu = r.request().postDataBuffer()?.length ?? 0;
      await new Promise((ok) => setTimeout(ok, 600));
      await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ texto: "marca o dentista na terça", ms: 900, segundos: 1.5 }) });
    });
    await abrir(page, ponte);
    await page.locator("#chat-in").fill("oi,");
    await page.locator("#chat-mic").click();
    await expect(page.locator("#chat-grava")).toBeVisible();
    await expect(page.locator("#chat-grava")).toHaveAttribute("data-voz", "gravando");
    await expect(page.locator("#chat-grava-txt")).toContainText("gravando");
    // a onda segue o nível do microfone (o falso do Chromium toca um bipe)
    await expect.poll(() => page.locator("#chat-grava .chat-onda em").evaluateAll((ems) => ems.some((e) => parseInt((e as HTMLElement).style.height) > 3)), { timeout: 5000 }).toBe(true);
    await page.waitForTimeout(1200);
    await page.locator("#chat-mic").click(); // para e transcreve
    await expect(page.locator("#chat-grava")).toHaveAttribute("data-voz", "transcrevendo");
    await expect(page.locator("#chat-grava-txt")).toHaveText("transcrevendo…");
    await expect(page.locator("#chat-in")).toHaveValue("oi, marca o dentista na terça");
    await expect(page.locator("#chat-grava")).toBeHidden();
    expect(recebeu).toBeGreaterThan(44); // um WAV de verdade foi para a ponte
    // nada foi enviado sozinho: a conversa continua fechada
    await expect(page.locator("#chat-painel")).toBeHidden();
  });

  test("baixando o modelo: a porcentagem aparece no botão", async ({ page }) => {
    await page.route("**/api/estado", async (r) => {
      const resp = await r.fetch();
      const estado = await resp.json();
      estado.voz = { estado: "baixando", progresso: 42, modelo: "teste", tamanhoMB: 252, baixado: false };
      await r.fulfill({ response: resp, json: estado });
    });
    await abrir(page, ponte);
    await expect(page.locator("#chat-mic")).toHaveAttribute("data-pct", "42%");
    await expect(page.locator("#chat-mic")).toHaveAttribute("title", /baixando o modelo de voz · 42%/);
  });
});

test("sem permissão: o botão fica riscado e o aviso diz como liberar", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error("negado"), { name: "NotAllowedError" }); };
  });
  await abrir(page, ponte);
  await page.locator("#chat-mic").click();
  await expect(page.locator(".toast.erro")).toContainText("não tem permissão para usar o microfone");
  await expect(page.locator("#chat-mic")).toHaveClass(/bloqueado/);
  await expect(page.locator("#chat-mic")).toHaveAttribute("title", /Microfone bloqueado/);
});
