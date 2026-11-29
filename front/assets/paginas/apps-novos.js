// A tela de um app (`#/apps/:id`): o manifesto desenhado pela biblioteca de blocos (apps-vida.js). Vale para todo app,
// inclusive Finanças e Treino, que são manifestos do cofre de demonstração. Os dados de cada bloco vêm da ponte já
// resolvidos (`GET /api/apps/:slug`, pelo cliente em clientes/apps.js); o tour sai dos blocos do manifesto.
import { APPS } from './_apps.js';
import { INSTALADOS } from '../dados/apps.js';
import { telaDoApp } from '../clientes/apps.js';
import { DESENHISTAS, AJUDA_PADRAO, tourDe, textoDoDia } from './apps-vida.js';

/** O tour desta rota: um objeto só, cujas regiões são trocadas pelas do app aberto (a casca guarda a referência). */
const TOUR = { nome: 'Um app', resumo: '', regioes: [] };

const REGIOES_FIXAS = {
  titulo: { titulo: 'O app', tipo: ['A'], voce: 'Confere o ícone, o nome e a descrição do app. A etiqueta "novo" marca o app que acabou de ser criado.', claude: 'Escolheu o ícone pelo assunto e escreveu a descrição a partir da sua primeira resposta na entrevista.', como: 'o manifesto `.lifeos/apps/<app>/app.yaml`: a tela é uma lista de blocos de uma biblioteca fixa, nunca código' },
  widget: { titulo: 'Ver o widget no Início', tipo: ['A'], voce: 'Clica para ir ao Início, onde o app tem um widget. Lá você arrasta o widget para onde quiser e puxa as bordas para mudar o tamanho.', claude: 'Criou o widget junto com o app: ele mostra quantas notas a pasta tem, a descrição e as skills.' },
  pecas: { titulo: 'Do que ele é feito', tipo: ['A'], voce: 'Confere as peças: a pasta de notas, esta tela, a skill (ou as skills) e o widget no Início.', claude: 'Criou todas de uma vez quando você pediu o app.' },
  combinado: { titulo: 'O que ficou combinado', tipo: ['A', 'C'], voce: 'Relê as respostas da entrevista: o que cada nota guarda, de onde vêm os dados, a tela, o que o Claude faz sozinho, quando roda e o que pede o seu ok.', claude: 'Segue este combinado: roda na frequência escolhida e para antes do que você disse que precisa do seu ok.', como: 'o campo `combinado` do manifesto; as regras ficam no CLAUDE.md da pasta e no SKILL.md da skill' },
  claude: { titulo: 'O que o Claude faz aqui', tipo: ['B', 'C'], voce: 'Lê como o app se mantém. Para mudar esta tela, peça o ajuste no chat flutuante: o Claude troca os blocos do manifesto.', claude: 'A skill dona lê o que chega (e-mails, capturas, a agenda) e escreve as notas desta pasta.' },
  naoexiste: { titulo: 'App que não existe', tipo: ['A'], voce: 'Este endereço não é de nenhum app seu (ele pode ter sido tirado). Clique em "Ver os apps" para voltar à lista.', claude: 'Nada.' },
  carregando: { titulo: 'O app', tipo: ['A'], voce: 'A tela do app está chegando da ponte.', claude: 'Nada.' },
};
const regiao = (sel, r) => ({ sel, ...r });

function tourDoApp(m, blocos, generico) {
  const regs = [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.titulo)];
  for (const b of blocos) {
    const a = b.config.ajuda || AJUDA_PADRAO[b.bloco]?.(b) || { titulo: b.bloco, voce: '' };
    regs.push(regiao(`[data-tour="${tourDe(b)}"]`, { titulo: a.titulo || b.config.titulo || b.bloco, tipo: a.tipo || ['A'], voce: a.voce, claude: a.claude || 'Mantém os dados pela skill do app.', ...(a.como ? { como: a.como } : {}), ...(a.experimente ? { experimente: a.experimente } : {}) }));
  }
  if (generico) {
    regs.splice(1, 0, regiao('[data-tour="app.widget"]', REGIOES_FIXAS.widget));
    regs.push(regiao('[data-tour="app.pecas"]', REGIOES_FIXAS.pecas));
    if (m.combinado) regs.push(regiao('[data-tour="app.combinado"]', REGIOES_FIXAS.combinado));
    regs.push(regiao('[data-tour="app.claude"]', REGIOES_FIXAS.claude));
  }
  return regs;
}
function trocarTour(nome, resumo, regioes) { TOUR.nome = nome; TOUR.resumo = resumo; TOUR.regioes.splice(0, TOUR.regioes.length, ...regioes); }

const ROTULOS = { nota: ['pasta', 'cada nota é'], guarda: ['pasta', 'guarda'], fontes: ['database', 'de onde vem'], tela: ['monitor', 'a tela'], sozinho: ['zap', 'o Claude faz sozinho'],
  quando: ['clock', 'quando roda'], ok: ['shield', 'pede o seu ok'] };
const comoTexto = (v) => (Array.isArray(v) ? v.join(', ') : v && typeof v === 'object' ? Object.values(v).join(', ') : String(v ?? ''));

function render(el, app) {
  const { svg, esc, params, loja } = app;
  const slug = params.id;
  const estados = new Map(); // a memória de cada bloco entre um desenho e outro (filtro, busca, modo do gráfico)
  let limpezas = [];
  let ultimo = null;
  const limpar = () => { limpezas.forEach((f) => { try { f(); } catch { /* ok */ } }); limpezas = []; };

  function desenhar() {
    const a = APPS.find((x) => x.id === slug);
    const t = telaDoApp(slug);
    if (!a && (t.estado !== 'carregando')) {
      limpar();
      trocarTour('Um app', 'Esse endereço não é de um app.', [regiao('[data-tour="app.naoexiste"]', REGIOES_FIXAS.naoexiste)]);
      el.innerHTML = `<div class="caixa" data-tour="app.naoexiste"><div class="vazio">${svg('apps')}<h3>Esse app não existe</h3><p>Ele pode ter sido tirado. Os seus apps estão em Apps.</p><a class="btn" href="#/apps">Ver os apps</a></div></div>`;
      return;
    }
    if (t.estado !== 'pronto' || !t.dado) {
      if (t.estado === 'erro') {
        limpar();
        trocarTour(a?.nome || 'Um app', '', [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.titulo)]);
        el.innerHTML = `<div class="titulo-pag"><div data-tour="app.titulo"><h1>${svg(a?.ic || 'apps')} ${esc(a?.nome || slug)}</h1></div></div>
          <div class="caixa"><div class="vazio">${svg('info')}<h3>Não deu para abrir este app</h3><p>${esc(t.erro || 'A ponte não respondeu.')}</p><a class="btn" href="#/apps">Ver os apps</a></div></div>`;
        return;
      }
      if (!ultimo) {
        trocarTour(a?.nome || 'Um app', '', [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.carregando)]);
        el.innerHTML = `<div class="titulo-pag"><div data-tour="app.titulo"><h1>${svg(a?.ic || 'apps')} ${esc(a?.nome || slug)}</h1><p class="suave">${esc(a?.desc || '')}</p></div></div>
          <div class="caixa"><div class="vazio"><span class="ent-pensa"><i></i><i></i><i></i></span><p>Carregando o app…</p></div></div>`;
      }
      return;
    }
    if (t.dado === ultimo) return;
    ultimo = t.dado;
    montar(t.dado, a);
  }

  function ctxDe(dado) {
    const c = {
      app, svg, esc, loja, raiz: el, manifesto: dado.manifesto, hoje: loja.hoje ? loja.hoje() : dado.hoje,
      estado: (b) => { if (!estados.has(b.i)) estados.set(b.i, {}); return estados.get(b.i); },
      redesenhar(b, { foco = false } = {}) {
        const velho = el.querySelector(`.ap-bloco[data-b="${b.i}"]`); if (!velho) return;
        const ativo = foco && document.activeElement?.matches?.('[data-busca]') ? { pos: document.activeElement.selectionStart } : null;
        const novo = document.createElement('div'); novo.innerHTML = DESENHISTAS[b.bloco].html(b, c);
        // os cartões da lateral são vários elementos: troca todos os do bloco
        const irmaos = [...el.querySelectorAll(`[data-b="${b.i}"]`)].filter((x) => x.classList.contains('ap-bloco'));
        velho.replaceWith(...novo.childNodes); irmaos.slice(1).forEach((x) => x.remove());
        if (ativo) { const i = el.querySelector(`[data-b="${b.i}"] [data-busca]`); if (i) { i.focus(); i.setSelectionRange(ativo.pos, ativo.pos); } }
        const d = DESENHISTAS[b.bloco].depois?.(el, b, c); if (d) limpezas.push(d);
      },
    };
    return c;
  }

  function montar(dado, a) {
    limpar();
    const m = dado.manifesto, blocos = dado.blocos || [], c = ctxDe(dado);
    const por = (onde) => blocos.filter((b) => b.onde === onde);
    const generico = !por('lateral').length; // um app sem lateral própria mostra as peças, o combinado e o que o Claude faz
    trocarTour(m.nome, m.resumo || m.descricao, tourDoApp(m, blocos, generico));
    const html = (b) => (b.erro ? `<div class="aviso atencao ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">${svg('info', 'st atencao')}<div><b>Este bloco não abriu</b><div class="p suave">${esc(b.erro)}</div></div></div>` : DESENHISTAS[b.bloco]?.html(b, c) || '');
    const d = INSTALADOS[m.slug] || {}, pasta = String(m.pasta || '').replace(/\/$/, ''), skills = m.skills?.length ? m.skills : [m.skill];
    const novo = a?.novo ? ' <span class="rotulo marca">novo</span>' : '';
    const sub = m.subtitulo ? textoDoDia(m.subtitulo, c.hoje) : '';
    const cab = sub ? `<h1>${esc(m.nome)} <span class="n">${esc(sub)}</span>${novo}</h1>` : `<h1>${svg(m.icone || 'apps')} ${esc(m.nome)}${novo}</h1><p class="suave">${esc(m.descricao)}</p>`;
    const combinado = m.combinado && typeof m.combinado === 'object' ? Object.entries(m.combinado) : [];
    const lateralGenerica = generico ? `
      <section data-tour="app.pecas"><h3>Do que este app é feito</h3>
        <ul class="mini-lista"><li>${svg('pasta')}<span>a pasta <a href="#/memoria/${esc(pasta)}"><code>${esc(pasta)}/</code></a></span></li><li>${svg('monitor')}<span>esta tela</span></li>
          ${skills.map((s) => `<li>${svg('zap')}<span>a skill <code>${esc(s)}</code></span></li>`).join('')}<li>${svg('dash')}<span>um widget no Início</span></li></ul></section>
      ${combinado.length ? `<section data-tour="app.combinado"><h3>O que ficou combinado</h3>
        <ul class="mini-lista ent-combinado">${combinado.map(([k, v]) => { const [ic, rot] = ROTULOS[k] || ['check', k]; return `<li>${svg(ic)}<span>${esc(rot)}: ${esc(comoTexto(v))}</span></li>`; }).join('')}</ul></section>` : ''}
      <section data-tour="app.claude"><h3>O que o Claude faz aqui</h3><p class="p suave">A skill <code>${esc(m.skill)}</code> lê o que chega (e-mails, capturas, a agenda) e escreve as notas desta pasta. Você pode pedir um ajuste nesta tela a qualquer momento: o Claude troca os blocos do manifesto, como uma versão nova.</p></section>` : '';
    el.innerHTML = `
      <div class="titulo-pag"><div data-tour="app.titulo">${cab}</div>
        <div class="acoes">${por('titulo').map(html).join('')}${generico ? `<a class="btn" data-tour="app.widget" href="#/">${svg('dash')}Ver o widget no Início</a>` : ''}</div></div>
      ${por('topo').map((b) => `<div class="ap-topo">${html(b)}</div>`).join('')}
      <div class="colunas" style="margin-top:${por('topo').length ? 24 : 0}px">
        <div class="pilha g">${por('principal').map(html).join('') || (generico && !blocos.some((b) => b.onde !== 'titulo') ? `<div class="caixa"><div class="vazio">${svg('apps')}<p>Esta tela ainda não tem blocos.</p></div></div>` : '')}</div>
        <aside class="lateral">${por('lateral').map(html).join('')}${lateralGenerica}</aside>
      </div>`;
    void d;
    for (const b of blocos) { const f = !b.erro && DESENHISTAS[b.bloco]?.depois?.(el, b, c); if (f) limpezas.push(f); }
    c.blocos = blocos;
    el._apCtx = c;
  }

  const bloco = (alvo) => { const c = el._apCtx; const i = Number(alvo?.dataset.b); return c?.blocos?.find((b) => b.i === i) || null; };
  el.addEventListener('click', (e) => {
    const alvo = e.target.closest('[data-a][data-b]'); if (!alvo) return;
    const b = bloco(alvo); if (!b) return;
    DESENHISTAS[b.bloco]?.clique?.(alvo, b, el._apCtx);
  });
  el.addEventListener('change', (e) => {
    const alvo = e.target.closest('[data-b]'); const b = bloco(alvo); if (!b) return;
    if (alvo.matches('[data-marcar]')) DESENHISTAS[b.bloco]?.marcou?.(alvo, b, el._apCtx);
    if (alvo.matches('[data-importar]')) DESENHISTAS[b.bloco]?.mudou?.(alvo, b, el._apCtx);
  });
  el.addEventListener('input', (e) => {
    const alvo = e.target.closest('[data-busca]'); const b = bloco(alvo); if (b) DESENHISTAS[b.bloco]?.digitou?.(alvo, b, el._apCtx);
  });
  desenhar();
  const parar = loja.em('muda', (ev) => {
    const m = ev?.detail ?? ev;
    if (m && m.recurso && m.recurso !== 'apps' && m.recurso !== 'execucoes' && m.recurso !== 'aprovacoes') return;
    if (m?.recurso === 'apps' && m.id && m.id !== slug) return;
    // execuções e aprovações: só a lista que acompanha uma aprovação precisa redesenhar
    if (m?.recurso === 'execucoes' || m?.recurso === 'aprovacoes') { const c = el._apCtx; c?.blocos?.filter((b) => b.config.aprovacao).forEach((b) => c.redesenhar(b)); return; }
    desenhar();
  });
  return () => { parar(); limpar(); };
}

export const paginas = [{ classe: 'tela-cheia', rota: 'apps/:id', area: 'apps', titulo: (p) => [APPS.find((x) => x.id === p.id)?.nome || p.id], render, tour: TOUR }];
