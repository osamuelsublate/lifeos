// A tela de um app (`#/apps/:id`): um app plugin (o container, pelo portão, com a barra de _apps-plugin.js) ou um app
// em planejamento (onde a entrevista do /spec-plan parou e o plano de construção). Daqui saem também o "Novo app" (o
// chat com /spec-plan) e o "Construir a próxima onda" (o chat com /construir-app).
import { APPS } from './_apps.js';
import { ponte } from '../ponte.js';
import { montarPlugin } from './_apps-plugin.js';
import { LISTA } from '../clientes/apps.js';
import { markdown } from '../clientes/entregas.js';

/** O tour desta rota: um objeto só, cujas regiões são trocadas pelas do app aberto (a casca guarda a referência). */
const TOUR = { nome: 'Um app', resumo: '', regioes: [] };

const REGIOES_FIXAS = {
  titulo: { titulo: 'O app', tipo: ['A'], voce: 'Confere o ícone, o nome e a descrição do app.', claude: 'Escreveu o nome e a descrição no contrato do app (`lifeos-app.json`) durante a entrevista do /spec-plan.', como: 'o contrato `~/lifeos-apps/<app>/lifeos-app.json`' },
  naoexiste: { titulo: 'App que não existe', tipo: ['A'], voce: 'Este endereço não é de nenhum app seu (ele pode ter sido tirado). Clique em "Ver os apps" para voltar à lista.', claude: 'Nada.' },
  carregando: { titulo: 'O app', tipo: ['A'], voce: 'A lista dos apps está chegando da ponte.', claude: 'Nada.' },
  plugin: { titulo: 'O app no container', tipo: ['A'], voce: 'Usa o app: a tela é o próprio app, rodando num container que o LifeOS subiu no Docker do seu computador. A barra mostra o estado (verde ligado, amarelo ligando, cinza desligado, vermelho com erro), liga e desliga, abre numa aba nova e mostra os logs.', claude: 'Nada sozinho: o LifeOS sobe o container e o Docker religa se ele cair. Para mudar o app, peça no chat: o Claude ajusta o código e sobe de novo pelo /subir-app.', como: 'o projeto Compose `lifeos-<app>` com a pasta `~/lifeos-apps/<app>/` (o contrato `lifeos-app.json` e o `infra/compose.yaml`), atrás do portão `/apps/<app>/` na origem 7731' },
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

function trocarTour(nome, resumo, regioes) { TOUR.nome = nome; TOUR.resumo = resumo; TOUR.regioes.splice(0, TOUR.regioes.length, ...regioes); }

function render(el, app) {
  const { svg, esc, params, loja } = app;
  const slug = params.id;
  let plugin = null; // { slug, ctl }: a barra e o iframe do app plugin ficam de um desenho para o outro
  const pararPlugin = () => { plugin?.ctl.parar(); plugin = null; el.classList.remove('pj-pagina'); };

  function desenhar() {
    const a = APPS.find((x) => x.id === slug);
    // o app em planejamento (onda 4.1): a etapa da entrevista e o plan/indice.md, sem container ainda
    if (a?.planejamento) return montarPlanejamento(a);
    // o app plugin (docs/reestruturacao/spec.md §3): o estado já vem na lista, e a tela é o iframe do portão
    if (a?.plugin) return montarDoPlugin(a);
    pararPlugin();
    // a lista ainda não chegou da ponte: espera (o `muda` de apps redesenha)
    if (ponte.ligada && !LISTA.carregada) {
      trocarTour('Um app', '', [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.carregando)]);
      el.innerHTML = `<div class="titulo-pag"><div data-tour="app.titulo"><h1>${svg('apps')} ${esc(slug)}</h1></div></div>
        <div class="caixa"><div class="vazio"><span class="ent-pensa"><i></i><i></i><i></i></span><p>Carregando o app…</p></div></div>`;
      return;
    }
    trocarTour('Um app', 'Esse endereço não é de um app.', [regiao('[data-tour="app.naoexiste"]', REGIOES_FIXAS.naoexiste)]);
    el.innerHTML = `<div class="caixa" data-tour="app.naoexiste"><div class="vazio">${svg('apps')}<h3>Esse app não existe</h3><p>Ele pode ter sido tirado. Os seus apps estão em Apps.</p><a class="btn" href="#/apps">Ver os apps</a></div></div>`;
  }

  // o app em planejamento: o título, onde a entrevista parou ("Continuar a entrevista") e o plano, quando existe
  function montarPlanejamento(a) {
    pararPlugin();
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
    if (!plano || !ponte.ligada) return;
    ponte.get(`/api/apps/${encodeURIComponent(a.id)}/plano`).then((r) => {
      const c = el.querySelector('#ap-plano-corpo'); if (!c) return;
      c.innerHTML = r?.indice ? markdown(r.indice, esc) : '<p class="suave">O plano ainda não foi escrito.</p>';
    }, (e) => { const c = el.querySelector('#ap-plano-corpo'); if (c) c.innerHTML = `<p class="suave">Não deu para ler o plano: ${esc(e.message)}</p>`; });
  }
  // o app plugin: o título e, embaixo, a barra e o próprio app (o container, pelo portão)
  function montarDoPlugin(a) {
    if (plugin && plugin.slug === a.id && el.querySelector('[data-plugin]')) { plugin.ctl.atualizar(a); ondaDaConstrucao(a); return; }
    pararPlugin();
    trocarTour(a.nome, a.desc, [regiao('[data-tour="app.titulo"]', REGIOES_FIXAS.titulo), regiao('[data-tour="app.plugin.barra"]', REGIOES_FIXAS.plugin)]);
    el.innerHTML = `
      <div class="titulo-pag ap-vista-titulo pj-titulo"><div data-tour="app.titulo"><h1>${svg(a.ic || 'apps')} ${esc(a.nome)}</h1><p class="suave">${esc(a.desc || '')}</p></div></div>
      <div class="pj-raiz"></div>`;
    el.classList.add('pj-pagina');
    plugin = { slug: a.id, ctl: montarPlugin(el.querySelector('.pj-raiz'), { app, app_: a }) };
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

  desenhar();
  const parar = loja.em('muda', (ev) => {
    const m = ev?.detail ?? ev;
    if (m && m.recurso && m.recurso !== 'apps') return;
    if (m?.recurso === 'apps' && m.id && m.id !== slug) return;
    desenhar();
  });
  return () => { parar(); pararPlugin(); };
}

export const paginas = [{ classe: 'tela-cheia', rota: 'apps/:id', area: 'apps', titulo: (p) => [APPS.find((x) => x.id === p.id)?.nome || p.id], render, tour: TOUR }];
