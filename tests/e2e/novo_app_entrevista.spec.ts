// Só o "Novo app": entrevista pergunta a pergunta, opções, "Você decide", voltar, resumo, criar, e o app criado com o combinado.
// A entrevista é a execução real de /criar-app: as perguntas chegam da ponte (eventos `pergunta`) e as respostas voltam
// por /responder. Com o motor simulado não há perguntas, então o teste sobe a ponte da frente apps (apps-servidor.ts),
// cujo motor faz a entrevista como a skill manda; o cofre é o de demonstração.
import { test } from "@playwright/test";
import { Teste, caixa, pastaDeSaida } from "./_comum.ts";
import { subirPonteDeApps, type PonteDeApps } from "./apps-ajuda.ts";

let ponte: PonteDeApps | null = null;
test.afterAll(async () => {
  await ponte?.fechar();
});

test("novo_app_entrevista", async ({ browser: b }) => {
  test.setTimeout(5 * 60 * 1000);
  ponte = await subirPonteDeApps(7926);
  const B = ponte.url + "/?semtour#/apps";
  const t = new Teste("novo_app_entrevista");
  const OUT = pastaDeSaida("ent");
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  await pg.goto(B);
  await pg.waitForSelector("#ap-novo", { timeout: 60000 });
  await pg.waitForTimeout(500);
  const passo = () => pg.innerText("#ap-passo");
  const ultima = () => pg.locator(".ent-msg.claude").last().innerText();
  // o Claude "pensa" (os três pontinhos) até a próxima pergunta chegar da ponte
  const esp = async () => {
    await pg.waitForTimeout(150);
    await pg.waitForFunction(() => !document.querySelector(".ent-pensa"), null, { timeout: 30000 });
    await pg.waitForTimeout(150);
  };
  const hash = () => pg.evaluate<string>("location.hash");
  await pg.click("#ap-novo");
  await pg.waitForTimeout(400);
  t.checa(`abre na primeira pergunta (${await passo()})`, (await passo()) === "pergunta 1" && (await ultima()).includes("Que parte da sua vida"));
  t.checa("ainda não dá para criar", (await pg.locator("#ap-criar").count()) === 0);
  await pg.click("#ap-responder");
  await pg.waitForTimeout(200);
  t.checa("resposta vazia não avança", (await passo()) === "pergunta 1");
  await pg.click(".ent-op[data-ideia] >> text=Leituras");
  t.checa("a ideia preenche a caixa", (await pg.inputValue("#ap-desc")).includes("Leituras"));
  await pg.keyboard.press("Enter");
  await esp();
  t.checa(
    `2: o Claude entendeu o assunto e pergunta o que guardar (${await passo()})`,
    (await passo()) === "pergunta 2" && (await ultima()).includes("Leituras") && (await ultima()).includes("um livro"),
  );
  t.checa("propriedades sugeridas já marcadas", (await pg.locator(".ent-op.on").count()) === 5);
  await pg.screenshot({ path: OUT + "pergunta2.png" });
  await pg.click('.ent-op[data-op="quando terminei"]');
  await pg.fill("#ap-desc", "quem indicou, páginas");
  await pg.click("#ap-responder");
  await esp();
  const dito = await pg.locator(".ent-msg.eu").last().innerText();
  t.checa(
    `resposta junta marcadas e escritas (${dito})`,
    dito.includes("autor") && dito.includes("quem indicou") && dito.includes("páginas") && !dito.includes("quando terminei"),
  );
  t.checa(
    `3: de onde vêm, já sabendo das notas que existem (${await passo()})`,
    (await ultima()).includes("De onde vêm") && (await pg.locator(".ent-op", { hasText: "notas que já estão em leituras/" }).count()) === 1,
  );
  await pg.click("[data-decide]");
  await esp();
  t.checa('"Você decide" responde com a sugestão', (await pg.locator(".ent-msg.eu").last().innerText()).startsWith("Você decide:"));
  t.checa("4: a tela, com uma opção só", (await ultima()).includes("ver primeiro"));
  await pg.click('.ent-op[data-op="Quadro por status"]');
  await esp();
  t.checa("5: o que o Claude faz sozinho", (await ultima()).includes("sozinho"));
  // voltar refaz a última
  await pg.click("#ap-voltar");
  await pg.waitForTimeout(200);
  t.checa("voltar reabre a pergunta anterior", (await ultima()).includes("ver primeiro") && (await passo()) === "pergunta 4");
  await pg.fill("#ap-desc", "Uma estante com as capas");
  await pg.keyboard.press("Enter");
  await esp();
  await pg.click("#ap-responder");
  await esp(); // aceita as duas automações já marcadas
  t.checa("6: frequência (porque há automação)", (await ultima()).includes("frequência"));
  await pg.click('.ent-op[data-op="Toda semana, domingo às 18:00"]');
  await esp();
  t.checa("7: o que pede o ok", (await ultima()).includes("seu ok"));
  await pg.click(".ent-op >> nth=0");
  await esp();
  t.checa(
    `8: o nome, já sugerido (${await passo()})`,
    (await ultima()).includes("chamamos") && (await pg.inputValue("#ap-desc")) === "Leituras" && (await passo()) === "pergunta 8",
  );
  await pg.fill("#ap-desc", "Estante");
  await pg.keyboard.press("Enter");
  await esp();
  const r = await pg.innerText("#ap-resumo");
  t.checa(
    "resumo traz o combinado",
    ["Estante", "estante/", "quem indicou", "Uma estante com as capas", "/estante", "domingo às 18:00", "Só o que sair do LifeOS", "widget"].every((x) =>
      r.includes(x),
    ),
  );
  t.checa("agora dá para criar", (await pg.locator("#ap-criar").count()) === 1 && (await passo()) === "resumo");
  await pg.screenshot({ path: OUT + "resumo.png" });
  await pg.click("#ap-criar");
  await pg.waitForTimeout(1500);
  // a janela fica aberta e mostra a construção (o human in the loop); quando o app fica pronto, ela leva à entrega
  t.checa(`criar mostra a construção na mesma janela (${await hash()})`, (await hash()) === "#/apps" && (await pg.locator("#ap-passo").count()) === 1);
  for (let i = 0; i < 80; i++) {
    if (await pg.evaluate("import('./assets/paginas/_apps.js').then(m => m.APPS.some(a => a.id === 'estante'))")) break;
    await pg.waitForTimeout(500);
  }
  await pg.locator('.ent-fim a[href^="#/entregas/"]').click({ timeout: 30000 });
  t.checa(`"Ver a entrega" leva à execução em Entregas (${await hash()})`, (await hash()).startsWith("#/entregas/"));
  await pg.waitForTimeout(1000);
  let tx = await pg.innerText("#conteudo");
  t.checa("a entrega lista o que ficou combinado", tx.includes("O que ficou combinado") && tx.includes("quem indicou"));
  await pg.evaluate("location.hash = '#/apps/estante'");
  await pg.waitForTimeout(1200);
  tx = await pg.innerText("#conteudo");
  t.checa("a tela do app mostra o combinado", tx.includes("Estante") && tx.includes("O que ficou combinado") && tx.includes("Uma estante com as capas"));
  // sem automação: a pergunta da frequência some
  await pg.evaluate("location.hash = '#/apps'");
  await pg.waitForTimeout(1000);
  await pg.click("#ap-novo");
  await pg.waitForTimeout(300);
  await pg.fill("#ap-desc", "Plantas: quando regar cada uma");
  await pg.keyboard.press("Enter");
  await esp();
  t.checa("ideia fora dos exemplos: nome tirado da frase", (await ultima()).includes("Plantas"));
  for (let i = 0; i < 3; i++) {
    await pg.click("[data-decide]");
    await esp();
  }
  await pg.click(".ent-op.on >> nth=0");
  await pg.click(".ent-op.on >> nth=0");
  await pg.click('.ent-op[data-op^="Nada por enquanto"]');
  await pg.click("#ap-responder");
  await esp();
  t.checa(`sem automação, pula a frequência (${await passo()})`, (await ultima()).includes("seu ok") && (await passo()) === "pergunta 6");
  await pg.keyboard.press("Escape");
  await pg.waitForTimeout(200);
  // celular
  await pg.setViewportSize({ width: 390, height: 800 });
  await pg.click("#ap-novo");
  await pg.waitForTimeout(300);
  await pg.fill("#ap-desc", "Viagens: Lisboa em março");
  await pg.keyboard.press("Enter");
  await esp();
  const jn = await caixa(pg.locator(".janela.ent"));
  t.checa(
    "celular: a janela cabe na tela",
    jn.x >= 0 && jn.x + jn.width <= 390 && (await pg.evaluate<boolean>("document.documentElement.scrollWidth <= innerWidth")),
  );
  await pg.screenshot({ path: OUT + "celular.png" });
  await pg.keyboard.press("Escape");
  // o app criado continua lá depois de recarregar (era um limite conhecido do protótipo)
  await pg.setViewportSize({ width: 1440, height: 900 });
  await pg.goto(B);
  await pg.waitForFunction(() => !!document.querySelector('.apps-item a[href="#/apps/estante"]'), null, { timeout: 30000 });
  t.checa("o app criado continua em Apps depois de recarregar", (await pg.locator('.apps-item a[href="#/apps/estante"]').count()) === 1);
  await ctx.close();
  t.fim(8);
});
