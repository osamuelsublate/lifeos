// Rotinas: o que o Claude faz sozinho e quando. Inspirado nos workflows agendados do GitHub Actions:
// lista com liga/desliga e as últimas execuções, a semana em grade e a página de cada rotina (horário, definição, histórico, teto).
import { loja } from '../loja.js';
import { DIAS, rotinaDe, execsDe, cron, frase, proxima, ocorrencias, hojeIdx, antigas, passadas } from '../dados/skills.js';

const COR = { feito: 'sucesso', erro: 'perigo', aguardando: 'feito', rodando: 'atencao', fila: 'neutro', cancelado: 'neutro' };
const NOME_ESTADO = { feito: 'concluída', erro: 'falhou', aguardando: 'aguardando você', rodando: 'rodando', fila: 'na fila', cancelado: 'cancelada' };
const MEIAS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const FREQS = [['dia', 'Todo dia'], ['uteis', 'Dias úteis'], ['semana', 'Uma vez por semana'], ['horas', 'A cada N horas']];
const execs = (r) => execsDe(r.nome, r.fluxo, r.skill).filter((x) => x.gatilho === 'rotina');
const cadaHoras = (r) => r.ag.freq === 'horas' ? r.ag.cada : r.ag.freq === 'semana' ? 168 : 24;
// histórico antigo: custo e duração fictícios, mas nas horas em que a rotina de fato cai
const velhasDe = (r) => {
  const quando = passadas(r.ag, 7).slice(execs(r).length ? 1 : 0, 7).slice(0, 6);
  return antigas(loja.rotinas.indexOf(r) + 2, quando.length, { custo: r.custoMes / Math.max(1, Math.round(26 * 24 / cadaHoras(r))) || 0.01, estados: [...r.hist].reverse().slice(1) })
    .map((v, i) => ({ ...v, quando: quando[i] + (17 + i * 13) % 50 * 1000 }));
};
const hist7 = (r) => { const u = execs(r)[0]; return u ? [...r.hist.slice(0, 6), u.estado] : r.hist; };
const pontos = (r) => `<span class="rot-pts" title="As últimas 7 execuções (a mais recente à direita)">${hist7(r).map((e) => `<i class="${COR[e] || 'neutro'}" title="${NOME_ESTADO[e] || e}"></i>`).join('')}</span>`;
const perto = (r) => r.custoMes / r.teto >= 0.8;
const quando = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '') + ' · ' + new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const minutos = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const agoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const chave = (r, g = '', extra = '') => `<button class="rot-chave ${g} ${r.ligada ? 'on' : ''}" role="switch" aria-checked="${r.ligada}" data-chave="${r.id}"${extra} title="${r.ligada ? 'Ligada: clique para pausar' : 'Pausada: clique para retomar'}"></button>`;

function alternar(app, r) {
  r.ligada = !r.ligada;
  loja.avisar();
  app.toast(r.ligada ? `<b>${app.esc(r.nome)}</b> retomada · próxima: ${proxima(r.ag)}` : `<b>${app.esc(r.nome)}</b> pausada. Ela não roda até você religar.`);
}
function rodarAgora(app, r) {
  const x = loja.criar(loja.FLUXOS[r.fluxo] ? r.fluxo : r.nome, { gatilho: 'rotina', modelo: r.modelo }); // o modelo é o da rotina
  x.titulo = r.nome;
  app.toast(`<b>${app.esc(r.nome)}</b> rodando fora do horário. Aviso quando estiver pronto.`);
  app.ir('entregas/' + x.id);
}
function novaRotina(app) {
  const { svg, esc } = app;
  const ideias = ['Toda sexta às 17 h, me mandar o que ficou aberto na semana', 'Todo dia 1º, conferir as assinaturas que renovam no mês', 'A cada 2 horas, ver se saiu vaga na natação'];
  const j = app.janela(`
    <div class="janela-cab">${svg('clock')}Nova rotina<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha">
      <label class="pilha" style="gap:6px"><b>O que deve acontecer, e quando?</b><textarea class="entrada" id="rot-frase" rows="3" placeholder="${esc(ideias[0])}"></textarea></label>
      <div class="sk-ideias">${ideias.map((t) => `<button class="rotulo" data-ideia="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <p class="p suave">O Claude escolhe o horário (cron), escreve a definição e registra no agendador. A rotina nasce <b>pausada</b>, com um teto de uso do plano: você liga quando quiser.</p>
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
    <div class="colunas">
      <div id="rot-corpo" data-tour="rotinas.lista"></div>
      <aside class="lateral">
        <section data-tour="rotinas.hoje"><h3>Hoje</h3><ul class="mini-lista rot-hoje" id="rot-hoje"></ul></section>
        <section data-tour="rotinas.custo"><h3>Uso do plano pelas rotinas no mês</h3><div id="rot-custo"></div></section>
        <section data-tour="rotinas.como"><h3>Como funcionam</h3><p class="p suave">O agendador do seu computador (cron) chama <code>claude -p</code> na hora marcada. Cada disparo vira uma execução em <a href="#/atividade">Atividade</a>. Com o computador desligado, a rotina roda quando ele voltar.</p></section>
      </aside>
    </div>`;

  const linhas = () => `<div class="caixa"><div class="caixa-cab"><span>${loja.rotinas.filter((r) => r.ligada).length} ligadas</span><span class="suave" style="font-weight:400">· ${loja.rotinas.filter((r) => !r.ligada).length} pausadas</span>
      <span class="direita p suave some-p" style="font-weight:400">últimas 7 · uso no mês</span></div>
    ${loja.rotinas.map((r, k) => `<div class="item rot-linha ${r.ligada ? '' : 'rot-off'}"${k ? '' : ' data-tour="rotinas.linha"'}>${chave(r, '', k ? '' : ' data-tour="rotinas.chave"')}
      <div class="corpo"><div class="linha-flex quebra"><a class="tit" href="#/rotinas/${r.id}">${esc(r.nome)}</a>
          <span class="rotulo ${r.tipo === 'ativa' ? 'marca' : 'link'}" title="${r.tipo === 'ativa' ? 'Faz algo por você' : 'Só vigia e avisa'}">${r.tipo}</span>
          ${r.ligada ? '' : `<span class="rotulo">pausada</span>`}${perto(r) ? `<span class="rotulo atencao">teto a ${Math.round(r.custoMes / r.teto * 100)}%</span>` : ''}
          ${r.aprova.length ? `<span class="rotulo feito" title="Para e espera o seu ok antes de: ${esc(r.aprova.join('; '))}">pede aprovação</span>` : ''}</div>
        <p class="sk-desc">${esc(r.desc)}</p>
        <div class="meta"><span>${svg('clock')} ${frase(r.ag)}</span><code>${cron(r.ag)}</code><span>${r.ligada ? `próxima: <b>${proxima(r.ag)}</b>` : 'não vai rodar'}</span><span><i class="bolinha ${r.modelo.toLowerCase()}"></i> ${r.modelo}</span></div></div>
      <div class="fim rot-fim">${pontos(r)}<span class="rot-gasto"><span><b class="mono">${usd(r.custoMes)}</b> de ${usd(r.teto)}</span><span class="barra"><i style="width:${Math.min(100, r.custoMes / r.teto * 100).toFixed(0)}%" class="${perto(r) ? 'cheio' : ''}"></i></span></span></div></div>`).join('')}</div>`;

  const semana = () => {
    const hoje = hojeIdx(), agora = agoraMin();
    const seg = new Date(); seg.setDate(seg.getDate() - hoje);
    const data = (d) => { const x = new Date(seg); x.setDate(seg.getDate() + d); return x.getDate(); };
    const tudo = loja.rotinas.flatMap((r) => ocorrencias(r.ag).map((o) => ({ ...o, r })));
    const horas = [...new Set(tudo.map((o) => o.hora))].sort();
    const passou = (o) => o.dia < hoje || (o.dia === hoje && minutos(o.hora) <= agora);
    const ficha = (o, comHora) => `<a class="rot-ficha ${o.r.tipo} ${o.r.ligada ? '' : 'off'} ${passou(o) ? 'passou' : ''}" href="#/rotinas/${o.r.id}" title="${esc(o.r.nome)} · ${DIAS[o.dia]} ${o.hora}${o.r.ligada ? (passou(o) ? ' · já rodou' : '') : ' · pausada'}">${comHora ? `<span class="mono">${o.hora}</span>` : ''}<span>${esc(o.r.nome)}</span></a>`;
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
    const hoje = hojeIdx(), agora = agoraMin();
    const doDia = loja.rotinas.filter((r) => r.ligada).flatMap((r) => ocorrencias(r.ag).filter((o) => o.dia === hoje).map((o) => ({ ...o, r }))).sort((a, b) => a.hora.localeCompare(b.hora));
    const prox = doDia.find((o) => minutos(o.hora) > agora);
    el.querySelector('#rot-hoje').innerHTML = doDia.map((o) => {
      const foi = minutos(o.hora) <= agora, u = foi ? execs(o.r)[0] : null;
      return `<li class="${foi ? 'foi' : ''} ${o === prox ? 'prox' : ''}"><span class="mono hora">${o.hora}</span>${foi ? st(u && Date.now() - u.inicio < 20 * 3600e3 ? u.estado : 'feito') : svg(o === prox ? 'relc' : 'pontoc', 'st neutro')}<span><a href="#/rotinas/${o.r.id}">${esc(o.r.nome)}</a></span>${o === prox ? '<small>a próxima</small>' : ''}</li>`;
    }).join('') || '<li class="suave p">Nada marcado para hoje.</li>';
    const ligadas = loja.rotinas.filter((r) => r.ligada); // rotina pausada não gasta: fica fora da conta
    const gasto = ligadas.reduce((n, r) => n + r.custoMes, 0), teto = Math.max(ligadas.reduce((n, r) => n + r.teto, 0), 0.01);
    const maior = [...ligadas].sort((a, b) => b.custoMes - a.custoMes)[0] || loja.rotinas[0], perto80 = ligadas.filter(perto);
    el.querySelector('#rot-custo').innerHTML = `<p><b class="mono" style="font-size:20px">${usd(gasto)}</b> <span class="suave">de ${usd(teto)} em tetos das ${ligadas.length} rotinas ligadas</span></p>
      <div class="barra" style="margin:8px 0"><i style="width:${(gasto / teto * 100).toFixed(0)}%"></i></div>
      <p class="p suave"><a href="#/rotinas/${maior.id}">${esc(maior.nome)}</a> responde por ${Math.round(maior.custoMes / gasto * 100)}% do uso.</p>
      ${perto80.map((r) => `<div class="aviso atencao rot-aviso">${svg('info', 'st atencao')}<span class="p"><a href="#/rotinas/${r.id}">${esc(r.nome)}</a> está a ${Math.round(r.custoMes / r.teto * 100)}% do teto. Se bater, ela pausa sozinha.</span></div>`).join('')}`;
  };
  desenhar();
  el.addEventListener('click', (e) => {
    const v = e.target.closest('#rot-visao button'); if (v) { visao = v.dataset.v; desenhar(); return; }
    const c = e.target.closest('[data-chave]'); if (c) { alternar(app, rotinaDe(c.dataset.chave)); return; }
    if (e.target.closest('#rot-nova')) novaRotina(app);
  });
  return loja.em('muda', desenhar);
}

// ------------------------------------------------------------------ uma rotina
function definicao(r) {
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
function detalhe(el, app) {
  const { svg, st, ha, dur, usd, esc, params } = app;
  const r = rotinaDe(params.id);
  if (!r) { el.innerHTML = `<div class="caixa"><div class="vazio">${svg('search')}<h3>Essa rotina não existe</h3><p>Ela pode ter sido apagada, ou o endereço mudou.</p><a class="btn" href="#/rotinas">Ver todas as rotinas</a></div></div>`; return null; }
  const velhas = velhasDe(r);
  el.innerHTML = `
    <div class="titulo-pag sk-topo" data-tour="rotina.topo"><span id="rot-st"></span>
      <div class="sk-tit"><h1>${esc(r.nome)}</h1><p class="suave">${esc(r.desc)}</p></div>
      <div class="acoes"><button class="btn" id="rot-pausar" data-tour="rotina.pausar"></button><button class="btn pri" id="rot-rodar" data-tour="rotina.rodar">${svg('play')}Rodar agora</button></div></div>
    <div class="caixa rot-resumo" id="rot-resumo" data-tour="rotina.resumo"></div>
    <div class="colunas">
      <div class="pilha g">
        <section class="caixa" data-tour="rotina.horario"><div class="caixa-cab">${svg('clock')}Horário</div><div class="caixa-corpo pilha" id="rot-horario"></div></section>
        <section class="caixa" data-tour="rotina.definicao"><div class="caixa-cab sk-cab">${svg('file')}<span class="mono sk-caminho">rotinas/${esc(r.id)}.yml</span><span class="suave p" style="font-weight:400" id="rot-nlin"></span>
          <button class="btn p direita" id="rot-copiar">${svg('copy')}Copiar</button></div><pre class="sk-cod" id="rot-yml"></pre></section>
        <section class="caixa" data-tour="rotina.historico"><div class="caixa-cab">${svg('play')}Histórico <span class="direita" id="rot-pts"></span></div><div id="rot-hist"></div></section>
      </div>
      <aside class="lateral">
        <section data-tour="rotina.teto"><h3>Teto de uso</h3><div id="rot-teto"></div></section>
        <section data-tour="rotina.permissoes"><h3>Faz sem perguntar</h3><ul class="mini-lista rot-perm">${r.livre.map((x) => `<li>${svg('okc', 'st sucesso')}<span>${esc(x)}</span></li>`).join('')}</ul>
          <h3 style="margin-top:16px">Pede o seu ok</h3><ul class="mini-lista rot-perm">${r.aprova.map((x) => `<li>${svg('relc', 'st feito')}<span>${esc(x)}</span></li>`).join('') || `<li class="p suave">Nada: esta rotina não age fora do LifeOS.</li>`}</ul>
          ${r.nunca.length ? `<h3 style="margin-top:16px">Nunca faz</h3><ul class="mini-lista rot-perm">${r.nunca.map((x) => `<li>${svg('xc', 'st perigo')}<span>${esc(x)}</span></li>`).join('')}</ul>` : ''}</section>
        <section data-tour="rotina.avisa"><h3>Avisa por</h3><p class="suave">${svg('bell')} ${esc(r.avisa)}</p></section>
      </aside>
    </div>`;

  const desenharTopo = () => {
    el.querySelector('#rot-st').innerHTML = `<span class="estado ${r.ligada ? 'sucesso' : ''}">${svg(r.ligada ? 'clock' : 'pausa')}${r.ligada ? 'Ligada' : 'Pausada'}</span>`;
    el.querySelector('#rot-pausar').innerHTML = r.ligada ? `${svg('pausa')}Pausar` : `${svg('play')}Retomar`;
    const u = execs(r)[0];
    el.querySelector('#rot-resumo').innerHTML = [
      ['Quando', `<span>${frase(r.ag)}</span>`],
      ['Próxima', r.ligada ? `<b>${proxima(r.ag)}</b>` : `<span class="suave">pausada</span>`],
      ['Última', u ? `${st(u.estado)} <a href="#/atividade/${u.id}">#${u.id}</a> · ${ha(u.inicio)}` : `${st(velhas[0].estado)} #${velhas[0].id} · ${ha(velhas[0].quando)}`],
      ['Roda', r.skill ? `<a class="mono" href="#/skills/${r.skill.slice(1)}">${esc(r.skill)}</a>` : `<span class="mono">/${r.id}</span>`],
      ['Modelo', `<span class="linha-flex" data-tour="rotina.modelo"><i class="bolinha ${r.modelo.toLowerCase()}"></i><select class="entrada rot-modelo" id="rot-modelo" aria-label="Modelo desta rotina" title="O modelo é da rotina: a skill não tem modelo próprio">${['Haiku', 'Sonnet', 'Opus', 'Fable'].map((m) => `<option ${m === r.modelo ? 'selected' : ''}>${m}</option>`).join('')}</select></span>`],
      ['Tipo', `<span class="rotulo ${r.tipo === 'ativa' ? 'marca' : 'link'}">${r.tipo}</span>`],
    ].map(([k, v]) => `<div><span class="p suave">${k}</span><div>${v}</div></div>`).join('');
  };
  const desenharHorario = () => {
    const a = r.ag;
    el.querySelector('#rot-horario').innerHTML = `
      <div class="seg rot-freq" id="rot-freq">${FREQS.map(([v, n]) => `<button class="${a.freq === v ? 'on' : ''}" data-f="${v}">${n}</button>`).join('')}</div>
      <div class="linha-flex quebra rot-campos">
        ${a.freq === 'semana' ? `<label class="linha-flex">dia <select class="entrada" id="rot-dia">${DIAS.map((d, i) => `<option value="${i}" ${i === a.dia ? 'selected' : ''}>${d}</option>`).join('')}</select></label>` : ''}
        ${a.freq === 'horas' ? `<label class="linha-flex">a cada <select class="entrada" id="rot-cada">${[1, 2, 3, 4, 6, 8, 12].map((n) => `<option value="${n}" ${n === a.cada ? 'selected' : ''}>${n} h</option>`).join('')}</select></label>`
          : `<label class="linha-flex">às <select class="entrada mono" id="rot-hora">${[...new Set([...MEIAS, a.hora])].sort().map((h) => `<option ${h === a.hora ? 'selected' : ''}>${h}</option>`).join('')}</select></label>`}
      </div>
      <div class="rot-saida"><code>${cron(a)}</code><span>Roda <b>${frase(a)}</b>. ${r.ligada ? `Próxima: <b>${proxima(a)}</b>.` : 'Está pausada.'}</span></div>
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
    const vivas = execs(r);
    el.querySelector('#rot-hist').innerHTML = vivas.map((x) => {
      const e = x.etapas.find((y) => y.estado === 'aguardando' || y.estado === 'rodando' || y.estado === 'erro');
      return `<div class="item compacto">${st(x.estado)}<div class="corpo"><a class="tit" href="#/atividade/${x.id}">${esc(x.titulo)} <span class="suave" style="font-weight:400">#${x.id}</span></a>
        <div class="meta"><span>${quando(x.inicio)}</span>${x.estado === 'aguardando' ? `<span class="rotulo feito">aguarda você: ${esc(e?.aprova || '')}</span>` : x.estado === 'erro' ? `<span class="rotulo perigo">falhou em ${esc(e?.nome || '')}</span>` : ''}${x.nota ? `<span class="rotulo marca">${esc(x.nota)}</span>` : ''}</div></div>
        <div class="fim"><span class="mono">${usd(x.custo)}</span><span class="some-p">${x.estado === 'fila' ? '—' : dur(x)}</span></div></div>`;
    }).join('') + velhas.map((v) => `<div class="item compacto sk-velha">${st(v.estado)}<div class="corpo"><span class="tit">${esc(r.nome)} <span class="suave" style="font-weight:400">#${v.id}</span></span>
        <div class="meta"><span>${quando(v.quando)}</span>${v.estado === 'cancelado' ? `<span class="rotulo">cancelada: computador desligado</span>` : ''}<span class="rotulo" title="Os registros de execuções antigas são compactados">arquivada</span></div></div>
        <div class="fim"><span class="mono">${usd(v.custo)}</span><span class="some-p">${v.dur} s</span></div></div>`).join('');
  };
  const desenharTeto = () => {
    const pc = r.custoMes / r.teto * 100;
    el.querySelector('#rot-teto').innerHTML = `<p><b class="mono" style="font-size:20px">${usd(r.custoMes)}</b> <span class="suave">de ${usd(r.teto)} em novembro</span></p>
      <div class="barra" style="margin:8px 0"><i class="${pc >= 80 ? 'cheio' : ''}" style="width:${Math.min(100, pc).toFixed(0)}%"></i></div>
      <div class="linha-flex"><span class="p suave" style="flex:1">${pc >= 80 ? `A ${Math.round(pc)}% do teto. Se bater, ela pausa e te avisa.` : 'Se bater no teto, ela pausa e te avisa.'}</span>
        <button class="btn p" data-teto="-1" title="Baixar o teto">${svg('minus')}</button><button class="btn p" data-teto="1" title="Subir o teto">${svg('plus')}</button></div>`;
  };
  const mudouHorario = () => { r.quando = frase(r.ag); r.proxima = proxima(r.ag); desenharHorario(); desenharYml(); desenharTopo(); app.toast(`Horário salvo: <b>${frase(r.ag)}</b> · <code>${cron(r.ag)}</code>`); };
  const tudo = () => { desenharTopo(); desenharHorario(); desenharYml(); desenharHist(); desenharTeto(); };
  tudo();

  el.addEventListener('click', (e) => {
    if (e.target.closest('#rot-rodar')) { rodarAgora(app, r); return; }
    if (e.target.closest('#rot-pausar')) { alternar(app, r); return; }
    const f = e.target.closest('#rot-freq button');
    if (f) { const a = r.ag; a.freq = f.dataset.f; a.hora ??= '09:00'; a.dia ??= hojeIdx(); a.cada ??= 6; if (a.freq === 'horas' && 24 % a.cada) a.cada = 6; mudouHorario(); return; }
    const t = e.target.closest('[data-teto]');
    if (t) { const passo = r.teto >= 5 ? 1 : r.teto >= 1 ? 0.5 : 0.25; r.teto = Math.max(passo, +(r.teto + passo * +t.dataset.teto).toFixed(2)); desenharTeto(); desenharYml(); loja.avisar(); return; }
    if (e.target.closest('#rot-copiar')) { navigator.clipboard?.writeText(definicao(r).join('\n')).catch(() => {}); app.toast('Definição copiada'); }
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'rot-modelo') { r.modelo = e.target.value; desenharTopo(); if (typeof desenharYml === 'function') desenharYml(); app.toast(`<b>${esc(r.nome)}</b> passa a rodar com o <b>${r.modelo}</b>. A skill continua a mesma.`); return; }
    if (e.target.id === 'rot-hora' && e.target.value) { r.ag.hora = e.target.value; mudouHorario(); }
    else if (e.target.id === 'rot-dia') { r.ag.dia = +e.target.value; mudouHorario(); }
    else if (e.target.id === 'rot-cada') { r.ag.cada = +e.target.value; if (24 % r.ag.cada) r.ag.cada = 6; delete r.ag.inicio; mudouHorario(); }
  });
  return loja.em('muda', () => { desenharTopo(); desenharHist(); desenharYml(); if (!el.querySelector('#rot-horario :focus')) desenharHorario(); });
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'rotinas', area: 'rotinas', titulo: null, render: lista,
    tour: {
      nome: 'Rotinas',
      resumo: 'Tudo que o Claude faz sozinho, sem você pedir, e quando. Uma rotina é uma skill com hora marcada e um modelo próprio. Abra para ligar ou pausar algo, ver o que roda hoje ou conferir quanto do plano as rotinas estão usando.',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Alterna entre Visão geral, Skills, Rotinas, Atividade e Insights. Atalho desta tela: `g` e depois `r`.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="rotinas.visao"]', titulo: 'Lista ou Semana', tipo: ['A'], voce: 'Troca entre a lista e a grade da semana, com cada disparo no dia e na hora em que acontece (no celular, a semana vira uma lista por dia). Bom para ver se há horários cheios demais. A escolha fica lembrada enquanto o app está aberto.', claude: 'Nada: é só outra forma de ver.', experimente: 'Clique em Semana.' },
        { sel: '[data-tour="rotinas.nova"]', titulo: 'Nova rotina', tipo: ['B'], voce: 'Abre a janela "Nova rotina": escreva o que deve acontecer e quando ("toda sexta às 17 h, me mandar o que ficou aberto"), ou clique numa das ideias, e confirme em "Criar com o Claude". Esc, o × ou um clique fora fecham sem criar.', claude: 'Escolhe o horário (cron), escreve a definição e registra no agendador. A rotina nasce pausada, com um teto de uso do plano: você liga quando quiser.', como: 'vira uma execução de `/criar-rotina`; o app te leva para a entrega dela' },
        { sel: '[data-tour="rotinas.lista"]', titulo: 'As rotinas', tipo: ['A', 'C'], voce: 'Em Lista: o cabeçalho conta as ligadas e as pausadas, e cada linha é uma rotina. Em Semana: cada ficha é um disparo (clique para abrir a rotina); a legenda distingue ativa, passiva, já rodou e pausada, e o rodapé soma os disparos por semana das ligadas.', claude: 'Roda cada rotina ligada no horário. As ativas fazem algo (e param para pedir o seu ok quando vão agir fora do LifeOS); as passivas só vigiam e avisam.', como: 'o agendador do sistema (cron) chama `claude -p` na hora marcada' },
        { sel: '[data-tour="rotinas.linha"]', titulo: 'O que cada linha mostra', tipo: ['A'], voce: 'O nome abre a página da rotina. Ao lado: o tipo (ativa ou passiva), "pausada", "teto a N%" (quando passa de 80% do teto) e "pede aprovação" (passe o mouse para ver antes de quê). Embaixo: a descrição, o horário em português e em cron, a próxima vez e o modelo. À direita: as bolinhas das últimas 7 execuções (a mais recente à direita) e quanto do plano ela já usou no mês, contra o teto.', claude: 'Atualiza as bolinhas e o uso a cada execução.', experimente: 'Clique no nome de uma rotina.' },
        { sel: '[data-tour="rotinas.chave"]', titulo: 'Ligar e pausar', tipo: ['A'], voce: 'Clique na chave para pausar a rotina (ela deixa de disparar; nada é apagado) ou para retomar. Um aviso confirma e, ao retomar, diz a próxima vez.', claude: 'Só roda as rotinas ligadas.', como: 'muda `ligada` na definição da rotina e no agendador', experimente: 'Desligue e religue uma rotina na chave.' },
        { sel: '[data-tour="rotinas.hoje"]', titulo: 'Hoje', tipo: ['C'], voce: 'Vê, na ordem, o que já rodou hoje (com o ícone do resultado) e o que ainda vai rodar; a próxima vem marcada. Só entram as rotinas ligadas. O nome abre a rotina.', claude: 'Segue essa fila ao longo do dia.' },
        { sel: '[data-tour="rotinas.custo"]', titulo: 'Uso do plano no mês', tipo: ['A'], voce: 'Confere o uso somado das rotinas ligadas contra a soma dos tetos delas (tudo em % do plano, nunca em dinheiro; rotina pausada fica fora da conta), qual delas pesa mais e os avisos das que passaram de 80% do teto.', claude: 'Pausa sozinho a rotina que bater no teto e te avisa.', como: 'cada rotina tem o seu `teto_mes`, em % do plano, em `limites`, na definição' },
        { sel: '[data-tour="rotinas.como"]', titulo: 'Como funcionam', tipo: ['C'], voce: 'Lembra o mecanismo: o agendador do computador chama o Claude na hora marcada, e cada disparo vira uma execução em Atividade (o link leva para lá). Com o computador desligado, a rotina roda quando ele voltar.', claude: 'É chamado pelo agendador, sem você pedir.', como: 'cron → `claude -p "/<skill>" --model <modelo da rotina>`' },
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
        { sel: '[data-tour="rotina.rodar"]', titulo: 'Rodar agora', tipo: ['B'], voce: 'Roda a rotina uma vez agora, fora do horário, sem mexer na agenda dela. O app te leva para a entrega dessa execução.', claude: 'Faz o mesmo trabalho do horário marcado, com o modelo da rotina. Continua sendo uma execução de rotina: se chegar a um passo que pede o seu ok, para e espera em Aprovações.', experimente: 'Clique em Rodar agora e depois abra a execução em Atividade.' },
        { sel: '[data-tour="rotina.resumo"]', titulo: 'Resumo', tipo: ['A'], voce: 'Confere quando ela roda, a próxima vez, como foi a última (o número abre a execução), qual skill ela chama (abre a skill), o modelo e o tipo (ativa ou passiva).', claude: 'Nada: são os dados da rotina.' },
        { sel: '[data-tour="rotina.modelo"]', titulo: 'O modelo é da rotina', tipo: ['A'], voce: 'Escolhe aqui com qual modelo esta rotina roda: Haiku, Sonnet, Opus ou Fable. Vale a partir da próxima vez.', claude: 'Roda a skill desta rotina com o modelo escolhido aqui. A skill continua a mesma: ela não tem modelo próprio.', como: 'vai para `roda.modelo` e para o `--model` do comando, na definição', experimente: 'Troque o modelo e veja a linha `modelo` da definição mudar na hora.' },
        { sel: '[data-tour="rotina.horario"]', titulo: 'Horário', tipo: ['A'], voce: 'Escolhe a frequência (todo dia, dias úteis, uma vez por semana ou a cada N horas) e depois o dia, a hora (de meia em meia hora) ou o intervalo. O cron é escrito para você, com a frase em português e a próxima vez. Também dá para pedir ao Claude, no chat.', claude: 'Passa a rodar no novo horário a partir da próxima vez.', como: 'a mudança vai para `quando.cron` na definição e para o agendador', experimente: 'Mude a hora e veja o cron e o arquivo abaixo mudarem.' },
        { sel: '[data-tour="rotina.definicao"]', titulo: 'A definição', tipo: ['A'], voce: 'Lê o arquivo que define a rotina: quando, o que roda (skill, modelo e comando), limites e permissões. "Copiar" leva o texto para a área de transferência. Ele acompanha o que você muda no horário, no teto e no modelo.', claude: 'O agendador lê este arquivo; o comando em `roda.comando` é exatamente o que ele executa.' },
        { sel: '[data-tour="rotina.historico"]', titulo: 'Histórico', tipo: ['C'], voce: 'Vê cada vez que ela rodou: a data, o resultado, quanto do limite da semana usou e a duração. As recentes abrem em Atividade, com o pipeline e os registros; as "arquivadas" ficam só com o resumo. As bolinhas do cabeçalho são as últimas 7.', claude: 'Cada linha é uma vez que ele trabalhou sozinho por causa desta rotina.' },
        { sel: '[data-tour="rotina.teto"]', titulo: 'Teto de uso', tipo: ['A'], voce: 'Vê quanto do plano ela já usou no mês contra o teto e ajusta o teto com − e +. A barra fica âmbar a partir de 80%.', claude: 'Se o uso bater no teto, ele pausa a rotina e te avisa em vez de continuar consumindo o plano.', como: 'o teto fica em `limites.teto_mes`, na definição, em % do plano' },
        { sel: '[data-tour="rotina.permissoes"]', titulo: 'O que ela pode fazer', tipo: ['A', 'C'], voce: 'Confere as três listas: o que a rotina faz sem perguntar, o que só faz com o seu ok e o que nunca faz.', claude: 'Segue as três. No que pede ok, ele para, nada sai do LifeOS, e a execução aparece em Aprovações para você decidir.', como: 'são as chaves `livre`, `aprovacao` e `nunca` de `permissoes`, na definição' },
        { sel: '[data-tour="rotina.avisa"]', titulo: 'Avisa por', tipo: ['C'], voce: 'Vê por onde ela te avisa quando termina ou acha algo.', claude: 'Publica o resultado em Entregas e avisa pelo canal indicado aqui.', como: 'é a chave `avisar` da definição' },
      ],
    } },
];
