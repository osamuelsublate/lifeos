// Atividade: as execuções do Claude Code, no formato do GitHub Actions — lista com filtros e a página de cada execução
// (resumo, aprovação, pipeline 3D, registros por etapa).
const GATILHO = { rotina: 'rotina agendada', tarefa: 'de uma tarefa', 'você': 'você pediu' };
const marcarPasso = (k) => { try { const s = JSON.parse(localStorage.getItem('lifeos-passos') || '{}'); if (!s[k]) { s[k] = 1; localStorage.setItem('lifeos-passos', JSON.stringify(s)); document.dispatchEvent(new CustomEvent('lifeos:passos')); } } catch { /* ok */ } };

// ------------------------------------------------------------------ lista
function lista(el, app) {
  const { loja, svg, st, ha, dur, usd, esc } = app;
  let filtro = { fluxo: null, estado: null, q: '' };
  el.innerHTML = `
    <div class="colunas esq">
      <aside data-tour="ativ.fluxos"><nav class="menu-lat" id="at-menu"></nav></aside>
      <div>
        <div class="titulo-pag"><h1 id="at-tit">Todas as execuções</h1>
          <div class="acoes"><button class="btn pri" id="at-novo" data-tour="ativ.novo">${svg('sparkle')}Novo pedido</button></div></div>
        <div class="filtros" data-tour="ativ.filtros">
          <label class="campo" data-tour="ativ.busca">${svg('search')}<input id="at-q" placeholder="Filtrar execuções" autocomplete="off"></label>
          <div class="seg" id="at-estado" data-tour="ativ.estado">
            <button class="on" data-e="">Todas<sup class="pot" data-pot=""></sup></button><button data-e="rodando">Rodando<sup class="pot" data-pot="rodando"></sup></button><button data-e="aguardando">Aguardando você<sup class="pot" data-pot="aguardando"></sup></button><button data-e="erro">Falhas<sup class="pot" data-pot="erro"></sup></button>
          </div>
        </div>
        <div class="caixa" data-tour="ativ.lista"><div class="caixa-cab"><span id="at-n"></span></div><div id="at-lista"></div></div>
      </div>
    </div>`;
  const desenhar = () => {
    const fl = [...new Set(loja.execucoes.map((r) => r.fluxo))];
    const sk = fl.filter((f) => f.startsWith('/')), ro = fl.filter((f) => !f.startsWith('/'));
    const item = (f, nome, ic) => `<button class="${filtro.fluxo === f ? 'on' : ''}" data-f="${f ?? ''}">${svg(ic)}<span class="t">${esc(nome)}</span></button>`;
    el.querySelector('#at-menu').innerHTML = item(null, 'Todas as execuções', 'play') + '<h4>Skills</h4>' + sk.map((f) => item(f, f, 'zap')).join('') + '<h4>Rotinas e pedidos</h4>' + ro.map((f) => item(f, f, 'clock')).join('');
    const vis = loja.execucoes.filter((r) => (!filtro.fluxo || r.fluxo === filtro.fluxo)
      && (!filtro.estado || r.estado === filtro.estado || (filtro.estado === 'rodando' && r.estado === 'fila'))
      && (!filtro.q || (r.titulo + r.id + r.modelo).toLowerCase().includes(filtro.q)));
    // a contagem em potência de cada estado, dentro da skill/rotina e da busca escolhidas
    const base = loja.execucoes.filter((r) => (!filtro.fluxo || r.fluxo === filtro.fluxo) && (!filtro.q || (r.titulo + r.id + r.modelo).toLowerCase().includes(filtro.q)));
    const COR = { rodando: 'atencao', aguardando: 'feito', erro: 'perigo' };
    el.querySelectorAll('#at-estado [data-pot]').forEach((s) => {
      const k = s.dataset.pot, n = base.filter((r) => !k || r.estado === k || (k === 'rodando' && r.estado === 'fila')).length;
      s.textContent = n; s.className = 'pot ' + (n ? COR[k] || '' : 'zero');
      s.title = `${n} ${n === 1 ? 'execução' : 'execuções'}`;
    });
    el.querySelector('#at-tit').textContent = filtro.fluxo || 'Todas as execuções';
    el.querySelector('#at-n').textContent = `${vis.length} ${vis.length === 1 ? 'execução' : 'execuções'}`;
    el.querySelector('#at-lista').innerHTML = vis.map((r, k) => {
      const e = r.etapas.find((x) => x.estado === 'aguardando' || x.estado === 'rodando' || x.estado === 'erro');
      return `<div class="item"${k ? '' : ' data-tour="ativ.linha"'}>${st(r.estado)}<div class="corpo"><a class="tit" href="#/atividade/${r.id}">${esc(r.titulo)}</a>
          <div class="meta"><span><b>${esc(r.fluxo)}</b> #${r.id}</span><span>${GATILHO[r.gatilho] || r.gatilho}</span>
            ${r.estado === 'aguardando' ? `<span class="rotulo feito">aguarda você: ${esc(e?.aprova || '')}</span>` : r.estado === 'erro' ? `<span class="rotulo perigo">falhou em ${esc(e?.nome || '')}</span>` : r.estado === 'rodando' ? `<span class="rotulo atencao">${esc(e?.nome || 'iniciando')}</span>` : ''}
            ${r.nota ? `<span class="rotulo marca">${esc(r.nota)}</span>` : ''}</div></div>
        <div class="fim"><span class="some-p"><i class="bolinha ${r.modelo.toLowerCase()}"></i> ${r.modelo}</span><span class="mono some-p">${usd(r.custo)}</span>
          <span style="min-width:88px;text-align:right">${svg('calendar')} ${ha(r.inicio)}<br>${svg('clock')} ${r.estado === 'fila' ? '—' : dur(r)}</span></div></div>`;
    }).join('') || `<div class="vazio">${svg('search')}<h3>Nenhuma execução</h3><p>Nada bate com esse filtro.</p></div>`;
  };
  desenhar();
  el.addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]'); if (f) { filtro.fluxo = f.dataset.f || null; desenhar(); return; }
    const s = e.target.closest('#at-estado button'); if (s) { filtro.estado = s.dataset.e || null; el.querySelectorAll('#at-estado button').forEach((b) => b.classList.toggle('on', b === s)); desenhar(); return; }
    if (e.target.closest('#at-novo')) app.abrirPaleta();
  });
  el.querySelector('#at-q').addEventListener('input', (e) => { filtro.q = e.target.value.trim().toLowerCase(); desenhar(); });
  return loja.em('muda', desenhar);
}

// ------------------------------------------------------------------ uma execução
function execucao(el, app) {
  const { loja, svg, st, ha, dur, usd, esc, params } = app;
  const r = loja.exec(params.id);
  if (!r) { el.innerHTML = `<div class="caixa"><div class="vazio">${svg('search')}<h3>Execução #${esc(params.id)} não existe</h3><a class="btn" href="#/atividade">Ver todas</a></div></div>`; return null; }
  marcarPasso('pipeline');
  let aberto = new Set(), modo = innerWidth < 640 ? 'lista' : '3d', pipe = null, vivo = true; // no celular os rótulos do 3D se atropelam
  el.innerHTML = `
    <div class="titulo-pag" data-tour="exec.topo"><span id="ex-st" class="st-g"></span><h1>${esc(r.titulo)} <span class="n">#${r.id}</span></h1>
      <div class="acoes" id="ex-acoes" data-tour="exec.acoes"></div></div>
    <div class="resumo-exec caixa" id="ex-resumo" data-tour="exec.resumo"></div>
    <div id="ex-aviso" data-tour="exec.aprovacao"></div>
    <section class="caixa" data-tour="exec.pipeline">
      <div class="caixa-cab">${svg('fluxo')}Pipeline <span class="suave p" style="font-weight:400" id="ex-prog"></span>
        <div class="seg direita" id="ex-modo"><button class="${modo === '3d' ? 'on' : ''}" data-m="3d">${svg('cubo3')}3D</button><button class="${modo === 'lista' ? 'on' : ''}" data-m="lista">Lista</button></div></div>
      <div class="cena pipeline" id="ex-pipe" ${modo === '3d' ? '' : 'hidden'}></div>
      <div id="ex-pipe-lista" class="pipe-lista" ${modo === 'lista' ? '' : 'hidden'}></div>
    </section>
    <div class="colunas" style="margin-top:24px">
      <section data-tour="exec.registros">
        <div class="sec-tit">Registros por etapa</div>
        <div class="log" id="ex-log"></div>
      </section>
      <aside class="lateral">
        <section data-tour="exec.comando"><h3>Comando equivalente</h3>
          <div class="cmd-box"><code id="ex-cmd"></code><button class="btn-ic nu" id="ex-copiar" title="Copiar">${svg('copy')}</button></div>
          <p class="p suave" style="margin-top:8px">É isto que o servidor local roda no seu computador para esta execução.</p></section>
        <section data-tour="exec.arquivos"><h3>Arquivos tocados</h3><ul class="mini-lista" id="ex-arq"></ul></section>
        <section data-tour="exec.uso"><h3>Uso</h3><dl class="pares" id="ex-uso"></dl></section>
      </aside>
    </div>`;
  const etapas3d = () => r.etapas.map((e) => ({ id: e.id, nome: e.nome, estado: e.estado, dur: e.estado === 'fila' ? '' : e.aprova ? '' : `${e.t} s`, deps: e.deps }));
  // a altura da cena acompanha o grafo: uma fila só pede menos quadro do que três etapas em paralelo
  const nivel = {}, prof = (e) => (nivel[e.id] ??= e.deps.length ? 1 + Math.max(...e.deps.map((d) => prof(r.etapas.find((x) => x.id === d)))) : 0);
  const porNivel = {}; r.etapas.forEach((e) => { porNivel[prof(e)] = (porNivel[prof(e)] || 0) + 1; });
  el.querySelector('#ex-pipe').style.height = 150 + Math.max(...Object.values(porNivel)) * 60 + 'px';
  const cmd = `claude -p "${r.titulo.replace(/"/g, '\\"')}" --model ${r.modelo.toLowerCase()} --output-format stream-json`;

  const desenhar = () => {
    const [, cls, nome] = app.ESTADOS[r.estado] || app.ESTADOS.fila;
    el.querySelector('#ex-st').innerHTML = `<span class="estado ${cls.split(' ')[0]}">${svg(app.ESTADOS[r.estado]?.[0] || 'pontoc', cls.includes('gira') ? 'gira' : '')}${nome}</span>`;
    const vivoRun = ['rodando', 'fila', 'aguardando'].includes(r.estado);
    el.querySelector('#ex-acoes').innerHTML = (r.entrega ? `<a class="btn pri" href="#/entregas/${r.id}">${svg('box')}Ver o resultado</a>` : '') + (vivoRun ? `<button class="btn perigo" data-a="cancelar">${svg('x')}Cancelar</button>` : `<button class="btn" data-a="reexecutar">${svg('repetir')}Reexecutar</button>`);
    const feitas = r.etapas.filter((e) => e.estado === 'feito').length;
    el.querySelector('#ex-prog').textContent = `${feitas} de ${r.etapas.length} etapas`;
    el.querySelector('#ex-resumo').innerHTML = [
      ['Origem', `${svg(r.gatilho === 'rotina' ? 'clock' : 'user')} ${GATILHO[r.gatilho] || r.gatilho} · ${ha(r.inicio)}`],
      ['Fluxo', (() => { const rot = loja.rotinas.find((x) => x.nome === r.fluxo); return r.fluxo.startsWith('/') ? `<a href="#/skills/${encodeURIComponent(r.fluxo.slice(1))}">${esc(r.fluxo)}</a>` : rot ? `<a href="#/rotinas/${rot.id}">${esc(r.fluxo)}</a>` : esc(r.fluxo); })()],
      ['Modelo', `<i class="bolinha ${r.modelo.toLowerCase()}"></i> ${r.modelo} · esforço ${r.esforco}`],
      ['Duração', r.estado === 'fila' ? '—' : dur(r)], ['Uso do plano', `<span class="mono" title="do limite da semana">${usd(r.custo)}</span>`],
    ].map(([k, v]) => `<div><span class="p suave">${k}</span><div>${v}</div></div>`).join('');
    const e = r.etapas.find((x) => x.estado === 'aguardando');
    el.querySelector('#ex-aviso').innerHTML = e ? `
      <div class="aviso feito aprov">${svg('relc', 'st feito')}
        <div style="flex:1;min-width:0"><b>O Claude parou e espera o seu ok: ${esc(e.aprova)}</b>
          <div class="p suave">Agir fora do LifeOS (enviar, criar, pagar) sempre passa por você. Nada foi feito ainda.</div>
          ${r.rascunho ? `<pre class="rascunho" id="ex-rasc">${esc(r.rascunho)}</pre>` : ''}</div>
        <div class="acoes"><button class="btn" data-a="recusar">Recusar</button>${r.rascunho ? `<button class="btn" data-a="editar">Editar</button>` : ''}<button class="btn ok" data-a="aprovar">${svg('check')}Aprovar</button></div></div>` : '';
    el.querySelector('#ex-log').innerHTML = r.etapas.map((x, k) => `
      <div class="log-passo ${aberto.has(x.id) || x.estado === 'rodando' || x.estado === 'erro' || x.estado === 'aguardando' ? 'aberto' : ''}" data-etapa="${x.id}">
        <button>${svg('seta', 'seta')}${st(x.estado)}<span>${esc(x.nome)}</span><span class="dur">${x.estado === 'fila' ? '' : x.aprova ? '' : x.t + ' s'}</span></button>
        <pre>${x.linhas.map((l, n) => `<span data-n="${n + 1}" class="${l.startsWith('$') || l.startsWith('mcp__') || l.startsWith('cron') ? 'cmd' : l.startsWith('+') || l.includes('aprovado') ? 'ok' : /erro|parado|recusado/.test(l) ? 'av' : ''}">${esc(l)}</span>`).join('') || '<span data-n="" class="fraco">ainda não começou</span>'}</pre>
      </div>`).join('');
    el.querySelector('#ex-cmd').textContent = cmd;
    el.querySelector('#ex-arq').innerHTML = r.arquivos.length ? r.arquivos.map((a) => `<li>${svg('file')}<span class="mono">${esc(a)}</span></li>`).join('') : '<li class="suave p">Nenhum arquivo escrito ainda.</li>';
    el.querySelector('#ex-uso').innerHTML = `<dt>Tokens</dt><dd class="mono">${(r.tokens / 1000).toFixed(1).replace('.', ',')}K</dd><dt>Uso do plano</dt><dd class="mono">${usd(r.custo)} da semana</dd><dt>Teto</dt><dd class="mono">${usd(Math.max(0.5, r.custoAlvo * 4))}</dd>`;
    el.querySelector('#ex-pipe-lista').innerHTML = r.etapas.map((x) => `<button class="item compacto" data-ir="${x.id}">${st(x.estado)}<div class="corpo"><span class="tit">${esc(x.nome)}</span><div class="meta"><span>${x.deps.length ? 'depois de ' + x.deps.map((d) => r.etapas.find((y) => y.id === d).nome).join(' + ') : 'início'}</span></div></div></button>`).join('');
    pipe?.atualizar(etapas3d());
  };
  const abrirEtapa = (id) => {
    aberto.add(id); desenhar();
    el.querySelector(`[data-etapa="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  desenhar();
  app.tres().then((t) => { if (vivo) pipe = t.pipeline(el.querySelector('#ex-pipe'), { etapas: etapas3d(), aoClicar: abrirEtapa }); })
    .catch(() => { el.querySelector('#ex-pipe').hidden = true; el.querySelector('#ex-pipe-lista').hidden = false; el.querySelector('#ex-modo').hidden = true; });

  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'aprovar') { loja.aprovar(r.id); marcarPasso('aprovar'); app.toast('Aprovado. O Claude segue de onde parou.'); }
    else if (a === 'recusar') { loja.recusar(r.id); app.toast('Recusado. Nada foi enviado.'); }
    else if (a === 'editar') { const p = el.querySelector('#ex-rasc'); p.contentEditable = 'true'; p.focus(); p.addEventListener('blur', () => { r.rascunho = p.textContent; app.toast('Rascunho atualizado'); }, { once: true }); }
    else if (a === 'cancelar') { loja.cancelar(r.id); app.toast('Execução cancelada'); }
    else if (a === 'reexecutar') { const n = loja.reexecutar(r.id); app.toast(`Nova execução <b>#${n.id}</b>`); app.ir('atividade/' + n.id); }
    const m = e.target.closest('#ex-modo button');
    if (m) { modo = m.dataset.m; el.querySelectorAll('#ex-modo button').forEach((b) => b.classList.toggle('on', b === m)); el.querySelector('#ex-pipe').hidden = modo !== '3d'; el.querySelector('#ex-pipe-lista').hidden = modo === '3d'; }
    const p = e.target.closest('.log-passo > button');
    if (p) { const id = p.parentElement.dataset.etapa; aberto.has(id) ? aberto.delete(id) : aberto.add(id); p.parentElement.classList.toggle('aberto'); }
    const irE = e.target.closest('[data-ir]'); if (irE) abrirEtapa(irE.dataset.ir);
    if (e.target.closest('#ex-copiar')) { navigator.clipboard?.writeText(cmd).catch(() => {}); app.toast('Comando copiado'); }
  });
  const parar = loja.em('muda', desenhar);
  return () => { vivo = false; parar(); pipe?.destruir(); };
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'atividade', area: 'atividade', titulo: null, render: lista,
    tour: {
      nome: 'Atividade',
      resumo: 'O registro de controle: tudo que o Claude rodou, está rodando ou vai rodar, com quem disparou, o modelo, quanto do plano usou e a duração. Os resultados em si ficam em Entregas; venha aqui para achar uma falha ou conferir como algo foi feito.',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Alterna entre Visão geral, Skills, Rotinas, Atividade e Insights. Atalho desta tela: `g` e depois `a`.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="ativ.fluxos"]', titulo: 'Filtrar por skill ou rotina', tipo: ['A'], voce: 'Escolhe uma skill (os nomes com `/`) ou uma rotina ou tipo de pedido para ver só as execuções dela; o título da página passa a ser esse nome. "Todas as execuções" tira o filtro. Só aparece aqui o que já rodou alguma vez.', claude: 'Nada: é um filtro.' },
        { sel: '[data-tour="ativ.novo"]', titulo: 'Novo pedido', tipo: ['B'], voce: 'Leva o cursor ao chat flutuante (o mesmo que a tecla `/`). Escreva o pedido e envie com Enter.', claude: 'O pedido vira uma execução nova, no topo desta lista, no modelo escolhido no chat.' },
        { sel: '[data-tour="ativ.busca"]', titulo: 'Busca', tipo: ['A'], voce: 'Digite para filtrar na hora pelo título, pelo número ou pelo modelo da execução. Soma com os outros dois filtros.', claude: 'Nada: é um filtro.', experimente: 'Digite "opus".' },
        { sel: '[data-tour="ativ.estado"]', titulo: 'Filtro por estado', tipo: ['A'], voce: 'Escolhe Todas, Rodando (inclui as que estão na fila), Aguardando você ou Falhas. O número pequeno em cada botão conta quantas há, já dentro da skill ou rotina e da busca escolhidas.', claude: 'Nada: é um filtro. Os números mudam sozinhos enquanto ele trabalha.', experimente: 'Clique em "Aguardando você".' },
        { sel: '[data-tour="ativ.lista"]', titulo: 'As execuções', tipo: ['B', 'C'], voce: 'Lê a lista, da mais recente para a mais antiga; o cabeçalho conta quantas o filtro deixou. Se nada bater, a lista avisa "Nenhuma execução".', claude: 'Cada linha é uma vez que ele trabalhou. As de rotina ele fez sozinho; as outras, você pediu (direto ou por uma tarefa). Roda no máximo duas ao mesmo tempo: as demais esperam na fila.', como: 'cada execução é um `claude -p` que o servidor local acompanha' },
        { sel: '[data-tour="ativ.linha"]', titulo: 'O que cada linha mostra', tipo: ['A'], voce: 'O ícone é o estado (concluída, rodando, na fila, falhou, aguardando você ou cancelada). O título abre a página da execução. Embaixo: a skill ou rotina e o número, quem disparou (rotina agendada, de uma tarefa ou você pediu) e, conforme o estado, a etapa em que está, onde falhou ou o que espera de você. À direita: o modelo, quanto do limite da semana usou, quando começou e quanto durou.', claude: 'Atualiza a linha a cada segundo enquanto a execução anda.', experimente: 'Clique no título de uma execução para abrir o pipeline.' },
        { sel: '[data-tour="topo.comando"]', titulo: 'O chat com o Claude', tipo: ['B'], voce: 'É para cá que "Novo pedido" te leva. O botão do modelo define com qual modelo o pedido roda.', claude: 'Avisa aqui quando o pedido fica pronto, com o link para o resultado em Entregas.' },
      ],
    } },
  { classe: 'tela-cheia', rota: 'atividade/:id', area: 'atividade', titulo: (p) => [`#${p.id}`], render: execucao,
    tour: {
      nome: 'Uma execução',
      resumo: 'A página de uma vez que o Claude trabalhou: o que ele fez, em que ordem, quanto do plano usou e, se precisar, o que espera de você. Tudo se atualiza sozinho enquanto ela roda.',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Volta para a lista em "Atividade" ou vai para outra parte.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="exec.topo"]', titulo: 'Estado e título', tipo: ['A'], voce: 'Confere o estado (Concluída, Rodando, Na fila, Falhou, Aguardando você ou Cancelada), o que foi pedido e o número da execução.', claude: 'Muda o estado conforme avança.' },
        { sel: '[data-tour="exec.acoes"]', titulo: 'Ver o resultado, cancelar, reexecutar', tipo: ['A', 'B'], voce: '"Ver o resultado" abre a entrega desta execução (aparece quando já há o que mostrar). Enquanto ela está na fila, rodando ou aguardando você, "Cancelar" a interrompe na hora. Depois de terminada, "Reexecutar" cria uma execução nova, igual e com a mesma origem, e te leva até ela.', claude: 'Ao cancelar, para onde estava e nada mais é feito. Ao reexecutar, faz tudo de novo, do início, com o mesmo modelo; o que era de rotina para de novo em Aprovações.', como: 'cancelar encerra o processo `claude -p`; reexecutar dispara outro' },
        { sel: '[data-tour="exec.resumo"]', titulo: 'Resumo', tipo: ['A'], voce: 'Confere quem disparou e quando, qual skill ou rotina (o link abre a página dela; num pedido avulso é só o texto), o modelo e o esforço, a duração e o uso do plano até agora, em % do limite da semana.', claude: 'Nada: são os dados da execução.' },
        { sel: '[data-tour="exec.aprovacao"]', titulo: 'A parada de aprovação', tipo: ['B', 'C'], voce: 'Só aparece quando ele parou, o que acontece nas execuções de rotina ou de tarefa (num pedido seu, o pedido já é o ok e a etapa passa direto). Você lê o que o Claude quer fazer (e o rascunho, se houver) e decide: Aprovar (ele segue de onde parou), Editar (o rascunho vira um campo de texto; clique fora para guardar) ou Recusar (a execução é cancelada e nada sai do LifeOS).', claude: 'Fica parado até a sua resposta. Só depois do ok ele envia, cria ou paga.', como: 'a permissão marca a ação como "pede aprovação"; o servidor segura a execução. A mesma pendência aparece em Aprovações' },
        { sel: '[data-tour="exec.pipeline"]', titulo: 'Pipeline', tipo: ['A'], voce: 'Vê as etapas e a ordem: o que rodou em paralelo, o que já terminou (verde), o que está rodando (âmbar), o que falhou (vermelho), o que espera você (roxo) e o que está na fila (cinza). O cabeçalho conta as etapas concluídas. Em "3D", arraste para girar e clique numa etapa; em "Lista" (a versão em texto, padrão no celular), clique na linha: os dois abrem os registros daquela etapa.', claude: 'Percorre as etapas da esquerda para a direita. As que não dependem uma da outra rodam ao mesmo tempo.', experimente: 'Clique em uma etapa do pipeline.' },
        { sel: '[data-tour="exec.registros"]', titulo: 'Registros por etapa', tipo: ['A'], voce: 'Clique numa etapa para abrir ou fechar o que aconteceu nela, linha por linha. As etapas rodando, com falha ou aguardando você já vêm abertas. À direita de cada uma, a duração.', claude: 'Escreve aqui cada passo: o que leu, qual ferramenta chamou (em azul), o que gravou (em verde) e onde parou ou errou (em âmbar).', como: 'saída de `--output-format stream-json`, uma linha por evento' },
        { sel: '[data-tour="exec.comando"]', titulo: 'Comando equivalente', tipo: ['A'], voce: 'Copia (no botão ao lado) o comando para rodar a mesma coisa no terminal, se quiser.', claude: 'É exatamente assim que ele é chamado, com o modelo desta execução.' },
        { sel: '[data-tour="exec.arquivos"]', titulo: 'Arquivos tocados', tipo: ['A'], voce: 'Vê quais arquivos da memória esta execução escreveu. Enquanto não há nenhum, a lista diz "Nenhum arquivo escrito ainda".', claude: 'Grava o resultado na memória para usar de novo depois.' },
        { sel: '[data-tour="exec.uso"]', titulo: 'Uso', tipo: ['A'], voce: 'Confere os tokens consumidos, o uso do plano (em % do limite da semana, nunca em dinheiro) e o teto desta execução.', claude: 'Se a execução chegar ao teto, ele para e avisa.', como: 'o uso vem da contagem de tokens que o Claude Code informa' },
      ],
    } },
];
