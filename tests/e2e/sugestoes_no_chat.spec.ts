// Só a regra nova: sugestão acionada na tela vira conversa no chat (sem Aprovações); ações suas (enviar, mostrar no Google) valem na hora.
import { test } from "@playwright/test";
import { BASE, Teste, igual, pastaDeSaida } from "./_comum.ts";

const U = BASE + "?semtour#/";

test("sugestoes_no_chat", async ({ browser: b }) => {
  const t = new Teste("sugestoes_no_chat");
  const SAIDA = pastaDeSaida();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  await pg.goto(U + "agenda/semana");
  await pg.waitForTimeout(3000);
  const aguard = () => pg.evaluate<number>("import('./assets/loja.js').then(m => m.loja.aguardando().length)");
  const a0 = await aguard();
  const btn = pg.locator('#agd-lado [data-conf="c1"]');
  t.checa('o conflito oferece "Resolver com o Claude"', (await btn.count()) === 1 && (await btn.innerText()).includes("Resolver com o Claude"));
  await btn.click();
  await pg.waitForTimeout(500);
  const msg = await pg.innerText("#chat-msgs");
  t.checa(
    "abre o chat com a sugestão e os botões",
    (await pg.locator("#chat-painel").isVisible()) && msg.includes("Workshop de produto") && (await pg.locator("[data-chat-acao]").count()) === 2,
  );
  t.checa(`nada foi para Aprovações (${a0} → ${await aguard()})`, (await aguard()) === a0);
  await pg.screenshot({ path: SAIDA + "sug_chat.png" });
  await pg.locator("[data-chat-acao]", { hasText: "Aplicar" }).click();
  await pg.waitForTimeout(500);
  const x = await pg.evaluate(
    "import('./assets/dados/agenda.js').then(m => { const e = m.eventos.find(y => y.id === 'e-imobiliaria'); return [e.ini, e.fim, e.conflito || null, m.conflitos.find(c => c.id === 'c1').resolvido] })",
  );
  t.checa(
    `"Aplicar" no chat muda a agenda na hora (${JSON.stringify(x)})`,
    igual(x, [16, 16.5, null, true]) &&
      (await pg.innerText("#chat-msgs")).includes("O conflito sumiu") &&
      (await pg.locator("[data-chat-acao]").count()) === 0,
  );
  t.checa("o conflito aparece resolvido pelo chat", (await pg.innerText("#agd-lado")).includes("Resolvido pelo chat") && (await aguard()) === a0);
  // propor outro horário (dentro da janela do evento do Google)
  await pg.evaluate("document.querySelector('#agd-sem-rolo').scrollTop = 96");
  await pg.waitForTimeout(200);
  await pg.click('[data-bloco="e-mae"]');
  await pg.waitForTimeout(300);
  t.checa('a janela do evento não oferece mais "Propor outro horário" via aprovação', (await pg.locator(".agd-janela #agd-remarcar").count()) === 0);
  await pg.keyboard.press("Escape");
  // e-mail: enviar a resposta sai na hora, sem Aprovações
  await pg.evaluate("location.hash = '#/email'");
  await pg.waitForTimeout(1500);
  await aguard(); // a1, que o protótipo lia e não usava
  await pg.click('#gm-escrever, [data-escrever], button:has-text("Escrever")');
  await pg.waitForTimeout(400);
  await pg.fill("#gm-j-para", "ana@exemplo.com");
  await pg.fill("#gm-j-assunto", "Teste");
  await pg.fill("#gm-j-txt", "Oi!");
  await pg.click('[data-j="enviar"]');
  await pg.waitForTimeout(500);
  const ag = await pg.evaluate("import('./assets/loja.js').then(m => m.loja.aguardando().some(r => r.titulo === 'Enviar: Teste'))");
  t.checa("enviar um e-mail não cai em Aprovações", !ag);
  // com a ponte, o envio é `POST /api/email/enviar` (a fila de ações; na caixa de demonstração, direto em Enviados)
  const st = await pg.innerText("#toasts");
  t.checa(`o envio já saiu (${st.replace(/\s+/g, " ").slice(0, 80)})`, /Envia(ndo|do)/.test(st));
  // a aprovação de rotina continua existindo (o boleto do condomínio, da rotina Pagar contas). No protótipo ela vinha
  // pronta nos dados de exemplo da loja; com a ponte, as execuções não moram no cofre: a rotina roda de verdade (pela
  // API, com o token da página) e para em Aprovações, como faria no horário dela.
  await pg.evaluate(`fetch('/api/rotinas/pagar-contas/rodar', { method: 'POST', headers: { 'X-LifeOS-Token': document.querySelector('meta[name="lifeos-token"]').content } })`);
  await pg
    .waitForFunction("import('./assets/loja.js').then(m => m.loja.aguardando().some(r => r.fluxo === '/pagar-contas'))", undefined, { timeout: 30000, polling: 250 })
    .catch(() => undefined);
  await pg.evaluate("location.hash = '#/aprovacoes'");
  await pg.waitForTimeout(1500);
  t.checa(
    "Aprovações continua com o que as rotinas pararam",
    (await pg.innerText("#conteudo")).includes("Condomínio") || (await pg.innerText("#conteudo")).includes("condomínio"),
  );
  await ctx.close();
  t.fim(6);
});
