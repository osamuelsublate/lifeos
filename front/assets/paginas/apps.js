// Apps: só o que é personalizado. O que todo mundo tem (Agenda, Diário, E-mail, Memória) é nativo do LifeOS e tem aba
// própria; app é um programa feito sob medida para uma parte da SUA vida, num container com tela, API e banco próprios
// (docs/08-apps.md). Aqui ficam o índice e a ajuda "?". A tela de cada app fica em apps-novos.js; o "Novo app" abre a
// entrevista do /spec-plan no chat.
import { APPS, fixados, fixar, textoDoPlanejamento } from './_apps.js';
import { INVALIDOS, DOCKER, instalarPlugin } from '../clientes/apps.js';
import { avisoDoDocker, ESTADOS, estadoGeralDoPlugin, pontoDoPlugin } from './_apps-plugin.js';
import { ponte } from '../ponte.js';
import { novoAppPeloChat } from './apps-novos.js';
import { abrirImportar } from './_apps-importar.js';

// ====================================================================================================== índice
const VISTAS = [['icones', 'grid', 'Só ícone e nome'], ['lista', 'list', 'Lista'], ['cartoes', 'dash', 'Cartões']];
const lerVista = () => { try { const v = localStorage.getItem('lifeos-apps-vista'); return VISTAS.some(([k]) => k === v) ? v : 'cartoes'; } catch { return 'cartoes'; } };

/** A ajuda do "?": do que um app é feito e como ele nasce. */
function ajudaApps(app) {
  const { svg } = app;
  app.janela(`
    <div class="janela-cab">${svg('ajuda')}Do que um app é feito<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha g" id="ap-ajuda-corpo">
      <div class="apps-partes g">
        <div>${svg('monitor')}<b>Uma tela</b><span class="suave">Feita com o kit do LifeOS, com a mesma cara e o mesmo tema. É o que você abre aqui e o cartão que aparece no Início.</span></div>
        <div>${svg('database')}<b>Uma API e um banco só dele</b><span class="suave">Os dados do app (lançamentos, treinos, plantas…) ficam no banco do app. Um app não vê o de outro nem as suas notas, a não ser o que você permitir.</span></div>
        <div>${svg('zap')}<b>Um container</b><span class="suave">O LifeOS sobe o app no Docker do seu computador, liga e desliga, mostra os logs e, se você quiser, põe na internet.</span></div>
      </div>
      <div class="apps-escada" aria-label="Como um app nasce">
        <span class="apps-degrau"><b>/spec-plan</b><span class="p suave">a entrevista e o plano</span></span>${svg('chevright')}
        <span class="apps-degrau"><b>/construir-app</b><span class="p suave">uma onda do plano por vez</span></span>${svg('chevright')}
        <span class="apps-degrau on"><b>/subir-app</b><span class="p suave">o app no ar, aqui em Apps</span></span>
      </div>
      <p class="suave apps-quando">Um app vale quando um assunto <b>pede uma tela e dados próprios</b> e você <b>volta a ele com frequência</b>. Antes disso, uma nota ou um artefato basta.</p>
      <p class="suave apps-quando">O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba: não precisa de app.</p>
    </div>
    <div class="janela-pe"><button class="btn pri" data-fechar>Entendi</button></div>`, { classe: 'g' });
}

function indice(el, app) {
  const { loja, svg, esc } = app;
  let vista = lerVista();
  const desenhar = () => {
    const fx = fixados();
    const pino = (a, k) => { const on = fx.includes(a.id); return `<button class="btn-ic nu apps-fixar ${on ? 'on' : ''}"${k === 0 ? ' data-tour="apps.fixar"' : ''} data-fixar="${esc(a.id)}" aria-pressed="${on}" title="${on ? 'Tirar do menu principal' : 'Fixar no menu principal'}">${svg('pin')}</button>`; };
    const item = (a, k) => {
      const href = `#/apps/${esc(a.id)}`, novo = a.novo ? '<span class="rotulo marca">novo</span>' : '', tr = k === 0 ? ' data-tour="apps.cartao"' : '';
      // um app plugin (docs/reestruturacao/spec.md §3) mostra o estado do container; o em planejamento, a etapa
      const pj = a.plugin ? pontoDoPlugin(a) : '';
      const vivo = a.planejamento ? textoDoPlanejamento(a) : a.plugin ? `${ESTADOS[estadoGeralDoPlugin(a)].nome} · container` : '';
      if (vista === 'icones') return `<div class="apps-item"${tr}><a class="apps-abrir" href="${href}" title="${esc(a.desc)}"><span class="apps-ic g">${svg(a.ic)}${pj}</span><b>${esc(a.nome)}</b></a>${pino(a, k)}</div>`;
      if (vista === 'lista') return `<div class="apps-item"${tr}><a class="apps-abrir" href="${href}"><span class="apps-ic">${svg(a.ic)}</span><span class="apps-n"><b>${esc(a.nome)}</b>${pj}${novo}</span>
          <span class="apps-d suave">${esc(a.desc)}</span><span class="apps-v">${esc(vivo)}</span></a>${pino(a, k)}</div>`;
      return `<div class="apps-item"${tr}${a.plugin ? ` data-plugin-app="${esc(a.id)}"` : ''}><a class="apps-abrir" href="${href}"><span class="apps-topo"><span class="apps-ic">${svg(a.ic)}</span><b>${esc(a.nome)}</b>${pj}${novo}</span>
          <span class="apps-cat">${a.planejamento ? `<span class="rotulo" data-planejamento>${esc(textoDoPlanejamento(a))}</span>` : a.plugin ? `<span class="rotulo">${esc(ESTADOS[estadoGeralDoPlugin(a)].nome)}</span>` : ''}</span><span class="apps-desc suave">${esc(a.desc)}</span></a>${pino(a, k)}</div>`;
    };
    const novoItem = vista === 'icones' ? `<button class="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo title="Novo app"><span class="apps-ic g">${svg('plus')}</span><b>Novo app</b></button>`
      : `<button class="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo>${svg('plus')}<b>Novo app</b>${vista === 'lista' ? '<span class="p suave">O Claude faz a entrevista no chat e escreve a especificação e o plano do app.</span>' : ''}</button>`;
    const g = el.querySelector('#ap-grade'); g.className = 'apps-lista v-' + vista; g.innerHTML = APPS.map(item).join('') + novoItem;
    el.querySelector('#ap-conta').textContent = APPS.length;
    // o Docker parado (só aparece com algum app plugin) e o botão do app de exemplo (onda 1.1)
    el.querySelector('#ap-docker').innerHTML = DOCKER.situacao && !DOCKER.situacao.ok ? avisoDoDocker(svg, esc) : '';
    const ex = el.querySelector('#ap-exemplo'); if (ex) ex.hidden = !ponte.ligada || APPS.some((a) => a.id === 'exemplo');
    const exw = el.querySelector('#ap-exemplo-worker'); if (exw) exw.hidden = !ponte.ligada || APPS.some((a) => a.id === 'exemplo-worker');
    el.querySelector('#ap-invalidos').innerHTML = INVALIDOS.length ? `<div class="aviso atencao" style="margin-top:12px">${svg('info', 'st atencao')}<div><b>${INVALIDOS.length === 1 ? 'Um app não abriu' : `${INVALIDOS.length} apps não abriram`}</b>
      ${INVALIDOS.map((x) => `<div class="p suave"><code>~/lifeos-apps/${esc(x.slug)}/lifeos-app.json</code>: ${esc(x.motivos.slice(0, 3).join('; '))}</div>`).join('')}</div></div>` : '';
    el.querySelectorAll('#ap-vista button').forEach((b) => { const on = b.dataset.v === vista; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  };
  el.innerHTML = `
    <div class="titulo-pag"><div data-tour="apps.titulo"><h1>Apps</h1>
        <p class="suave apps-intro">App é para o que é <b>seu</b>: uma parte da sua vida que merece um programa feito sob medida.</p></div>
      <div class="acoes">
        <div class="seg" id="ap-vista" role="group" aria-label="Formato da lista" data-tour="apps.vista">${VISTAS.map(([k, ic, t]) => `<button data-v="${k}" title="${t}">${svg(ic)}</button>`).join('')}</div>
        <button class="btn-ic" id="ap-ajuda" data-tour="apps.anatomia" title="Do que um app é feito">${svg('ajuda')}</button>
        ${ponte.ligada ? `<button class="btn" id="ap-importar" data-tour="apps.importar" title="Instalar um app de um .zip, de uma pasta ou de um repositório git">${svg('fileup')}<span class="some-640">Importar</span></button>` : ''}
        <button class="btn pri" id="ap-novo" data-tour="apps.novo">${svg('plus')}Novo app</button></div></div>
    <div class="pilha g">
      <section data-tour="apps.instalados">
        <div class="sec-tit">Seus apps <span class="contador" id="ap-conta"></span></div>
        <div id="ap-docker" style="margin-bottom:12px"></div>
        <div id="ap-grade"></div><div id="ap-invalidos"></div>
        <div style="margin-top:12px"><button class="btn" id="ap-exemplo" data-tour="apps.exemplo" hidden title="Instala um app mínimo no padrão novo: uma página e uma API, num container do Docker">${svg('plus')}Instalar o app de exemplo</button>
          <button class="btn" id="ap-exemplo-worker" hidden title="Instala o exemplo de guarda-chuva: uma API, um worker e uma fila, cada um num container">${svg('plus')}Instalar o "Exemplo com worker"</button></div>
      </section>
    </div>`;
  desenhar();
  el.addEventListener('click', (e) => {
    const alvo = (sel) => e.target.closest(sel);
    // a porta de entrada de todo app novo (onda 4.1): a entrevista do /spec-plan, no chat
    if (alvo('#ap-novo, [data-novo]')) return novoAppPeloChat(app);
    if (alvo('#ap-importar')) return void abrirImportar(app);
    if (alvo('#ap-ajuda')) return ajudaApps(app);
    const ex = alvo('#ap-exemplo, #ap-exemplo-worker');
    if (ex) {
      const slug = ex.id === 'ap-exemplo' ? 'exemplo' : 'exemplo-worker', nome = slug === 'exemplo' ? 'o app de exemplo' : 'o "Exemplo com worker"';
      ex.disabled = true;
      instalarPlugin(slug).then(() => app.toast(`Instalando ${nome}: ele fica <b>Ligado</b> em alguns segundos.`),
        (err) => { ex.disabled = false; app.toast(`${nome[0].toUpperCase()}${nome.slice(1)} não foi instalado: ${esc(err.message)}`, 8000, { erro: true }); });
      return;
    }
    const v = alvo('#ap-vista button'); if (v) { vista = v.dataset.v; try { localStorage.setItem('lifeos-apps-vista', vista); } catch { /* vale só nesta visita */ } return desenhar(); }
    const f = alvo('[data-fixar]');
    if (f) {
      const id = f.dataset.fixar, sim = !fixados().includes(id);
      fixar(id, sim, { aoFalhar: (err) => { desenhar(); app.toast(`Não deu para guardar os apps fixados: ${esc(err.message)}`, 5000, { erro: true }); } });
      desenhar();
      return app.toast(sim ? `${esc(APPS.find((a) => a.id === id)?.nome || 'App')} agora fica no menu principal.` : 'Tirado do menu principal. O app continua aqui em Apps.');
    }
  });
  const ouvir = (ev) => { const m = ev?.detail; if (!m || m.recurso === 'apps' || m.recurso === 'preferencias') desenhar(); };
  const p1 = loja.em('muda', ouvir);
  const fx = () => desenhar();
  document.addEventListener('lifeos:apps-fixados', fx);
  return () => { p1(); document.removeEventListener('lifeos:apps-fixados', fx); };
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'apps', area: 'apps', titulo: null, render: indice,
    tour: {
      nome: 'Apps',
      resumo: 'Os apps são só o que é personalizado: programas feitos sob medida para uma parte da sua vida. Cada app tem tela, API e banco próprios e roda num container que o LifeOS sobe no seu computador. Nasce pela entrevista do /spec-plan, é construído onda a onda pelo /construir-app e sobe pelo /subir-app. O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba.',
      regioes: [
        { sel: '[data-tour="apps.titulo"]', titulo: 'O que é um app', tipo: ['A'], voce: 'Lê a regra da página: app é para o que é seu, uma parte da sua vida que merece uma tela sob medida. Agenda, Diário, E-mail e Memória não aparecem aqui: são nativos e têm aba própria.', claude: 'Nada: é só o título.' },
        { sel: '[data-tour="apps.vista"]', titulo: 'Formato da lista', tipo: ['A'], voce: 'Escolhe como ver os apps, em três botões: **Só ícone e nome** (a descrição aparece ao parar o mouse no ícone), **Lista** (uma linha por app: descrição e estado) ou **Cartões** (ícone, nome, estado e uma descrição de até duas linhas; é o formato inicial). A escolha fica guardada neste navegador.', claude: 'Nada: é só o jeito de ver.', como: 'chave `lifeos-apps-vista` do navegador: `icones`, `lista` ou `cartoes`', experimente: 'Clique no botão do meio e veja a lista; depois volte para os cartões.' },
        { sel: '[data-tour="apps.anatomia"]', titulo: 'Do que um app é feito', tipo: ['A'], voce: 'Clica no "?" para abrir a ajuda: as três peças (uma tela, uma API com um banco só dele, um container), o caminho **/spec-plan → /construir-app → /subir-app** e quando vale criar um app. Fecha em "Entendi", no ×, com Esc ou clicando fora.', claude: 'Nada: é só a explicação.', como: 'cada app é uma pasta `~/lifeos-apps/<app>/` com o contrato `lifeos-app.json`, o código e o `infra/` (o compose do Docker)' },
        { sel: '[data-tour="apps.novo"]', titulo: 'Novo app: a entrevista', tipo: ['B'], voce: 'Clica para abrir o chat já com `/spec-plan`: diga o nome ou a ideia do app ("um app para controlar minhas plantas") e envie. O Claude conduz a entrevista em sete etapas (o que o app faz, quem usa, telas, como fica, o que guarda, arquitetura e plano), com perguntas de opções. De qualquer tela, dá para pedir no chat ("quero um app para…"). Voltando com o mesmo nome, a entrevista continua de onde parou.', claude: 'Cria a pasta do app (com git próprio e o contrato inicial), grava a especificação e o plano de construção nela e para: construir é o passo seguinte. O app aparece nesta lista como "em planejamento".', como: 'a skill `/spec-plan` do cofre; a pasta `~/lifeos-apps/<app>/` nasce por `mcp__lifeos__app_novo`, e a entrevista grava `spec/` e `plan/` ali', experimente: 'Clique em "Novo app", escreva "um app para controlar minhas plantas" e envie.' },
        { sel: '[data-tour="apps.importar"]', titulo: 'Importar um app', tipo: ['A'], voce: 'Clica para trazer o app de um amigo: o .zip que ele exportou (na tela do app, botão **Exportar**), uma pasta do seu computador ou um repositório git (https://). Antes de instalar aparece o resumo: o que o app faz, se é simples ou guarda-chuva, as permissões que pede, se usa a internet, os segredos e se vem com dados. Só em **Instalar** ele entra (com " 2" no nome se você já tem um igual) e sobe.', claude: 'Nada: quem confere e instala é o LifeOS.', como: '`POST /api/apps/importar` abre o pacote numa pasta temporária (recusa caminho absoluto, `..`, links simbólicos e tamanho exagerado) e valida o `lifeos-app.json`; `POST /api/apps/importar/<id>/instalar` copia para `~/lifeos-apps/<app>/`, faz o git, deixa as permissões desligadas e sobe', experimente: 'Exporte um app, clique em Importar e escolha o zip.' },
        { sel: '[data-tour="apps.instalados"]', titulo: 'Seus apps', tipo: ['A', 'C'], voce: 'Vê todos os seus apps e, no fim, o cartão tracejado "Novo app". O número ao lado do título conta os apps. Um app recém-criado entra aqui sozinho, com a etiqueta "novo", e continua aqui depois de recarregar. Um app com o contrato quebrado aparece embaixo, com o motivo. O Docker parado aparece no topo, com o que fazer.', claude: 'Quando termina de construir e subir um app, ele aparece aqui sem recarregar a página.', como: '`GET /api/apps` lê os contratos de `~/lifeos-apps/*/lifeos-app.json`, com o estado de cada container vindo do Docker' },
        { sel: '[data-tour="apps.exemplo"]', titulo: 'Instalar o app de exemplo', tipo: ['A'], voce: 'Clica para instalar um app mínimo no padrão novo (uma página e uma API) que roda num container do Docker do seu computador. Ele entra na lista como "Exemplo", fica "Ligado" em alguns segundos e a tela dele abre aqui.', claude: 'Nada: quem copia o app e sobe o container é o LifeOS.', como: '`POST /api/apps/exemplo/instalar` copia `modelos/app-exemplo/` para `~/lifeos-apps/exemplo/` e sobe o projeto Compose `lifeos-exemplo`; o Docker precisa estar ligado' },
        { sel: '[data-tour="apps.cartao"]', titulo: 'O cartão de um app', tipo: ['A'], voce: 'Clica em qualquer ponto do cartão para abrir o app. No formato Cartões ele mostra o ícone, o título, o estado (ligado, desligado, com erro ou em planejamento) e a descrição; o ponto colorido repete o estado. No formato de ícones ficam só o ícone e o nome.', claude: 'Nada no cartão: ele só leva à tela do app.', experimente: 'Abra um app e volte pela aba Apps.' },
        { sel: '[data-tour="apps.fixar"]', titulo: 'Fixar no menu principal', tipo: ['A'], voce: 'Passa o mouse no cartão e clica no alfinete do canto: o app vira uma aba do menu principal, logo antes da aba Apps. Fixado, o alfinete fica laranja e sempre à vista; clicando de novo, o app sai do menu (e continua aqui). Em telas de toque o alfinete aparece sempre.', claude: 'Nada: é um atalho seu.', como: '`PATCH /api/apps/<app>` grava a lista em `.lifeos/preferencias.json`, na chave `apps_fixados`, na ordem em que você fixou: vale em qualquer navegador', experimente: 'Fixe um app e veja a aba nova no menu.' },
        { sel: '#abas [data-fixado]', titulo: 'O app fixado no menu', tipo: ['A'], voce: 'Clica na aba para abrir o app direto, de qualquer tela. Dentro dele, é a aba do app que fica acesa, e não a aba Apps. Para tirar, volte a Apps e clique no alfinete.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="apps.novo-cartao"]', titulo: 'Novo app', tipo: ['B'], voce: 'Este cartão tracejado faz o mesmo que o botão "Novo app": abre o chat com `/spec-plan` para você dizer o nome ou a ideia do app.', claude: 'Conduz a entrevista do /spec-plan.' },
      ],
    } },
];
