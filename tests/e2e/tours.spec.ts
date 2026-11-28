// O onboarding: (1) o tour completo anda pelas 42 telas até o fim; (2) cobertura: em cada tela do roteiro, todo controle
// visível (botão, link, campo, seletor, item arrastável) está dentro de alguma região do tour daquela tela ou do tour da casca;
// (3) toda região declarada com `data-tour` existe na tela; (4) o cartão do tour cabe na janela em cada passo.
import { test } from "@playwright/test";
import { Teste, chamar, ir, pagina } from "./_comum.ts";

const COBERTURA = `([sels, raiz]) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 3 && r.height > 3 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; };
  const regs = sels.flatMap((s) => { try { return [...document.querySelectorAll(s)].filter(vis); } catch { return []; } });
  const ctl = [...document.querySelectorAll(raiz + ' button, ' + raiz + ' a[href], ' + raiz + ' input, ' + raiz + ' select, ' + raiz + ' textarea, ' + raiz + ' [role=button], ' + raiz + ' [draggable=true], ' + raiz + ' canvas')].filter(vis);
  const fora = ctl.filter((c) => !regs.some((r) => r.contains(c) || c.contains(r)));
  const rot = (e) => (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' "' + (e.title || e.getAttribute('aria-label') || e.textContent || e.placeholder || '').trim().slice(0, 28) + '"';
  return { controles: ctl.length, fora: [...new Set(fora.map(rot))].slice(0, 40), nFora: fora.length };
}`;
const MORTAS = `sels => sels.filter(s => { try { const e = document.querySelector(s); if (!e) return true; const r = e.getBoundingClientRect(); return r.width < 4 || r.height < 4 } catch { return true } })`;

interface Cobertura {
  controles: number;
  fora: string[];
  nFora: number;
}

test("tours", async ({ browser: b }) => {
  const t = new Teste("tours");
  const j = (x: unknown) => JSON.stringify(x);
  let pg = await pagina(b, t);
  const roteiro = await pg.evaluate<Array<{ id: string; rota: string }>>("import('./assets/onboarding.js').then(m => m.roteiro())");
  const casca = await pg.evaluate<string[]>("import('./assets/onboarding.js').then(m => m.tourDaCasca().regioes.map(r => r.sel))");
  t.checa(`o roteiro tem ${roteiro.length} telas e a casca ${casca.length} regiões`, roteiro.length >= 40 && casca.length >= 10);
  let total = 0;
  let foraTotal = 0;
  const semTour: string[] = [];
  for (const cap of roteiro) {
    await ir(pg, cap.rota, 1300);
    const sels = await pg.evaluate<string[]>("import('./assets/onboarding.js').then(m => (m.tourDaPagina()?.regioes || []).map(r => r.sel))");
    if (cap.id !== "casca" && !sels.length) semTour.push(cap.id);
    const mortas = await chamar<string[]>(pg, MORTAS, sels);
    const r1 = await chamar<Cobertura>(pg, COBERTURA, [[...sels, ...casca], "#conteudo"]);
    total += r1.controles;
    foraTotal += r1.nFora;
    t.checa(
      `${cap.id.padEnd(13)} #/${cap.rota.slice(0, 34).padEnd(34)} ${String(sels.length).padStart(2)} regiões · ${String(r1.controles).padStart(4)} controles · ${r1.nFora} fora do tour` +
        (mortas.length ? ` · sem elemento na tela: ${j(mortas.slice(0, 4))}` : ""),
      r1.nFora === 0,
    );
    for (const f of r1.fora.slice(0, 12)) console.log("         fora:", f);
  }
  await ir(pg, "", 1200);
  for (const raiz of ["#topo", "#chat"]) {
    // a casca: o cabeçalho com o menu principal, e o chat flutuante
    const r0 = await chamar<Cobertura>(pg, COBERTURA, [casca, raiz]);
    t.checa(`casca ${raiz}: ${r0.controles} controles · ${r0.nFora} fora do tour`, r0.nFora === 0 && r0.controles > 5);
    for (const f of r0.fora) console.log("         fora:", f);
  }
  t.checa(`cobertura geral: ${total - foraTotal} de ${total} controles dentro de alguma região`, foraTotal === 0);
  t.checa(`toda tela do roteiro tem tour (${j(semTour)})`, !semTour.length);
  await pg.context().close();

  // o tour completo, do começo ao fim, conferindo o cartão em cada passo
  pg = await pagina(b, t, { semtour: false });
  await pg.addStyleTag({ content: ".tour-card, .tour-luz { transition: none !important; }" }); // sem a animação de deslizar: a medida de cada passo é a posição final
  await pg.click("#bv-completo");
  let passos = 0;
  let telas = 0;
  const foraDaJanela: string[] = [];
  for (let i = 0; i < roteiro.length; i++) {
    try {
      await pg.waitForSelector(".tour-card", { timeout: 20000 });
    } catch {
      break;
    }
    await pg.waitForTimeout(250);
    telas += 1;
    const n = await pg.locator(".tour-lista li").count();
    const nome = await pg.innerText(".tour-card .bv-sobre");
    await pg.click('[data-t="prox"]');
    await pg.waitForTimeout(150);
    for (let k = 0; k < n; k++) {
      await pg.waitForTimeout(240); // o cartão desliza até o lugar: mede depois que ele assenta
      const c = await pg.locator(".tour-card").boundingBox();
      const l = await pg.locator(".tour-luz").boundingBox();
      passos += 1;
      if (!c || c.x < -1 || c.y < -1 || c.x + c.width > 1441 || c.y + c.height > 901 || !l || l.width < 4) foraDaJanela.push(`${nome} passo ${k + 1}`);
      await pg.click('[data-t="prox"]');
      await pg.waitForTimeout(60);
    }
    await pg.waitForTimeout(1000);
  }
  t.checa(
    `o tour completo passou por ${telas} telas e ${passos} passos e chegou ao fim`,
    (await pg.locator(".bv h2", { hasText: "Você viu o LifeOS inteiro" }).count()) === 1,
  );
  t.checa(`cartão e destaque dentro da janela em todos os passos (${j(foraDaJanela.slice(0, 6))})`, !foraDaJanela.length);
  const pr = await pg.evaluate<{ fim: boolean; vistos: string[] }>("JSON.parse(localStorage.getItem('lifeos-tour-completo'))");
  t.checa(`o progresso ficou guardado (${pr.vistos.length} telas vistas)`, pr.fim && pr.vistos.length === telas);
  await pg.context().close();
  t.fim();
});
