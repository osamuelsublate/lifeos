// Skills: o que o Claude sabe fazer. A lista segue a de repositórios do GitHub; a página de uma skill, a de um
// repositório (o SKILL.md como README, execuções, aprendizados como commits, configuração).
import { loja } from '../loja.js';
import { CONECTOR_IC, REGRAS, skillDe, execsDe, etapasDe, antigas } from '../dados/skills.js';

const GATILHO = { rotina: 'rotina agendada', tarefa: 'de uma tarefa', 'você': 'você pediu' };
const MODELOS = ['Haiku', 'Sonnet', 'Opus', 'Fable'];
const ESFORCOS = ['baixo', 'médio', 'alto'];
const fluxosDe = (s) => [s.nome, s.fluxo, ...loja.rotinas.filter((r) => r.skill === s.nome).map((r) => r.nome)];
const execs = (s) => execsDe(...fluxosDe(s));
const antigasDe = (s) => antigas(loja.skills.indexOf(s) + 1, 5, { cadaHoras: Math.max(8, Math.round(24 * 84 / Math.max(s.usos, 1))), custo: s.custoMedio });
const temAprovacao = (s) => etapasDe(s.fluxo).some((e) => e.aprova);
const quando = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');

// mini gráfico de usos (12 semanas)
function faisca(v) {
  const max = Math.max(...v, 1), L = 96, A = 24;
  const pts = v.map((n, i) => `${(i * L / (v.length - 1)).toFixed(1)},${(A - 2 - (n / max) * (A - 5)).toFixed(1)}`).join(' ');
  return `<svg class="sk-faisca some-p" viewBox="0 0 ${L} ${A}" aria-hidden="true"><polygon points="0,${A} ${pts} ${L},${A}"/><polyline points="${pts}"/></svg>`;
}

// ------------------------------------------------------------------ o SKILL.md (gerado dos dados) e um leitor de markdown mínimo
function markdown(s) {
  const etapas = etapasDe(s.fluxo);
  const nomes = (ids) => { const n = ids.map((d) => etapas.find((o) => o.id === d)?.nome).filter(Boolean); return n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n.at(-1) : n[0]; };
  const passo = (e) => {
    const con = e.log.find((l) => l.startsWith('conector:'))?.replace('conector: ', '').replace(/ \(.*\)/, '');
    const arq = e.log.filter((l) => l.startsWith('+ ')).map((l) => '`' + l.slice(2).replace(/\d{4}-\d{2}-\d{2}/, 'AAAA-MM-DD') + '`');
    const irmas = etapas.filter((o) => o !== e && e.deps.length && o.deps.join() === e.deps.join()).map((o) => o.id);
    const partes = [];
    if (e.id === 'ctx') partes.push('o `CLAUDE.md` da área e as notas recentes da memória');
    if (e.aprova) partes.push('**para e espera o seu ok** antes de agir fora do LifeOS');
    if (e.deps.some((d) => etapas.find((o) => o.id === d)?.aprova)) partes.push('só depois do seu ok');
    if (e.deps.length > 1) partes.push(`junta o resultado de ${nomes(e.deps)}`);
    if (con) partes.push(`pelo conector ${con}`);
    if (e.log.some((l) => l.startsWith('navegador'))) partes.push('no navegador, em sessão isolada');
    if (arq.length) partes.push(`grava ${arq.join(' e ')}`);
    if (irmas.length) partes.push(`ao mesmo tempo que ${nomes(irmas)}`);
    return `**${e.nome}**${partes.length ? ': ' + partes.join('; ') : ''}`;
  };
  return [
    '---', `name: ${s.slug}`, `description: ${s.desc}`, '---', '', // sem modelo: quem roda escolhe (o chat ou a rotina)
    `# ${s.nome}`, '', `${s.desc}.`, '',
    '## Quando usar', '', s.quando, '',
    '## Passos', '', ...etapas.map((e, i) => `${i + 1}. ${passo(e)}`), '',
    '## Regras', '', ...(s.regras.length ? s.regras : ['Seguir o CLAUDE.md da área.']).map((r) => `- ${r}`), '',
    '## Exemplos', '', ...s.exemplos.map((x) => `- \`${x}\``), '',
    '## Arquivos', '', `- Lê: ${s.le.map((a) => '`' + a + '`').join(', ') || 'nada além do CLAUDE.md'}`, `- Escreve: ${s.escreve.map((a) => '`' + a + '`').join(', ') || 'nada (só age pelo conector)'}`,
  ].join('\n');
}
function lerMd(md, esc) {
  const emLinha = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  const linhas = md.split('\n');
  let html = '', i = 0, passo = 0;
  if (linhas[0] === '---') {
    const fim = linhas.indexOf('---', 1);
    html += `<table class="sk-frente"><tbody>${linhas.slice(1, fim).map((l) => { const k = l.indexOf(':'); return `<tr><th>${esc(l.slice(0, k))}</th><td>${esc(l.slice(k + 2))}</td></tr>`; }).join('')}</tbody></table>`;
    i = fim + 1;
  }
  for (; i < linhas.length; i++) {
    const l = linhas[i];
    if (!l.trim()) continue;
    if (l.startsWith('## ')) html += `<h2>${emLinha(l.slice(3))}</h2>`;
    else if (l.startsWith('# ')) html += `<h1>${emLinha(l.slice(2))}</h1>`;
    else if (l.startsWith('- ')) { html += '<ul>'; for (; linhas[i]?.startsWith('- '); i++) html += `<li>${emLinha(linhas[i].slice(2))}</li>`; html += '</ul>'; i--; }
    else if (/^\d+\. /.test(l)) { html += '<ol>'; for (; /^\d+\. /.test(linhas[i] || ''); i++) html += `<li data-p="${passo++}">${emLinha(linhas[i].replace(/^\d+\. /, ''))}</li>`; html += '</ol>'; i--; }
    else html += `<p>${emLinha(l)}</p>`;
  }
  return html;
}

// janela "descreva em uma frase" (nova skill, editar skill)
function pedirFrase(app, { titulo, rotulo, exemplo, ideias = [], botao, nota, aoConfirmar }) {
  const { svg, esc } = app;
  const j = app.janela(`
    <div class="janela-cab">${svg('zap')}${titulo}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha">
      <label class="pilha" style="gap:6px"><b>${rotulo}</b><textarea class="entrada" id="sk-frase" rows="3" placeholder="${esc(exemplo)}"></textarea></label>
      ${ideias.length ? `<div class="sk-ideias">${ideias.map((t) => `<button class="rotulo" data-ideia="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <p class="p suave">${nota}</p>
    </div>
    <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="sk-ok">${svg('sparkle')}${botao}</button></div>`);
  const campo = j.el.querySelector('#sk-frase');
  j.el.addEventListener('click', (e) => {
    const i = e.target.closest('[data-ideia]'); if (i) { campo.value = i.dataset.ideia; campo.focus(); }
    if (e.target.closest('#sk-ok')) { const t = campo.value.trim(); if (!t) { campo.focus(); return; } j.fechar(); aoConfirmar(t); }
  });
  campo.focus();
}
function criarSkill(app, frase) {
  const r = loja.criar('/criar-skill ' + frase, { modelo: 'Opus' });
  app.toast(`O Claude está escrevendo a skill. Aviso quando estiver pronto.`);
  app.ir('entregas/' + r.id);
}
const novaSkill = (app, inicial) => inicial ? criarSkill(app, inicial) : pedirFrase(app, {
  titulo: 'Nova skill', rotulo: 'Descreva em uma frase o que ela deve fazer', exemplo: 'Resumir um PDF em 5 pontos e salvar na memória',
  ideias: ['Resumir um PDF em 5 pontos e salvar na memória', 'Preparar o contexto antes de uma reunião', 'Montar o cardápio da semana com o que tem em casa'],
  botao: 'Criar com o Claude', nota: 'O Claude escreve o <code>SKILL.md</code>, testa sem agir fora do LifeOS e te mostra. A skill só entra em uso depois que você olhar.',
  aoConfirmar: (t) => criarSkill(app, t),
});
// rodar uma skill é pedir no chat: ela roda no modelo que está escolhido lá (a skill não tem modelo próprio)
function rodar(app, s) { app.abrirPaleta(s.nome + ' '); }

// ------------------------------------------------------------------ lista
const SUGESTOES = [
  { nome: '/resumir-pdf', frase: 'Resumir um PDF em 5 pontos e salvar na memória', porque: 'Você pediu "resume esse PDF" 4 vezes em novembro.' },
  { nome: '/preparar-reuniao', frase: 'Preparar o contexto antes de uma reunião', porque: 'Antes de 6 reuniões você pediu o histórico do cliente.' },
];
const ORDENS = { usos: 'Mais usadas', recentes: 'Usadas há pouco', nome: 'Nome' };

function lista(el, app) {
  const { svg, st, ha, esc, usd } = app;
  const f = { q: '', modelo: '', ordem: 'usos' };
  const ultima = (s) => { const r = execs(s)[0]; return r ? { t: r.inicio, estado: r.estado, id: r.id } : { t: antigasDe(s)[0].quando, estado: 'feito' }; };
  el.innerHTML = `
    <div class="titulo-pag sk-topo"><div><h1>Skills</h1>
        <p class="suave">O que o Claude sabe fazer por você. Cada skill é um arquivo <code>SKILL.md</code> que ele segue passo a passo.</p></div>
      <div class="acoes"><button class="btn pri" id="sk-nova" data-tour="skills.nova">${svg('plus')}Nova skill</button></div></div>
    <div class="colunas">
      <div>
        <div class="filtros" data-tour="skills.filtros">
          <label class="campo" data-tour="skills.busca">${svg('search')}<input id="sk-q" placeholder="Achar uma skill" autocomplete="off"></label>
          <button class="btn" id="sk-ordem" data-tour="skills.ordem">${svg('list2')}<span class="sk-ordem-t"></span>${svg('chevdown')}</button>
        </div>
        <div class="caixa" data-tour="skills.lista"><div class="caixa-cab"><span id="sk-n"></span><span class="direita p suave" style="font-weight:400">usos nas últimas 12 semanas</span></div><div id="sk-lista"></div></div>
      </div>
      <aside class="lateral">
        <section data-tour="skills.modelos"><h3>E o modelo?</h3>
          <p class="p suave">A skill diz <b>o que</b> fazer, não com qual modelo. Quem roda escolhe: no chat, vale o modelo da barra; numa rotina, o modelo da rotina.</p><div id="sk-prop"></div></section>
        <section data-tour="skills.sugestoes"><h3>${svg('sparkle')}Sugestões do Claude</h3>
          <ul class="pilha" style="gap:12px">${SUGESTOES.map((x, k) => `<li class="sk-sug"><div><code>${x.nome}</code><p class="p suave">${x.porque}</p></div><button class="btn p" data-sug="${k}">Criar</button></li>`).join('')}</ul></section>
        <section data-tour="skills.onde"><h3>Onde ficam</h3><p class="p suave">Em <code>.claude/skills/&lt;nome&gt;/SKILL.md</code>, dentro da pasta do LifeOS. São arquivos de texto: dá para ler, editar e versionar.</p></section>
      </aside>
    </div>`;
  const desenhar = () => {
    const ql = f.q.toLowerCase();
    const vis = loja.skills.filter((s) => (!ql || (s.nome + s.desc + s.conectores.join(' ')).toLowerCase().includes(ql)))
      .sort((a, b) => f.ordem === 'usos' ? b.usos - a.usos : f.ordem === 'recentes' ? ultima(b).t - ultima(a).t : a.nome.localeCompare(b.nome));
    el.querySelector(".sk-ordem-t").textContent = ORDENS[f.ordem];
    el.querySelector('#sk-n').textContent = `${vis.length} ${vis.length === 1 ? 'skill' : 'skills'}`;
    el.querySelector('#sk-lista').innerHTML = vis.map((s, k) => {
      const u = ultima(s);
      return `<div class="item sk-linha"${k ? '' : ' data-tour="skills.linha"'}><div class="corpo">
          <div class="linha-flex quebra"><a class="tit mono" href="#/skills/${s.slug}">${esc(s.nome)}</a>
            ${temAprovacao(s) ? `<span class="rotulo feito" title="Tem uma etapa que para e espera o seu ok">pede aprovação</span>` : ''}
            ${s.rotinas.length ? `<span class="rotulo link" title="Uma rotina dispara esta skill sozinha">${svg('clock')}rotina</span>` : ''}</div>
          <p class="sk-desc">${esc(s.desc)}</p>
          <div class="meta"><span>${svg('play')} ${s.usos} usos</span>
            ${s.conectores.length ? `<span>${s.conectores.map((c) => `${svg(CONECTOR_IC[c] || 'link')} ${esc(c)}`).join(' &nbsp; ')}</span>` : `<span>${svg('book')} só a memória</span>`}
            <span>${st(u.estado)} ${u.id ? `<a href="#/atividade/${u.id}">#${u.id}</a> · ` : ''}${ha(u.t)}</span></div></div>
        <div class="fim">${faisca(s.semanas)}<button class="btn p" data-rodar="${s.slug}"${k ? '' : ' data-tour="skills.rodar"'} title="Rodar pelo chat, no modelo escolhido lá">${svg('play')}Rodar</button></div></div>`;
    }).join('') || `<div class="vazio">${svg('search')}<h3>Nenhuma skill</h3><p>Nada bate com esse filtro. Quer que o Claude crie uma?</p><button class="btn pri" data-criar-busca>${svg('plus')}Criar “${esc(f.q)}”</button></div>`;
    const tot = loja.skills.reduce((n, s) => n + s.usos, 0);
    el.querySelector('#sk-prop').innerHTML = `<p class="p suave" style="margin-top:8px">${tot.toLocaleString('pt-BR')} execuções · uso médio ${usd(loja.skills.reduce((n, s) => n + s.custoMedio * s.usos, 0) / tot)}</p>`;
  };
  desenhar();
  el.addEventListener('click', (e) => {
    const r = e.target.closest('[data-rodar]'); if (r) { rodar(app, skillDe(r.dataset.rodar)); return; }
    const g = e.target.closest('[data-sug]'); if (g) { novaSkill(app, SUGESTOES[+g.dataset.sug].frase); return; }
    if (e.target.closest('#sk-nova')) novaSkill(app);
    if (e.target.closest('[data-criar-busca]')) novaSkill(app, f.q);
    const o = e.target.closest('#sk-ordem');
    if (o) app.menu(o, `<h4>Ordenar por</h4>` + Object.entries(ORDENS).map(([k, n]) => `<button data-o="${k}">${svg(k === f.ordem ? 'check' : 'minus')}${n}</button>`).join(''), { direita: false })
      ?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-o]'); if (b) { f.ordem = b.dataset.o; desenhar(); } });
  });
  el.querySelector('#sk-q').addEventListener('input', (e) => { f.q = e.target.value.trim(); desenhar(); });
  return loja.em('muda', desenhar);
}

// ------------------------------------------------------------------ uma skill
function detalhe(el, app) {
  const { svg, st, ha, dur, usd, esc, params } = app;
  const s = skillDe(params.nome);
  if (!s) { el.innerHTML = `<div class="caixa"><div class="vazio">${svg('search')}<h3>A skill /${esc(params.nome)} não existe</h3><p>Ela pode ter sido arquivada, ou o nome mudou.</p><a class="btn" href="#/skills">Ver todas as skills</a></div></div>`; return null; }
  let aba = 'skill', modo = innerWidth < 640 ? 'lista' : '3d', cru = false, pipe = null, vivo = true; // no celular o grafo 3D fica apertado: começa em Lista
  const desfeitos = new Set(), abertos = new Set([0]);
  const velhas = antigasDe(s);
  const ultimaExec = () => execs(s)[0];
  const etapas3d = () => {
    const r = ultimaExec();
    if (r) return r.etapas.map((e) => ({ id: e.id, nome: e.nome, estado: e.estado, dur: e.estado === 'fila' || e.aprova ? '' : `${e.t} s`, deps: e.deps }));
    return etapasDe(s.fluxo).map((e) => ({ id: e.id, nome: e.nome, estado: 'feito', dur: e.aprova ? '' : `${e.dur} s`, deps: e.deps }));
  };
  el.innerHTML = `
    <div class="titulo-pag sk-topo" data-tour="skill.topo"><span class="sk-emblema">${svg('zap')}</span>
      <div class="sk-tit"><h1 class="mono">${esc(s.nome)}</h1><p class="suave">${esc(s.desc)}</p></div>
      <div class="acoes"><button class="btn" id="sk-editar" data-tour="skill.editar">${svg('pencil')}Editar com o Claude</button><button class="btn pri" id="sk-rodar" data-tour="skill.rodar">${svg('play')}Rodar</button></div></div>
    <div class="colunas">
      <div>
        <nav class="abas internas" id="sk-abas" data-tour="skill.abas"></nav>
        <div id="sk-corpo" class="pilha g"></div>
      </div>
      <aside class="lateral" id="sk-sobre" data-tour="skill.sobre"></aside>
    </div>`;

  const desenharAbas = () => {
    el.querySelector('#sk-abas').innerHTML = [['skill', 'file', 'SKILL.md'], ['exec', 'play', 'Execuções', execs(s).length + velhas.length], ['aprend', 'branch', 'Aprendizados', s.aprendizados.length], ['config', 'gear', 'Configuração']]
      .map(([id, ic, nome, n]) => `<button class="${aba === id ? 'on' : ''}" data-aba="${id}" data-tour="skill.aba-${id}">${svg(ic)}${nome}${n ? `<span class="contador">${n}</span>` : ''}</button>`).join('');
  };
  const desenharSobre = () => {
    const rots = loja.rotinas.filter((r) => r.skill === s.nome);
    el.querySelector('#sk-sobre').innerHTML = `
      <section data-tour="skill.resumo"><h3>Sobre</h3><p class="suave">${esc(s.desc)}.</p>
        <ul class="mini-lista" style="margin-top:12px">
          <li>${svg('sparkle')}<span>roda no modelo de quem chama: o do chat ou o da rotina</span></li>
          <li>${svg('play')}<span>${s.usos} usos</span></li>
          <li>${svg('coins')}<span>${usd(s.custoMedio)} por execução, em média</span></li>
          <li>${svg('calendar')}<span>criada em ${s.criada}</span></li></ul></section>
      <section data-tour="skill.conectores"><h3>Conectores</h3>${s.conectores.length ? `<ul class="mini-lista">${s.conectores.map((c) => `<li>${svg(CONECTOR_IC[c] || 'link')}<span>${esc(c)}</span></li>`).join('')}</ul>` : `<p class="p suave">Nenhum. Esta skill só lê e escreve na memória.</p>`}</section>
      <section data-tour="skill.dispara"><h3>Quem dispara</h3><ul class="mini-lista"><li>${svg('user')}<span>Você, pelo chat flutuante</span></li>
        ${rots.map((r) => `<li>${svg('clock')}<span><a href="#/rotinas/${r.id}">${esc(r.nome)}</a> <small class="suave"><i class="bolinha ${(r.modelo || '').toLowerCase()}"></i> ${esc(r.modelo || '')}</small></span><small>${r.proxima}</small></li>`).join('')}</ul></section>
      <section data-tour="skill.memoria"><h3>Arquivos da memória</h3><p class="p suave">Lê</p><ul class="sk-arqs">${s.le.map((a) => `<li><a class="mono" href="#/memoria">${esc(a)}</a></li>`).join('') || '<li class="p suave">só o CLAUDE.md</li>'}</ul>
        <p class="p suave" style="margin-top:8px">Escreve</p><ul class="sk-arqs">${s.escreve.map((a) => `<li><a class="mono" href="#/memoria">${esc(a)}</a></li>`).join('') || '<li class="p suave">nada</li>'}</ul></section>`;
  };

  // ---- aba SKILL.md: o pipeline (3D) e o arquivo
  const legendaPipe = () => {
    const r = ultimaExec(), c = el.querySelector('#sk-pcap'); if (!c) return;
    c.innerHTML = r ? `última execução <a href="#/atividade/${r.id}">#${r.id}</a> · ${app.ESTADOS[r.estado]?.[2].toLowerCase() || r.estado}` : `última execução #${velhas[0].id} · ${ha(velhas[0].quando)}`;
  };
  const desenharMd = () => {
    const md = markdown(s), alvo = el.querySelector('#sk-md'); if (!alvo) return;
    el.querySelector('#sk-linhas').textContent = `${md.split('\n').length} linhas · ${(md.length / 1024).toFixed(1).replace('.', ',')} KB`;
    alvo.innerHTML = cru ? `<pre class="sk-cod">${md.split('\n').map((l, n) => `<span data-n="${n + 1}">${esc(l) || ' '}</span>`).join('')}</pre>` : `<article class="sk-md">${lerMd(md, esc)}</article>`;
  };
  const focarPasso = (id) => {
    if (cru) { cru = false; el.querySelectorAll('#sk-cru button').forEach((b) => b.classList.toggle('on', b.dataset.c === '0')); desenharMd(); }
    const li = el.querySelector(`#sk-md [data-p="${etapasDe(s.fluxo).findIndex((e) => e.id === id)}"]`); if (!li) return;
    li.scrollIntoView({ behavior: 'smooth', block: 'center' });
    li.classList.add('sk-alvo'); setTimeout(() => li.classList.remove('sk-alvo'), 1800);
  };
  const desenharPipeLista = () => {
    const alvo = el.querySelector('#sk-pipe-lista'); if (!alvo) return;
    const et = etapasDe(s.fluxo);
    alvo.innerHTML = et.map((x) => `<button class="item compacto" data-passo="${x.id}">${st(etapas3d().find((y) => y.id === x.id)?.estado || 'fila')}<div class="corpo"><span class="tit">${esc(x.nome)}</span>
      <div class="meta"><span>${x.deps.length ? 'depois de ' + x.deps.map((d) => et.find((y) => y.id === d).nome).join(' + ') : 'início'}</span>${x.aprova ? `<span class="rotulo feito">pede aprovação</span>` : ''}</div></div></button>`).join('');
  };
  const ligarPipe = () => {
    if (pipe) return;
    app.tres().then((t) => { const c = el.querySelector('#sk-pipe'); if (vivo && aba === 'skill' && !pipe && c && !c.hidden) pipe = t.pipeline(c, { etapas: etapas3d(), aoClicar: focarPasso }); })
      .catch(() => { modo = 'lista'; const p = el.querySelector('#sk-pipe'); if (p) { p.hidden = true; el.querySelector('#sk-pipe-lista').hidden = false; el.querySelector('#sk-modo').hidden = true; } });
  };
  const abaSkill = (corpo) => {
    corpo.innerHTML = `
      <section class="caixa" data-tour="skill.pipeline">
        <div class="caixa-cab sk-cab">${svg('fluxo')}Como ela trabalha <span class="suave p" style="font-weight:400" id="sk-pcap"></span>
          <div class="seg direita" id="sk-modo"><button class="${modo === '3d' ? 'on' : ''}" data-m="3d">${svg('cubo3')}3D</button><button class="${modo === 'lista' ? 'on' : ''}" data-m="lista">Lista</button></div></div>
        <div class="cena pipeline" id="sk-pipe" ${modo === '3d' ? '' : 'hidden'}></div>
        <div id="sk-pipe-lista" class="pipe-lista" ${modo === '3d' ? 'hidden' : ''}></div>
      </section>
      <section class="caixa" data-tour="skill.arquivo">
        <div class="caixa-cab sk-cab">${svg('file')}<span class="mono sk-caminho">.claude/skills/${esc(s.slug)}/SKILL.md</span><span class="suave p" style="font-weight:400" id="sk-linhas"></span>
          <div class="seg direita" id="sk-cru"><button class="${cru ? '' : 'on'}" data-c="0">Leitura</button><button class="${cru ? 'on' : ''}" data-c="1">Código</button></div></div>
        <div id="sk-md"></div>
      </section>`;
    legendaPipe(); desenharMd();
    desenharPipeLista();
    if (modo === '3d') ligarPipe();
  };

  // ---- aba Execuções
  const abaExec = (corpo) => {
    const vivas = execs(s);
    corpo.innerHTML = `<div class="caixa"><div class="caixa-cab"><span>${s.usos} execuções no total</span><span class="direita p suave" style="font-weight:400">as ${vivas.length + velhas.length} mais recentes</span></div>
      ${vivas.map((r) => {
        const e = r.etapas.find((x) => x.estado === 'aguardando' || x.estado === 'rodando' || x.estado === 'erro');
        return `<div class="item">${st(r.estado)}<div class="corpo"><a class="tit" href="#/atividade/${r.id}">${esc(r.titulo)}</a>
          <div class="meta"><span>#${r.id}</span><span>${GATILHO[r.gatilho] || r.gatilho}</span>
            ${r.estado === 'aguardando' ? `<span class="rotulo feito">aguarda você: ${esc(e?.aprova || '')}</span>` : r.estado === 'erro' ? `<span class="rotulo perigo">falhou em ${esc(e?.nome || '')}</span>` : r.estado === 'rodando' ? `<span class="rotulo atencao">${esc(e?.nome || 'iniciando')}</span>` : ''}</div></div>
          <div class="fim"><span class="mono some-p">${usd(r.custo)}</span><span style="min-width:88px;text-align:right">${svg('calendar')} ${ha(r.inicio)}<br>${svg('clock')} ${r.estado === 'fila' ? '—' : dur(r)}</span></div></div>`;
      }).join('')}
      ${velhas.map((v, k) => `<div class="item sk-velha">${st(v.estado)}<div class="corpo"><span class="tit">${esc(s.nome)}</span>
          <div class="meta"><span>#${v.id}</span><span>${s.rotinas.length && k % 3 ? 'rotina agendada' : 'você pediu'}</span><span class="rotulo" title="Os registros de execuções antigas são compactados">arquivada</span></div></div>
          <div class="fim"><span class="mono some-p">${usd(v.custo)}</span><span style="min-width:88px;text-align:right">${svg('calendar')} ${quando(v.quando)}<br>${svg('clock')} ${v.dur} s</span></div></div>`).join('')}</div>
      <p class="p suave">Execuções com mais de 7 dias ficam só com o resumo. <a href="#/atividade">Ver toda a atividade</a></p>`;
  };

  // ---- aba Aprendizados (no molde de commits)
  const abaAprend = (corpo) => {
    const grupos = [...new Set(s.aprendizados.map((a) => a.data))];
    corpo.innerHTML = `<div class="aviso">${svg('info', 'st neutro')}<span>Quando você corrige, edita ou recusa algo, o Claude propõe uma mudança no <code>SKILL.md</code>. Cada linha abaixo é uma dessas mudanças, e dá para desfazer.</span></div>
      ${grupos.map((g) => `<div class="sk-grupo"><div class="sk-data">${svg('branch')}Aprendizados de ${g}</div><div class="caixa">${s.aprendizados.map((a, k) => a.data !== g ? '' : `
        <div class="sk-aprend ${abertos.has(k) ? 'aberto' : ''} ${desfeitos.has(k) ? 'desfeito' : ''}">
          <div class="item"><span class="avatar p claude lead" title="Claude">${svg('sparkle')}</span>
            <div class="corpo"><button class="tit sk-msg" data-abrir="${k}">${esc(a.txt)}</button><div class="meta"><span>${esc(a.origem)}</span>${desfeitos.has(k) ? `<span class="rotulo perigo">desfeito</span>` : ''}</div></div>
            <div class="fim"><code class="some-p">${a.hash}</code><button class="btn p" data-desfazer="${k}">${desfeitos.has(k) ? 'Refazer' : 'Desfazer'}</button><button class="btn-ic nu" data-abrir="${k}" title="Ver o que mudou no SKILL.md">${svg('seta', 'sk-seta')}</button></div></div>
          <div class="sk-diff"><div class="diff"><div class="cab">.claude/skills/${esc(s.slug)}/SKILL.md · seção Regras</div>${a.menos.map((l) => `<div class="menos">${esc(l.replace(/^- /, '− ').replace(/\*\*/g, ''))}</div>`).join('')}${a.mais.map((l) => `<div class="mais">${esc(l.replace(/^- /, '+ ').replace(/\*\*/g, ''))}</div>`).join('')}</div></div>
        </div>`).join('')}</div></div>`).join('') || `<div class="caixa"><div class="vazio">${svg('branch')}<h3>Nada aprendido ainda</h3><p>Use a skill algumas vezes. Quando você corrigir algo, a mudança aparece aqui.</p></div></div>`}`;
  };

  // ---- aba Configuração
  const abaConfig = (corpo) => {
    corpo.innerHTML = `
      <section class="caixa"><div class="caixa-cab">Modelo</div><div class="caixa-corpo pilha">
        <p class="suave">Esta skill não tem modelo próprio. Quem roda escolhe: pelo chat, vale o modelo da barra; numa rotina, o modelo da rotina.</p>
        ${loja.rotinas.filter((r) => r.skill === s.nome).map((r) => `<div class="sk-campo"><div><b><a href="#/rotinas/${r.id}">${esc(r.nome)}</a></b><p class="p suave">rotina · ${esc(r.quando || '')}</p></div><span><i class="bolinha ${(r.modelo || '').toLowerCase()}"></i> ${esc(r.modelo || '')}</span></div>`).join('') || '<p class="p suave">Nenhuma rotina usa esta skill: ela só roda quando você pede.</p>'}
      </div></section>
      <section class="caixa"><div class="caixa-cab">Permissões <span class="suave p direita" style="font-weight:400">valem só para esta skill</span></div>
        ${s.perms.map((p, k) => `<div class="item compacto sk-perm">${svg(CONECTOR_IC[p.con] || 'link', 'lead')}<div class="corpo"><span class="tit">${esc(p.acao)}</span><div class="meta"><span>${esc(p.con)}</span><span id="sk-pr-${k}">${REGRAS[p.regra][2]}</span></div></div>
          <select class="entrada sk-sel" data-perm="${k}" aria-label="Regra para ${esc(p.acao)}">${Object.entries(REGRAS).map(([v, [n]]) => `<option value="${v}" ${v === p.regra ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`).join('')}
        <div class="caixa-corpo p suave" style="border-top:1px solid var(--borda-sutil)">Agir fora do LifeOS (enviar, criar, pagar) nunca fica "livre" por padrão. As regras gerais de cada conector ficam em <a href="#/config">Configurações</a>.</div></section>
      <section class="caixa"><div class="caixa-cab">Teto por execução</div><div class="caixa-corpo pilha">
        <div class="sk-campo"><div><b>Parar se passar de</b><p class="p suave">Uma execução que chega ao teto para e te avisa.</p></div>
          <label class="linha-flex"><input class="entrada mono" id="sk-teto" type="number" min="0.1" step="0.1" value="${+(s.teto / app.LIMITE * 100).toFixed(1)}" style="width:80px"> % da semana</label></div>
        <div><div class="barra"><i id="sk-teto-b"></i></div><p class="p suave" style="margin-top:6px" id="sk-teto-t"></p></div>
      </div></section>
      <section class="caixa sk-perigo"><div class="caixa-cab">Zona de perigo</div>
        <div class="item compacto"><div class="corpo"><span class="tit">Pausar a skill</span><div class="meta"><span>As rotinas que a usam param de disparar. Nada é apagado.</span></div></div><button class="btn perigo" data-zona="pausada">Pausar</button></div>
        <div class="item compacto"><div class="corpo"><span class="tit">Arquivar a skill</span><div class="meta"><span>Sai da lista e vai para <code>.claude/skills/_arquivo/</code>. Dá para trazer de volta.</span></div></div><button class="btn perigo" data-zona="arquivada">Arquivar</button></div></section>`;
    desenharTeto();
  };
  const desenharTeto = () => {
    const b = el.querySelector('#sk-teto-b'); if (!b) return;
    b.style.width = Math.min(100, s.custoMedio / s.teto * 100).toFixed(0) + '%';
    el.querySelector('#sk-teto-t').textContent = `Em média ela usa ${usd(s.custoMedio)} do limite semanal por execução: ${Math.round(s.custoMedio / s.teto * 100)}% do teto de ${usd(s.teto)}.`;
  };

  const ABAS = { skill: abaSkill, exec: abaExec, aprend: abaAprend, config: abaConfig };
  const montar = () => { pipe?.destruir(); pipe = null; desenharAbas(); const c = el.querySelector('#sk-corpo'); c.innerHTML = ''; ABAS[aba](c); };
  desenharSobre(); montar();
  const salvo = (o) => { desenharSobre(); loja.avisar(); app.toast(`${o} · salvo no <code>SKILL.md</code>`); };

  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-aba]'); if (a) { aba = a.dataset.aba; montar(); return; }
    if (e.target.closest('#sk-rodar')) { rodar(app, s); return; }
    if (e.target.closest('#sk-editar')) { pedirFrase(app, { titulo: `Editar ${s.nome}`, rotulo: 'O que deve mudar nesta skill?', exemplo: 'Não marcar nada na sexta à tarde', botao: 'Pedir ao Claude',
      nota: 'O Claude muda o <code>SKILL.md</code> e a mudança aparece em Aprendizados, onde dá para desfazer.',
      aoConfirmar: (t) => { const r = loja.criar(`Editar ${s.nome}: ${t}`, { modelo: 'Sonnet' }); r.fluxo = 'pedido avulso'; app.toast(`Pedido enviado. Aviso quando estiver pronto.`); app.ir('entregas/' + r.id); } }); return; }
    const m = e.target.closest('#sk-modo button');
    if (m) { modo = m.dataset.m; el.querySelectorAll('#sk-modo button').forEach((b) => b.classList.toggle('on', b === m)); el.querySelector('#sk-pipe').hidden = modo !== '3d'; el.querySelector('#sk-pipe-lista').hidden = modo === '3d'; if (modo === '3d') ligarPipe(); return; }
    const c = e.target.closest('#sk-cru button'); if (c) { cru = c.dataset.c === '1'; el.querySelectorAll('#sk-cru button').forEach((b) => b.classList.toggle('on', b === c)); desenharMd(); return; }
    const p = e.target.closest('[data-passo]'); if (p) { focarPasso(p.dataset.passo); return; }
    const d = e.target.closest('[data-desfazer]');
    if (d) { const k = +d.dataset.desfazer; desfeitos.has(k) ? desfeitos.delete(k) : desfeitos.add(k); abaAprend(el.querySelector('#sk-corpo')); app.toast(desfeitos.has(k) ? 'Desfeito: a regra saiu do <code>SKILL.md</code>' : 'Refeito: a regra voltou'); return; }
    const ab = e.target.closest('[data-abrir]'); if (ab) { const k = +ab.dataset.abrir; abertos.has(k) ? abertos.delete(k) : abertos.add(k); ab.closest('.sk-aprend').classList.toggle('aberto'); return; }
    const cm = e.target.closest('#sk-cmodelo button'); if (cm) { s.modelo = cm.dataset.v; el.querySelectorAll('#sk-cmodelo button').forEach((b) => b.classList.toggle('on', b === cm)); salvo(`Modelo: ${s.modelo}`); return; }
    const ce = e.target.closest('#sk-cesforco button'); if (ce) { s.esforco = ce.dataset.v; el.querySelectorAll('#sk-cesforco button').forEach((b) => b.classList.toggle('on', b === ce)); salvo(`Esforço: ${s.esforco}`); return; }
    const z = e.target.closest('[data-zona]'); if (z) app.toast(`No protótipo a skill não é ${z.dataset.zona} de verdade.`);
  });
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-perm]');
    if (sel) { const p = s.perms[+sel.dataset.perm]; p.regra = sel.value; el.querySelector(`#sk-pr-${sel.dataset.perm}`).textContent = REGRAS[p.regra][2]; app.toast(`${esc(p.acao)}: <b>${REGRAS[p.regra][0].toLowerCase()}</b>`); }
    if (e.target.id === 'sk-teto') { s.teto = Math.max(0.01, ((+e.target.value || 0) * app.LIMITE) / 100 || s.teto); desenharTeto(); app.toast(`Teto por execução: <b>${usd(s.teto)}</b>`); }
  });
  const parar = loja.em('muda', () => {
    desenharAbas();
    if (aba === 'skill') { legendaPipe(); desenharPipeLista(); pipe?.atualizar(etapas3d()); } else if (aba === 'exec') abaExec(el.querySelector('#sk-corpo'));
  });
  return () => { vivo = false; parar(); pipe?.destruir(); };
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'skills', area: 'skills', titulo: null, render: lista,
    tour: {
      nome: 'Skills',
      resumo: 'A lista do que o Claude sabe fazer por você. Cada skill é um arquivo `SKILL.md` que ele segue passo a passo. Abra para achar uma skill, rodar pelo chat, ver como ela trabalha ou pedir uma nova. A skill diz **o que** fazer: o modelo é de quem roda (o chat ou a rotina).',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Alterna entre Visão geral, Skills, Rotinas, Atividade e Insights. Atalho desta tela: `g` e depois `s`.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="skills.nova"]', titulo: 'Nova skill', tipo: ['B'], voce: 'Abre a janela "Nova skill": descreva em uma frase o que ela deve fazer (ou clique numa das ideias prontas, que preenchem o campo) e confirme em "Criar com o Claude". Esc, o × ou um clique fora fecham sem criar; com o campo vazio nada acontece.', claude: 'Escreve o SKILL.md, faz uma rodada de teste sem agir fora do LifeOS e te mostra. A skill só entra em uso depois que você olhar.', como: 'vira uma execução de `/criar-skill`; o app te leva para a entrega dela, e o passo a passo fica em Atividade' },
        { sel: '[data-tour="skills.busca"]', titulo: 'Busca', tipo: ['A'], voce: 'Digite para filtrar a lista na hora: a busca olha o nome, a descrição e os conectores. Se nada bater, aparece o botão "Criar “o que você digitou”", que pede a skill ao Claude com esse texto.', claude: 'Nada: é um filtro. Só entra em cena se você clicar em Criar.', experimente: 'Digite o nome de um conector, como "gmail".' },
        { sel: '[data-tour="skills.ordem"]', titulo: 'Ordem da lista', tipo: ['A'], voce: 'Abre o menu "Ordenar por": Mais usadas (o padrão), Usadas há pouco ou Nome. O ✓ marca a ordem atual. A escolha vale enquanto você está nesta tela.', claude: 'Nada: é só a ordem.' },
        { sel: '[data-tour="skills.lista"]', titulo: 'As skills', tipo: ['A', 'B'], voce: 'O cabeçalho conta quantas skills a lista mostra agora. Cada linha é uma skill; o gráfico à direita são os usos por semana, nas últimas 12.', claude: 'Quando você roda uma skill (ou uma rotina dispara), ele segue o SKILL.md dela, passo a passo.', como: 'cada skill é a pasta `.claude/skills/<nome>/` com um `SKILL.md`' },
        { sel: '[data-tour="skills.linha"]', titulo: 'O que cada linha mostra', tipo: ['A'], voce: 'O nome é o comando (clique para abrir a página da skill). Ao lado, "pede aprovação" (ela tem uma etapa que age fora do LifeOS: quando uma rotina ou uma tarefa a dispara, ela para e espera o seu ok) e "rotina" (alguma rotina a dispara sozinha). Embaixo: a descrição, quantas vezes rodou, os conectores que usa (ou "só a memória") e a última execução, com estado, número (abre em Atividade) e há quanto tempo.', claude: 'Nada: são os dados da skill.', experimente: 'Clique no nome de uma skill.' },
        { sel: '[data-tour="skills.rodar"]', titulo: 'Rodar', tipo: ['B'], voce: 'Clique para abrir o chat flutuante já com `/nome-da-skill ` escrito. Complete o pedido se quiser e envie com Enter. Nada roda só com o clique.', claude: 'Roda a skill no modelo que estiver escolhido no chat: a skill não tem modelo próprio. Como foi você que pediu, o pedido já é o ok: ela não para em Aprovações. O resultado chega em Entregas.', como: 'o envio vira `claude -p "/<nome> …"` no modelo do chat', experimente: 'Clique em Rodar e veja o chat, embaixo.' },
        { sel: '[data-tour="skills.modelos"]', titulo: 'E o modelo?', tipo: ['A'], voce: 'Entende quem escolhe o modelo: a skill diz o que fazer; no chat vale o modelo da barra do chat, e numa rotina, o modelo da rotina. Embaixo, o total de execuções de todas as skills e o uso médio por execução, em % do limite semanal do plano.', claude: 'Roda a skill no modelo de quem chamou.' },
        { sel: '[data-tour="skills.sugestoes"]', titulo: 'Sugestões do Claude', tipo: ['C', 'B'], voce: 'Decide se quer transformar em skill algo que você pede sempre. "Criar" pede a skill na hora, sem abrir a janela.', claude: 'Repara nos pedidos avulsos que se repetem e sugere, com o motivo. Só cria se você clicar em Criar.' },
        { sel: '[data-tour="skills.onde"]', titulo: 'Onde ficam', tipo: ['A'], voce: 'Lembra que cada skill é um arquivo de texto em `.claude/skills/<nome>/SKILL.md`, dentro da pasta do LifeOS: dá para ler, editar e versionar fora do app.', claude: 'Lê esse arquivo antes de cada execução.' },
        { sel: '[data-tour="topo.comando"]', titulo: 'O chat: onde a skill roda', tipo: ['B'], voce: 'É para cá que "Rodar" te leva. Digitar `/` aqui também lista as skills (↑ ↓ escolhem, Enter ou Tab completam). O botão do modelo, à direita, define com qual modelo este pedido roda.', claude: 'Executa a skill e avisa aqui quando o resultado chega em Entregas.' },
      ],
    } },
  { classe: 'tela-cheia', rota: 'skills/:nome', area: 'skills', titulo: (p) => ['/' + p.nome], render: detalhe,
    tour: {
      nome: 'Uma skill',
      resumo: 'A página de uma skill, no molde de um repositório: o arquivo que o Claude segue (SKILL.md), as vezes que ela rodou, o que ele aprendeu com você e a configuração (permissões e teto). A skill não guarda modelo: quem roda escolhe.',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Volta para a lista em "Skills" ou vai para outra parte.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="skill.topo"]', titulo: 'A skill', tipo: ['A'], voce: 'Confere o nome (é o comando que você digita no chat) e a descrição de uma linha.', claude: 'Usa a descrição para saber quando esta skill serve para um pedido seu.' },
        { sel: '[data-tour="skill.rodar"]', titulo: 'Rodar', tipo: ['B'], voce: 'Abre o chat flutuante já com `/nome ` escrito. Complete se quiser e envie com Enter.', claude: 'Roda a skill no modelo escolhido no chat. O resultado chega em Entregas; o passo a passo aparece na aba Execuções e em Atividade.', experimente: 'Clique em Rodar, envie e acompanhe o pipeline abaixo mudar de cor.' },
        { sel: '[data-tour="skill.editar"]', titulo: 'Editar com o Claude', tipo: ['B'], voce: 'Abre uma janela: escreva em português o que deve mudar ("não marcar nada na sexta à tarde") e confirme em "Pedir ao Claude". Você não edita o arquivo à mão aqui.', claude: 'Muda o SKILL.md e registra a mudança em Aprendizados, onde dá para desfazer.', como: 'vira uma execução avulsa; o app te leva para a entrega dela' },
        { sel: '[data-tour="skill.abas"]', titulo: 'As abas da skill', tipo: ['A'], voce: 'Troca entre SKILL.md (como ela trabalha e o arquivo), Execuções, Aprendizados e Configuração. Os números são quantas execuções e quantos aprendizados há.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="skill.pipeline"]', titulo: 'Como ela trabalha', tipo: ['A'], voce: 'Vê as etapas da skill e a ordem: o que roda em paralelo e a etapa que age fora do LifeOS (onde ela para e pede o seu ok quando é uma rotina que dispara; num pedido seu, passa direto). As cores são da última execução (verde concluída, âmbar rodando, cinza na fila, vermelho falhou, roxo aguardando você). Em "3D", arraste para girar e clique numa etapa; em "Lista", clique na linha: os dois levam ao passo correspondente no arquivo abaixo. No celular abre em Lista.', claude: 'Percorre essas etapas da esquerda para a direita toda vez que a skill roda.', experimente: 'Clique numa etapa do pipeline.' },
        { sel: '[data-tour="skill.arquivo"]', titulo: 'O SKILL.md', tipo: ['A', 'B'], voce: 'Lê o que a skill faz: quando usar, os passos, as regras, exemplos e os arquivos que lê e escreve. "Leitura" mostra o texto formatado; "Código", o arquivo cru com números de linha. Ao lado do caminho vêm o número de linhas e o tamanho.', claude: 'Lê este arquivo antes de cada execução e segue o que está escrito. As regras vêm do que ele aprendeu com as suas correções.', como: 'o cabeçalho do arquivo (frontmatter) tem só `name` e `description`: sem modelo, que é de quem roda', experimente: 'Clique em "Código".' },
        { sel: '[data-tour="skill.aba-exec"]', titulo: 'Aba Execuções', tipo: ['B', 'C'], voce: 'Abre a lista das vezes que esta skill rodou: estado, número, quem disparou (você ou uma rotina), a etapa em que está ou falhou, quanto do limite da semana usou, quando e quanto durou. As recentes abrem em Atividade; as marcadas "arquivada" (mais de 7 dias) ficam só com o resumo.', claude: 'Cada linha é uma vez que ele seguiu este SKILL.md.' },
        { sel: '[data-tour="skill.aba-aprend"]', titulo: 'Aba Aprendizados', tipo: ['A', 'C'], voce: 'Abre o histórico de mudanças que o Claude fez na skill, por data. Clique no texto ou na seta para ver o antes e o depois no SKILL.md; "Desfazer" tira a regra (e "Refazer" a traz de volta).', claude: 'Quando você corrige, edita ou recusa algo, ele propõe uma mudança no SKILL.md e a registra aqui, com a origem.', como: 'cada aprendizado é uma mudança versionada do arquivo (como um commit)' },
        { sel: '[data-tour="skill.aba-config"]', titulo: 'Aba Configuração', tipo: ['A'], voce: 'Abre quatro blocos. Modelo: só informa que a skill não tem modelo e lista as rotinas que a usam, cada uma com o seu. Permissões: para cada ação, escolha Livre (faz sem perguntar), Pede aprovação (para e espera o seu ok) ou Nunca (bloqueado nesta skill). Teto por execução: em % do limite da semana. Zona de perigo: pausar ou arquivar a skill.', claude: 'Respeita as permissões e o teto em toda execução desta skill: no que pede aprovação ele para; ao chegar no teto, para e avisa.', experimente: 'Abra Configuração e mude uma permissão.' },
        { sel: '[data-tour="skill.resumo"]', titulo: 'Sobre', tipo: ['A'], voce: 'Confere que ela roda no modelo de quem chama (o do chat ou o da rotina), quantas vezes já rodou, quanto do limite da semana usa por execução, em média, e quando foi criada.', claude: 'Nada: são os dados da skill.' },
        { sel: '[data-tour="skill.conectores"]', titulo: 'Conectores', tipo: ['A'], voce: 'Vê quais conectores (agenda, e-mail, banco…) esta skill pode usar. Sem nenhum, ela só lê e escreve na memória.', claude: 'Só toca nos conectores listados aqui, e dentro das permissões da aba Configuração.' },
        { sel: '[data-tour="skill.dispara"]', titulo: 'Quem dispara', tipo: ['A', 'C'], voce: 'Vê quem pode rodar a skill: você (pelo chat) e as rotinas que a usam, cada uma com o seu modelo e a próxima vez. O nome da rotina abre a página dela.', claude: 'Nas rotinas listadas, roda sozinho no horário, com o modelo da rotina.' },
        { sel: '[data-tour="skill.memoria"]', titulo: 'Arquivos da memória', tipo: ['A'], voce: 'Confere o que ela lê e o que ela escreve na memória. Cada caminho leva para a Memória.', claude: 'Só lê e escreve nos arquivos listados aqui (além do CLAUDE.md da área).' },
        { sel: '[data-tour="topo.comando"]', titulo: 'O chat: onde a skill roda', tipo: ['B'], voce: 'É para cá que "Rodar" te leva. O botão do modelo, à direita, define com qual modelo este pedido roda.', claude: 'Executa a skill e avisa aqui quando o resultado chega em Entregas.' },
      ],
    } },
];
