// Apps: só o que é personalizado. O que todo mundo tem (Agenda, Diário, E-mail, Memória) é nativo do LifeOS e tem aba
// própria; app é uma tela feita sob medida para uma parte da SUA vida. Aqui ficam o índice, os sugeridos e o "Novo app".
// As páginas de cada app (Finanças, Treino) ficam em apps-vida.js.
import { APPS, fixados, fixar } from './_apps.js';
import { INSTALADOS, SUGERIDOS } from '../dados/apps.js';
import { ARQUIVOS } from '../dados/memoria.js';
import { pilulaDominio } from '../dados/dominios.js';

const feitoPasso = (k) => document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: k }));

// ====================================================================================================== novo app
const ETAPAS_APP = [
  { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['$ claude -p "/criar-app" --model sonnet', `CLAUDE.md + apps existentes (${APPS.length})`] },
  { id: 'pasta', nome: 'Criar a pasta de notas', dur: 3, deps: ['ctx'], log: ['CLAUDE.md da área: o que guardar e como', 'propriedades de cada nota definidas', 'importando o que já existe em outras notas'] },
  { id: 'pagina', nome: 'Desenhar a tela', dur: 6, deps: ['ctx'], log: ['componentes do design system do LifeOS', 'lista, detalhe e um resumo no topo'] },
  { id: 'skill', nome: 'Escrever a skill', dur: 5, deps: ['ctx'], log: ['SKILL.md: quando rodar, o que ler, o que escrever', 'modelo sugerido: Haiku · esforço baixo'] },
  { id: 'escreve', nome: 'Publicar o app', dur: 3, deps: ['pagina', 'pasta', 'skill'], log: ['+ apps/novo/index.html', '+ novo/CLAUDE.md', '+ .claude/skills/novo/SKILL.md', 'app disponível em Apps'] },
];

// A entrevista: o Claude pergunta uma coisa por vez (o assunto, o que cada nota guarda, de onde vêm os dados, a tela, o que
// ele faz sozinho, quando roda, o que pede o seu ok, o nome) e só depois cria. Cada pergunta traz opções prontas, aceita
// resposta escrita e tem "Você decide" (fica a sugestão dele). No fim, um resumo do que será criado, para conferir.
const NADA = 'Nada por enquanto: só guardar';
const FONTES_COMUNS = ['Eu mesmo escrevo', 'O que eu capturar na caixa de entrada', 'Meus e-mails', 'Minha agenda'];
const TELAS = ['Lista com filtros', 'Quadro por status', 'Calendário', 'Galeria', 'Números e gráfico no topo'];
const PERFIS = [
  { re: /leitur|livro|\bler\b/i, nome: 'Leituras', ic: 'book', item: 'um livro', props: ['autor', 'status (fila, lendo, lido)', 'nota de 1 a 5', 'quando terminei', 'trechos marcados'],
    fontes: ['Os livros que cito no diário'], tela: 'Quadro por status', autos: ['Sugerir o próximo livro', 'Resumir os trechos quando eu terminar um livro', 'Avisar se um livro ficar parado 2 semanas'] },
  { re: /viage|passag|roteiro/i, nome: 'Viagens', ic: 'plane', item: 'uma viagem', props: ['destino', 'datas', 'orçamento', 'reservas', 'documentos'],
    fontes: ['A Vigia de passagens', 'E-mails de reserva'], tela: 'Calendário', autos: ['Acompanhar o preço das passagens', 'Montar o roteiro dia a dia', 'Lembrar documentos e prazos'] },
  { re: /\bcasa\b|condom|aluguel|manuten|compras/i, nome: 'Casa', ic: 'home', item: 'uma conta, um conserto ou uma compra', props: ['tipo', 'valor', 'vencimento', 'status', 'quem resolve'],
    fontes: ['E-mails do condomínio e da imobiliária', 'As contas fixas de Finanças'], tela: 'Lista com filtros', autos: ['Avisar o que vence na semana', 'Montar a lista de compras do mês', 'Lembrar as manutenções periódicas'] },
  { re: /imag|v[ií]deo|est[uú]dio|foto/i, nome: 'Estúdio', ic: 'image', item: 'uma criação (imagem ou vídeo)', props: ['pedido', 'tipo (imagem, vídeo)', 'variações', 'a escolhida', 'custo'],
    fontes: ['Os pedidos que eu fizer no chat', 'Imagens que eu anexar'], tela: 'Galeria', autos: ['Escrever o prompt a partir do meu pedido', 'Gerar variações lado a lado'],
    skills: ['/gerar-imagem', '/gerar-video'], aprova: 'Gerar custa por peça: cada geração passa pelo seu ok.' },
];
const slugDe = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'novo';
function perfilDe(ideia) {
  const p = PERFIS.find((x) => x.re.test(ideia));
  if (p) return p;
  const nome = (ideia.includes(':') ? ideia.split(':')[0] : ideia.split(/\s+/).slice(0, 2).join(' ')).trim().replace(/^./, (m) => m.toUpperCase()).slice(0, 28) || 'Novo app';
  return { nome, ic: 'apps', item: 'um item', props: ['título', 'status', 'data', 'responsável', 'observações'], fontes: [], tela: 'Lista com filtros',
    autos: ['Resumir o que mudou na semana', 'Avisar o que está parado', 'Organizar o que eu capturar sobre isso'] };
}

export function novoApp(app, inicial = '') {
  const { loja, svg, esc } = app;
  const j = app.janela(`
    <div class="janela-cab">${svg('apps')}Novo app<span class="suave p ent-passo" id="ap-passo"></span><button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="ent-corpo" id="ap-conversa" aria-live="polite"></div>
    <div class="ent-resposta" id="ap-resposta"></div>
    <div class="janela-pe" id="ap-pe"></div>`, { classe: 'ent' });
  const conversa = j.el.querySelector('#ap-conversa'), area = j.el.querySelector('#ap-resposta'), pe = j.el.querySelector('#ap-pe'), passo = j.el.querySelector('#ap-passo');
  const resp = []; // [{ id, v (texto ou lista), dito (o que aparece no balão) }]
  let perfil = null, pensando = false, rascunho = inicial;
  const R = (id) => resp.find((x) => x.id === id)?.v;
  const lista = (v) => (Array.isArray(v) ? v : v ? [v] : []);

  // as perguntas dependem do que já foi respondido (a de "quando roda" só existe se o Claude for fazer algo sozinho)
  function perguntas() {
    const P = perfil || perfilDe(''), slug = slugDe(R('nome') || P.nome);
    const jaTem = ARQUIVOS.filter((x) => x.c.startsWith(slugDe(P.nome) + '/') && !x.c.endsWith('CLAUDE.md')).length;
    const autos = lista(R('claude')).filter((x) => x !== NADA);
    const qs = [
      { id: 'ideia', tipo: 'texto', texto: 'Que parte da sua vida esse app vai cuidar? Pode responder em uma frase.', lugar: 'Ex.: Leituras: a fila de livros, notas por livro e o que ler em seguida',
        ideias: SUGERIDOS.map((x) => [x.nome, x.ic, x.pedido]) },
      { id: 'guardar', tipo: 'varios', texto: `Certo, um app de <b>${esc(P.nome)}</b>. Vou fazer algumas perguntas rápidas para montar do seu jeito.<br>Cada nota do app vai ser ${esc(P.item)}. O que ela guarda? Desmarque o que não serve e escreva o que faltar.`,
        opcoes: P.props, marcadas: P.props, lugar: 'Outras propriedades, separadas por vírgula' },
      { id: 'fontes', tipo: 'varios', texto: 'De onde vêm essas informações?', lugar: 'Outra fonte',
        opcoes: [...(jaTem ? [`As ${jaTem} notas que já estão em ${slugDe(P.nome)}/`] : []), ...P.fontes, ...FONTES_COMUNS],
        marcadas: [...(jaTem ? [`As ${jaTem} notas que já estão em ${slugDe(P.nome)}/`] : []), ...P.fontes.slice(0, 1), 'Eu mesmo escrevo'] },
      { id: 'tela', tipo: 'um', texto: 'O que você quer ver primeiro ao abrir o app?', opcoes: TELAS, sugestao: P.tela, lugar: 'Ou descreva a tela do seu jeito' },
      { id: 'claude', tipo: 'varios', texto: 'O que eu devo fazer sozinho por esse app?', opcoes: [...P.autos, NADA], marcadas: P.autos.slice(0, 2), lugar: 'Outra coisa que eu deva fazer' },
      ...(autos.length || !resp.some((x) => x.id === 'claude') ? [{ id: 'quando', tipo: 'um', texto: 'E com que frequência isso roda?', opcoes: ['Só quando eu pedir', 'Todo dia, às 08:00', 'Toda semana, domingo às 18:00', 'Quando chegar algo novo'],
        sugestao: 'Toda semana, domingo às 18:00', lugar: 'Outro horário ou frequência' }] : []),
      { id: 'aprova', tipo: 'um', texto: `O que precisa do seu ok antes de eu fazer?${P.aprova ? ` <span class="suave">${esc(P.aprova)}</span>` : ''}`,
        opcoes: ['Só o que sair do LifeOS (e-mail, compra, mensagem)', 'Também qualquer mudança nas minhas notas'], sugestao: 'Só o que sair do LifeOS (e-mail, compra, mensagem)', lugar: 'Outra regra' },
      { id: 'nome', tipo: 'texto', texto: 'Última: como chamamos o app?', lugar: 'O nome do app', valor: P.nome },
    ];
    return { qs, slug };
  }
  const atual = () => perguntas().qs.find((q) => !resp.some((x) => x.id === q.id)) || null;
  const total = () => perguntas().qs.length;

  // o que será criado, a partir das respostas
  function plano() {
    const P = perfil, nome = String(R('nome') || P.nome).trim().slice(0, 28), id = slugDe(nome);
    const autos = lista(R('claude')).filter((x) => x !== NADA);
    return { nome, id, ic: P.ic, ideia: String(R('ideia')), item: P.item, props: lista(R('guardar')), fontes: lista(R('fontes')), tela: String(R('tela')), autos,
      quando: autos.length ? String(R('quando') || 'Só quando eu pedir') : 'Só quando você pedir', aprova: String(R('aprova')), skills: P.skills || ['/' + id] };
  }
  const resumoHtml = (a) => `<div class="ent-resumo" id="ap-resumo">
      <div class="ent-res-cab">${svg(a.ic)}<b>${esc(a.nome)}</b><span class="suave p">${esc(a.ideia)}</span></div>
      <dl>
        <dt>${svg('pasta')}Pasta de notas</dt><dd><code>${esc(a.id)}/</code>: cada nota é ${esc(a.item)}, com ${esc(a.props.join(', ') || 'título e texto')}.</dd>
        <dt>${svg('database')}De onde vem</dt><dd>${esc(a.fontes.join('; ') || 'Você escreve')}.</dd>
        <dt>${svg('monitor')}Tela</dt><dd>${esc(a.tela)}, em Apps.</dd>
        <dt>${svg('zap')}${a.skills.length > 1 ? 'Skills' : 'Skill'}</dt><dd>${a.skills.map((x) => `<code>${esc(x)}</code>`).join(' e ')}${a.autos.length ? ': ' + esc(a.autos.join('; ').toLowerCase()) : ': mantém as notas em dia quando você pedir'}.</dd>
        <dt>${svg('clock')}Quando roda</dt><dd>${esc(a.quando)}.</dd>
        <dt>${svg('shield')}Pede o seu ok</dt><dd>${esc(a.aprova)}.</dd>
        <dt>${svg('dash')}Início</dt><dd>O app ganha um widget.</dd>
      </dl></div>`;

  const balao = (quem, html) => `<div class="ent-msg ${quem}">${quem === 'claude' ? `<span class="ent-av">${svg('sparkle')}</span>` : ''}<div class="ent-txt">${html}</div></div>`;
  function desenhar() {
    const { qs } = perguntas(), q = pensando ? null : atual(), fim = !pensando && !q;
    conversa.innerHTML = qs.filter((x) => resp.some((y) => y.id === x.id)).map((x) => balao('claude', x.texto) + balao('eu', esc(resp.find((y) => y.id === x.id).dito))).join('')
      + (pensando ? balao('claude', '<span class="ent-pensa"><i></i><i></i><i></i></span>') : q ? balao('claude', q.texto) : balao('claude', 'Pronto, já tenho o que preciso. Confira o que eu vou criar:') + resumoHtml(plano()));
    passo.textContent = fim ? 'resumo' : `pergunta ${Math.min(resp.length + 1, total())} de ${total()}`;
    if (fim || pensando) area.innerHTML = '';
    else {
      const ops = q.ideias ? `<div class="ent-ops"><span class="p suave">Ideias:</span>${q.ideias.map(([n, ic, ped]) => `<button class="ent-op" data-ideia="${esc(ped)}">${svg(ic)}${esc(n)}</button>`).join('')}</div>`
        : q.opcoes ? `<div class="ent-ops" data-tipo="${q.tipo}">${q.opcoes.map((o) => `<button class="ent-op ${q.tipo === 'varios' && q.marcadas?.includes(o) ? 'on' : ''}" data-op="${esc(o)}" ${q.tipo === 'varios' ? `aria-pressed="${!!q.marcadas?.includes(o)}"` : ''}>${q.tipo === 'varios' ? svg('check') : ''}${esc(o)}</button>`).join('')}
            ${q.sugestao || q.marcadas ? `<button class="ent-op decide" data-decide title="Fica a sugestão do Claude">${svg('sparkle')}Você decide</button>` : ''}</div>` : '';
      area.innerHTML = `${ops}<div class="ent-linha"><textarea class="entrada" id="ap-desc" rows="1" placeholder="${esc(q.lugar || 'Escreva a sua resposta')}"></textarea><button class="btn pri" id="ap-responder">Responder</button></div>`;
      const txt = area.querySelector('#ap-desc'); txt.value = q.id === 'ideia' ? rascunho : q.valor || ''; txt.focus(); if (q.valor) txt.select();
    }
    pe.innerHTML = `${resp.length ? `<button class="btn" id="ap-voltar" title="Refazer a última resposta">${svg('arrowleft')}Voltar</button>` : ''}<span class="direita"></span>
      <button class="btn" data-fechar>Cancelar</button>${fim ? `<button class="btn pri" id="ap-criar">${svg('sparkle')}Criar o app</button>` : ''}`;
    conversa.scrollTop = conversa.scrollHeight;
  }
  function responder(q, v, dito) {
    resp.push({ id: q.id, v, dito });
    if (q.id === 'ideia') perfil = perfilDe(String(v));
    pensando = true; desenhar();
    setTimeout(() => { pensando = false; if (j.el.isConnected) desenhar(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420);
  }
  function enviar() {
    const q = atual(); if (!q) return;
    const txt = area.querySelector('#ap-desc').value.trim();
    if (q.tipo === 'varios') {
      const marc = [...area.querySelectorAll('.ent-op.on')].map((b) => b.dataset.op), extra = txt ? txt.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean) : [];
      let v = [...marc, ...extra]; if (v.includes(NADA) && v.length > 1) v = v.filter((x) => x !== NADA);
      if (!v.length) return app.toast('Marque uma opção ou escreva a resposta.');
      return responder(q, v, v.join(', '));
    }
    if (!txt) return app.toast(q.tipo === 'um' ? 'Escolha uma opção ou escreva a resposta.' : 'Escreva a resposta para continuar.');
    responder(q, txt, txt);
  }
  j.el.addEventListener('click', (e) => {
    const q = atual(), alvo = (sel) => e.target.closest(sel);
    if (alvo('[data-ideia]')) { const t = area.querySelector('#ap-desc'); t.value = alvo('[data-ideia]').dataset.ideia; t.focus(); return; }
    if (alvo('[data-decide]') && q) { const v = q.tipo === 'varios' ? q.marcadas : q.sugestao; return responder(q, v, 'Você decide: ' + lista(v).join(', ')); }
    const op = alvo('[data-op]');
    if (op && q) {
      if (q.tipo === 'um') return responder(q, op.dataset.op, op.dataset.op);
      const on = !op.classList.contains('on'); op.classList.toggle('on', on); op.setAttribute('aria-pressed', String(on));
      if (on) area.querySelectorAll('.ent-op.on').forEach((b) => { if ((op.dataset.op === NADA) !== (b.dataset.op === NADA)) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); } });
      return;
    }
    if (alvo('#ap-responder')) return enviar();
    if (alvo('#ap-voltar')) { const u = resp.pop(); if (u?.id === 'ideia') { rascunho = String(u.v); perfil = null; } pensando = false; return desenhar(); }
    if (!alvo('#ap-criar')) return;
    const a = plano();
    const r = loja.criar(`/criar-app ${a.nome}: ${a.ideia.replace(/^[^:]{1,30}:\s*/, '')}`, { modelo: 'Sonnet' });
    r.fluxo = '/criar-app'; r.custoAlvo = 0.12; r.app = a;
    const LOGS = { pasta: [`CLAUDE.md de ${a.id}/: cada nota é ${a.item}`, `propriedades: ${a.props.join(', ')}`, `fontes: ${a.fontes.join('; ')}`], pagina: ['componentes do design system do LifeOS', `tela: ${a.tela.toLowerCase()}`],
      skill: [`SKILL.md de ${a.skills.join(' e ')}: ${a.autos.join('; ').toLowerCase() || 'manter as notas em dia'}`, `quando roda: ${a.quando.toLowerCase()}`, `pede o seu ok: ${a.aprova.charAt(0).toLowerCase() + a.aprova.slice(1)}`] };
    r.etapas = ETAPAS_APP.map((x) => ({ ...x, log: (LOGS[x.id] || x.log).map((l) => l.replace(/novo/g, a.id)), estado: 'fila', t: 0, linhas: [] }));
    loja.avisar(); feitoPasso('pedir');
    j.fechar();
    app.toast('O Claude está criando o app. Aviso quando estiver pronto.');
    app.ir('entregas/' + r.id);
  });
  j.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'ap-desc') { e.preventDefault(); enviar(); } });
  desenhar();
}

// ====================================================================================================== índice
const VISTAS = [['icones', 'grid', 'Só ícone e nome'], ['lista', 'list', 'Lista'], ['cartoes', 'dash', 'Cartões']];
const lerVista = () => { try { const v = localStorage.getItem('lifeos-apps-vista'); return VISTAS.some(([k]) => k === v) ? v : 'cartoes'; } catch { return 'cartoes'; } };

/** A ajuda do "?": do que um app é feito e quando vale criar um. */
function ajudaApps(app) {
  const { svg } = app;
  app.janela(`
    <div class="janela-cab">${svg('ajuda')}Do que um app é feito<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha g" id="ap-ajuda-corpo">
      <div class="apps-partes g">
        <div>${svg('pasta')}<b>Uma pasta de notas</b><span class="suave">Arquivos de texto seus, com propriedades (<code>financas/</code>, <code>treino/</code>…). É o dado: existe e serve mesmo sem a tela.</span></div>
        <div>${svg('monitor')}<b>Uma tela</b><span class="suave">É o que você abre aqui. Mostra as notas daquele assunto do jeito mais útil: um gráfico, uma fila, um plano da semana.</span></div>
        <div>${svg('zap')}<b>Uma ou mais skills</b><span class="suave">O que o Claude roda, a pedido ou por rotina, para ler o mundo lá fora e manter as notas em dia.</span></div>
      </div>
      <div class="apps-escada" aria-label="Da nota ao app">
        <span class="apps-degrau"><b>Nota</b><span class="p suave">o dado, em texto</span></span>${svg('chevright')}
        <span class="apps-degrau"><b>Artefato</b><span class="p suave">uma tela pronta, de uso único</span></span>${svg('chevright')}
        <span class="apps-degrau on"><b>App</b><span class="p suave">uma tela permanente, sempre em dia</span></span>
      </div>
      <p class="suave apps-quando">Um app nasce quando um conjunto de notas <b>se repete no mesmo formato</b> e você <b>olha para ele com frequência</b>. Antes disso, a nota basta.</p>
      <p class="suave apps-quando">O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba: não precisa de app.</p>
    </div>
    <div class="janela-pe"><button class="btn pri" data-fechar>Entendi</button></div>`, { classe: 'g' });
}

function indice(el, app) {
  const { loja, svg, esc } = app;
  let vista = lerVista();
  const desenhar = () => {
    // o boleto do condomínio acompanha a aprovação #1044; o resto dos números é o que Finanças e Treino mostram
    const boleto = loja.exec('1044')?.estado, fx = fixados();
    const vivo = { ...INSTALADOS, financas: { ...INSTALADOS.financas, sub: INSTALADOS.financas.sub + (boleto === 'aguardando' ? ' · 1 boleto espera o seu ok' : boleto === 'feito' ? ' · boleto do condomínio pago' : '') } };
    const pino = (a, k) => { const on = fx.includes(a.id); return `<button class="btn-ic nu apps-fixar ${on ? 'on' : ''}"${k === 0 ? ' data-tour="apps.fixar"' : ''} data-fixar="${esc(a.id)}" aria-pressed="${on}" title="${on ? 'Tirar do menu principal' : 'Fixar no menu principal'}">${svg('pin')}</button>`; };
    const item = (a, k) => {
      const d = vivo[a.id] || {}, href = `#/apps/${esc(a.id)}`, novo = a.novo ? '<span class="rotulo marca">novo</span>' : '', tr = k === 0 ? ' data-tour="apps.cartao"' : '';
      if (vista === 'icones') return `<div class="apps-item"${tr}><a class="apps-abrir" href="${href}" title="${esc(a.desc)}"><span class="apps-ic g">${svg(a.ic)}</span><b>${esc(a.nome)}</b></a>${pino(a, k)}</div>`;
      if (vista === 'lista') return `<div class="apps-item"${tr}><a class="apps-abrir" href="${href}"><span class="apps-ic">${svg(a.ic)}</span><span class="apps-n"><b>${esc(a.nome)}</b>${novo}</span>
          <span class="apps-d suave">${esc(a.desc)}</span><span class="apps-v">${esc(d.vivo || '')}</span><span class="apps-s p fraco">${(d.skills || []).map((x) => `<code>${esc(x)}</code>`).join(' ')}</span>${pilulaDominio(d.dominio)}</a>${pino(a, k)}</div>`;
      return `<div class="apps-item"${tr}><a class="apps-abrir" href="${href}"><span class="apps-topo"><span class="apps-ic">${svg(a.ic)}</span><b>${esc(a.nome)}</b>${novo}</span>
          <span class="apps-cat">${pilulaDominio(d.dominio)}</span><span class="apps-desc suave">${esc(a.desc)}</span></a>${pino(a, k)}</div>`;
    };
    const novoItem = vista === 'icones' ? `<button class="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo title="Novo app"><span class="apps-ic g">${svg('plus')}</span><b>Novo app</b></button>`
      : `<button class="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo>${svg('plus')}<b>Novo app</b>${vista === 'lista' ? '<span class="p suave">O Claude faz uma entrevista rápida e cria a pasta, a tela e a skill.</span>' : ''}</button>`;
    const g = el.querySelector('#ap-grade'); g.className = 'apps-lista v-' + vista; g.innerHTML = APPS.map(item).join('') + novoItem;
    el.querySelector('#ap-conta').textContent = APPS.length;
    el.querySelectorAll('#ap-vista button').forEach((b) => { const on = b.dataset.v === vista; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  };
  el.innerHTML = `
    <div class="titulo-pag"><div data-tour="apps.titulo"><h1>Apps</h1>
        <p class="suave apps-intro">App é para o que é <b>seu</b>: uma parte da sua vida que merece uma tela feita sob medida.</p></div>
      <div class="acoes">
        <div class="seg" id="ap-vista" role="group" aria-label="Formato da lista" data-tour="apps.vista">${VISTAS.map(([k, ic, t]) => `<button data-v="${k}" title="${t}">${svg(ic)}</button>`).join('')}</div>
        <button class="btn-ic" id="ap-ajuda" data-tour="apps.anatomia" title="Do que um app é feito">${svg('ajuda')}</button>
        <button class="btn pri" id="ap-novo" data-tour="apps.novo">${svg('plus')}Novo app</button></div></div>
    <div class="pilha g">
      <section data-tour="apps.instalados">
        <div class="sec-tit">Seus apps <span class="contador" id="ap-conta"></span></div>
        <div id="ap-grade"></div>
      </section>
    </div>`;
  desenhar();
  el.addEventListener('click', (e) => {
    const alvo = (sel) => e.target.closest(sel);
    if (alvo('#ap-novo, [data-novo]')) return novoApp(app);
    if (alvo('#ap-ajuda')) return ajudaApps(app);
    const v = alvo('#ap-vista button'); if (v) { vista = v.dataset.v; try { localStorage.setItem('lifeos-apps-vista', vista); } catch { /* vale só nesta visita */ } return desenhar(); }
    const f = alvo('[data-fixar]');
    if (f) { const sim = !fixados().includes(f.dataset.fixar); fixar(f.dataset.fixar, sim); desenhar();
      return app.toast(sim ? `${esc(APPS.find((a) => a.id === f.dataset.fixar)?.nome || 'App')} agora fica no menu principal.` : 'Tirado do menu principal. O app continua aqui em Apps.'); }
  });
  let sinal = loja.exec('1044')?.estado, quantos = APPS.length;
  return loja.em('muda', () => { const s = loja.exec('1044')?.estado; if (s !== sinal || APPS.length !== quantos) { sinal = s; quantos = APPS.length; desenhar(); } });
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'apps', area: 'apps', titulo: null, render: indice,
    tour: {
      nome: 'Apps',
      resumo: 'Os apps são só o que é personalizado: telas feitas sob medida para uma parte da sua vida, como Finanças e Treino. Cada app é uma pasta de notas, uma tela e uma ou mais skills. O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba.',
      regioes: [
        { sel: '[data-tour="apps.titulo"]', titulo: 'O que é um app', tipo: ['A'], voce: 'Lê a regra da página: app é para o que é seu, uma parte da sua vida que merece uma tela sob medida. Agenda, Diário, E-mail e Memória não aparecem aqui: são nativos e têm aba própria.', claude: 'Nada: é só o título.' },
        { sel: '[data-tour="apps.vista"]', titulo: 'Formato da lista', tipo: ['A'], voce: 'Escolhe como ver os apps, em três botões: **Só ícone e nome** (a descrição aparece ao parar o mouse no ícone), **Lista** (uma linha por app: descrição, o número do momento, as skills e a categoria) ou **Cartões** (ícone, nome, categoria e uma descrição de até duas linhas; é o formato inicial). A escolha fica guardada neste navegador.', claude: 'Nada: é só o jeito de ver.', como: 'chave `lifeos-apps-vista` do navegador: `icones`, `lista` ou `cartoes`', experimente: 'Clique no botão do meio e veja a lista; depois volte para os cartões.' },
        { sel: '[data-tour="apps.anatomia"]', titulo: 'Do que um app é feito', tipo: ['A'], voce: 'Clica no "?" para abrir a ajuda: as três peças (uma pasta de notas, uma tela, uma ou mais skills), a escada **Nota → Artefato → App** e quando vale criar um app (as notas se repetem no mesmo formato e você olha para elas com frequência). Fecha em "Entendi", no ×, com Esc ou clicando fora.', claude: 'Só mexe na pasta de notas. A tela lê o que ele escreveu.', como: 'cada skill é um arquivo SKILL.md; as notas são arquivos de texto com propriedades' },
        { sel: '[data-tour="apps.novo"]', titulo: 'Novo app: a entrevista', tipo: ['B'], voce: 'Clica para abrir a entrevista: o Claude pergunta uma coisa por vez, em 8 perguntas (o assunto, o que cada nota guarda, de onde vêm os dados, a tela, o que ele faz sozinho, com que frequência, o que pede o seu ok e o nome). No fim você confere o resumo do que será criado e clica em **Criar o app**. A mesma entrevista abre pelo "Novo app" do menu "+" do cabeçalho, de qualquer tela.', claude: 'Depois do "Criar o app": lê o contexto, cria a pasta de notas, desenha a tela e escreve a skill (os três em paralelo) e publica. O resultado chega em Entregas como "App novo pronto", com o que ficou combinado; o app entra nesta lista e ganha um widget no Início.', como: '`claude -p "/criar-app …" --model sonnet`. No protótipo o roteiro da entrevista é fixo: só as sugestões mudam conforme o assunto da primeira resposta.', experimente: 'Clique em "Novo app", escolha a ideia "Leituras" e vá respondendo com "Você decide".' },
        { sel: '[data-tour="apps.instalados"]', titulo: 'Seus apps', tipo: ['A', 'C'], voce: 'Vê todos os seus apps e, no fim, o cartão tracejado "Novo app". O número ao lado do título conta os apps. Um app recém-criado entra aqui sozinho, com a etiqueta "novo".', claude: 'Mantém os dados de cada app em dia: as skills rodam a pedido ou por rotina e escrevem nas notas que a tela lê. Quando termina de criar um app, ele aparece aqui sem recarregar a página.' },
        { sel: '[data-tour="apps.cartao"]', titulo: 'O cartão de um app', tipo: ['A'], voce: 'Clica em qualquer ponto do cartão para abrir o app. No formato Cartões ele mostra o ícone, o título, a categoria (a pílula colorida) e a descrição. No formato Lista entram também o número do momento e as skills; no formato de ícones ficam só o ícone e o nome.', claude: 'Nada no cartão: ele só leva à tela do app.', experimente: 'Abra o Finanças e volte pela aba Apps.' },
        { sel: '[data-tour="apps.fixar"]', titulo: 'Fixar no menu principal', tipo: ['A'], voce: 'Passa o mouse no cartão e clica no alfinete do canto: o app vira uma aba do menu principal, logo antes da aba Apps. Fixado, o alfinete fica laranja e sempre à vista; clicando de novo, o app sai do menu (e continua aqui). Em telas de toque o alfinete aparece sempre.', claude: 'Nada: é um atalho seu.', como: 'chave `lifeos-apps-fixados` do navegador (a lista dos apps fixados, na ordem em que você fixou)', experimente: 'Fixe o Treino e veja a aba nova no menu.' },
        { sel: '#abas [data-fixado]', titulo: 'O app fixado no menu', tipo: ['A'], voce: 'Clica na aba para abrir o app direto, de qualquer tela. Dentro dele, é a aba do app que fica acesa, e não a aba Apps. Para tirar, volte a Apps e clique no alfinete.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="apps.novo-cartao"]', titulo: 'Como responder à entrevista', tipo: ['B'], voce: 'Este cartão tracejado abre a mesma entrevista do botão "Novo app". Em cada pergunta você clica numa opção pronta (nas de múltipla escolha, marca e desmarca e depois clica em "Responder"; as sugestões já vêm marcadas), ou escreve na caixa (Enter envia), ou clica em **Você decide** para ficar com a sugestão. **Voltar** refaz a última resposta. Marcando "Nada por enquanto: só guardar", a pergunta da frequência some. "Cancelar", ×, Esc ou um clique fora descartam tudo.', claude: 'Faz as perguntas com sugestões que mudam conforme o assunto: leituras, viagens, casa, estúdio ou outro.' },
      ],
    } },
];
