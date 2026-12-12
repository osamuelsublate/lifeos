// A tela de um app (`#/apps/:id`): o manifesto desenhado pela biblioteca de blocos (apps-vida.js). Vale para todo app,
// inclusive Finanças e Treino, que são manifestos do cofre de demonstração. Os dados de cada bloco vêm da ponte já
// resolvidos (`GET /api/apps/:slug`, pelo cliente em clientes/apps.js); o tour sai dos blocos do manifesto. Um app com
// `vista` mostra a tela desenhada pelo Claude (_apps-vista.js); um app de projeto, o próprio app web (_apps-projeto.js).
import { APPS, esquecerFixado } from './_apps.js';
import { ponte } from '../ponte.js';
import { INSTALADOS } from '../dados/apps.js';
import { telaDoApp, projetoDe } from '../clientes/apps.js';
import { DESENHISTAS, AJUDA_PADRAO, tourDe, textoDoDia } from './apps-vida.js';
import { iframeDaVista, ligarVista, origemIsolada } from './_apps-vista.js';
import { montarProjeto, processos, REGIOES_DO_PROJETO } from './_apps-projeto.js';
import { montarPlugin } from './_apps-plugin.js';
import { markdown } from '../clientes/entregas.js';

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
  vista: { titulo: 'A tela do app', tipo: ['A', 'B'], voce: 'Usa a tela que o Claude desenhou para este app, com os dados das notas da pasta. Os botões dela pedem ao LifeOS: rodar a skill do app, abrir uma nota da pasta na Memória ou pedir um ajuste. Ela se atualiza sozinha quando uma nota da pasta muda.', claude: 'Desenhou esta tela em HTML com o kit do LifeOS, a partir da entrevista; muda quando você pede um ajuste.', como: 'a `vista.html` do app (`.lifeos/apps/<app>/`), servida pela origem isolada (`/app/<app>/vista`) num iframe sem acesso ao app nem à API; ela só lê as notas da pasta, que a ponte injeta' },
  ajustar: { titulo: 'Ajustar com o Claude', tipo: ['B'], voce: 'Abre o chat flutuante já com "Ajustar o app …:". Diga o que mudar na tela ou no widget: o Claude faz a versão nova.', claude: 'Redesenha a tela (e o widget) com o kit e registra o app de novo; o git guarda as versões anteriores.' },
  menu: { titulo: 'Mais ações do app', tipo: ['A'], voce: 'Abre o menu do app. "Excluir app" mostra o que vai para a lixeira (o app, a pasta das notas, a skill e as rotinas) e pede a sua confirmação.', claude: 'Nada: excluir é seu, na tela.', como: '`DELETE /api/apps/<app>`: tudo vai para `.lixeira/` e se restaura em Memória › Lixeira' },
  plugin: { titulo: 'O app no container', tipo: ['A'], voce: 'Usa o app: a tela é o próprio app, rodando num container que o LifeOS subiu no Docker do seu computador. A barra mostra o estado (verde ligado, amarelo ligando, cinza desligado, vermelho com erro), liga e desliga, abre numa aba nova e mostra os logs.', claude: 'Nada sozinho nesta onda: o LifeOS sobe o container e o Docker religa se ele cair.', como: 'o projeto Compose `lifeos-<app>` com a pasta `~/lifeos-apps/<app>/` (o contrato `lifeos-app.json` e o `infra/compose.yaml`), atrás do portão `/apps/<app>/` na origem 7731' },
  info: { titulo: 'Do que este app é feito', tipo: ['A'], voce: 'Abre e fecha o painel com as peças do app (a pasta, a tela, as skills, o widget) e o que ficou combinado na entrevista.', claude: 'Nada: são as peças que ele criou.' },
};
const regiao = (sel, r) => ({ sel, ...r });

// ====================================================================================================== app novo
// A porta de entrada de todo app novo (onda 4.1, docs/reestruturacao/spec.md §7): o botão "Novo app" abre o chat com
// `/spec-plan`; a pessoa diz o nome ou a ideia ("um app para controlar minhas plantas") e o Claude conduz a entrevista,
// que cria a pasta `~/lifeos-apps/<slug>/` (`mcp__lifeos__app_novo`) e grava `spec/` e `plan/` nela. Voltando com o
// mesmo nome, a entrevista continua de onde parou.
export function novoAppPeloChat(app, nome = '') {
  app.abrirPaleta(`/spec-plan ${nome}`.trimEnd() + ' ');
}

// A construção onda a onda (onda 4.2): "Construir a próxima onda" abre o chat com `/construir-app <slug>`; o Claude
// executa só a onda ativa do `plan/indice.md`, sobe o app pelo LifeOS, confere pelo print e pelos logs, atualiza o
// plano e para com o "Teste da pessoa" da onda.
export function construirPeloChat(app, slug) {
  app.abrirPaleta(`/construir-app ${slug}`);
}
/** O botão, com a onda ativa visível ("Construir a próxima onda · 1.1"). */
const botaoConstruir = (svg, esc, onda, pri = true) =>
  `<button class="btn${pri ? ' pri' : ''}" type="button" data-construir data-tour="app.construir">${svg('sparkle')}Construir a próxima onda <span class="n" data-onda>· ${esc(onda)}</span></button>`;
const REGIAO_CONSTRUIR = { titulo: 'Construir a próxima onda', tipo: ['B'], voce: 'Clica para abrir o chat já com `/construir-app` e envia. O número ao lado é a onda ativa do plano.', claude: 'Constrói só a onda ativa a partir do modelo de app do LifeOS, sobe o app, confere pelo print e pelos logs, marca a onda como concluída no plano, faz o commit no git do app e para com o "Teste da pessoa" da onda.', como: 'a skill `/construir-app` do cofre; a onda ativa é o "Onde estamos" do `plan/indice.md`', experimente: 'Clique, envie e, no fim, faça o teste que o Claude mostrar.' };

const REGIOES_DO_PLANEJAMENTO = [
  regiao('[data-tour="app.titulo"]', { titulo: 'O app em planejamento', tipo: ['A'], voce: 'Confere o nome e a descrição do app que você pediu. Ele ainda não tem tela: primeiro vem a entrevista e o plano.', claude: 'Criou a pasta do app (com o git próprio) quando você começou a entrevista.', como: 'a pasta `~/lifeos-apps/<app>/` com o `lifeos-app.json`, `spec/` e `plan/`; sem `infra/`, o app está em planejamento' }),
  regiao('[data-tour="app.planejamento"]', { titulo: 'Onde a entrevista está', tipo: ['A', 'B'], voce: 'Vê em que etapa a entrevista parou (de 1 a 7) e clica em **Continuar a entrevista** para seguir de onde parou, no chat.', claude: 'Retoma pela primeira etapa que ainda não foi escrita.', como: 'a skill `/spec-plan` (sete etapas: o que o app faz, quem usa, telas, visual, dados, arquitetura, plano)' }),
  regiao('[data-tour="app.plano"]', { titulo: 'O plano de construção', tipo: ['A'], voce: 'Lê o plano: as fases, o que você consegue fazer ao fim de cada uma e onde a construção está.', claude: 'Escreveu o plano na etapa 7, em fases e ondas pequenas, cada uma testável no navegador.', como: 'o `plan/indice.md` do app (`GET /api/apps/<app>/plano`)' }),
];
const NOMES_DAS_ETAPAS = ['O que o app faz', 'Quem usa', 'Telas e ações', 'Como o app fica', 'O que o app guarda', 'Arquitetura', 'Plano de construção'];

function tourDoApp(m, blocos, generico) {
  const regs = [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.titulo)];
  for (const b of blocos) {
    const a = b.config.ajuda || AJUDA_PADRAO[b.bloco]?.(b) || { titulo: b.bloco, voce: '' };
    regs.push(regiao(`[data-tour="${tourDe(b)}"]`, { titulo: a.titulo || b.config.titulo || b.bloco, tipo: a.tipo || ['A'], voce: a.voce, claude: a.claude || 'Mantém os dados pela skill do app.', ...(a.como ? { como: a.como } : {}), ...(a.experimente ? { experimente: a.experimente } : {}) }));
  }
  if (ponte.ligada) regs.push(regiao('[data-tour="app.menu"]', REGIOES_FIXAS.menu));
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

/** A lateral "Do que este app é feito / O que ficou combinado / O que o Claude faz aqui" (na vista, o painel ⓘ). */
function pecasDoApp(m, { svg, esc }, { tour = true, vista = false } = {}) {
  const pasta = String(m.pasta || '').replace(/\/$/, ''), skills = m.skills?.length ? m.skills : [m.skill];
  const combinado = m.combinado && typeof m.combinado === 'object' ? Object.entries(m.combinado) : [];
  const t = (k) => (tour ? ` data-tour="app.${k}"` : '');
  return `
      <section${t('pecas')}><h3>Do que este app é feito</h3>
        <ul class="mini-lista"><li>${svg('pasta')}<span>a pasta <a href="#/memoria/${esc(pasta)}"><code>${esc(pasta)}/</code></a></span></li><li>${svg('monitor')}<span>esta tela${vista ? ' (desenhada pelo Claude)' : ''}</span></li>
          ${skills.map((s) => `<li>${svg('zap')}<span>a skill <code>${esc(s)}</code></span></li>`).join('')}<li>${svg('dash')}<span>um widget no Início</span></li></ul></section>
      ${combinado.length ? `<section${t('combinado')}><h3>O que ficou combinado</h3>
        <ul class="mini-lista ent-combinado">${combinado.map(([k, v]) => { const [ic, rot] = ROTULOS[k] || ['check', k]; return `<li>${svg(ic)}<span>${esc(rot)}: ${esc(comoTexto(v))}</span></li>`; }).join('')}</ul></section>` : ''}
      <section${t('claude')}><h3>O que o Claude faz aqui</h3><p class="p suave">A skill <code>${esc(m.skill)}</code> lê o que chega (e-mails, capturas, a agenda) e escreve as notas desta pasta. Você pode pedir um ajuste nesta tela a qualquer momento: ${vista ? 'o Claude redesenha a tela, como uma versão nova' : 'o Claude troca os blocos do manifesto, como uma versão nova'}.</p></section>`;
}
/** O `…` do título (com a ponte): o menu com "Excluir app". */
const botaoMenu = (m, svg) => (ponte.ligada ? `<button class="btn-ic" type="button" id="ap-menu-${String(m.slug).replace(/[^\w-]/g, '-')}" data-app-menu data-tour="app.menu" title="Mais ações do app" aria-haspopup="menu">${svg('dots')}</button>` : '');

/** "Excluir app": a confirmação lista o que vai para a lixeira; confirmar chama `DELETE /api/apps/<slug>`. */
function excluirApp(app, m) {
  const { svg, esc } = app;
  const a = APPS.find((x) => x.id === m.slug), pasta = String(m.pasta || '').replace(/\/+$/, '');
  const n = a?.notas ?? INSTALADOS[m.slug]?.notas ?? null;
  const skills = [...new Set([m.skill, ...(Array.isArray(m.skills) ? m.skills : [])].filter(Boolean))];
  const rotinas = Array.isArray(m.rotinas) ? m.rotinas : [];
  const j = app.janela(`
    <div class="janela-cab">${svg('trash')}Excluir o app ${esc(m.nome)}?<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha" id="ap-excluir">
      <p>Vai para a lixeira:</p>
      <ul class="mini-lista">
        <li>${svg(m.icone || 'apps')}<span>o app: a tela, o widget e o manifesto <code>.lifeos/apps/${esc(m.slug)}/</code></span></li>
        ${pasta ? `<li>${svg('pasta')}<span>a pasta <code>${esc(pasta)}/</code>${n != null ? `, com ${n} ${n === 1 ? 'nota' : 'notas'}` : ''}</span></li>` : ''}
        ${skills.map((x) => `<li>${svg('zap')}<span>a skill <code>${esc(x)}</code></span></li>`).join('')}
        ${rotinas.length ? rotinas.map((r) => `<li>${svg('clock')}<span>a rotina <code>${esc(r)}</code></span></li>`).join('') : `<li>${svg('clock')}<span class="suave">nenhuma rotina</span></li>`}
      </ul>
      <p class="suave">Nada some de vez: dá para restaurar tudo em <b>Memória › Lixeira</b>. A pasta e a skill ficam se outro app ainda usa.</p>
    </div>
    <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" id="ap-excluir-ok">${svg('trash')}Excluir app</button></div>`);
  const ok = j.el.querySelector('#ap-excluir-ok');
  ok.focus();
  ok.addEventListener('click', async () => {
    ok.disabled = true;
    try {
      await ponte.del(`/api/apps/${encodeURIComponent(m.slug)}`);
      j.fechar();
      const k = APPS.findIndex((x) => x.id === m.slug); if (k >= 0) APPS.splice(k, 1); // o SSE confirma; a lista já muda
      esquecerFixado(m.slug);
      app.toast(`O app <b>${esc(m.nome)}</b> foi para a lixeira. Dá para restaurar em Memória › Lixeira.`);
      app.ir('apps');
    } catch (e) {
      ok.disabled = false;
      app.toast(`O app não foi excluído: ${esc(e.message)}`, 6000, { erro: true });
    }
  });
}

const temVista = (dado) => !!(dado?.vista ?? dado?.manifesto?.vista);

/** O painel ⓘ de um app de projeto: a pasta do código, os processos, o widget, o túnel e o que o Claude faz. */
function pecasDoProjeto(m, p, { svg, esc }) {
  const ps = processos(p), pasta = String(m.pasta || '').replace(/\/+$/, '');
  return `
      <section><h3>Do que este app é feito</h3>
        <ul class="mini-lista">${p?.pasta ? `<li>${svg('code')}<span>o código em <code>${esc(p.pasta)}</code></span></li>` : ''}
          ${ps.map((x) => `<li>${svg('terminal')}<span>o processo <code>${esc(x.nome)}</code>${x.porta ? `, na porta ${esc(String(x.porta))}` : ''}${x.principal ? ' (a tela)' : ''}</span></li>`).join('')}
          ${pasta ? `<li>${svg('pasta')}<span>as notas em <a href="#/memoria/${esc(pasta)}"><code>${esc(pasta)}/</code></a></span></li>` : ''}
          <li>${svg('dash')}<span>${p?.widget_url ? 'um widget no Início, com uma tela do próprio app' : 'um widget no Início, com o estado do app'}</span></li>
          ${p?.tunel ? `<li>${svg('globe')}<span>um túnel do ngrok para o processo <code>${esc(p.tunel.processo || '')}</code></span></li>` : ''}</ul></section>
      <section><h3>O que o Claude faz aqui</h3><p class="p suave">Construiu este app com o terminal, na pasta do projeto. Para mudar, peça um ajuste: ele edita o código, reinicia os processos e confere o resultado pelo print e pelos logs.</p></section>`;
}

function render(el, app) {
  const { svg, esc, params, loja } = app;
  const slug = params.id;
  const estados = new Map(); // a memória de cada bloco entre um desenho e outro (filtro, busca, modo do gráfico)
  let limpezas = [];
  let ultimo = null;
  let vista = null; // { slug, iframe, lig }: o iframe da vista fica de um desenho para o outro (só recarrega)
  const pararVista = () => { vista?.lig.parar(); vista = null; };
  let projeto = null; // { slug, ctl }: a barra e o iframe do app de projeto ficam de um desenho para o outro
  const pararProjeto = () => { projeto?.ctl.parar(); projeto = null; el.classList.remove('pj-pagina'); };
  let plugin = null; // { slug, ctl }: a barra e o iframe do app plugin ficam de um desenho para o outro
  const pararPlugin = () => { plugin?.ctl.parar(); plugin = null; el.classList.remove('pj-pagina'); };
  const pararTelas = () => { pararVista(); pararProjeto(); pararPlugin(); };
  const limpar = () => { limpezas.forEach((f) => { try { f(); } catch { /* ok */ } }); limpezas = []; };

  function desenhar() {
    const a = APPS.find((x) => x.id === slug);
    // o app em planejamento (onda 4.1): a etapa da entrevista e o plan/indice.md, sem container ainda
    if (a?.planejamento) return montarPlanejamento(a);
    // o app plugin (docs/reestruturacao/spec.md §3): o estado já vem na lista, e a tela é o iframe do portão
    if (a?.plugin) return montarDoPlugin(a);
    if (plugin) pararPlugin();
    const t = telaDoApp(slug);
    if (!a && (t.estado !== 'carregando')) {
      limpar(); pararTelas();
      trocarTour('Um app', 'Esse endereço não é de um app.', [regiao('[data-tour="app.naoexiste"]', REGIOES_FIXAS.naoexiste)]);
      el.innerHTML = `<div class="caixa" data-tour="app.naoexiste"><div class="vazio">${svg('apps')}<h3>Esse app não existe</h3><p>Ele pode ter sido tirado. Os seus apps estão em Apps.</p><a class="btn" href="#/apps">Ver os apps</a></div></div>`;
      return;
    }
    if (t.estado !== 'pronto' || !t.dado) {
      if (t.estado === 'erro') {
        limpar(); pararTelas();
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
    if (dado.projeto || projetoDe(slug)) return montarDoProjeto(dado, a);
    if (temVista(dado) && origemIsolada()) return montarVista(dado, a);
    limpar(); pararTelas();
    const m = dado.manifesto, blocos = dado.blocos || [], c = ctxDe(dado);
    const por = (onde) => blocos.filter((b) => b.onde === onde);
    const generico = !por('lateral').length; // um app sem lateral própria mostra as peças, o combinado e o que o Claude faz
    trocarTour(m.nome, m.resumo || m.descricao, tourDoApp(m, blocos, generico));
    const html = (b) => (b.erro ? `<div class="aviso atencao ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">${svg('info', 'st atencao')}<div><b>Este bloco não abriu</b><div class="p suave">${esc(b.erro)}</div></div></div>` : DESENHISTAS[b.bloco]?.html(b, c) || '');
    const d = INSTALADOS[m.slug] || {}, pasta = String(m.pasta || '').replace(/\/$/, ''), skills = m.skills?.length ? m.skills : [m.skill];
    const novo = a?.novo ? ' <span class="rotulo marca">novo</span>' : '';
    const sub = m.subtitulo ? textoDoDia(m.subtitulo, c.hoje) : '';
    const cab = sub ? `<h1>${esc(m.nome)} <span class="n">${esc(sub)}</span>${novo}</h1>` : `<h1>${svg(m.icone || 'apps')} ${esc(m.nome)}${novo}</h1><p class="suave">${esc(m.descricao)}</p>`;
    const lateralGenerica = generico ? pecasDoApp(m, { svg, esc }) : '';
    el.innerHTML = `
      <div class="titulo-pag"><div data-tour="app.titulo">${cab}</div>
        <div class="acoes">${por('titulo').map(html).join('')}${generico ? `<a class="btn" data-tour="app.widget" href="#/">${svg('dash')}Ver o widget no Início</a>` : ''}${botaoMenu(m, svg)}</div></div>
      ${por('topo').map((b) => `<div class="ap-topo">${html(b)}</div>`).join('')}
      <div class="colunas" style="margin-top:${por('topo').length ? 24 : 0}px">
        <div class="pilha g">${por('principal').map(html).join('') || (generico && !blocos.some((b) => b.onde !== 'titulo') ? `<div class="caixa"><div class="vazio">${svg('apps')}<p>Esta tela ainda não tem blocos.</p></div></div>` : '')}</div>
        <aside class="lateral">${por('lateral').map(html).join('')}${lateralGenerica}</aside>
      </div>`;
    void d; void pasta; void skills;
    for (const b of blocos) { const f = !b.erro && DESENHISTAS[b.bloco]?.depois?.(el, b, c); if (f) limpezas.push(f); }
    c.blocos = blocos;
    el._apCtx = c;
  }

  // a tela desenhada pelo Claude (docs/apps-vista.md): o título e os botões do app, o painel ⓘ e o iframe da vista
  function montarVista(dado, a) {
    limpar(); pararProjeto();
    const m = dado.manifesto, c = ctxDe(dado), blocos = (dado.blocos || []).filter((b) => b.onde === 'titulo' && !b.erro && DESENHISTAS[b.bloco]);
    const regs = [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.titulo), regiao('[data-tour="app.vista"]', REGIOES_FIXAS.vista)];
    for (const b of blocos) { const x = b.config.ajuda || AJUDA_PADRAO[b.bloco]?.(b) || { titulo: b.bloco, voce: '' }; regs.push(regiao(`[data-tour="${tourDe(b)}"]`, { titulo: x.titulo || b.bloco, tipo: x.tipo || ['A'], voce: x.voce, claude: x.claude || 'Mantém os dados pela skill do app.' })); }
    regs.push(regiao('[data-tour="app.ajustar"]', REGIOES_FIXAS.ajustar), regiao('[data-tour="app.widget"]', REGIOES_FIXAS.widget), regiao('[data-tour="app.info"]', REGIOES_FIXAS.info));
    if (ponte.ligada) regs.push(regiao('[data-tour="app.menu"]', REGIOES_FIXAS.menu));
    trocarTour(m.nome, m.resumo || m.descricao, regs);
    const novo = a?.novo ? ' <span class="rotulo marca">novo</span>' : '';
    const titulo = `<div data-tour="app.titulo"><h1>${svg(m.icone || 'apps')} ${esc(m.nome)}${novo}</h1><p class="suave">${esc(m.descricao || '')}</p></div>
        <div class="acoes">${blocos.map((b) => DESENHISTAS[b.bloco].html(b, c)).join('')}
          <button class="btn" type="button" data-vista="ajustar" data-tour="app.ajustar">${svg('sparkle')}Ajustar com o Claude</button>
          <a class="btn" data-tour="app.widget" href="#/">${svg('dash')}<span class="some-640">Ver o widget no Início</span></a>
          <button class="btn-ic" type="button" data-vista="info" data-tour="app.info" aria-expanded="false" aria-controls="ap-vista-info" title="Do que este app é feito">${svg('info')}</button>${botaoMenu(m, svg)}</div>`;
    const info = pecasDoApp(m, { svg, esc }, { tour: false, vista: true });
    if (vista && vista.slug === m.slug && vista.iframe.isConnected) {
      // a mesma vista: troca o título e o painel, e o iframe só recarrega (as notas ou o app mudaram)
      el.querySelector('.titulo-pag').innerHTML = titulo;
      const aberto = !el.querySelector('#ap-vista-info').hidden;
      el.querySelector('#ap-vista-info .ap-vista-info-corpo').innerHTML = info;
      el.querySelector('[data-vista="info"]').setAttribute('aria-expanded', String(aberto));
      vista.lig.trocarManifesto(m); vista.lig.recarregar();
    } else {
      pararVista();
      el.innerHTML = `
        <div class="titulo-pag ap-vista-titulo">${titulo}</div>
        <div class="caixa ap-vista-info" id="ap-vista-info" hidden><div class="ap-vista-info-corpo lateral">${info}</div></div>
        ${iframeDaVista({ nome: m.nome, tour: 'app.vista' })}`;
      const iframe = el.querySelector('iframe.ap-vista');
      vista = { slug: m.slug, iframe, lig: ligarVista(iframe, { app, manifesto: m, tela: 'vista' }) };
    }
    for (const b of blocos) { const f = DESENHISTAS[b.bloco]?.depois?.(el, b, c); if (f) limpezas.push(f); }
    c.blocos = blocos;
    el._apCtx = c;
  }
  // o app em planejamento: o título, onde a entrevista parou ("Continuar a entrevista") e o plano, quando existe
  function montarPlanejamento(a) {
    limpar(); pararTelas(); ultimo = null;
    trocarTour(a.nome, a.desc, REGIOES_DO_PLANEJAMENTO.map((r) => ({ ...r })));
    const { etapa, plano, onda } = a.planejamento;
    const onde = plano ? (onda ? `O plano está pronto: o próximo passo é construir, começando pela onda ${onda}.` : 'O plano está pronto, mas não diz a onda ativa: peça ao Claude para ajustar o plano.') : `A entrevista parou na etapa ${etapa} de 7: ${NOMES_DAS_ETAPAS[etapa - 1] || ''}.`;
    if (plano && onda) TOUR.regioes.push(regiao('[data-tour="app.construir"]', REGIAO_CONSTRUIR));
    el.innerHTML = `
      <div class="titulo-pag"><div data-tour="app.titulo"><h1>${svg(a.ic || 'apps')} ${esc(a.nome)} <span class="rotulo" data-planejamento>em planejamento</span></h1><p class="suave">${esc(a.desc || '')}</p></div></div>
      <div class="pilha g">
        <section class="caixa" data-tour="app.planejamento"><div class="caixa-corpo pilha">
          <p>${esc(onde)}</p>
          <div class="acoes">${plano && onda ? botaoConstruir(svg, esc, onda) : ''}<button class="btn${plano ? '' : ' pri'}" type="button" data-continuar>${svg('sparkle')}${plano ? 'Ajustar o plano com o Claude' : 'Continuar a entrevista'}</button></div>
        </div></section>
        <section class="caixa" data-tour="app.plano" id="ap-plano"><div class="caixa-cab">Plano de construção</div><div class="caixa-corpo mem-md" id="ap-plano-corpo">${plano ? '<p class="suave">Carregando o plano…</p>' : '<p class="suave">O plano aparece aqui quando a entrevista chegar na etapa 7.</p>'}</div></section>
      </div>`;
    el.querySelector('[data-continuar]').addEventListener('click', () => novoAppPeloChat(app, a.nome));
    el.querySelector('[data-construir]')?.addEventListener('click', () => construirPeloChat(app, a.id));
    el._apCtx = null;
    if (!plano || !ponte.ligada) return;
    ponte.get(`/api/apps/${encodeURIComponent(a.id)}/plano`).then((r) => {
      const c = el.querySelector('#ap-plano-corpo'); if (!c) return;
      c.innerHTML = r?.indice ? markdown(r.indice, esc) : '<p class="suave">O plano ainda não foi escrito.</p>';
    }, (e) => { const c = el.querySelector('#ap-plano-corpo'); if (c) c.innerHTML = `<p class="suave">Não deu para ler o plano: ${esc(e.message)}</p>`; });
  }
  // o app plugin: o título e, embaixo, a barra e o próprio app (o container, pelo portão)
  function montarDoPlugin(a) {
    if (plugin && plugin.slug === a.id && el.querySelector('[data-plugin]')) { plugin.ctl.atualizar(a); ondaDaConstrucao(a); return; }
    limpar(); pararVista(); pararProjeto(); pararPlugin(); ultimo = null;
    trocarTour(a.nome, a.desc, [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.titulo), regiao('[data-tour="app.plugin.barra"]', REGIOES_FIXAS.plugin)]);
    el.innerHTML = `
      <div class="titulo-pag ap-vista-titulo pj-titulo"><div data-tour="app.titulo"><h1>${svg(a.ic || 'apps')} ${esc(a.nome)}</h1><p class="suave">${esc(a.desc || '')}</p></div></div>
      <div class="pj-raiz"></div>`;
    el.classList.add('pj-pagina');
    plugin = { slug: a.id, ctl: montarPlugin(el.querySelector('.pj-raiz'), { app, app_: a }) };
    el._apCtx = null;
    ondaDaConstrucao(a);
  }
  // o app em construção (onda 4.2): o app plugin que tem plano com onda ativa ganha "Construir a próxima onda" no
  // título. O de exemplo (sem plano) dá 404 e fica como está.
  function ondaDaConstrucao(a) {
    if (!ponte.ligada) return;
    ponte.get(`/api/apps/${encodeURIComponent(a.id)}/plano`).then((r) => {
      const t = el.querySelector('.pj-titulo'); if (!t || plugin?.slug !== a.id) return;
      const tem = t.querySelector('[data-construir]');
      if (tem) { if (r?.onda) tem.querySelector('[data-onda]').textContent = `· ${r.onda}`; else tem.closest('.acoes')?.remove(); return; }
      if (!r?.onda) return;
      t.insertAdjacentHTML('beforeend', `<div class="acoes">${botaoConstruir(svg, esc, r.onda, false)}</div>`);
      t.querySelector('[data-construir]').addEventListener('click', () => construirPeloChat(app, a.id));
      TOUR.regioes.push(regiao('[data-tour="app.construir"]', REGIAO_CONSTRUIR));
    }, () => { /* sem plano: um app pronto */ });
  }
  // o app de projeto (docs/apps-projeto.md): o título, o painel ⓘ e, embaixo, a barra e o próprio app web
  function montarDoProjeto(dado, a) {
    limpar(); pararVista();
    const m = dado.manifesto, p = projetoDe(m.slug) || dado.projeto || {}, c = ctxDe(dado);
    const regs = [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.titulo), ...REGIOES_DO_PROJETO.map((r) => ({ ...r })), regiao('[data-tour="app.ajustar"]', REGIOES_FIXAS.ajustar), regiao('[data-tour="app.info"]', REGIOES_FIXAS.info)];
    if (ponte.ligada) regs.push(regiao('[data-tour="app.menu"]', REGIOES_FIXAS.menu));
    trocarTour(m.nome, m.resumo || m.descricao, regs);
    const novo = a?.novo ? ' <span class="rotulo marca">novo</span>' : '';
    const titulo = `<div data-tour="app.titulo"><h1>${svg(m.icone || 'apps')} ${esc(m.nome)}${novo}</h1><p class="suave">${esc(m.descricao || '')}</p></div>
        <div class="acoes"><button class="btn" type="button" data-vista="ajustar" data-tour="app.ajustar" title="Ajustar com o Claude">${svg('sparkle')}<span class="some-640">Ajustar com o Claude</span></button>
          <button class="btn-ic" type="button" data-vista="info" data-tour="app.info" aria-expanded="false" aria-controls="ap-vista-info" title="Do que este app é feito">${svg('info')}</button>${botaoMenu(m, svg)}</div>`;
    const info = pecasDoProjeto(m, p, { svg, esc });
    if (projeto && projeto.slug === m.slug && el.querySelector('.pj')) {
      const aberto = !el.querySelector('#ap-vista-info').hidden;
      el.querySelector('.titulo-pag').innerHTML = titulo;
      el.querySelector('#ap-vista-info .ap-vista-info-corpo').innerHTML = info;
      const bi = el.querySelector('[data-vista="info"]'); bi.setAttribute('aria-expanded', String(aberto)); bi.classList.toggle('on', aberto);
      projeto.ctl.trocarManifesto(m); projeto.ctl.atualizar(p);
    } else {
      pararProjeto();
      el.innerHTML = `
        <div class="titulo-pag ap-vista-titulo pj-titulo">${titulo}</div>
        <div class="caixa ap-vista-info" id="ap-vista-info" hidden><div class="ap-vista-info-corpo lateral">${info}</div></div>
        <div class="pj-raiz"></div>`;
      el.classList.add('pj-pagina');
      projeto = { slug: m.slug, ctl: montarProjeto(el.querySelector('.pj-raiz'), { app, manifesto: m, slug: m.slug, projeto: p }) };
    }
    c.blocos = [];
    el._apCtx = c;
  }
  el.addEventListener('click', (e) => {
    const mn = e.target.closest('[data-app-menu]');
    if (mn) {
      const m = el._apCtx?.manifesto; if (!m) return;
      const menu = app.menu(mn, `<button data-excluir-app style="color:var(--perigo)">${svg('trash')}Excluir app</button>`);
      menu?.querySelector('[data-excluir-app]')?.addEventListener('click', () => { document.querySelector('.menu')?.remove(); excluirApp(app, m); });
      return;
    }
    const v = e.target.closest('[data-vista]'); if (!v || (!vista && !projeto)) return;
    const m = el._apCtx?.manifesto; if (!m) return;
    if (v.dataset.vista === 'ajustar') app.abrirPaleta(`Ajustar o app ${m.nome}: `);
    if (v.dataset.vista === 'info') {
      const p = el.querySelector('#ap-vista-info'); p.hidden = !p.hidden;
      v.setAttribute('aria-expanded', String(!p.hidden)); v.classList.toggle('on', !p.hidden);
      projeto?.ctl.ajustarAltura();
    }
  });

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
    // um processo ou o túnel mudou: só a barra e a tela do app de projeto (o iframe fica)
    if (m?.recurso === 'apps' && m.op === 'projeto' && projeto?.slug === slug) { projeto.ctl.atualizar(projetoDe(slug)); return; }
    // execuções e aprovações: só a lista que acompanha uma aprovação precisa redesenhar
    if (m?.recurso === 'execucoes' || m?.recurso === 'aprovacoes') { const c = el._apCtx; c?.blocos?.filter((b) => b.config.aprovacao).forEach((b) => c.redesenhar(b)); return; }
    desenhar();
  });
  return () => { parar(); limpar(); pararTelas(); };
}

export const paginas = [{ classe: 'tela-cheia', rota: 'apps/:id', area: 'apps', titulo: (p) => [APPS.find((x) => x.id === p.id)?.nome || p.id], render, tour: TOUR }];
