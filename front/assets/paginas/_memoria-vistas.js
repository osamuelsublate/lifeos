// As telas vivas do cofre, usadas pela página da Memória: a tela inicial (nota de hoje, caixa de entrada, triagem,
// perguntar, para rever hoje), a Caixa de entrada, a Triagem, Perguntar à memória e os extras da nota do dia.
// Recebe o contexto da página (ajudantes e redesenho) e devolve o HTML de cada tela e quem trata os cliques.
import { ARQUIVOS, ESTAGIOS, arquivo, conteudo, gavetaDe, COFRE } from '../dados/memoria.js';
import { garantir } from '../clientes/memoria.js';
import { DESTINOS, EXEMPLOS, perguntas, entradaPendente, entradaTriada, capturar, triar, jardim, jardimFeito, jardimPendente, aceitarProposta, dispensarProposta,
  responder, perguntar, salvarResposta, ressurgir, marcarRevista, relacionadas, ligar, notaDoDia, diasComNota, dataPorExtenso, anotarNoDia, ehNotaDoDia, diaDe } from '../dados/cofre.js';

const IC_FORMATO = { texto: 'pencil', link: 'link', 'áudio': 'wave', foto: 'camera' };
const formatoBase = (f) => String(f).split(' ')[0];
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const somaDia = (d, n) => { const [a, m, dd] = d.split('-').map(Number), x = new Date(a, m - 1, dd + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const diaCurto = (d) => { const [a, m, dd] = d.split('-').map(Number); return `${SEM[new Date(a, m - 1, dd).getDay()]} ${dd}`; };

export function vistasDoCofre(ctx) {
  const { app, loja, svg, esc, ha, atr, curto, icArq, md, secao, E, redesenhar } = ctx;
  E.entrada ||= { ver: 'pend' };
  const HOJE = loja.hoje(); // com a ponte, a data de hoje no fuso dela; sem ela, a do protótipo
  E.perg ||= { q: perguntas()[0]?.q || null }; // abre na última pergunta feita
  // notas com nome de data (diario/2026-11-24) aparecem com a pasta, para não ficarem ambíguas
  const nomeLegivel = (c) => (/^\d{4}-\d{2}/.test(curto(c)) ? c.replace(/\.(md|csv)$/, '') : curto(c));
  const nota = (c, rot) => `<a class="mem-wl ${arquivo(c) ? '' : 'falta'}" href="#/memoria/${atr(c)}" data-nota="${atr(c)}">${esc(rot || nomeLegivel(c))}</a>`;
  const pl = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;

  // ---------------------------------------------------------------- tela inicial do cofre
  function inicio() {
    const pend = entradaPendente(), j = jardim(), nj = jardimPendente(), rever = ressurgir(), hoje = arquivo(notaDoDia());
    const pv = (k) => hoje?.props.find((p) => p.k === k)?.v ?? 0;
    return `<div class="mem-inicio" data-tour="mem.inicio">
        <a class="mem-cartao" href="#/memoria/${atr(notaDoDia())}">${svg('calgrid')}<b>Nota de hoje</b><span>${esc(dataPorExtenso(HOJE))}</span>
          <small>${pl(pv('capturas'), 'captura', 'capturas')} · ${pl(pv('entregas'), 'entrega', 'entregas')} · ${pv('respondido') ? 'reflexão respondida' : 'reflexão aberta'}</small></a>
        <a class="mem-cartao ${pend.length ? 'tem' : ''}" href="#/memoria/entrada">${svg('inbox')}<b>Caixa de entrada</b><span>${pend.length ? `${pl(pend.length, 'captura espera', 'capturas esperam')} destino` : 'tudo triado'}</span>
          <small>${pend[0] ? `a última: “${esc(pend[0].texto.slice(0, 44))}${pend[0].texto.length > 44 ? '…' : ''}”` : 'capture qualquer coisa, sem escolher pasta'}</small></a>
        <a class="mem-cartao ${nj ? 'tem' : ''}" href="#/memoria/triagem">${svg('sprout')}<b>Triagem</b><span>${nj ? `${pl(nj, 'proposta', 'propostas')} do Claude` : 'triagem em dia'}</span>
          <small>${[[j.liga.length, 'ligação', 'ligações'], [j.nota.length, 'nota nova', 'notas novas'], [j.dup.length, 'duplicata', 'duplicatas'], [j.solta.length, 'solta', 'soltas']].filter((x) => x[0]).map(([n, a, b]) => pl(n, a, b)).join(' · ') || 'nada esperando você'}</small></a>
        <form class="mem-cartao pergunta" id="mem-ini-perg">${svg('sparkle')}<b>Perguntar à memória</b>
          <span class="mem-cartao-campo"><input class="entrada" id="mem-ini-q" placeholder="O que eu já concluí sobre…" autocomplete="off" aria-label="Pergunta"><button class="btn-ic" title="Perguntar">${svg('send')}</button></span>
          <small>a resposta vem das suas notas, com citação</small></form>
      </div>
      ${reverHtml()}`;
  }

  function reverHtml() {
    // só o que é seu (a gaveta Notas); com a ponte, também as notas cujas propriedades não batem com o tipo (de qualquer gaveta)
    const rever = ressurgir().filter((r) => r.invalida || (r.caminho.includes('/') && gavetaDe(r.caminho.split('/')[0]) === 'notas'));
    return `<section class="mem-rever" data-tour="mem.rever"><div class="mem-secao-cab">${svg('refresh')}<h2>Para rever hoje</h2><span class="contador">${rever.length}</span>
          <span class="suave p">o que a <a href="#/memoria/triagem">triagem</a> escolheu, entre todas as suas notas, para ver hoje</span></div>
        ${rever.length ? `<div class="mem-base">${rever.map((r) => `<div class="mem-rever-i" data-tour="mem.rever-item"><div class="mem-rever-t">${nota(r.caminho)}<p>${esc(r.motivo)}</p></div>
          <div class="mem-rever-a"><a class="btn p" href="#/memoria/${atr(r.caminho)}">Abrir</a>${r.invalida ? `<span class="rotulo atencao" title="Corrija as propriedades no modo Edição: a nota sai daqui sozinha">${svg('info')}propriedades</span>` : `<button class="btn p" data-revi="${atr(r.caminho)}" title="Marcar como revista hoje">${svg('check')}Revi</button><button class="btn p nu" data-adiar="${atr(r.caminho)}" title="Ver de novo outro dia">Adiar</button>`}</div></div>`).join('')}</div>`
          : `<p class="mem-dica mem-rever-vazio">${svg('okc', 'st sucesso')}Você reviu tudo o que voltou hoje.</p>`}</section>`;
  }

  // ---------------------------------------------------------------- caixa de entrada
  function entrada() {
    const triando = loja.execucoes.some((r) => r.fluxo === '/triar-entrada' && ['rodando', 'fila'].includes(r.estado));
    const pend = entradaPendente(), tri = entradaTriada(), ver = E.entrada.ver === 'triadas' ? 'triadas' : 'pend', lista = ver === 'pend' ? pend : tri;
    const linha = (i) => { const s = i.sugestao, d = DESTINOS[s.destino] || DESTINOS.ideia, sem = !s.destino;
      return `<div class="mem-cap ${i.triada ? 'feita' : ''}" data-cap="${atr(i.c)}" data-tour="mem.cap">${svg(IC_FORMATO[formatoBase(i.formato)] || 'pencil', 'mem-cap-ic')}
        <div class="mem-cap-corpo"><a class="mem-cap-txt" href="#/memoria/${atr(i.c)}" data-nota="${atr(i.c)}">${esc(i.texto)}</a>
          <div class="meta"><span>${esc(i.formato)}</span><span>pelo ${esc(i.origem)}</span><span>${ha(i.quando)}</span></div>
          ${i.triada ? `<div class="mem-cap-sug feita">${svg('okc', 'st sucesso')}<span><b>${esc(i.foi || i.destino)}</b></span></div>`
            : sem ? `<div class="mem-cap-sug sem">${svg('sparkle')}<span>${esc(s.porque)}</span></div>`
            : `<div class="mem-cap-sug">${svg('sparkle')}<span><b>${d[0]}</b>${s.alvo && arquivo(s.alvo) ? ` em ${nota(s.alvo)}` : ''} · ${esc(s.porque)}</span></div>`}</div>
        ${i.triada ? '' : `<div class="mem-cap-acoes">${sem ? '' : `<button class="btn p ok" data-aceita="${atr(i.c)}">${svg('check')}Aceitar</button>`}<button class="btn p" data-muda="${atr(i.c)}" id="mem-muda-${atr(i.c.replace(/[^\w]/g, ''))}">Mudar destino</button>
          <button class="btn-ic nu" data-descarta="${atr(i.c)}" title="Descartar">${svg('trash')}</button></div>`}</div>`; };
    return `<article class="mem-folha larga">
      <header class="mem-pasta-cab">${svg('inbox')}<div><h1 class="mem-titulo">Caixa de entrada</h1><p class="suave">Jogue aqui qualquer coisa, sem pensar onde vai. O Claude sugere o destino de cada uma; quem decide é você.</p></div></header>
      <form class="mem-captura" id="mem-cap-form" data-tour="mem.captura">${svg('plus')}<input id="mem-cap-in" placeholder="Escreva qualquer coisa: uma frase, um link, um lembrete…" autocomplete="off" aria-label="Capturar"><button class="btn pri">Capturar</button></form>
      <p class="mem-dica mem-captura-dica">Também chega pelo celular (texto, áudio e foto), pelo navegador (links) e pelo atalho de captura do LifeOS (tecla c). Áudio vem transcrito e foto vem descrita.</p>
      <div class="mem-base" data-tour="mem.entrada">
        <div class="mem-base-barra"><div class="seg" id="mem-ent-ver" data-tour="mem.ent-ver"><button class="${ver === 'pend' ? 'on' : ''}" data-v="pend">Esperando destino<sup class="pot ${pend.length ? 'marca' : 'zero'}">${pend.length}</sup></button><button class="${ver === 'triadas' ? 'on' : ''}" data-v="triadas">Triadas<sup class="pot ${tri.length ? '' : 'zero'}">${tri.length}</sup></button></div>
          ${ver === 'pend' && pend.length ? `<span class="direita mem-triar" data-tour="mem.triar-tudo">${COFRE.ligado && pend.some((i) => !i.sugestao.destino) ? `<button class="btn p" id="mem-triar-agora" ${triando ? 'disabled' : ''} title="O Claude lê a caixa e sugere um destino para cada captura; nada muda sem você aceitar">${svg(triando ? 'giro' : 'sparkle', triando ? 'gira' : '')}${triando ? 'Lendo a caixa…' : 'Triar agora'}</button>` : ''}<button class="btn p" id="mem-triar-tudo" title="O Claude aplica a sugestão dele em cada captura; o resultado chega em Entregas">${svg('sparkle')}Triar tudo com as sugestões</button></span>` : ''}</div>
        ${lista.map(linha).join('') || `<div class="vazio">${svg(ver === 'pend' ? 'okc' : 'inbox')}<h3>${ver === 'pend' ? 'Caixa vazia' : 'Nada triado ainda'}</h3><p>${ver === 'pend' ? 'Tudo o que você capturou já tem destino.' : 'O que você aceitar ou descartar aparece aqui.'}</p></div>`}
      </div></article>`;
  }
  function mudarDestino(botao, c) {
    const m = app.menu(botao, `<h4>Para onde vai</h4>
      <button data-d="tarefa">${svg('calcheck')}Virar tarefa na Agenda</button>
      <button data-d="registro" data-a="financas/${HOJE.slice(0, 7)}.md">${svg('wallet')}Virar gasto em Finanças</button><button data-d="registro" data-a="treino/cargas.csv">${svg('dumbbell')}Virar carga em Treino</button>
      <button data-d="ideia">${svg('sprout')}Virar rabisco em ideias</button><button data-d="juntar" data-a="?">${svg('link')}Juntar a uma nota…</button>
      <hr><button data-d="descartar">${svg('trash')}Descartar</button>`);
    m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-d]'); if (!b) return;
      if (b.dataset.a === '?') escolherNota('Juntar a qual nota?', (alvo) => aplicar(c, 'juntar', alvo)); else aplicar(c, b.dataset.d, b.dataset.a); });
  }
  function aplicar(c, destino, alvo) {
    const r = triar(c, destino, alvo); if (!r) return; // com a ponte: POST /api/entrada/:id/destino, otimista
    app.toast(r.msg); redesenhar.tudo();
  }
  // janela para escolher uma nota pelo nome (juntar, ligar a outra)
  function escolherNota(titulo, feito) {
    const j = app.janela(`<div class="janela-cab">${svg('link')}${esc(titulo)}</div>
      <div class="janela-corpo"><input class="entrada" id="mem-esc" list="mem-esc-l" placeholder="Comece a digitar o nome da nota" autocomplete="off">
        <datalist id="mem-esc-l">${ARQUIVOS.filter((a) => a.c.endsWith('.md') && !/^(entregas|entrada|dia)\//.test(a.c)).map((a) => `<option value="${atr(a.c)}">`).join('')}</datalist></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="mem-esc-ok">Escolher</button></div>`);
    const inp = j.el.querySelector('#mem-esc'); inp.focus();
    const ok = () => { const v = inp.value.trim(), a = arquivo(v) || ARQUIVOS.find((x) => curto(x.c).toLowerCase() === v.toLowerCase()); if (!a) { inp.focus(); app.toast('Escolha uma nota da lista.'); return; } j.fechar(); feito(a.c); };
    j.el.querySelector('#mem-esc-ok').addEventListener('click', ok);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
  }

  // ---------------------------------------------------------------- triagem
  const trecho = (c) => { const a = arquivo(c); if (a?.daPonte && !a.carregada) garantir([c]); return a ? conteudo(a, loja).replace(/^#.*\n+/, '').split('\n').filter((l) => l.trim() && !/^\*\*(O que sustenta|Liga com|Ver também)/.test(l)).slice(0, 2).join(' ').replace(/\*\*|`|\[\[[^\]]*\]\]/g, '').slice(0, 220) : ''; };
  function jardimHtml() {
    const j = jardim(), n = jardimPendente(), feitas = jardimFeito(), rodando = loja.execucoes.find((r) => r.fluxo === '/triagem' && ['rodando', 'fila'].includes(r.estado));
    const acoes = (id, sim, nao = 'Dispensar', extra = '') => `<div class="mem-jd-a"><button class="btn p ok" data-jd-ok="${id}">${svg('check')}${sim}</button>${extra}<button class="btn p nu" data-jd-nao="${id}">${nao}</button></div>`;
    const grupo = (k, ic, nome, dica, itens) => `<section class="mem-jd" data-tour="mem.jardim-${k}"><div class="mem-secao-cab">${svg(ic)}<h2>${nome}</h2><span class="contador">${itens.length}</span><span class="suave p">${dica}</span></div>
      ${itens.length ? `<div class="mem-base">${itens.join('')}</div>` : `<p class="mem-dica mem-rever-vazio">${svg('okc', 'st sucesso')}Nada esperando aqui.</p>`}</section>`;
    return `<article class="mem-folha larga">
      <header class="mem-pasta-cab">${svg('sprout')}<div><h1 class="mem-titulo">Triagem</h1><p class="suave">O Claude relê todas as pastas de Notas e propõe: ligar, lapidar, juntar. Também escolhe o que voltar a ver hoje e o que continuar. Nenhuma nota muda sem você aceitar, e Registros ficam de fora.</p></div>
        <button class="btn" id="mem-jd-rodar" data-tour="mem.jardim-rodar" ${rodando ? 'disabled' : ''}>${svg(rodando ? 'giro' : 'sparkle', rodando ? 'gira' : '')}${rodando ? 'Relendo o cofre…' : 'Rodar a triagem agora'}</button></header>
      <div class="mem-jd-resumo" data-tour="mem.jardim">${[['liga', 'link', 'Ligações', j.liga.length], ['nota', 'file', 'Notas novas', j.nota.length], ['dup', 'copy', 'Duplicatas', j.dup.length], ['solta', 'pontoc', 'Soltas', j.solta.length]]
        .map(([k, ic, nm, q]) => `<button data-jd-ir="${k}">${svg(ic)}<b>${q}</b><span>${nm}</span></button>`).join('')}
        <span class="mem-jd-total">${n ? `${pl(n, 'proposta espera', 'propostas esperam')} você` : 'triagem em dia'}${feitas.length ? ` · ${pl(feitas.length, 'resolvida', 'resolvidas')}` : ''}</span></div>
      ${grupo('liga', 'link', 'Ligações sugeridas', 'duas notas que falam da mesma coisa e não se citam', j.liga.map((p) => `<div class="mem-jd-i"><div class="mem-jd-par">${nota(p.a)}${svg('shuffle', 'mem-jd-seta')}${nota(p.b)}</div>
        <p class="mem-jd-porque">${svg('sparkle')}${esc(p.porque)}</p>${acoes(p.id, 'Aceitar')}</div>`))}
      ${grupo('nota', 'file', 'Notas permanentes propostas', 'escritas pelo Claude a partir dos seus rabiscos', j.nota.map((p) => `<div class="mem-jd-i"><div class="mem-jd-nota"><b>${esc(p.titulo)}</b><p>${esc(p.txt)}</p>
          <div class="meta"><span>a partir de ${p.de.map((c) => nota(c)).join(', ')}</span>${p.liga.length ? `<span>liga com ${p.liga.map((c) => nota(c)).join(', ')}</span>` : ''}</div></div>
        <p class="mem-jd-porque">${svg('sparkle')}${esc(p.porque)}</p>${acoes(p.id, 'Criar a nota', 'Descartar', `<button class="btn p" data-jd-ajusta="${p.id}">${svg('pencil')}Ajustar</button>`)}</div>`))}
      ${grupo('dup', 'copy', 'Duplicatas para juntar', 'duas notas que dizem o mesmo', j.dup.map((p) => `<div class="mem-jd-i"><div class="mem-jd-lado"><div><small>fica</small>${nota(p.a)}<p>${esc(trecho(p.a))}</p></div><div><small>entra na outra e sai</small>${nota(p.b)}<p>${esc(trecho(p.b))}</p></div></div>
        <p class="mem-jd-porque">${svg('sparkle')}${esc(p.porque)}</p>${acoes(p.id, 'Juntar', 'Manter as duas')}</div>`))}
      ${grupo('solta', 'pontoc', 'Notas soltas', 'sem nenhuma ligação, nem de ida nem de volta', j.solta.map((p) => `<div class="mem-jd-i"><div class="mem-jd-par">${nota(p.a)}${p.b ? `${svg('seta', 'mem-jd-seta')}${nota(p.b)}` : ''}</div>
        <p class="mem-jd-porque">${svg('sparkle')}${esc(p.porque)}</p><div class="mem-jd-a">${p.b ? `<button class="btn p ok" data-jd-ok="${atr(p.id)}">${svg('link')}Ligar</button>` : ''}<button class="btn p" data-jd-outra="${atr(p.id)}">Ligar a outra…</button><button class="btn p nu" data-jd-nao="${atr(p.id)}">Deixar solta</button></div></div>`))}
    </article>`;
  }
  function ajustarNota(id) {
    const p = jardim().nota.find((x) => x.id === id); if (!p) return;
    const j = app.janela(`<div class="janela-cab">${svg('pencil')}Ajustar antes de criar</div>
      <div class="janela-corpo"><label class="p suave" for="mem-aj-t">Título (uma afirmação)</label><input class="entrada" id="mem-aj-t" value="${atr(p.titulo)}">
        <label class="p suave" style="display:block;margin-top:12px" for="mem-aj-x">A ideia, com as suas palavras</label><textarea class="entrada" id="mem-aj-x" rows="5">${esc(p.txt)}</textarea></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="mem-aj-ok">Criar a nota</button></div>`);
    j.el.querySelector('#mem-aj-ok').addEventListener('click', () => { const t = j.el.querySelector('#mem-aj-t').value.trim(), x = j.el.querySelector('#mem-aj-x').value.trim(); if (!t || !x) return;
      p.titulo = t; p.txt = x; j.fechar(); const r = aceitarProposta(id); if (r) app.toast(r.msg); redesenhar.tudo(); });
  }

  // ---------------------------------------------------------------- perguntar à memória
  const execDa = (p) => (p?.id ? loja.exec(p.id) : null);
  function perguntarHtml() {
    const p = E.perg.q ? perguntas().find((x) => x.q === E.perg.q) || { q: E.perg.q, quando: Date.now(), id: null } : null, run = execDa(p);
    // com a ponte, a resposta é a entrega da execução de /perguntar-memoria: espera também o instante entre terminar e a entrega chegar
    const fim = run && ['feito', 'erro', 'cancelado', 'interrompida'].includes(run.estado), r0 = p && (!run || fim) ? responder(p.q) : null;
    const esperando = !!run && (!fim || (r0?.esperando && run.estado === 'feito')), r = esperando ? null : r0?.esperando ? { titulo: p.q, resumo: 'sem resposta guardada', notas: [], md: '## Resposta curta\nEsta pergunta não tem resposta guardada. Pergunte de novo.' } : r0;
    const nNotas = ARQUIVOS.filter((a) => a.c.endsWith('.md') && (!COFRE.ligado || a.daPonte)).length;
    return `<article class="mem-folha larga">
      <header class="mem-pasta-cab">${svg('sparkle')}<div><h1 class="mem-titulo">Perguntar à memória</h1><p class="suave">A resposta é montada das suas notas, e cada afirmação aponta para a nota de onde saiu. Nada é inventado e nada é alterado.</p></div></header>
      <form class="mem-captura" id="mem-perg-form" data-tour="mem.pergunta">${svg('search')}<input id="mem-perg-in" placeholder="O que eu já concluí sobre…" autocomplete="off" aria-label="Pergunta" value="${atr(E.perg.rascunho || '')}"><button class="btn pri">Perguntar</button></form>
      <div class="mem-exemplos" data-tour="mem.exemplos">${EXEMPLOS.map((q) => `<button class="rotulo" data-perg="${atr(q)}">${esc(q)}</button>`).join('')}</div>
      ${!p ? `<div class="mem-perg-vazio" data-tour="mem.perg-vazio">${svg('book')}<p>Escolha uma pergunta acima ou escreva a sua. O Claude lê as ${nNotas} notas do cofre e responde só com o que está nelas.</p></div>`
        : `<section class="mem-resposta" data-tour="mem.resposta"><h2 class="mem-resposta-q">${esc(p.q)}</h2>
          ${esperando ? `<div class="mem-base mem-lendo" data-tour="mem.lendo"><div class="mem-base-barra">${svg('giro', 'st atencao gira')}<b>${run.estado === 'fila' ? 'Na fila: o Claude está terminando outra coisa' : `Lendo ${nNotas} notas…`}</b>
              <div class="barra direita" style="width:140px"><i style="width:${(run.etapas.filter((e) => e.estado === 'feito').length / Math.max(1, run.etapas.length)) * 100}%"></i></div></div>
              ${run.etapas.map((e) => `<div class="item compacto">${app.st(e.estado)}<div class="corpo"><span class="tit">${esc(e.nome)}</span></div></div>`).join('')}</div>`
            : `<div class="mem-resposta-g"><div class="mem-base"><div class="mem-md mem-resposta-md">${md(r.md.replace(/\[\[([^\]|]+)\]\]/g, (m, c) => (nomeLegivel(c) !== curto(c) ? `[[${c}|${nomeLegivel(c)}]]` : m)))}</div>
                <div class="mem-resposta-pe" data-tour="mem.resposta-pe"><button class="btn p ${p.salva && arquivo(p.salva) ? '' : 'pri'}" id="mem-perg-salvar">${svg(p.salva && arquivo(p.salva) ? 'okc' : 'file')}${p.salva && arquivo(p.salva) ? 'Abrir a nota salva' : 'Salvar como nota'}</button>
                  ${run?.entrega ? `<a class="btn p" href="#/entregas/${run.id}">${svg('box')}Ver como entrega</a>` : ''}<span class="suave p direita">${esc(r.resumo)} · ${ha(p.quando)}</span></div></div>
              <aside class="mem-usadas" data-tour="mem.usadas"><h3>${svg('link')}Notas usadas<span class="contador">${r.notas.length}</span></h3>
                ${r.notas.map((c) => `<a href="#/memoria/${atr(c)}" data-nota="${atr(c)}">${svg(icArq(c))}<span>${esc(curto(c))}</span><small>${esc(c.split('/')[0])}</small></a>`).join('') || '<p class="mem-dica">Nenhuma nota falou disso.</p>'}</aside></div>`}
        </section>`}
    </article>`;
  }
  function fazerPergunta(q) {
    const t = String(q || '').trim(); if (!t) return;
    E.perg.q = t; E.perg.rascunho = '';
    perguntar(t);
    redesenhar.tudo();
  }

  // ---------------------------------------------------------------- nota do dia: navegação, calendário e o espaço livre
  const ehDia = (a) => !!a && ehNotaDoDia(a.c);
  function navDia(a) {
    const d = curto(a.c), ant = somaDia(d, -1), prox = somaDia(d, 1), tem = new Set(diasComNota());
    const b = (x, rot, lado) => (tem.has(x) ? `<a class="btn p" href="#/memoria/diario/${x}.md">${lado < 0 ? svg('arrowleft') : ''}${rot}${lado > 0 ? svg('seta') : ''}</a>` : `<span class="btn p" aria-disabled="true">${lado < 0 ? svg('arrowleft') : ''}${rot}${lado > 0 ? svg('seta') : ''}</span>`);
    const aberto = d === HOJE && !diaDe(d).respondido;
    return `<nav class="mem-dia-nav" data-tour="mem.dia-nav">${b(ant, diaCurto(ant), -1)}${d === HOJE ? `<span class="rotulo marca">hoje</span>` : `<a class="btn p" href="#/memoria/${atr(notaDoDia())}">${svg('calgrid')}Hoje</a>`}${b(prox, diaCurto(prox), 1)}
      <a class="btn p ${aberto ? 'pri' : ''} direita" href="#/${d === HOJE ? 'diario' : 'diario/' + d}" title="A mesma nota, na tela de escrever e reler">${svg('notebook')}${aberto ? 'Responder no Diário' : 'Abrir no Diário'}</a></nav>
      <p class="mem-dia-dica" data-tour="mem.dia-dica">${svg('sparkle')}Esta é a nota do dia e a entrada do diário, numa só: a reflexão é sua, "O dia" o Claude mantém, e as anotações são o seu espaço livre.</p>`;
  }
  const anotarHtml = () => `<form class="mem-anotar" id="mem-anotar" data-tour="mem.anotar"><label for="mem-anotar-in">${svg('pencil')}Anotações do dia</label>
    <textarea class="entrada" id="mem-anotar-in" rows="2" placeholder="Escreva o que quiser sobre o dia. Fica em Anotações, nesta nota e na aba Diário."></textarea><button class="btn p">Guardar na nota</button></form>`;
  function calendario(a) {
    const d = curto(a.c), [ano, mes] = d.split('-').map(Number), tem = new Set(diasComNota()), ini = new Date(ano, mes - 1, 1).getDay(), ult = new Date(ano, mes, 0).getDate();
    const cel = []; for (let k = 0; k < (ini + 6) % 7; k++) cel.push('<i></i>');
    for (let k = 1; k <= ult; k++) { const x = `${ano}-${String(mes).padStart(2, '0')}-${String(k).padStart(2, '0')}`;
      cel.push(tem.has(x) ? `<a href="#/memoria/diario/${x}.md" class="${x === d ? 'on' : ''} ${x === HOJE ? 'hoje' : ''}" title="${atr(dataPorExtenso(x))}">${k}</a>` : `<span class="${x === HOJE ? 'hoje' : ''}">${k}</span>`); }
    return secao('cal', 'calgrid', 'Calendário', null, `<div class="mem-cal"><div class="mem-cal-mes">${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][mes - 1]} de ${ano}</div>
      <div class="mem-cal-g">${['s', 't', 'q', 'q', 's', 's', 'd'].map((x) => `<b>${x}</b>`).join('')}${cel.join('')}</div><p class="mem-dica">Os dias em destaque têm nota.</p></div>`);
  }
  // numa nota de app (só leitura), "Ligar" não escreve nela: a seção só mostra as relacionadas
  const relacionadasHtml = (a, soLeitura = false) => { const rs = relacionadas(a.c); return rs.length ? secao('relacionadas', 'refresh', 'Relacionadas sem ligação', rs.length, rs.map((r) => `<div class="mem-bl"><a href="#/memoria/${atr(r.c)}" data-nota="${atr(r.c)}">${svg(icArq(r.c))}${esc(nomeLegivel(r.c))}</a>
      <p>dividem ${r.tags.map((t) => `#${esc(t)}`).join(' ')}</p>${soLeitura ? '' : `<button class="btn p" data-rel="${atr(r.c)}">${svg('link')}Ligar</button>`}</div>`).join('')) : ''; };

  // ---------------------------------------------------------------- painéis da direita e barra de status destas telas
  function dir(vista) {
    if (vista === 'entrada') { const pend = entradaPendente(), por = {}; pend.forEach((i) => { por[i.sugestao.destino] = (por[i.sugestao.destino] || 0) + 1; });
      return `<div class="mem-dir-cab">${svg('inbox')}<span>Caixa de entrada</span></div>`
        + secao('ent-destinos', 'shuffle', 'Para onde o Claude sugere', pend.length, `<div class="mem-lista-p">${Object.entries(DESTINOS).map(([k, [nome, ic, dica]]) => `<span class="mem-linha" title="${atr(dica)}">${svg(ic)}<span>${nome}</span><small>${por[k] || 0}</small></span>`).join('')}</div>`)
        + secao('ent-como', 'info', 'Como funciona', null, `<p class="suave">Capturar é rápido de propósito: você não escolhe pasta nem formato. Depois, cada captura vira <b>tarefa</b>, <b>registro</b>, <b>rabisco</b> ou entra numa nota que já existe.</p>
          <p class="suave">A captura fica guardada na pasta <code>entrada/</code>, com <code>estagio: rabisco</code>, mesmo depois de triada.</p>`); }
    if (vista === 'triagem') { const f = jardimFeito();
      return `<div class="mem-dir-cab">${svg('sprout')}<span>Triagem</span></div>`
        + secao('jd-como', 'info', 'Como funciona', null, `<p class="suave">Toda semana o Claude relê os rabiscos e as notas e escreve <b>propostas</b>. Ele não mexe em nada: você aceita, ajusta ou descarta, uma por uma.</p>
          <div class="mem-lista-p"><a href="#/rotinas">${svg('clock')}<span>domingo, 18:00</span><small>rotina</small></a><a href="#/skills/triagem">${svg('zap')}<span>/triagem</span><small>skill</small></a><a href="#/memoria/ideias/CLAUDE.md">${svg('book')}<span>regras do Zettelkasten</span></a></div>`)
        + secao('jd-feitas', 'okc', 'Já resolvidas', f.length, f.length ? `<div class="mem-hist">${f.map((p) => `<a href="#/memoria/${atr(p.grupo === 'nota' ? 'ideias' : p.a)}"><span>${esc(p.grupo === 'nota' ? p.titulo : `${curto(p.a)} ↔ ${curto(p.b)}`)}</span><small>${p.estado === 'aceita' ? 'aceita' : 'dispensada'}</small></a>`).join('')}</div>` : '<p class="mem-dica">O que você aceitar ou dispensar aparece aqui.</p>'); }
    return `<div class="mem-dir-cab">${svg('sparkle')}<span>Perguntar à memória</span></div>`
      + secao('pg-hist', 'clock', 'Perguntas anteriores', perguntas().length, `<div class="mem-hist">${perguntas().map((p) => `<button data-perg-ver="${atr(p.q)}" class="${p.q === E.perg.q ? 'on' : ''}"><span>${esc(p.q)}</span><small>${ha(p.quando)}${p.salva && arquivo(p.salva) ? ' · virou nota' : ''}</small></button>`).join('')}</div>`)
      + secao('pg-como', 'info', 'Como funciona', null, `<p class="suave">O Claude procura nas notas, lê as que servem e escreve a resposta citando cada uma. Se as notas não falam do assunto, ele diz isso em vez de completar por conta própria.</p>
        <p class="suave">Uma boa resposta pode virar nota: ela entra em <a href="#/memoria/ideias">ideias/</a> como rabisco, já com as ligações.</p>`);
  }
  function status(vista) {
    if (vista === 'entrada') return `<span>${pl(entradaPendente().length, 'captura esperando', 'capturas esperando')}</span><span>${pl(entradaTriada().length, 'triada', 'triadas')}</span><span class="direita mem-status-quem">~/lifeos/entrada</span>`;
    if (vista === 'triagem') return `<span>${pl(jardimPendente(), 'proposta', 'propostas')}</span><span>${pl(jardimFeito().length, 'resolvida', 'resolvidas')}</span><span class="direita mem-status-quem">nada muda sem o seu ok</span>`;
    return `<span>${ARQUIVOS.filter((a) => a.c.endsWith('.md')).length} notas no cofre</span><span>${pl(perguntas().length, 'pergunta feita', 'perguntas feitas')}</span>`;
  }
  // o que, mudando, pede redesenho do centro (execução que anda, entrega que chega, contadores)
  function assinatura(vista, arq) {
    if (vista === 'perguntar') { const run = execDa(perguntas().find((x) => x.q === E.perg.q)); return run ? run.estado + run.etapas.map((e) => e.estado[0]).join('') + (run.entrega ? 'e' : '') : ''; }
    if (vista === 'triagem') return jardimPendente() + (loja.execucoes.some((r) => r.fluxo === '/triagem' && ['rodando', 'fila'].includes(r.estado)) ? 'r' : '');
    if (vista === 'entrada') return entradaPendente().length + ':' + entradaTriada().length + (loja.execucoes.some((r) => r.fluxo === '/triar-entrada' && ['rodando', 'fila'].includes(r.estado)) ? 'r' : '');
    if (ehDia(arq)) return conteudo(arq, loja).length;
    if (vista === 'inicio') return [entradaPendente().length, jardimPendente(), ressurgir().length, loja.entregas().length].join();
    return '';
  }

  // ---------------------------------------------------------------- cliques e formulários destas telas (devolve true se tratou)
  function clique(e, arq) {
    const alvo = (s) => e.target.closest(s);
    let x;
    if ((x = alvo('[data-revi]'))) { marcarRevista(x.dataset.revi, 'revi'); app.toast('Marcada como revista hoje.'); redesenhar.centro(); return true; }
    if ((x = alvo('[data-adiar]'))) { marcarRevista(x.dataset.adiar, 'adiar'); app.toast('Volta a aparecer outro dia.'); redesenhar.centro(); return true; }
    if ((x = alvo('#mem-ent-ver button'))) { E.entrada.ver = x.dataset.v; redesenhar.centro(); return true; }
    if ((x = alvo('[data-aceita]'))) { aplicar(x.dataset.aceita); return true; }
    if ((x = alvo('[data-descarta]'))) { aplicar(x.dataset.descarta, 'descartar'); return true; }
    if ((x = alvo('[data-muda]'))) { mudarDestino(x, x.dataset.muda); return true; }
    // B: com a ponte, o pedido diz para aplicar ("Triar tudo com as sugestões"); "Triar agora" só pede as sugestões (mcp__lifeos__propor)
    if (alvo('#mem-triar-tudo')) { const r = loja.criar(COFRE.ligado ? '/triar-entrada Triar tudo com as sugestões' : '/triar-entrada', { modelo: 'Haiku', tela: 'Memória › Caixa de entrada' }); app.toast('O Claude está triando a caixa. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id); return true; }
    if (alvo('#mem-triar-agora')) { loja.criar('/triar-entrada', { modelo: 'Haiku', tela: 'Memória › Caixa de entrada' }); app.toast('O Claude está lendo a caixa. As sugestões aparecem aqui; nada muda sem você aceitar.'); redesenhar.centro(); return true; }
    if (alvo('#mem-jd-rodar')) { loja.criar('/triagem', { modelo: 'Sonnet', tela: 'Memória › Triagem' }); app.toast('O Claude está relendo o cofre. As propostas novas aparecem aqui.'); redesenhar.centro(); return true; }
    if ((x = alvo('[data-jd-ir]'))) { document.querySelector(`[data-tour="mem.jardim-${x.dataset.jdIr}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return true; }
    if ((x = alvo('[data-jd-ok]'))) { const r = aceitarProposta(x.dataset.jdOk); if (r) app.toast(r.msg); redesenhar.tudo(); return true; }
    if ((x = alvo('[data-jd-nao]'))) { dispensarProposta(x.dataset.jdNao); app.toast('Dispensada. Nada mudou nas notas.'); redesenhar.tudo(); return true; }
    if ((x = alvo('[data-jd-ajusta]'))) { ajustarNota(x.dataset.jdAjusta); return true; }
    if ((x = alvo('[data-jd-outra]'))) { const id = x.dataset.jdOutra; escolherNota('Ligar a qual nota?', (c) => { const r = aceitarProposta(id, c); if (r) app.toast(r.msg); redesenhar.tudo(); }); return true; }
    if ((x = alvo('[data-perg]'))) { fazerPergunta(x.dataset.perg); return true; }
    if ((x = alvo('[data-perg-ver]'))) { E.perg.q = x.dataset.pergVer; redesenhar.centro(); redesenhar.dir(); return true; }
    if (alvo('#mem-perg-salvar')) {
      const salva = perguntas().find((x) => x.q === E.perg.q)?.salva; if (salva && arquivo(salva)) { app.ir('memoria/' + salva); return true; }
      Promise.resolve(salvarResposta(E.perg.q)).then((c) => { app.toast(`Guardada em <a href="#/memoria/${atr(c)}">ideias</a> como rabisco, com as ligações.`); app.ir('memoria/' + c); },
        (err) => app.toast(`A resposta não foi salva: ${esc(err.message)}`, 6000));
      return true;
    }
    if ((x = alvo('[data-rel]')) && arq) { ligar(arq.c, x.dataset.rel); app.toast(`Ligada: <b>${esc(curto(arq.c))}</b> agora aponta para <b>${esc(curto(x.dataset.rel))}</b>.`); redesenhar.tudo(); return true; }
    return false;
  }
  function enviar(e, arq) {
    const f = e.target;
    if (f.id === 'mem-cap-form') { e.preventDefault(); const i = f.querySelector('input'), t = i.value.trim(); if (!t) { i.focus(); return true; }
      const r = capturar(t, { origem: 'app' }); E.entrada.ver = 'pend'; i.value = '';
      if (r instanceof Promise) { app.toast('Capturado. O Claude sugere o destino quando a caixa for triada.'); r.then(() => { redesenhar.tudo(); document.getElementById('mem-cap-in')?.focus(); }); return true; }
      app.toast('Capturado. O Claude já sugeriu um destino.'); redesenhar.tudo(); document.getElementById('mem-cap-in')?.focus(); return true; }
    if (f.id === 'mem-perg-form') { e.preventDefault(); fazerPergunta(f.querySelector('input').value); return true; }
    if (f.id === 'mem-ini-perg') { e.preventDefault(); const t = f.querySelector('input').value.trim(); if (!t) { f.querySelector('input').focus(); return true; } E.perg.q = t; perguntar(t); app.ir('memoria/perguntar'); return true; }
    if (f.id === 'mem-anotar' && arq) { e.preventDefault(); const t = f.querySelector('textarea').value.trim(); if (!t) { f.querySelector('textarea').focus(); return true; }
      anotarNoDia(arq.c, t); app.toast('Guardado nas anotações do dia.'); redesenhar.tudo(); return true; }
    return false;
  }
  return { inicio, reverHtml, entrada, triagem: jardimHtml, perguntar: perguntarHtml, dir, status, assinatura, clique, enviar, ehDia, navDia, anotarHtml, calendario, relacionadasHtml,
    contadores: () => ({ entrada: entradaPendente().length, jardim: jardimPendente() }), ESTAGIOS };
}
