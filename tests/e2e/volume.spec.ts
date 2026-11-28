// O volume ×50: cada tela que lê os dados abre, sem erro, e em quanto tempo.
import { test } from "@playwright/test";
import { BASE, Teste, pastaDeSaida } from "./_comum.ts";

const U = BASE + "?semtour#/";
const ROTAS = ["", "agenda/semana", "agenda/calendario", "agenda/hoje", "agenda/tarefas", "agenda/habitos", "diario", "email", "entregas", "aprovacoes", "memoria", "memoria/ideias",
  "memoria/triagem", "memoria/artefatos", "memoria/grafo", "memoria/historico", "apps", "apps/financas", "apps/treino", "claude", "skills", "rotinas", "atividade", "insights"];

test("volume", async ({ browser: b }) => {
  const t = new Teste("volume");
  pastaDeSaida("vol");
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await ctx.newPage();
  t.ouvir(pg, true);
  let t0 = performance.now();
  await pg.goto(U);
  await pg.waitForSelector("#conteudo > *", { timeout: 60000 });
  const carga = (performance.now() - t0) / 1000;
  await pg.waitForTimeout(1500);
  const n = await pg.evaluate(`Promise.all([import('./assets/dados/memoria.js'), import('./assets/loja.js'), import('./assets/dados/agenda.js'), import('./assets/dados/email.js'), import('./assets/dados/diario.js'), import('./assets/dados/artefatos.js')]).then(([m, l, a, e, d, ar]) => ({
      notas: m.ARQUIVOS.length, skills: l.loja.skills.length, rotinas: l.loja.rotinas.length, tarefas: l.loja.tarefas.length, execucoes: l.loja.execucoes.length, eventos: a.eventos.length, emails: e.emails.length, diario: d.entradas.length, artefatos: ar.ARTEFATOS.length }))`);
  console.log("  volume:", JSON.stringify(n), `· carga ${carga.toFixed(1)}s`);
  t.checa(`primeira carga em ${carga.toFixed(1)}s`, carga < 12);
  for (const r of ROTAS) {
    const n0 = t.erros.length;
    t0 = performance.now();
    await pg.evaluate(`location.hash = '#/${r}'`);
    await pg.waitForTimeout(300);
    try {
      await pg.waitForFunction("document.querySelector('#conteudo') && document.querySelector('#conteudo').innerText.length > 40", undefined, { timeout: 20000 });
    } catch {
      // como no protótipo: o tempo e o tamanho decidem abaixo
    }
    const dt = (performance.now() - t0) / 1000;
    const txt = (await pg.innerText("#conteudo")).length;
    t.checa(`#/${r.padEnd(18)} ${dt.toFixed(1).padStart(4)}s  ${String(txt).padStart(7)} caracteres`, t.erros.length === n0 && txt > 40 && dt < 8);
  }
  await ctx.close();
  t.fim(8);
});
