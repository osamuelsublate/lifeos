// O Diário ligado à ponte: o que se escreve fica no arquivo do dia, sobrevive ao recarregar, uma linha `## X` da
// pessoa não vira seção, o humor recusado pela ponte volta, e uma mudança feita fora do app aparece na tela.
import { test, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BASE, Teste } from "./_comum.ts";
import { api } from "./inicio-ajuda.ts";

const HOJE = "2026-11-26"; // o relógio da ponte do teste (playwright.config.ts)
const ARQUIVO = join(process.env.LIFEOS_E2E_TMP ?? "", "cofre", "diario", `${HOJE}.md`);

interface Dia {
  texto: string;
  humor: number | null;
  corpo: string;
}

test("diario-persistencia", async ({ browser: b }) => {
  const t = new Teste("diario-persistencia");
  const original = readFileSync(ARQUIVO, "utf8"); // o dia de hoje do cofre de demonstração: volta no fim
  const antes = await api<Dia>("GET", `/api/diario/${HOJE}`);
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, false);
  const abrir = async (p: Page) => {
    await p.goto(BASE + "?semtour#/diario");
    await p.waitForSelector("#dia-texto");
    await p.waitForTimeout(1500);
  };
  try {
    await abrir(pg);
    t.checa(`a folha é a de hoje (${await pg.innerText(".dia-data")})`, (await pg.innerText(".dia-data")).includes("26 de novembro"));

    // ---- escrever, com uma linha que começa com "## " (é texto da pessoa, não uma seção)
    const texto = "Hoje foi corrido.\n## Minha lista, não uma seção\nE terminou bem.";
    await pg.fill("#dia-texto", texto);
    t.checa("enquanto digita: escrevendo…", (await pg.innerText("#dia-salvo")).includes("escrevendo"));
    await pg.waitForFunction(() => document.querySelector("#dia-salvo")?.textContent?.includes("salvo na nota de hoje"), null, { timeout: 8000 });
    t.checa("depois da pausa: salvo na nota de hoje", true);
    const gravado = await api<Dia>("GET", `/api/diario/${HOJE}`);
    t.checa(`a ponte devolve o texto exato (${JSON.stringify(gravado.texto)})`, gravado.texto === texto);
    t.checa("no arquivo, a linha ## da pessoa não virou seção", !/^## Minha lista/m.test(gravado.corpo) && /^\\## Minha lista/m.test(gravado.corpo));
    t.checa("o resto da nota ficou (O dia, Anotações)", /^## O dia$/m.test(gravado.corpo) && /^## Anotações$/m.test(gravado.corpo));
    t.checa("a linha Hoje do histórico mostra o começo do texto", (await pg.innerText(".dia-it.on")).includes("Hoje foi corrido"));

    // ---- recarregar: o texto continua lá
    await pg.reload();
    await pg.waitForSelector("#dia-texto");
    await pg.waitForFunction((x) => (document.querySelector("#dia-texto") as HTMLTextAreaElement | null)?.value === x, texto, { timeout: 8000 }).catch(() => {});
    t.checa("recarregou e o texto continua na folha", (await pg.inputValue("#dia-texto")) === texto);

    // ---- outro navegador (sem nada guardado) também vê
    const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const pg2 = await ctx2.newPage();
    t.ouvir(pg2, false);
    await abrir(pg2);
    await pg2.waitForFunction((x) => (document.querySelector("#dia-texto") as HTMLTextAreaElement | null)?.value === x, texto, { timeout: 8000 }).catch(() => {});
    t.checa("outro navegador abre com o mesmo texto", (await pg2.inputValue("#dia-texto")) === texto);
    await ctx2.close();

    // ---- o humor: marcar, recarregar, continua
    await pg.click('.dia-face[data-h="4"]');
    await pg.waitForTimeout(1200);
    t.checa("o humor foi para a nota", (await api<Dia>("GET", `/api/diario/${HOJE}`)).humor === 4);
    await pg.reload();
    await pg.waitForSelector(".dia-face");
    await pg.waitForTimeout(1200);
    t.checa("recarregou e a carinha Bom continua marcada", (await pg.getAttribute(".dia-face.on", "title")) === "Bom");

    // ---- a ponte recusa: a carinha volta e aparece o aviso
    await pg.route(`**/api/diario/${HOJE}`, (r) =>
      r.request().method() === "PUT"
        ? r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "conflito", mensagem: "O arquivo está ocupado." } }) })
        : r.continue(),
    );
    await pg.click('.dia-face[data-h="1"]');
    await pg.waitForTimeout(1200);
    t.checa(`recusado: a carinha voltou para Bom (${await pg.getAttribute(".dia-face.on", "title")})`, (await pg.getAttribute(".dia-face.on", "title")) === "Bom");
    t.checa("recusado: o aviso de erro apareceu", (await pg.locator(".toast", { hasText: "O humor não foi anotado" }).count()) > 0);
    t.checa("recusado: a nota não mudou", (await api<Dia>("GET", `/api/diario/${HOJE}`)).humor === 4);
    // o texto recusado continua na folha (nunca se apaga o que a pessoa escreveu)
    await pg.fill("#dia-texto", texto + "\nMais uma linha.");
    await pg.waitForTimeout(2200);
    t.checa("texto recusado: continua na folha", (await pg.inputValue("#dia-texto")).endsWith("Mais uma linha."));
    t.checa("texto recusado: o aviso diz que não salvou", (await pg.innerText("#dia-salvo")).includes("não salvou"));
    await pg.unroute(`**/api/diario/${HOJE}`);
    await pg.locator("#dia-texto").press("End");
    await pg.keyboard.type(" Ok.");
    await pg.waitForFunction(() => document.querySelector("#dia-salvo")?.textContent?.includes("salvo na nota de hoje"), null, { timeout: 8000 }).catch(() => {});
    t.checa("a ponte voltou a aceitar: salvo", (await api<Dia>("GET", `/api/diario/${HOJE}`)).texto.endsWith("Mais uma linha. Ok."));

    // ---- mudança feita fora do app (o arquivo editado à mão): aparece na tela
    await pg.click('a[href="#/diario/2026-11-25"]'); // sai da folha de hoje (a folha em edição não é atropelada)
    await pg.waitForTimeout(800);
    const agora = readFileSync(ARQUIVO, "utf8");
    writeFileSync(ARQUIVO, agora.replace(/^humor: \d+$/m, "humor: 5").replace("Hoje foi corrido.", "Hoje foi corrido (editado fora)."));
    await pg.waitForTimeout(2500);
    await pg.click(".dia-it >> nth=0");
    await pg.waitForTimeout(1200);
    t.checa(`fora do app: o texto novo aparece (${JSON.stringify((await pg.inputValue("#dia-texto")).slice(0, 40))})`, (await pg.inputValue("#dia-texto")).includes("(editado fora)"));
    t.checa("fora do app: o humor novo aparece", (await pg.getAttribute(".dia-face.on", "title")) === "Ótimo");

    // ---- um dia antigo: o texto do arquivo, só leitura
    await pg.goto(BASE + "?semtour#/diario/2026-11-25");
    await pg.waitForSelector("#dia-lido p");
    await pg.waitForTimeout(600);
    t.checa("um dia antigo mostra o que está no arquivo", (await pg.innerText("#dia-lido")).includes("Parar de tentar deixar perfeita"));
    t.checa("um dia antigo não tem área de texto", (await pg.locator("#dia-texto").count()) === 0);
    await pg.goto(BASE + "?semtour#/diario/2020-01-01");
    await pg.waitForTimeout(1500);
    t.checa("um dia sem nota: o estado vazio", (await pg.locator('[data-tour="diario.vazio"]').count()) === 1);
  } finally {
    await ctx.close();
    writeFileSync(ARQUIVO, original); // o cofre volta a ser o de demonstração para os próximos testes
    await new Promise((ok) => setTimeout(ok, 1200));
    const depois = await api<Dia>("GET", `/api/diario/${HOJE}`);
    t.checa("o dia de hoje voltou ao do cofre de demonstração", depois.humor === antes.humor && depois.texto === antes.texto);
  }
  t.fim();
});
