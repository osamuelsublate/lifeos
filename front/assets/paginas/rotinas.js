// Rotinas: o que o Claude faz sozinho e quando. Inspirado nos workflows agendados do GitHub Actions:
// lista com liga/desliga e as últimas execuções, a semana em grade e a página de cada rotina (horário, definição, histórico, teto).
//
// Com a ponte, cada rotina é um arquivo `.lifeos/rotinas/<id>.yaml` que o agendador da ponte lê: mudar o horário, o
// modelo, o teto ou as colunas é `PUT /api/rotinas/:id` (tipo A, otimista); ligar e pausar, `/ligar` e `/pausar`;
// "Rodar agora" abre uma execução com `origem: rotina` (tipo C). O teto da rotina é por execução (`teto_usd`, o
// maxBudgetUsd do SDK) e aparece convertido em ≈% da semana do plano pela média do histórico; o US$ fica no título.
import { loja } from '../loja.js';
import { DIAS, rotinaDe, execsDe, cron, frase, proxima, ocorrencias, hojeIdx, antigas, passadas } from '../dados/skills.js';
import { LIGADA, custo, tituloDoCusto, usoTxt, tituloDoUso, usdTxt, salvarRotina, ligarRotina, rodarRotina, historicoDaRotina, lerRotinas, avisoDasRotinas, acaoDaFerramenta, pareceFerramenta, excluirRotina, avisarExcluido } from '../clientes/claude.js';

const COR = { feito: 'sucesso', erro: 'perigo', aguardando: 'feito', rodando: 'atencao', fila: 'neutro', cancelado: 'neutro', interrompida: 'neutro' };
const NOME_ESTADO = { feito: 'concluída', erro: 'falhou', aguardando: 'aguardando você', rodando: 'rodando', fila: 'na fila', cancelado: 'cancelada', interrompida: 'interrompida' };
const MEIAS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const FREQS = [['dia', 'Todo dia'], ['uteis', 'Dias úteis'], ['semana', 'Uma vez por semana'], ['mes', 'Uma vez por mês'], ['horas', 'A cada N horas'], ['manual', 'Só quando você pedir']];
const MODELOS = ['Haiku', 'Sonnet', 'Opus', 'Fable'];
const COLUNAS = [['livre', 'Faz sem perguntar', 'okc', 'sucesso', 'Livre'], ['aprovacao', 'Pede o seu ok', 'relc', 'feito', 'Pede ok'], ['nunca', 'Nunca faz', 'xc', 'perigo', 'Nunca']];
const execs = (r) => (LIGADA ? loja.execucoes.filter((x) => x.rotina === r.id) : execsDe(r.nome, r.fluxo, r.skill).filter((x) => x.gatilho === 'rotina'));
const cadaHoras = (r) => r.ag.freq === 'horas' ? r.ag.cada : r.ag.freq === 'semana' ? 168 : 24;
// histórico antigo (só no protótipo): custo e duração fictícios, mas nas horas em que a rotina de fato cai
const velhasDe = (r) => {
  if (LIGADA) return [];
  const quando = passadas(r.ag, 7).slice(execs(r).length ? 1 : 0, 7).slice(0, 6);
  return antigas(loja.rotinas.indexOf(r) + 2, quando.length, { custo: r.custoMes / Math.max(1, Math.round(26 * 24 / cadaHoras(r))) || 0.01, estados: [...r.hist].reverse().slice(1) })
    .map((v, i) => ({ ...v, quando: quando[i] + (17 + i * 13) % 50 * 1000 }));
};
// as últimas 7 (a mais recente à direita); com a ponte, a última com o estado ao vivo do cache
const hist7 = (r) => {
  if (LIGADA) { const h = [...r.hist]; const u = r.ultima?.id && loja.exec(r.ultima.id); if (u && h.length) h[h.length - 1] = u.estado; return h.slice(-7); }
  const u = execs(r)[0]; return u ? [...r.hist.slice(0, 6), u.estado] : r.hist;
};
const pontos = (r) => { const h = hist7(r); return `<span class="rot-pts" title="${h.length ? 'As últimas execuções (a mais recente à direita)' : 'Ainda não rodou'}">${h.map((e) => `<i class="${COR[e] || 'neutro'}" title="${NOME_ESTADO[e] || e}"></i>`).join('') || '<small class="suave">—</small>'}</span>`; };
// perto do teto: no protótipo, o uso do mês contra o teto do mês; com a ponte, a última execução contra o teto por execução
const fracaoDoTeto = (r) => (r.teto > 0 ? (LIGADA ? (Number(r.ultima?.custo) || 0) : r.custoMes) / r.teto : 0);
const perto = (r) => fracaoDoTeto(r) >= 0.8;
const quando = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '') + ' · ' + new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const minutos = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const agoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const chave = (r, g = '', extra = '') => `<button class="rot-chave ${g} ${r.ligada ? 'on' : ''}" role="switch" aria-checked="${r.ligada}" data-chave="${r.id}"${extra}${r.erro ? ' disabled' : ''} title="${r.erro ? 'O arquivo da rotina tem um erro: ela não roda até ser corrigido' : r.ligada ? 'Ligada: clique para pausar' : 'Pausada: clique para retomar'}"></button>`;
// com a ponte, o cron, a frase e a próxima vêm do agendador; sem ela, são calculados aqui
const cronDe = (r) => (LIGADA && r.cron !== undefined ? r.cron : cron(r.ag));
const fraseDe = (r) => (LIGADA && r.quando ? r.quando : frase(r.ag));
const proximaDe = (r) => (r.ag?.freq === 'manual' ? 'só quando você pedir' : LIGADA ? r.proxima || '—' : proxima(r.ag));
const teto = (app, r) => (LIGADA ? `${custo(app, r.teto)} da semana por execução` : `${app.usd(r.teto)}`);

function alternar(app, r) {
  if (r.erro) { app.toast(`<b>${app.esc(r.nome)}</b> tem um erro no arquivo: ${app.esc(r.erro)}`, 6000, { erro: true }); return; }
  const ligar = !r.ligada;
  ligarRotina(r, ligar).then((x) => { if (x) app.toast(ligar ? `<b>${app.esc(r.nome)}</b> retomada · próxima: ${app.esc(proximaDe(r))}` : `<b>${app.esc(r.nome)}</b> pausada. Ela não roda até você religar.`); });
}
async function rodarAgora(app, r) {
  if (!LIGADA) {
    const x = loja.criar(loja.FLUXOS[r.fluxo] ? r.fluxo : r.nome, { gatilho: 'rotina', modelo: r.modelo }); // o modelo é o da rotina
    x.titulo = r.nome;
    app.toast(`<b>${app.esc(r.nome)}</b> rodando fora do horário. Aviso quando estiver pronto.`);
    app.ir('entregas/' + x.id);
    return;
  }
  if (r.erro) { app.toast(`<b>${app.esc(r.nome)}</b> não pode rodar: ${app.esc(r.erro)}`, 6000, { erro: true }); return; }
  const x = await rodarRotina(r); // tipo C: a execução é de rotina, com o modelo e o teto da rotina
  if (!x) return;
  app.toast(`<b>${app.esc(r.nome)}</b> rodando fora do horário. Aviso quando estiver pronto.`);
  app.ir('entregas/' + x.id);
}
/**
 * Excluir (tipo A, decisão de 30/11/2026): a janela de confirmação e `DELETE /api/rotinas/:id`. A rotina sai da lista na
 * hora; com o ok da ponte, o aviso (com "Desfazer") e a volta para a lista; se a ponte recusar, ela volta e a página fica.
 */
function confirmarExcluir(app, r) {
  const { svg, esc } = app;
  const j = app.janela(`<div class="janela-cab">${svg('trash')}Excluir a rotina ${esc(r.nome)}?</div>
    <div class="janela-corpo pilha"><p>A rotina <b>${esc(r.nome)}</b> vai para a lixeira. Dá para restaurar em Memória › Lixeira.</p>
      <p class="p suave">${LIGADA ? `O arquivo <code>${esc(r.arquivo || `.lifeos/rotinas/${r.id}.yaml`)}</code> sai do agendador: ela não roda mais. ` : ''}A skill ${r.skill ? `<code>${esc(r.skill.split(/\s+/)[0])}</code> ` : ''}continua, e o histórico das execuções fica em Atividade.</p></div>
    <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" id="rot-ex-ok">${svg('trash')}Excluir</button></div>`);
  const ok = j.el.querySelector('#rot-ex-ok');
  ok.addEventListener('click', async () => {
    if (ok.disabled) return;
    ok.disabled = true; ok.innerHTML = `${svg('giro', 'st gira')}Excluindo…`;
    try {
      const x = await excluirRotina(r);
      j.fechar();
      avisarExcluido(app, `Rotina <b>${esc(r.nome)}</b> foi para a lixeira.`, x?.idLixeira, r.nome);
      app.ir('rotinas');
    } catch (e) {
      j.fechar();
      app.toast(`A rotina não foi excluída: ${esc(e?.message || 'a ponte recusou.')}`, 6000, { erro: true });
    }
  });
}
function novaRotina(app) {
  const { svg, esc } = app;
  const ideias = ['Toda sexta às 17 h, me mandar o que ficou aberto na semana', 'Todo dia 1º, conferir as assinaturas que renovam no mês', 'A cada 2 horas, ver se saiu vaga na natação'];
  const j = app.janela(`
    <div class="janela-cab">${svg('clock')}Nova rotina<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha">
      <label class="pilha" style="gap:6px"><b>O que deve acontecer, e quando?</b><textarea class="entrada" id="rot-frase" rows="3" placeholder="${esc(ideias[0])}"></textarea></label>
      <div class="sk-ideias">${ideias.map((t) => `<button class="rotulo" data-ideia="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <p class="p suave">O Claude escolhe o horário (cron), escreve a definição e registra no agendador. A rotina nasce <b>pausada</b>, com um teto de uso: você liga quando quiser.</p>
    </div>
    <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="rot-ok">${svg('sparkle')}Criar com o Claude</button></div>`);
  const campo = j.el.querySelector('#rot-frase');
  j.el.addEventListener('click', (e) => {
    const i = e.target.closest('[data-ideia]'); if (i) { campo.value = i.dataset.ideia; campo.focus(); }
    if (e.target.closest('#rot-ok')) {
      const t = campo.value.trim(); if (!t) { campo.focus(); return; }
      j.fechar();
      const r = loja.criar('/criar-rotina ' + t, { modelo: 'Sonnet' });
      app.toast(`O Claude está montando a rotina. Aviso quando estiver pronto.`); app.ir('entregas/' + r.id);
    }
  });
  campo.focus();
}

// ------------------------------------------------------------------ lista + semana
let visao = 'lista'; // lembra entre visitas da sessão
function lista(el, app) {
  const { svg, st, esc, usd } = app;
  el.innerHTML = `
    <div class="titulo-pag sk-topo"><div><h1>Rotinas</h1>
        <p class="suave">O que o Claude faz sozinho, na hora marcada. As <b>ativas</b> fazem algo por você; as <b>passivas</b> só vigiam e avisam.</p></div>
      <div class="acoes"><div class="seg" id="rot-visao" data-tour="rotinas.visao"><button data-v="lista">${svg('list2')}Lista</button><button data-v="semana">${svg('calgrid')}Semana</button></div>
        <button class="btn pri" id="rot-nova" data-tour="rotinas.nova">${svg('plus')}Nova rotina</button></div></div>
    ${LIGADA ? `<div class="aviso atencao rot-ligado" data-tour="rotinas.aviso">${svg('info', 'st atencao')}<span id="rot-aviso-txt"></span></div>` : ''}
    <div class="colunas">
      <div id="rot-corpo" data-tour="rotinas.lista"></div>
      <aside class="lateral">
        <section data-tour="rotinas.hoje"><h3>Hoje</h3><ul class="mini-lista rot-hoje" id="rot-hoje"></ul></section>
        <section data-tour="rotinas.custo"><h3>${LIGADA ? 'Uso pelas rotinas no mês' : 'Uso do plano pelas rotinas no mês'}</h3><div id="rot-custo"></div></section>
        <section data-tour="rotinas.como"><h3>Como funcionam</h3><p class="p suave">${LIGADA
          ? 'O agendador do LifeOS, que roda no seu computador junto com a ponte, abre uma execução do Claude na hora marcada. Cada disparo vira uma execução em <a href="#/atividade">Atividade</a>. Se o LifeOS estava desligado na hora, a rotina roda uma vez ao ligar (se a hora perdida foi há menos de 12 h) ou pula, conforme a definição.'
          : 'O agendador do seu computador (cron) chama <code>claude -p</code> na hora marcada. Cada disparo vira uma execução em <a href="#/atividade">Atividade</a>. Com o computador desligado, a rotina roda quando ele voltar.'}</p></section>
      </aside>
    </div>`;
  const desenharAviso = () => { const a = el.querySelector('#rot-aviso-txt'); if (a) a.innerHTML = `<b>${esc(avisoDasRotinas())}</b> Com o computador desligado (ou a ponte parada), nenhuma rotina dispara: o LifeOS não usa as tarefas agendadas na nuvem, que não leem a sua pasta.`; };

  const linhas = () => `<div class="caixa"><div class="caixa-cab"><span>${loja.rotinas.filter((r) => r.ligada).length} ligadas</span><span class="suave" style="font-weight:400">· ${loja.rotinas.filter((r) => !r.ligada).length} pausadas</span>
      <span class="direita p suave some-p" style="font-weight:400">últimas 7 · uso no mês</span></div>
    ${loja.rotinas.map((r, k) => `<div class="item rot-linha ${r.ligada ? '' : 'rot-off'}"${k ? '' : ' data-tour="rotinas.linha"'}>${chave(r, '', k ? '' : ' data-tour="rotinas.chave"')}
      <div class="corpo"><div class="linha-flex quebra"><a class="tit" href="#/rotinas/${esc(r.id)}">${esc(r.nome)}</a>
          <span class="rotulo ${r.tipo === 'ativa' ? 'marca' : 'link'}" title="${r.tipo === 'ativa' ? 'Faz algo por você' : 'Só vigia e avisa'}">${r.tipo}</span>
          ${r.erro ? `<span class="rotulo perigo" title="${esc(r.erro)}">arquivo com erro</span>` : r.ligada ? '' : `<span class="rotulo">pausada</span>`}${perto(r) ? `<span class="rotulo atencao" title="${LIGADA ? 'A última execução chegou perto do teto por execução' : ''}">teto a ${Math.round(fracaoDoTeto(r) * 100)}%</span>` : ''}
          ${r.aprova.length ? `<span class="rotulo feito" title="Para e espera o seu ok antes de: ${esc(r.aprova.join('; '))}">pede aprovação</span>` : ''}</div>
        <p class="sk-desc">${esc(r.erro || r.desc)}</p>
        <div class="meta"><span>${svg('clock')} ${esc(fraseDe(r))}</span>${cronDe(r) ? `<code>${esc(cronDe(r))}</code>` : ''}<span>${r.ligada ? `próxima: <b>${esc(proximaDe(r))}</b>` : 'não vai rodar'}</span><span><i class="bolinha ${esc(r.modelo.toLowerCase())}"></i> ${esc(r.modelo)}</span></div></div>
      <div class="fim rot-fim">${pontos(r)}<span class="rot-gasto"${LIGADA ? ` title="${esc(`No mês: ${tituloDoCusto(r.custoMes)}. Teto por execução: ${tituloDoCusto(r.teto)}.`)}"` : ''}>${LIGADA
        ? `<span><b class="mono">${custo(app, r.custoMes)}</b> no mês</span><span class="p suave">teto ${custo(app, r.teto)}/execução</span>`
        : `<span><b class="mono">${usd(r.custoMes)}</b> de ${usd(r.teto)}</span>`}<span class="barra"><i style="width:${Math.min(100, fracaoDoTeto(r) * 100).toFixed(0)}%" class="${perto(r) ? 'cheio' : ''}"></i></span></span></div></div>`).join('')
      || `<div class="vazio">${svg('clock')}<h3>Nenhuma rotina</h3><p>Ainda não há rotinas em <code>.lifeos/rotinas/</code>. Peça uma em "Nova rotina".</p></div>`}</div>`;

  const semana = () => {
    const hoje = hojeIdx(), agora = agoraMin();
    const seg = new Date(); seg.setDate(seg.getDate() - hoje);
    const data = (d) => { const x = new Date(seg); x.setDate(seg.getDate() + d); return x.getDate(); };
    const tudo = loja.rotinas.filter((r) => !r.erro).flatMap((r) => ocorrencias(r.ag).map((o) => ({ ...o, r })));
    const horas = [...new Set(tudo.map((o) => o.hora))].sort();
    const passou = (o) => o.dia < hoje || (o.dia === hoje && minutos(o.hora) <= agora);
    const ficha = (o, comHora) => `<a class="rot-ficha ${o.r.tipo} ${o.r.ligada ? '' : 'off'} ${passou(o) ? 'passou' : ''}" href="#/rotinas/${esc(o.r.id)}" title="${esc(o.r.nome)} · ${DIAS[o.dia]} ${o.hora}${o.r.ligada ? (passou(o) ? ' · já rodou' : '') : ' · pausada'}">${comHora ? `<span class="mono">${o.hora}</span>` : ''}<span>${esc(o.r.nome)}</span></a>`;
    return `<div class="caixa rot-semana">
        <div class="rot-grade"><span></span>${DIAS.map((d, i) => `<div class="rot-dia ${i === hoje ? 'hoje' : ''}">${d} <b>${data(i)}</b></div>`).join('')}
          ${horas.map((h) => `<div class="rot-hora mono">${h}</div>${DIAS.map((_, d) => `<div class="rot-cel ${d === hoje ? 'hoje' : ''}">${tudo.filter((o) => o.dia === d && o.hora === h).map((o) => ficha(o)).join('')}</div>`).join('')}`).join('')}</div>
        <div class="rot-dias">${DIAS.map((d, i) => `<div class="rot-um ${i === hoje ? 'hoje' : ''}"><h4>${d} ${data(i)}${i === hoje ? ' · hoje' : ''}</h4>${tudo.filter((o) => o.dia === i).sort((a, b) => a.hora.localeCompare(b.hora)).map((o) => ficha(o, true)).join('')}</div>`).join('')}</div>
        <div class="rot-leg p suave"><span><i class="rot-ficha ativa"></i> ativa</span><span><i class="rot-ficha passiva"></i> passiva</span><span><i class="rot-ficha ativa passou"></i> já rodou</span><span><i class="rot-ficha ativa off"></i> pausada</span>
          <span class="direita">${tudo.filter((o) => o.r.ligada).length} disparos por semana</span></div></div>`;
  };

  const desenhar = () => {
    el.querySelectorAll('#rot-visao button').forEach((b) => b.classList.toggle('on', b.dataset.v === visao));
    el.querySelector('#rot-corpo').innerHTML = visao === 'lista' ? linhas() : semana();
    desenharAviso();
    const hoje = hojeIdx(), agora = agoraMin();
    const doDia = loja.rotinas.filter((r) => r.ligada && !r.erro).flatMap((r) => ocorrencias(r.ag).filter((o) => o.dia === hoje).map((o) => ({ ...o, r }))).sort((a, b) => a.hora.localeCompare(b.hora));
    const prox = doDia.find((o) => minutos(o.hora) > agora);
    const ultimaDe = (r) => (LIGADA ? (r.ultima ? { estado: loja.exec(r.ultima.id || '')?.estado || r.ultima.estado, inicio: r.ultima.quando } : null) : execs(r)[0]);
    el.querySelector('#rot-hoje').innerHTML = doDia.map((o) => {
      const foi = minutos(o.hora) <= agora, u = foi ? ultimaDe(o.r) : null;
      const rodouHoje = u && Date.now() - u.inicio < 20 * 3600e3;
      return `<li class="${foi ? 'foi' : ''} ${o === prox ? 'prox' : ''}"><span class="mono hora">${o.hora}</span>${foi ? (rodouHoje ? st(u.estado) : LIGADA ? svg('pontoc', 'st neutro') : st('feito')) : svg(o === prox ? 'relc' : 'pontoc', 'st neutro')}<span><a href="#/rotinas/${esc(o.r.id)}">${esc(o.r.nome)}</a></span>${o === prox ? '<small>a próxima</small>' : ''}</li>`;
    }).join('') || '<li class="suave p">Nada marcado para hoje.</li>';
    const ligadas = loja.rotinas.filter((r) => r.ligada && !r.erro); // rotina pausada não gasta: fica fora da conta
    const gasto = ligadas.reduce((n, r) => n + (r.custoMes || 0), 0);
    const maior = [...ligadas].sort((a, b) => b.custoMes - a.custoMes)[0], perto80 = ligadas.filter(perto);
    // a soma dos tetos não é um limite (no protótipo dava "160% de 272%"): mostra o uso do mês e quem pesa mais
    el.querySelector('#rot-custo').innerHTML = `<p${LIGADA ? ` title="${esc(tituloDoCusto(gasto))}"` : ''}><b class="mono" style="font-size:20px">${custo(app, gasto)}</b> <span class="suave">do limite semanal pelas ${ligadas.length} ${ligadas.length === 1 ? 'rotina ligada' : 'rotinas ligadas'} neste mês</span></p>
      ${LIGADA ? `<p class="p suave">Cada execução para no teto da rotina${ligadas.length ? ` (de ${custo(app, Math.min(...ligadas.map((r) => r.teto)))} a ${custo(app, Math.max(...ligadas.map((r) => r.teto)))} da semana)` : ''} e te avisa.</p>` : ''}
      ${maior && gasto > 0 ? `<p class="p suave"><a href="#/rotinas/${esc(maior.id)}">${esc(maior.nome)}</a> responde por ${Math.round(maior.custoMes / gasto * 100)}% do uso.</p>` : ''}
      ${perto80.map((r) => `<div class="aviso atencao rot-aviso">${svg('info', 'st atencao')}<span class="p"><a href="#/rotinas/${esc(r.id)}">${esc(r.nome)}</a> ${LIGADA ? `chegou a ${Math.round(fracaoDoTeto(r) * 100)}% do teto na última execução. Se bater, a execução para e te avisa.` : `está a ${Math.round(fracaoDoTeto(r) * 100)}% do teto. Se bater, ela pausa sozinha.`}</span></div>`).join('')}`;
  };
  desenhar();
  lerRotinas(); // o aviso da ponte e a lista fresca
  el.addEventListener('click', (e) => {
    const v = e.target.closest('#rot-visao button'); if (v) { visao = v.dataset.v; desenhar(); return; }
    const c = e.target.closest('[data-chave]'); if (c) { alternar(app, rotinaDe(c.dataset.chave)); return; }
    if (e.target.closest('#rot-nova')) novaRotina(app);
  });
  return loja.em('muda', desenhar);
}

// ------------------------------------------------------------------ uma rotina
function definicao(r) {
  if (LIGADA && r.definicao) return r.definicao.replace(/\n$/, '').split('\n'); // o arquivo de verdade
  const sk = r.skill || '/' + r.id;
  const bloco = (nome, itens) => itens.length ? [`  ${nome}:`, ...itens.map((x) => `    - ${x}`)] : [`  ${nome}: []`];
  return [
    `# rotinas/${r.id}.yml · quem lê é o agendador do LifeOS`,
    `nome: ${r.nome}`, `tipo: ${r.tipo}`, `ligada: ${r.ligada}`,
    'quando:', `  cron: "${cron(r.ag)}"  # ${frase(r.ag)}`, '  fuso: America/Sao_Paulo', '  se_perder_a_hora: rodar ao ligar',
    'roda:', `  skill: ${sk}`, `  modelo: ${r.modelo.toLowerCase()}`, `  comando: claude -p "${sk}" --model ${r.modelo.toLowerCase()} --output-format stream-json`,
    'limites:', `  teto_mes: ${Math.round((r.teto / (loja.uso.teto || 15)) * 100)}% do plano`, '  tempo_max: 5m', '  ao_bater_o_teto: pausar e avisar',
    'permissoes:', ...bloco('livre', r.livre), ...bloco('aprovacao', r.aprova), ...bloco('nunca', r.nunca),
    `avisar: ${r.avisa}`,
  ];
}
/** O passo do teto (US$ por execução) e o do protótipo (unidade interna por mês). */
const passoDoTeto = (t) => (LIGADA ? (t >= 2 ? 0.5 : t >= 0.5 ? 0.1 : 0.05) : t >= 5 ? 1 : t >= 1 ? 0.5 : 0.25);
/** Os itens de uma coluna: com a ponte, as regras de ferramenta (editáveis) e o texto livre (só leitura). */
function itensDaColuna(r, col) {
  const textoCol = col === 'aprovacao' ? r.aprova : r[col];
  if (!LIGADA) return textoCol.map((t) => ({ txt: t }));
  const regras = r.colunas?.[col] || [];
  const deRegra = new Set(regras.map(acaoDaFerramenta));
  return [...regras.map((f) => ({ f, txt: acaoDaFerramenta(f) })), ...textoCol.filter((t) => !deRegra.has(t)).map((t) => ({ txt: t }))];
}
function detalhe(el, app) {
  const { svg, st, ha, dur, usd, esc, params } = app;
  const r = rotinaDe(params.id);
  if (!r) { el.innerHTML = `<div class="caixa" data-tour="rotina.topo"><div class="vazio">${svg('search')}<h3>Essa rotina não existe</h3><p>Ela pode ter sido apagada, ou o endereço mudou.</p><a class="btn" href="#/rotinas">Ver todas as rotinas</a></div></div>`; return null; }
  const velhas = velhasDe(r);
  let historico = null, vivo = true; // com a ponte: as passagens da rotina (`GET /api/rotinas/:id`)
  const caminho = LIGADA ? r.arquivo || `.lifeos/rotinas/${r.id}.yaml` : `rotinas/${r.id}.yml`;
  el.innerHTML = `
    <div class="titulo-pag sk-topo" data-tour="rotina.topo"><span id="rot-st"></span>
      <div class="sk-tit"><h1>${esc(r.nome)}</h1><p class="suave">${esc(r.desc)}</p></div>
      <div class="acoes"><button class="btn" id="rot-pausar" data-tour="rotina.pausar"></button><button class="btn pri" id="rot-rodar" data-tour="rotina.rodar">${svg('play')}Rodar agora</button>
        <button class="btn-ic nu" id="rot-mais" data-tour="rotina.mais" title="Mais" aria-label="Mais ações da rotina">${svg('dots')}</button></div></div>
    ${r.erro ? `<div class="aviso perigo" style="margin-bottom:16px">${svg('xc', 'st perigo')}<span>O arquivo <code>${esc(caminho)}</code> tem um erro e a rotina não roda até ser corrigido: ${esc(r.erro)}</span></div>` : ''}
    <div class="caixa rot-resumo" id="rot-resumo" data-tour="rotina.resumo"></div>
    <div class="colunas">
      <div class="pilha g">
        <section class="caixa" data-tour="rotina.horario"><div class="caixa-cab">${svg('clock')}Horário</div><div class="caixa-corpo pilha" id="rot-horario"></div></section>
        <section class="caixa" data-tour="rotina.definicao"><div class="caixa-cab sk-cab">${svg('file')}<span class="mono sk-caminho">${esc(caminho)}</span><span class="suave p" style="font-weight:400" id="rot-nlin"></span>
          <button class="btn p direita" id="rot-copiar">${svg('copy')}Copiar</button></div><pre class="sk-cod" id="rot-yml"></pre></section>
        <section class="caixa" data-tour="rotina.historico"><div class="caixa-cab">${svg('play')}Histórico <span class="direita" id="rot-pts"></span></div><div id="rot-hist"></div></section>
      </div>
      <aside class="lateral">
        <section data-tour="rotina.teto"><h3>Teto de uso</h3><div id="rot-teto"></div></section>
        <section data-tour="rotina.permissoes" id="rot-perms"></section>
        <section data-tour="rotina.avisa"><h3>Avisa por</h3><p class="suave">${svg('bell')} ${esc(r.avisa)}</p></section>
      </aside>
    </div>`;

  const ultima = () => {
    if (LIGADA) { const u = r.ultima; if (!u?.id) return u ? { estado: u.estado, quando: u.quando } : null; const x = loja.exec(u.id); return { id: u.id, estado: x?.estado || u.estado, quando: x?.inicio || u.quando }; }
    const u = execs(r)[0]; return u ? { id: u.id, estado: u.estado, quando: u.inicio } : { id: velhas[0].id, estado: velhas[0].estado, quando: velhas[0].quando, velha: true };
  };
  const desenharTopo = () => {
    el.querySelector('#rot-st').innerHTML = `<span class="estado ${r.ligada ? 'sucesso' : ''}">${svg(r.ligada ? 'clock' : 'pausa')}${r.ligada ? 'Ligada' : 'Pausada'}</span>`;
    el.querySelector('#rot-pausar').innerHTML = r.ligada ? `${svg('pausa')}Pausar` : `${svg('play')}Retomar`;
    const u = ultima();
    el.querySelector('#rot-resumo').innerHTML = [
      ['Quando', `<span>${esc(fraseDe(r))}</span>`],
      ['Próxima', r.ligada ? `<b id="rot-proxima">${esc(proximaDe(r))}</b>` : `<span class="suave" id="rot-proxima">pausada</span>`],
      ['Última', u ? `${st(u.estado)} ${u.id && !u.velha ? `<a href="#/atividade/${esc(u.id)}">#${esc(u.id)}</a>` : `#${esc(u.id ?? '—')}`} · ${ha(u.quando)}` : '<span class="suave">ainda não rodou</span>'],
      ['Roda', r.skill ? `<a class="mono" href="#/skills/${esc(r.skill.split(/\s+/)[0].slice(1))}">${esc(r.skill)}</a>` : `<span class="mono">/${esc(r.id)}</span>`],
      ['Modelo', `<span class="linha-flex" data-tour="rotina.modelo"><i class="bolinha ${esc(r.modelo.toLowerCase())}"></i><select class="entrada rot-modelo" id="rot-modelo" aria-label="Modelo desta rotina" title="O modelo é da rotina: a skill não tem modelo próprio">${MODELOS.map((m) => `<option ${m === r.modelo ? 'selected' : ''}>${m}</option>`).join('')}</select></span>`],
      ['Tipo', `<span class="rotulo ${r.tipo === 'ativa' ? 'marca' : 'link'}">${r.tipo}</span>`],
    ].map(([k, v]) => `<div><span class="p suave">${k}</span><div>${v}</div></div>`).join('');
  };
  const desenharHorario = () => {
    const a = r.ag;
    const dias = a.freq === 'semana' ? (a.dias?.length ? a.dias : [a.dia ?? 0]) : [];
    el.querySelector('#rot-horario').innerHTML = `
      <div class="seg rot-freq" id="rot-freq">${FREQS.filter(([v]) => LIGADA || !['mes', 'manual'].includes(v)).map(([v, n]) => `<button class="${a.freq === v ? 'on' : ''}" data-f="${v}">${n}</button>`).join('')}</div>
      ${a.freq === 'manual' ? '' : `<div class="linha-flex quebra rot-campos">
        ${a.freq === 'semana' ? `<label class="linha-flex">dia <select class="entrada" id="rot-dia">${DIAS.map((d, i) => `<option value="${i}" ${i === dias[0] ? 'selected' : ''}>${d}</option>`).join('')}</select></label>` : ''}
        ${a.freq === 'mes' ? `<label class="linha-flex">dia <select class="entrada" id="rot-dia-mes">${Array.from({ length: 28 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${n === (a.dias?.[0] ?? a.dia) ? 'selected' : ''}>${n}</option>`).join('')}</select> do mês</label>` : ''}
        ${a.freq === 'horas' ? `<label class="linha-flex">a cada <select class="entrada" id="rot-cada">${[1, 2, 3, 4, 6, 8, 12].map((n) => `<option value="${n}" ${n === a.cada ? 'selected' : ''}>${n} h</option>`).join('')}</select></label>`
          : `<label class="linha-flex">às <select class="entrada mono" id="rot-hora">${[...new Set([...MEIAS, a.hora || '09:00'])].sort().map((h) => `<option ${h === a.hora ? 'selected' : ''}>${h}</option>`).join('')}</select></label>`}
      </div>`}
      <div class="rot-saida">${cronDe(r) ? `<code>${esc(cronDe(r))}</code>` : ''}<span>Roda <b>${esc(fraseDe(r))}</b>. ${a.freq === 'manual' ? 'Não tem horário: roda por "Rodar agora" ou quando você pede.' : r.ligada ? `Próxima: <b>${esc(proximaDe(r))}</b>.` : 'Está pausada.'}</span></div>
      <p class="p suave">Você escolhe em português; o LifeOS escreve o cron. Dá também para pedir ao Claude: "passa o resumo para as 6 e meia".</p>`;
  };
  const desenharYml = () => {
    const l = definicao(r);
    el.querySelector('#rot-nlin').textContent = `${l.length} linhas`;
    el.querySelector('#rot-yml').innerHTML = l.map((x, n) => {
      let h = esc(x);
      if (h.trimStart().startsWith('#')) h = `<i>${h}</i>`;
      else h = h.replace(/^(\s*)([\w_]+):/, '$1<b>$2</b>:').replace(/(\s#.*)$/, '<i>$1</i>');
      return `<span data-n="${n + 1}">${h}</span>`;
    }).join('');
  };
  const desenharHist = () => {
    el.querySelector('#rot-pts').innerHTML = pontos(r);
    const alvo = el.querySelector('#rot-hist');
    if (LIGADA) {
      if (!historico) { alvo.innerHTML = `<p class="p suave" style="padding:12px 16px">${svg('giro', 'st gira')} Lendo o histórico…</p>`; return; }
      const ids = new Set(historico.map((h) => h.id).filter(Boolean));
      const novas = execs(r).filter((x) => !ids.has(x.id)).map((x) => ({ id: x.id, titulo: x.titulo, estado: x.estado, quando: x.inicio, dur: null, custo: x.custo, motivo: 'agora', erro: null }));
      const todas = [...novas, ...historico];
      alvo.innerHTML = todas.map((h) => {
        const x = h.id ? loja.exec(h.id) : null, estado = x?.estado || h.estado;
        const e = x?.etapas?.find((y) => y.estado === 'aguardando' || y.estado === 'rodando' || y.estado === 'erro');
        const motivo = h.motivo === 'agora' ? 'fora do horário' : h.motivo === 'perdida' ? 'hora perdida, rodou ao ligar' : '';
        return `<div class="item compacto">${st(estado)}<div class="corpo">${h.id ? `<a class="tit" href="#/atividade/${esc(h.id)}">${esc(x?.titulo || h.titulo || r.nome)} <span class="suave" style="font-weight:400">#${esc(h.id)}</span></a>` : `<span class="tit">${esc(r.nome)}</span>`}
          <div class="meta"><span>${quando(x?.inicio || h.quando)}</span>${motivo ? `<span>${motivo}</span>` : ''}${estado === 'aguardando' ? `<span class="rotulo feito">aguarda você: ${esc(e?.aprova || '')}</span>` : estado === 'erro' ? `<span class="rotulo perigo">${h.id ? `falhou${e ? ` em ${esc(e.nome)}` : ''}` : `não rodou: ${esc(h.erro || '')}`}</span>` : ''}</div></div>
          <div class="fim"><span class="mono" title="${esc(tituloDoUso(x ?? h))}">${usoTxt(app, x ?? h)}</span><span class="some-p">${x ? (estado === 'fila' ? '—' : dur(x)) : h.dur != null ? `${h.dur} s` : '—'}</span></div></div>`;
      }).join('') || `<div class="vazio">${svg('play')}<h3>Ainda não rodou</h3><p>${r.ligada ? `A primeira vez é ${esc(proximaDe(r))}.` : 'Ligue a rotina ou use "Rodar agora".'}</p></div>`;
      return;
    }
    const vivas = execs(r);
    alvo.innerHTML = vivas.map((x) => {
      const e = x.etapas.find((y) => y.estado === 'aguardando' || y.estado === 'rodando' || y.estado === 'erro');
      return `<div class="item compacto">${st(x.estado)}<div class="corpo"><a class="tit" href="#/atividade/${x.id}">${esc(x.titulo)} <span class="suave" style="font-weight:400">#${x.id}</span></a>
        <div class="meta"><span>${quando(x.inicio)}</span>${x.estado === 'aguardando' ? `<span class="rotulo feito">aguarda você: ${esc(e?.aprova || '')}</span>` : x.estado === 'erro' ? `<span class="rotulo perigo">falhou em ${esc(e?.nome || '')}</span>` : ''}${x.nota ? `<span class="rotulo marca">${esc(x.nota)}</span>` : ''}</div></div>
        <div class="fim"><span class="mono">${usd(x.custo)}</span><span class="some-p">${x.estado === 'fila' ? '—' : dur(x)}</span></div></div>`;
    }).join('') + velhas.map((v) => `<div class="item compacto sk-velha">${st(v.estado)}<div class="corpo"><span class="tit">${esc(r.nome)} <span class="suave" style="font-weight:400">#${v.id}</span></span>
        <div class="meta"><span>${quando(v.quando)}</span>${v.estado === 'cancelado' ? `<span class="rotulo">cancelada: computador desligado</span>` : ''}<span class="rotulo" title="Os registros de execuções antigas são compactados">arquivada</span></div></div>
        <div class="fim"><span class="mono">${usd(v.custo)}</span><span class="some-p">${v.dur} s</span></div></div>`).join('');
  };
  const desenharTeto = () => {
    const pc = fracaoDoTeto(r) * 100;
    const mes = new Date().toLocaleDateString('pt-BR', { month: 'long' }); // o mês de hoje (no protótipo era "novembro" fixo)
    el.querySelector('#rot-teto').innerHTML = LIGADA
      ? `<p title="${esc(tituloDoCusto(r.teto))}"><b class="mono" style="font-size:20px">${custo(app, r.teto)}</b> <span class="suave">da semana por execução · ${usdTxt(r.teto)} de custo estimado (o limite que o Claude Code aceita)</span></p>
      <div class="barra" style="margin:8px 0" title="A última execução contra o teto"><i class="${pc >= 80 ? 'cheio' : ''}" style="width:${Math.min(100, pc).toFixed(0)}%"></i></div>
      <p class="p suave" title="${esc(tituloDoCusto(r.custoMes))}">${r.ultima ? `A última usou ${usoTxt(app, r.ultima)} da semana (${Math.round(pc)}% do teto). ` : ''}${custo(app, r.custoMes)} do limite semanal em ${esc(mes)}.</p>
      <div class="linha-flex"><span class="p suave" style="flex:1">Se uma execução bater no teto, ela para e te avisa.</span>
        <button class="btn p" data-teto="-1" title="Baixar o teto">${svg('minus')}</button><button class="btn p" data-teto="1" title="Subir o teto">${svg('plus')}</button></div>`
      : `<p><b class="mono" style="font-size:20px">${usd(r.custoMes)}</b> <span class="suave">de ${usd(r.teto)} em ${esc(mes)}</span></p>
      <div class="barra" style="margin:8px 0"><i class="${pc >= 80 ? 'cheio' : ''}" style="width:${Math.min(100, pc).toFixed(0)}%"></i></div>
      <div class="linha-flex"><span class="p suave" style="flex:1">${pc >= 80 ? `A ${Math.round(pc)}% do teto. Se bater, ela pausa e te avisa.` : 'Se bater no teto, ela pausa e te avisa.'}</span>
        <button class="btn p" data-teto="-1" title="Baixar o teto">${svg('minus')}</button><button class="btn p" data-teto="1" title="Subir o teto">${svg('plus')}</button></div>`;
  };
  const desenharPerms = () => {
    const alvo = el.querySelector('#rot-perms');
    alvo.innerHTML = COLUNAS.map(([col, titulo, ic, cls], k) => {
      const itens = itensDaColuna(r, col);
      if (col === 'nunca' && !itens.length && !LIGADA) return '';
      return `<h3${k ? ' style="margin-top:16px"' : ''}>${titulo}</h3><ul class="mini-lista rot-perm">${itens.map((x) => `<li>${svg(ic, `st ${cls}`)}<span>${esc(x.txt)}${x.f && x.f !== x.txt ? ` <code class="p">${esc(x.f)}</code>` : ''}</span>${LIGADA && x.f ? `<select class="entrada rot-col" data-regra="${esc(x.f)}" data-de="${col}" aria-label="Mover ${esc(x.txt)}" title="Mover para outra coluna">${COLUNAS.map(([c, , , , curto]) => `<option value="${c}" ${c === col ? 'selected' : ''}>${curto}</option>`).join('')}<option value="">Tirar</option></select>` : ''}</li>`).join('')
        || `<li class="p suave">${col === 'aprovacao' ? 'Nada: esta rotina não age fora do LifeOS.' : col === 'livre' ? 'Nada.' : 'Nada bloqueado além do de sempre.'}</li>`}</ul>`;
    }).join('') + (LIGADA ? `<form class="rot-nova-regra linha-flex quebra" id="rot-nova-regra"><input class="entrada mono" id="rot-regra" placeholder="mcp__claude_ai_Gmail__send_message" aria-label="Ferramenta" autocomplete="off">
      <select class="entrada" id="rot-regra-col" aria-label="Coluna">${COLUNAS.map(([c, t]) => `<option value="${c}" ${c === 'aprovacao' ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn p" type="submit">${svg('plus')}Pôr</button></form>
      <p class="p suave">O que fica fora das três colunas pede o seu ok numa rotina. Ensinar regras, registrar apps e gravar skills nunca ficam livres.</p>` : '');
  };
  // ---- as escritas (tipo A, otimistas): o agendador relê o arquivo e a próxima muda
  const salvarColunas = (colunas, msg) => {
    const textos = (col) => itensDaColuna(r, col).filter((x) => !x.f).map((x) => x.txt); // o texto livre de cada coluna continua lá
    const corpo = Object.fromEntries(COLUNAS.map(([c]) => [c, [...colunas[c], ...textos(c)]]));
    salvarRotina(r, corpo, (x) => { x.colunas = colunas; }).then((x) => { if (x) app.toast(msg); });
  };
  const mudouHorario = (ag) => {
    salvarRotina(r, { ag }, (x) => { x.ag = ag; x.cron = cron(ag); x.quando = frase(ag); x.proxima = proxima(ag); })
      .then((x) => { if (x) app.toast(`Horário salvo: <b>${esc(fraseDe(r))}</b>${cronDe(r) ? ` · <code>${esc(cronDe(r))}</code>` : ''}`); });
    if (!LIGADA) { r.quando = frase(ag); r.proxima = proxima(ag); }
    tudo();
  };
  const tudo = () => { desenharTopo(); desenharHorario(); desenharYml(); desenharHist(); desenharTeto(); desenharPerms(); };
  tudo();
  if (LIGADA) historicoDaRotina(r.id).then((h) => { if (!vivo) return; historico = h; desenharHist(); }, () => { historico = []; if (vivo) desenharHist(); });

  el.addEventListener('click', (e) => {
    if (e.target.closest('#rot-rodar')) { rodarAgora(app, r); return; }
    if (e.target.closest('#rot-pausar')) { alternar(app, r); return; }
    const mais = e.target.closest('#rot-mais');
    if (mais) {
      app.menu(mais, `<button data-rm="excluir" class="perigo">${svg('trash')}Excluir a rotina</button>`)
        ?.addEventListener('click', (ev) => { if (ev.target.closest('[data-rm="excluir"]')) confirmarExcluir(app, r); });
      return;
    }
    const f = e.target.closest('#rot-freq button');
    if (f) {
      const a = { ...r.ag, freq: f.dataset.f };
      a.hora ??= '09:00'; a.cada ??= 6; if (a.freq === 'horas' && 24 % a.cada) a.cada = 6;
      if (a.freq === 'semana') { a.dia = r.ag.freq === 'semana' ? (r.ag.dias?.[0] ?? r.ag.dia ?? hojeIdx()) : hojeIdx(); a.dias = [a.dia]; }
      if (a.freq === 'mes') { a.dia = r.ag.freq === 'mes' ? (r.ag.dias?.[0] ?? r.ag.dia ?? 1) : new Date().getDate() > 28 ? 1 : new Date().getDate(); a.dias = [a.dia]; }
      if (!['semana', 'mes'].includes(a.freq)) { delete a.dia; delete a.dias; }
      mudouHorario(a); return;
    }
    const t = e.target.closest('[data-teto]');
    if (t) {
      const passo = passoDoTeto(r.teto), novo = Math.max(passo, +(r.teto + passo * +t.dataset.teto).toFixed(2));
      if (LIGADA) salvarRotina(r, { teto: novo }, (x) => { x.teto = novo; }).then((x) => { if (x) app.toast(`Teto de <b>${esc(r.nome)}</b>: ${custo(app, r.teto)} da semana por execução (${usdTxt(r.teto)})`); });
      else { r.teto = novo; loja.avisar(); }
      desenharTeto(); desenharYml(); return;
    }
    if (e.target.closest('#rot-copiar')) { navigator.clipboard?.writeText(definicao(r).join('\n')).catch(() => {}); app.toast('Definição copiada'); }
  });
  el.addEventListener('submit', (e) => {
    if (e.target.id !== 'rot-nova-regra') return;
    e.preventDefault();
    const f = el.querySelector('#rot-regra').value.trim(), col = el.querySelector('#rot-regra-col').value;
    if (!f) return;
    if (!pareceFerramenta(f)) { app.toast('Escreva o nome de uma ferramenta (ex.: <code>Read</code>, <code>WebSearch</code>, <code>mcp__claude_ai_Gmail__send_message</code>).', 6000, { erro: true }); return; }
    const c = { livre: [], aprovacao: [], nunca: [], ...structuredClone(r.colunas) };
    for (const k of Object.keys(c)) c[k] = c[k].filter((x) => x !== f);
    c[col].push(f);
    salvarColunas(c, `${esc(acaoDaFerramenta(f))}: <b>${COLUNAS.find(([k]) => k === col)[1].toLowerCase()}</b>`);
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'rot-modelo') {
      const m = e.target.value;
      salvarRotina(r, { modelo: m.toLowerCase() }, (x) => { x.modelo = m; }).then((x) => { if (x) app.toast(`<b>${esc(r.nome)}</b> passa a rodar com o <b>${esc(r.modelo)}</b>. A skill continua a mesma.`); });
      desenharTopo(); desenharYml(); return;
    }
    const sel = e.target.closest('[data-regra]');
    if (sel) {
      const f = sel.dataset.regra, de = sel.dataset.de, para = sel.value;
      const c = { livre: [], aprovacao: [], nunca: [], ...structuredClone(r.colunas) };
      c[de] = c[de].filter((x) => x !== f);
      if (para) c[para].push(f);
      salvarColunas(c, para ? `${esc(acaoDaFerramenta(f))}: <b>${COLUNAS.find(([k]) => k === para)[1].toLowerCase()}</b>` : `${esc(acaoDaFerramenta(f))} saiu das colunas: pede o seu ok`);
      return;
    }
    const a = { ...r.ag };
    if (e.target.id === 'rot-hora' && e.target.value) { a.hora = e.target.value; mudouHorario(a); }
    else if (e.target.id === 'rot-dia') { a.dia = +e.target.value; a.dias = [a.dia]; mudouHorario(a); }
    else if (e.target.id === 'rot-dia-mes') { a.dia = +e.target.value; a.dias = [a.dia]; mudouHorario(a); }
    else if (e.target.id === 'rot-cada') { a.cada = +e.target.value; if (24 % a.cada) a.cada = 6; delete a.inicio; mudouHorario(a); }
  });
  const parar = loja.em('muda', (ev) => {
    const m = ev.detail;
    if (LIGADA && m?.recurso === 'rotinas' && (m.id === r.id || m.op === 'recarregar')) historicoDaRotina(r.id).then((h) => { if (vivo) { historico = h; desenharHist(); } }).catch(() => {});
    if (!rotinaDe(r.id) && LIGADA && m?.recurso === 'rotinas') return; // apagada fora do app
    desenharTopo(); desenharHist(); desenharYml(); desenharTeto();
    if (!el.querySelector('#rot-perms :focus')) desenharPerms();
    if (!el.querySelector('#rot-horario :focus')) desenharHorario();
  });
  return () => { vivo = false; parar(); };
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'rotinas', area: 'rotinas', titulo: null, render: lista,
    tour: {
      nome: 'Rotinas',
      resumo: 'Tudo que o Claude faz sozinho, sem você pedir, e quando. Uma rotina é uma skill com hora marcada e um modelo próprio. Abra para ligar ou pausar algo, ver o que roda hoje ou conferir quanto do plano as rotinas estão usando.',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Alterna entre Visão geral, Skills, Rotinas, Atividade e Insights. Atalho desta tela: `g` e depois `r`.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="rotinas.visao"]', titulo: 'Lista ou Semana', tipo: ['A'], voce: 'Troca entre a lista e a grade da semana, com cada disparo no dia e na hora em que acontece (no celular, a semana vira uma lista por dia). Bom para ver se há horários cheios demais. A escolha fica lembrada enquanto o app está aberto.', claude: 'Nada: é só outra forma de ver.', experimente: 'Clique em Semana.' },
        { sel: '[data-tour="rotinas.aviso"]', titulo: 'O LifeOS precisa estar ligado', tipo: ['C'], voce: 'Lembra o limite honesto das rotinas: quem dispara é o agendador do LifeOS, no seu computador. Com o computador desligado ou a ponte parada, nada roda; ao ligar, a rotina que perdeu a hora roda uma vez (se foi há menos de 12 h) ou pula, conforme a definição.', claude: 'Só trabalha sozinho enquanto o LifeOS está ligado.', como: 'o agendador da ponte (croner) lê `.lifeos/rotinas/*.yaml`; as tarefas agendadas na nuvem do Claude Code não leem a sua pasta e não são usadas' },
        { sel: '[data-tour="rotinas.nova"]', titulo: 'Nova rotina', tipo: ['B'], voce: 'Abre a janela "Nova rotina": escreva o que deve acontecer e quando ("toda sexta às 17 h, me mandar o que ficou aberto"), ou clique numa das ideias, e confirme em "Criar com o Claude". Esc, o × ou um clique fora fecham sem criar.', claude: 'Escolhe o horário (cron), escreve a definição e registra no agendador. A rotina nasce pausada, com um teto de uso: você liga quando quiser.', como: 'vira uma execução de `/criar-rotina`, que cria o arquivo pela ferramenta `mcp__lifeos__rotina_criar` (a ponte força a rotina a nascer pausada); o app te leva para a entrega dela' },
        { sel: '[data-tour="rotinas.lista"]', titulo: 'As rotinas', tipo: ['A', 'C'], voce: 'Em Lista: o cabeçalho conta as ligadas e as pausadas, e cada linha é uma rotina. Em Semana: cada ficha é um disparo (clique para abrir a rotina); a legenda distingue ativa, passiva, já rodou e pausada, e o rodapé soma os disparos por semana das ligadas.', claude: 'Roda cada rotina ligada no horário. As ativas fazem algo (e param para pedir o seu ok quando vão agir fora do LifeOS); as passivas só vigiam e avisam.', como: 'cada rotina é um arquivo `.lifeos/rotinas/<id>.yaml`; o agendador da ponte abre a execução na hora marcada' },
        { sel: '[data-tour="rotinas.linha"]', titulo: 'O que cada linha mostra', tipo: ['A'], voce: 'O nome abre a página da rotina. Ao lado: o tipo (ativa ou passiva), "pausada", "arquivo com erro" (a definição não vale e a rotina não roda), "teto a N%" (a última execução passou de 80% do teto) e "pede aprovação" (passe o mouse para ver antes de quê). Embaixo: a descrição, o horário em português e em cron, a próxima vez e o modelo. À direita: as bolinhas das últimas 7 execuções (a mais recente à direita), o custo estimado no mês e o teto por execução.', claude: 'Atualiza as bolinhas e o uso a cada execução.', experimente: 'Clique no nome de uma rotina.' },
        { sel: '[data-tour="rotinas.chave"]', titulo: 'Ligar e pausar', tipo: ['A'], voce: 'Clique na chave para pausar a rotina (ela deixa de disparar; nada é apagado) ou para retomar. Um aviso confirma e, ao retomar, diz a próxima vez.', claude: 'Só roda as rotinas ligadas.', como: '`POST /api/rotinas/:id/ligar` ou `/pausar`: muda `ligada` no arquivo da rotina e o agendador relê', experimente: 'Desligue e religue uma rotina na chave.' },
        { sel: '[data-tour="rotinas.hoje"]', titulo: 'Hoje', tipo: ['C'], voce: 'Vê, na ordem, o que já rodou hoje (com o ícone do resultado) e o que ainda vai rodar; a próxima vem marcada. Só entram as rotinas ligadas. O nome abre a rotina.', claude: 'Segue essa fila ao longo do dia.' },
        { sel: '[data-tour="rotinas.custo"]', titulo: 'Uso do plano no mês', tipo: ['A'], voce: 'Confere quanto as rotinas ligadas usaram do limite semanal do plano no mês (≈; rotina pausada fica fora da conta), a faixa dos tetos por execução, qual delas pesa mais e os avisos das que chegaram a 80% do teto na última execução. A soma dos tetos não é um limite, por isso não aparece.', claude: 'Para a execução que bater no teto da rotina e te avisa.', como: 'cada rotina tem o seu `teto_usd` (por execução) no arquivo; a % vem do custo de cada execução convertido pela média do histórico (o US$ fica no título)' },
        { sel: '[data-tour="rotinas.como"]', titulo: 'Como funcionam', tipo: ['C'], voce: 'Lembra o mecanismo: o agendador do LifeOS chama o Claude na hora marcada, e cada disparo vira uma execução em Atividade (o link leva para lá). Se o LifeOS estava desligado, a rotina roda ao ligar (ou pula, conforme a definição).', claude: 'É chamado pelo agendador, sem você pedir.', como: 'a ponte abre a execução com `origem: rotina`, o modelo e o teto da rotina' },
      ],
    } },
  { classe: 'tela-cheia', rota: 'rotinas/:id', area: 'rotinas', titulo: (p) => [rotinaDe(p.id)?.nome || p.id], render: detalhe,
    tour: {
      nome: 'Uma rotina',
      resumo: 'A página de uma rotina: quando ela roda, com qual modelo, o arquivo que a define, o histórico e os limites (o teto de uso e o que ela pode fazer sem perguntar). Só o que uma rotina para para você revisar vai para Aprovações.',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Volta para a lista em "Rotinas" ou vai para outra parte.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="rotina.topo"]', titulo: 'A rotina', tipo: ['A'], voce: 'Confere se ela está Ligada ou Pausada, o nome e o que ela faz.', claude: 'Nada: são os dados da rotina.' },
        { sel: '[data-tour="rotina.pausar"]', titulo: 'Pausar e retomar', tipo: ['A'], voce: 'Pausa a rotina (ela para de disparar até você religar) ou a retoma. É a mesma chave da lista.', claude: 'Deixa de rodar a rotina enquanto ela estiver pausada.' },
        { sel: '[data-tour="rotina.rodar"]', titulo: 'Rodar agora', tipo: ['B'], voce: 'Roda a rotina uma vez agora, fora do horário, sem mexer na agenda dela. O app te leva para a entrega dessa execução.', claude: 'Faz o mesmo trabalho do horário marcado, com o modelo da rotina. Continua sendo uma execução de rotina: se chegar a um passo que pede o seu ok, para e espera em Aprovações.', como: '`POST /api/rotinas/:id/rodar`: uma execução com `origem: rotina`', experimente: 'Clique em Rodar agora e depois abra a execução em Atividade.' },
        { sel: '[data-tour="rotina.mais"]', titulo: 'Mais: excluir', tipo: ['A'], voce: 'Abre o menu com "Excluir a rotina". Uma janela confirma; ao excluir, a rotina sai da lista e o aviso traz "Desfazer". Dá também para restaurar depois em Memória › Lixeira.', claude: 'Nada: a rotina para de rodar porque o arquivo dela saiu do agendador. A skill que ela chamava continua.', como: '`DELETE /api/rotinas/:id`: o `.lifeos/rotinas/<id>.yaml` vai para a `.lixeira/` do cofre (nada se apaga de verdade) e o agendador relê a pasta' },
        { sel: '[data-tour="rotina.resumo"]', titulo: 'Resumo', tipo: ['A'], voce: 'Confere quando ela roda, a próxima vez, como foi a última (o número abre a execução), qual skill ela chama (abre a skill), o modelo e o tipo (ativa ou passiva).', claude: 'Nada: são os dados da rotina.' },
        { sel: '[data-tour="rotina.modelo"]', titulo: 'O modelo é da rotina', tipo: ['A'], voce: 'Escolhe aqui com qual modelo esta rotina roda: Haiku, Sonnet, Opus ou Fable. Vale a partir da próxima vez.', claude: 'Roda a skill desta rotina com o modelo escolhido aqui. A skill continua a mesma: ela não tem modelo próprio.', como: 'vai para a chave `modelo` do arquivo da rotina (`PUT /api/rotinas/:id`)', experimente: 'Troque o modelo e veja a linha `modelo` da definição mudar na hora.' },
        { sel: '[data-tour="rotina.horario"]', titulo: 'Horário', tipo: ['A'], voce: 'Escolhe a frequência (todo dia, dias úteis, uma vez por semana, uma vez por mês, a cada N horas ou só quando você pedir) e depois o dia, a hora (de meia em meia hora) ou o intervalo. O cron é escrito para você, com a frase em português e a próxima vez. Também dá para pedir ao Claude, no chat.', claude: 'Passa a rodar no novo horário a partir da próxima vez.', como: 'a mudança vai para `quando` no arquivo da rotina (`PUT /api/rotinas/:id`); a ponte deriva o `cron` e o agendador relê', experimente: 'Mude a hora e veja o cron e o arquivo abaixo mudarem.' },
        { sel: '[data-tour="rotina.definicao"]', titulo: 'A definição', tipo: ['A'], voce: 'Lê o arquivo que define a rotina: quando, o que roda (skill e modelo), o teto e as permissões. "Copiar" leva o texto para a área de transferência. Ele acompanha o que você muda no horário, no teto, no modelo e nas colunas.', claude: 'O agendador lê este arquivo a cada mudança.', como: 'é o `.lifeos/rotinas/<id>.yaml` do cofre, versionado no git' },
        { sel: '[data-tour="rotina.historico"]', titulo: 'Histórico', tipo: ['C'], voce: 'Vê cada vez que ela rodou: a data, se foi no horário, fora dele ou ao ligar, o resultado, quanto usou do plano (≈ % da semana) e a duração. Cada uma abre em Atividade, com o pipeline e os registros. As bolinhas do cabeçalho são as últimas 7.', claude: 'Cada linha é uma vez que ele trabalhou sozinho por causa desta rotina.' },
        { sel: '[data-tour="rotina.teto"]', titulo: 'Teto de uso', tipo: ['A'], voce: 'Vê o teto por execução (em ≈% da semana do plano, com o US$ que o Claude Code aceita ao lado), quanto a última execução usou dele e o total do mês, e ajusta o teto com − e +. A barra fica âmbar a partir de 80%.', claude: 'Se uma execução chegar ao teto, ele para e te avisa em vez de continuar consumindo o plano.', como: 'o teto fica em `teto_usd`, no arquivo da rotina, e vira o `--max-budget-usd` da execução' },
        { sel: '[data-tour="rotina.permissoes"]', titulo: 'O que ela pode fazer', tipo: ['A', 'C'], voce: 'Confere e muda as três listas: o que a rotina faz sem perguntar, o que só faz com o seu ok e o que nunca faz. O seletor ao lado de cada ferramenta a move de coluna (ou a tira); o campo embaixo põe uma ferramenta nova.', claude: 'Segue as três. No que pede ok, ele para, nada sai do LifeOS, e a execução aparece em Aprovações para você decidir.', como: 'são as chaves `livre`, `aprovacao` e `nunca` do arquivo da rotina; a ponte recusa o que nunca pode ficar livre' },
        { sel: '[data-tour="rotina.avisa"]', titulo: 'Avisa por', tipo: ['C'], voce: 'Vê por onde ela te avisa quando termina ou acha algo.', claude: 'Publica o resultado em Entregas e avisa pelo canal indicado aqui.', como: 'é a chave `avisar` da definição' },
      ],
    } },
];
