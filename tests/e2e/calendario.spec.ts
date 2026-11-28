// Só o calendário da Agenda: sem coluna da direita, janela do cartão, editar, arrastar, esticar, criar, evento × tarefa, cor da lista.
import { test } from "@playwright/test";
import { BASE, Teste, caixa, igual, pastaDeSaida } from "./_comum.ts";

const B = BASE + "?semtour#/agenda/semana";
const EV = (id: string) =>
  `import('./assets/dados/agenda.js').then(m => { const x = m.eventos.find(e => e.id === ${JSON.stringify(id)}); return x ? {dia: x.dia, ini: x.ini, fim: x.fim, nome: x.nome, onde: x.onde, link: x.link, pessoas: (x.pessoas || []).map(p => p.nome), dominio: x.cal, conflito: x.conflito || null} : null })`;

interface Ev {
  dia: number;
  ini: number;
  fim: number;
  nome: string;
  onde: string;
  link: string;
  pessoas: string[];
  dominio: string;
  conflito: string | null;
}

test("calendario", async ({ browser: b }) => {
  const t = new Teste("calendario");
  const OUT = pastaDeSaida("cal");
  const j = (x: unknown) => JSON.stringify(x);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  await pg.goto(B);
  // com a ponte, a tela só desenha depois de GET /api/estado (de 1 a 3 s com o cofre de demonstração, mais com a ponte fria)
  await pg.waitForSelector("#agd-sem-rolo", { timeout: 30000 });
  await pg.waitForTimeout(3000);
  const ev = (id: string) => pg.evaluate<Ev | null>(EV(id));
  const cor = (sel: string, prop: "borderLeftColor" | "backgroundColor") =>
    pg.evaluate<string>(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).${prop}`);
  await pg.evaluate("document.querySelector('#agd-sem-rolo').scrollTop = 96");
  await pg.waitForTimeout(200);
  /** centro horizontal da coluna do dia, na altura da hora */
  const ponto = async (dia: number, hora: number): Promise<[number, number]> => {
    const r = await pg.evaluate<number[]>(
      `(() => { const r = document.querySelector('.agd-sem-col[data-drop-hora="${dia}"]').getBoundingClientRect(); return [r.left, r.top, r.width] })()`,
    );
    return [r[0]! + r[2]! * 0.5, r[1]! + (hora - 7) * 48];
  };
  const bloco = (id: string) => caixa(pg.locator(`[data-bloco="${id}"]`));

  // --- estrutura
  const centro = await caixa(pg.locator("#agd-centro"));
  t.checa(
    "sem a coluna da direita: o calendário vai até a borda",
    (await pg.locator("#agd-det").count()) === 0 && Math.abs(centro.x + centro.width - 1600) < 2,
  );
  t.checa(
    "evento, tarefa e proposta têm cara diferente",
    (await pg.locator(".agd-bloco.evento:not(.prop)").count()) > 5 &&
      (await pg.locator(".agd-chip.t .agd-chk-mini").count()) >= 1 &&
      (await pg.locator(".agd-legenda").count()) === 1,
  );
  const corEv = await cor('[data-bloco="e-almoco"]', "borderLeftColor");
  const corLi = await cor("#agd-corcal-pessoal", "backgroundColor");
  t.checa(`o cartão usa a cor da lista (${corEv})`, corEv === corLi);
  await pg.screenshot({ path: OUT + "semana.png" });

  // --- clicar abre a janela, editar tudo
  await pg.click('[data-bloco="e-almoco"]');
  await pg.waitForTimeout(300);
  t.checa(
    "clicar no cartão abre a janela com os campos",
    (await pg.locator(".agd-janela").isVisible()) &&
      (await pg.inputValue("#agd-jc-nome")) === "Almoço com a Ana" &&
      (await pg.inputValue("#agd-jc-ini")) === "13:00" &&
      (await pg.inputValue("#agd-jc-onde")) === "Cantina da Praça" &&
      (await pg.innerText("#agd-jc-tipo")).includes("Google Agenda"),
  );
  await pg.fill("#agd-jc-nome", "Almoço com a Ana e o Léo");
  await pg.fill("#agd-jc-fim", "14:30");
  await pg.fill("#agd-jc-pessoa", "Ana Souza");
  await pg.keyboard.press("Enter");
  await pg.fill("#agd-jc-pessoa", "leo@exemplo.com");
  await pg.keyboard.press("Enter");
  await pg.fill("#agd-jc-link", "https://meet.google.com/abc-defg-hij");
  await pg.fill("#agd-jc-desc", "Levar o contrato.");
  await pg.selectOption("#agd-jc-cal", "lazer");
  t.checa(
    "o link ganha o botão Abrir",
    (await pg.locator("#agd-jc-abrir").isVisible()) && ((await pg.getAttribute("#agd-jc-abrir", "href")) ?? "").startsWith("https://meet"),
  );
  await pg.screenshot({ path: OUT + "janela.png" });
  await pg.click("#agd-jc-ok");
  await pg.waitForTimeout(400);
  let x = (await ev("e-almoco"))!;
  t.checa(
    `salvar grava título, fim, pessoas, link e lista (${j(x)})`,
    x.nome === "Almoço com a Ana e o Léo" &&
      x.fim === 14.5 &&
      igual(x.pessoas, ["Ana Souza", "leo@exemplo.com"]) &&
      x.link.startsWith("https://meet") &&
      x.dominio === "lazer",
  );
  t.checa(
    "o cartão mudou de cor com a lista",
    (await cor('[data-bloco="e-almoco"]', "borderLeftColor")) === (await cor("#agd-corcal-lazer", "backgroundColor")),
  );

  // --- arrastar para outro dia e hora (evento do Google)
  let bb = await bloco("e-q4");
  let [x1, y1] = await ponto(2, 15);
  await pg.mouse.move(bb.x + bb.width / 2, bb.y + 10);
  await pg.mouse.down();
  await pg.mouse.move(bb.x + bb.width / 2 + 20, bb.y + 30, { steps: 4 });
  await pg.mouse.move(x1, y1 + 10, { steps: 12 });
  await pg.waitForTimeout(150);
  t.checa(
    "durante o arrasto aparece a prévia com o horário",
    (await pg.locator(".agd-fantasma").count()) === 1 && (await pg.innerText(".agd-fantasma")).includes("15:00"),
  );
  await pg.mouse.up();
  await pg.waitForTimeout(400);
  x = (await ev("e-q4"))!;
  t.checa(`arrastar muda dia e hora e mantém a duração (${x.dia}, ${x.ini}–${x.fim})`, x.dia === 2 && x.ini === 15 && x.fim === 16.5);
  t.checa("depois de arrastar não abre a janela", (await pg.locator(".agd-janela").count()) === 0);

  // --- esticar pela borda de baixo
  bb = await bloco("e-q4");
  await pg.mouse.move(bb.x + bb.width / 2, bb.y + bb.height - 3);
  await pg.mouse.down();
  await pg.mouse.move(bb.x + bb.width / 2, bb.y + bb.height + 20, { steps: 4 });
  await pg.mouse.move(bb.x + bb.width / 2, (await ponto(2, 18))[1], { steps: 8 });
  await pg.mouse.up();
  await pg.waitForTimeout(400);
  x = (await ev("e-q4"))!;
  t.checa(`esticar a borda muda só o fim (${x.ini}–${x.fim})`, x.ini === 15 && x.fim === 18);

  // --- mover um dos dois em conflito resolve o conflito
  const c0 = (await ev("e-futebol"))!.conflito;
  bb = await bloco("e-futebol");
  [x1, y1] = await ponto(6, 17);
  await pg.mouse.move(bb.x + bb.width / 2, bb.y + 8);
  await pg.mouse.down();
  await pg.mouse.move(bb.x + bb.width / 2, bb.y + 40, { steps: 4 });
  await pg.mouse.move(x1, y1 + 8, { steps: 10 });
  await pg.mouse.up();
  await pg.waitForTimeout(400);
  t.checa(
    `tirar a sobreposição resolve o conflito (${c0} → ${(await ev("e-futebol"))!.conflito})`,
    c0 === "c3" &&
      (await ev("e-futebol"))!.conflito === null &&
      (await ev("e-mae"))!.conflito === null &&
      (await pg.innerText("#agd-lado")).includes("você mudou o horário"),
  );

  // --- criar: clicar no vazio (evento) e arrastar no vazio (tarefa)
  const n0 = await pg.evaluate<number>("import('./assets/dados/agenda.js').then(m => m.eventos.length)");
  [x1, y1] = await ponto(1, 16);
  await pg.mouse.click(x1, y1 + 5);
  await pg.waitForTimeout(300);
  t.checa(
    'clicar no vazio abre "Novo evento" com 1 hora',
    (await pg.locator(".agd-janela").isVisible()) &&
      (await pg.inputValue("#agd-jc-ini")) === "16:00" &&
      (await pg.inputValue("#agd-jc-fim")) === "17:00" &&
      (await pg.innerText("#agd-jc-tipo")).includes("Novo evento"),
  );
  await pg.fill("#agd-jc-nome", "Dentista do Léo");
  await pg.fill("#agd-jc-onde", "Clínica Sorriso");
  await pg.keyboard.press("Enter");
  await pg.waitForTimeout(400);
  const novo = await pg.evaluate<unknown[]>(
    "import('./assets/dados/agenda.js').then(m => { const x = m.eventos[m.eventos.length - 1]; return [m.eventos.length, x.nome, x.dia, x.ini, x.fim, x.onde, x.origem, x.id] })",
  );
  t.checa(
    `criou o evento, já sincronizado (${j(novo)})`,
    novo[0] === n0 + 1 &&
      igual(novo.slice(1, 7), ["Dentista do Léo", 1, 16, 17, "Clínica Sorriso", "google"]) &&
      (await pg.locator(`[data-bloco="${novo[7]}"].evento`).count()) === 1,
  );
  [x1, y1] = await ponto(0, 16);
  const [x2, y2] = await ponto(0, 17.5);
  await pg.mouse.move(x1, y1 + 2);
  await pg.mouse.down();
  await pg.mouse.move(x1, y1 + 20, { steps: 3 });
  await pg.mouse.move(x2, y2 + 2, { steps: 8 });
  await pg.mouse.up();
  await pg.waitForTimeout(300);
  t.checa(
    "arrastar no vazio abre a janela com o intervalo",
    (await pg.inputValue("#agd-jc-ini")) === "16:00" && (await pg.inputValue("#agd-jc-fim")) === "17:30",
  );
  await pg.click('#agd-jc-seg [data-tipo="tarefa"]');
  await pg.waitForTimeout(150);
  t.checa(
    "trocar para Tarefa esconde pessoas, link e local e mostra a prioridade",
    (await pg.locator("#agd-jc-link").isHidden()) &&
      (await pg.locator("#agd-jc-prio").isVisible()) &&
      (await pg.innerText("#agd-jc-tipo")).includes("Nova tarefa"),
  );
  await pg.fill("#agd-jc-nome", "Revisar o orçamento");
  await pg.selectOption("#agd-jc-prio", "3");
  await pg.click("#agd-jc-ok");
  await pg.waitForTimeout(400);
  const tf = await pg.evaluate<unknown[] | undefined>(
    "import('./assets/loja.js').then(m => { const t = [...m.loja.tarefas].reverse().find(x => x.txt === 'Revisar o orçamento'); return t && [t.id, t.dia, t.inicio, t.fim, t.prioridade] })",
  );
  t.checa(
    `criou a tarefa com dia, horário e prioridade (${j(tf)})`,
    !!tf && igual(tf.slice(1), ["2026-11-23", "16:00", "17:30", 3]) && (await pg.locator(`[data-bloco="${tf[0]}"].tarefa`).count()) === 1,
  );
  if (!tf) throw new Error("a tarefa não foi criada"); // no Python, `t[0]` de None derrubava o script aqui
  await pg.click(`[data-bloco="${tf[0]}"] [data-feito]`);
  await pg.waitForTimeout(400);
  t.checa(
    "a caixinha conclui a tarefa sem abrir a janela",
    (await pg.locator(".agd-janela").count()) === 0 && (await pg.locator(`[data-bloco="${tf[0]}"].feita`).count()) === 1,
  );
  await pg.click(`[data-bloco="${tf[0]}"]`);
  await pg.waitForTimeout(300);
  t.checa(
    "a janela da tarefa diz que é tarefa e leva às Tarefas",
    (await pg.innerText("#agd-jc-tipo")).includes("Tarefa") &&
      (await pg.locator("#agd-jc-feita").isChecked()) &&
      (await pg.locator(`.agd-janela a[href="#/agenda/item/${tf[0]}"]`).count()) === 1,
  );
  await pg.keyboard.press("Escape");
  await pg.waitForTimeout(200);

  // --- excluir e desfazer
  await pg.click('[data-bloco="e-semanal"]');
  await pg.waitForTimeout(300);
  await pg.click("#agd-jc-excluir");
  await pg.waitForTimeout(300);
  t.checa("excluir tira o evento", (await ev("e-semanal")) === null && (await pg.locator('[data-bloco="e-semanal"]').count()) === 0);
  await pg.click("[data-volta-ev]");
  await pg.waitForTimeout(400);
  t.checa("desfazer devolve o evento", (await ev("e-semanal")) !== null && (await pg.locator('[data-bloco="e-semanal"]').count()) === 1);

  // --- cor da lista
  await pg.click("#agd-corcal-trabalho");
  await pg.waitForTimeout(200);
  await pg.click(".menu [data-cor] >> nth=3");
  await pg.waitForTimeout(400);
  t.checa(
    "mudar a cor da agenda muda os eventos dela",
    (await cor('[data-bloco="e-semanal"]', "borderLeftColor")) === (await cor("#agd-corcal-trabalho", "backgroundColor")),
  );
  await pg.screenshot({ path: OUT + "semana2.png" });

  // --- o cartão de edição sem a faixa preta; duas listas separadas
  await pg.click('[data-bloco="e-atlas"]');
  await pg.waitForTimeout(300);
  const fundos = await pg.evaluate<string[]>("[...document.querySelectorAll('.agd-janela .agd-jc-l')].map(e => getComputedStyle(e).backgroundColor)");
  t.checa(`as linhas do cartão não têm fundo próprio (${j([...new Set(fundos)])})`, igual([...new Set(fundos)], ["rgba(0, 0, 0, 0)"]));
  let ops = await pg.evaluate<string[]>("[...document.querySelectorAll('#agd-jc-cal option')].map(o => o.textContent)");
  t.checa(
    `evento escolhe entre as agendas (${j(ops)})`,
    igual(ops, ["Trabalho", "Pessoal", "Casa", "Saúde", "Lazer"]) && (await pg.locator("#agd-jc-lista").isHidden()),
  );
  // repetição pronta e personalizada
  await pg.selectOption("#agd-jc-rep", "custom");
  await pg.waitForTimeout(150);
  t.checa(
    '"Personalizar…" abre a cada N, os dias e o término',
    (await pg.locator("#agd-jc-custom").isVisible()) && (await pg.locator("#agd-jc-dias button.on").count()) === 1,
  );
  await pg.fill("#agd-jc-cada", "2");
  await pg.click('#agd-jc-dias [data-wd="1"]');
  await pg.selectOption("#agd-jc-fimrep", "vezes");
  await pg.fill("#agd-jc-vezes", "4");
  await pg.setInputFiles("#agd-jc-arq", { name: "pauta.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(20480, "x") });
  await pg.waitForTimeout(200);
  t.checa(
    "anexar mostra o arquivo com o tamanho",
    (await pg.innerText("#agd-jc-anexos")).includes("pauta.pdf") && (await pg.innerText("#agd-jc-anexos")).includes("20 KB"),
  );
  await pg.screenshot({ path: OUT + "janela2.png" });
  await pg.click("#agd-jc-ok");
  await pg.waitForTimeout(400);
  const rp = await pg.evaluate<unknown[]>(
    "import('./assets/dados/agenda.js').then(m => { const x = m.eventos.find(e => e.id === 'e-atlas'); return [x.rep, x.anexos.map(a => a.nome), [1, 3, 8, 15, 17, 22, 31, 45].filter(d => m.ocorreEm(x, d)), m.repeticaoTxt(x)] })",
  );
  t.checa(
    `salva a repetição personalizada e o anexo (${j(rp)})`,
    igual(rp[0], { freq: "semana", cada: 2, dias: [1, 3], vezes: 4 }) && igual(rp[1], ["pauta.pdf"]) && igual(rp[2], [3, 15, 17]),
  );
  t.checa("o cartão mostra os ícones de repetição e de anexo", (await pg.locator('[data-bloco="e-atlas"] small svg').count()) >= 2);
  await pg.click('[data-cal-nav="1"]');
  await pg.waitForTimeout(300);
  await pg.click('[data-cal-nav="1"]');
  await pg.waitForTimeout(400);
  t.checa("a série aparece duas semanas depois (ter e qui)", (await pg.locator('[data-bloco="e-atlas"]').count()) === 2);
  await pg.click("[data-cal-hoje]");
  await pg.waitForTimeout(400);
  await pg.evaluate("document.querySelector('#agd-sem-rolo').scrollTop = 96");

  // tarefa: lista de tarefas e anexo
  await pg.click("#agd-cal-novo");
  await pg.waitForTimeout(300);
  await pg.click('#agd-jc-seg [data-tipo="tarefa"]');
  await pg.waitForTimeout(150);
  ops = await pg.evaluate<string[]>("[...document.querySelectorAll('#agd-jc-lista option')].map(o => o.textContent)");
  t.checa(
    `tarefa escolhe entre as listas de tarefas (${ops.length}) e não vê as agendas`,
    ops.includes("Finanças") && ops.includes("Estudos") && (await pg.locator("#agd-jc-cal").isHidden()) && (await pg.locator("#agd-jc-rep").isHidden()),
  );
  await pg.fill("#agd-jc-nome", "Enviar o recibo");
  await pg.selectOption("#agd-jc-lista", "financas");
  await pg.setInputFiles("#agd-jc-arq", { name: "recibo.png", mimeType: "image/png", buffer: Buffer.alloc(3000, "y") });
  await pg.click("#agd-jc-ok");
  await pg.waitForTimeout(400);
  const t2 = await pg.evaluate(
    "import('./assets/loja.js').then(m => { const t = m.loja.tarefas.find(x => x.txt === 'Enviar o recibo'); return t && [t.dominio, (t.anexos || []).map(a => a.nome)] })",
  );
  t.checa(`a tarefa guarda a lista e o anexo (${j(t2)})`, igual(t2, ["financas", ["recibo.png"]]));
  // as duas listas na lateral filtram cada uma o seu
  const lado = await pg.innerText("#agd-lado");
  t.checa(
    'a lateral tem "Agendas de eventos" e "Listas de tarefas"',
    lado.toUpperCase().includes("AGENDAS DE EVENTOS") && lado.toUpperCase().includes("LISTAS DE TAREFAS"),
  );
  const ne = await pg.locator(".agd-bloco.evento").count();
  const nt = await pg.locator(".agd-chip.t").count();
  await pg.uncheck('[data-fora-cal="trabalho"]');
  await pg.waitForTimeout(300);
  t.checa(
    "desligar a agenda Trabalho tira eventos e deixa as tarefas",
    (await pg.locator(".agd-bloco.evento").count()) < ne && (await pg.locator(".agd-chip.t").count()) === nt,
  );
  await pg.check('[data-fora-cal="trabalho"]');
  await pg.uncheck('[data-fora="trabalho"]');
  await pg.waitForTimeout(300);
  t.checa(
    "desligar a lista Trabalho tira tarefas e deixa os eventos",
    (await pg.locator(".agd-bloco.evento").count()) === ne && (await pg.locator(".agd-chip.t").count()) < nt,
  );
  await pg.check('[data-fora="trabalho"]');
  await pg.waitForTimeout(200);
  await pg.click("#agd-nova-agenda");
  await pg.waitForTimeout(200);
  await pg.fill("#agd-na-nome", "Família");
  await pg.keyboard.press("Enter");
  await pg.waitForTimeout(300);
  t.checa("criar uma agenda nova", (await pg.locator('[data-fora-cal="familia"]').count()) === 1);
  await pg.evaluate("location.hash = '#/agenda/tarefas'");
  await pg.waitForTimeout(1000);
  t.checa(
    "na aba Tarefas só aparecem as listas de tarefas",
    !(await pg.innerText("#agd-lado")).includes("Agendas de eventos") && !(await pg.innerText("#agd-lado")).includes("Família"),
  );
  await pg.evaluate("location.hash = '#/agenda/semana'");
  await pg.waitForTimeout(1000);
  await pg.evaluate("document.querySelector('#agd-sem-rolo').scrollTop = 96");

  // --- proposta do Claude continua pedindo o ok
  await pg.click('[data-bloco="e-foco-sex"]');
  await pg.waitForTimeout(300);
  t.checa(
    "proposta do Claude mostra o estado e o Aprovar",
    (await pg.innerText("#agd-jc-tipo")).includes("proposto pelo Claude") && (await pg.innerText(".agd-janela")).includes("Proposta do Claude"),
  );
  await pg.keyboard.press("Escape");

  // --- mês: clicar num dia cria; botão Criar
  await pg.evaluate("location.hash = '#/agenda/calendario'");
  await pg.waitForTimeout(1200);
  await pg.locator('.agd-mes-d[data-drop-dia="12"]').click({ position: { x: 60, y: 70 } });
  await pg.waitForTimeout(300);
  t.checa(
    "no mês, clicar num dia abre a criação naquele dia",
    (await pg.locator(".agd-janela").isVisible()) && (await pg.inputValue("#agd-jc-dia")) === "2026-12-05",
  );
  await pg.keyboard.press("Escape");
  await pg.click("#agd-cal-novo");
  await pg.waitForTimeout(300);
  t.checa("o botão Criar abre a janela", await pg.locator(".agd-janela").isVisible());
  await pg.keyboard.press("Escape");
  await pg.locator('.agd-chip.ev[data-cal="e-marina2"]').dragTo(pg.locator('.agd-mes-d[data-drop-dia="10"]'));
  await pg.waitForTimeout(400);
  t.checa(
    `no mês, arrastar um evento muda o dia (${(await ev("e-marina2"))!.dia})`,
    (await ev("e-marina2"))!.dia === 10 && (await ev("e-marina2"))!.ini === 15,
  );
  await pg.screenshot({ path: OUT + "mes.png" });

  // --- dia
  await pg.evaluate("location.hash = '#/agenda/dia/2026-11-26'");
  await pg.waitForTimeout(1200);
  t.checa(
    "a visão de dia também tem os cartões com a alça",
    (await pg.locator(".agd-bloco .agd-alca").count()) > 3 && (await pg.locator("#agd-det").count()) === 0,
  );
  await ctx.close();
  t.fim(6);
});
