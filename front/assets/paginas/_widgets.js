// Os widgets do Início. Cada parte nativa do LifeOS (Agenda, Diário, E-mail, Entregas, Aprovações, Memória…) e cada app
// (Finanças, Treino e os que você criar) tem um widget; um artefato também pode virar widget. O arranjo (onde fica cada um,
// e de que tamanho) é seu: arraste pelo topo, puxe as bordas. Fica guardado neste navegador e, com a ponte, também em
// `.lifeos/preferencias.json` (a chave `lifeos-inicio-v2`), para aparecer igual em outro navegador.
// Com a ponte, cada widget lê o dado real por `clientes/inicio.js`; sem ela, os dados de exemplo do protótipo.
import { TIPOS_ENTREGA } from '../dados/entregas.js';
import { dominio } from '../dados/dominios.js';
import { entradaPendente, jardimPendente, ressurgir, notaDoDia } from '../dados/cofre.js';
import { itensDoDia, hh } from '../dados/agenda.js';
import { emails, precisamDeVoce, naCaixa } from '../dados/email.js';
import { diarioHoje, PERGUNTA, carinha } from '../dados/diario.js';
import { fin, treino, brl0 } from '../dados/apps-vida.js';
import { APPS } from './_apps.js';
import { INSTALADOS } from '../dados/apps.js';
import { arquivo, ARQUIVOS, APP_DA_PASTA, gavetaDe } from '../dados/memoria.js';
import { ARTEFATOS, artefato, TIPOS_ART } from '../dados/artefatos.js';
import { loja } from '../loja.js';
import * as I from '../clientes/inicio.js';
import { iframeDaVista, ligarVista, origemIsolada } from './_apps-vista.js';
import { ESTADOS, SANDBOX, ponto, urlLocal, widgetDeProjeto } from './_apps-projeto.js';
import { acaoNoPlugin } from '../clientes/apps.js';
import '../clientes/diario.js'; // o diário de hoje (o widget "Diário de hoje") vem do cliente do Diário

const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export const PASSOS = [
  ['pedir', 'Faça um pedido ao Claude', 'Aperte <kbd>/</kbd>, escreva o que quer e receba o resultado em Entregas.'],
  ['pipeline', 'Veja como um resultado foi feito', 'O passo a passo de uma execução, em 3D e em texto.'],
  ['aprovar', 'Aprove algo que espera você', 'O Claude nunca age fora do LifeOS sem o seu ok.'],
  ['tema', 'Troque o tema', 'Claro ou escuro, no sol/lua do cabeçalho.'],
  ['tour', 'Faça o tour de uma página', 'A tecla <b>?</b> (ou o perfil → Boas-vindas e tour) explica região por região.'],
];
export const lerPassos = () => { try { return JSON.parse(localStorage.getItem('lifeos-passos') || '{}'); } catch { return {}; } };
const nivel = (v) => (v <= 0.02 ? 0 : v < 0.3 ? 1 : v < 0.55 ? 2 : v < 0.8 ? 3 : 4);
const DSEM = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

// ------------------------------------------------------------------ a galáxia (o widget da Memória)
// os tipos na ordem da legenda e as cores: no escuro o fundo é o espaço (cores claras, que brilham); no claro o fundo é o
// do cartão (as mesmas cores, mais escuras e saturadas, para aparecer no branco)
export const GX_TIPOS = [['skill', 'Skills'], ['rotina', 'Rotinas'], ['app', 'Apps'], ['appnota', 'Notas dos apps'], ['artefato', 'Artefatos'], ['nota', 'Notas']];
export const GX_CORES = { claude: '#ff6a2b', skill: '#4f9bff', rotina: '#e6a817', app: '#1fc28a', appnota: '#7fe0bd', artefato: '#ef6fa3', nota: '#dfe4ff' };
export const GX_CORES_CLARO = { claude: '#c94a0c', skill: '#1a62d6', rotina: '#b27800', app: '#0e8a5f', appnota: '#2fa57c', artefato: '#cf2f72', nota: '#5866a0' };
const gxCor = (t) => `--ce:${GX_CORES[t] || GX_CORES.claude};--cc:${GX_CORES_CLARO[t] || GX_CORES_CLARO.claude}`; // a bolinha da legenda e da dica (o CSS escolhe pelo tema)
const gxOcultos = () => { try { return JSON.parse(localStorage.getItem('lifeos-galaxia-ocultos') || '[]'); } catch { return []; } };
const APPS_NATIVOS = { Agenda: ['agenda', 'Calendário, tarefas, hábitos e foco'], 'E-mail': ['email', 'A caixa, com a triagem e os rascunhos do Claude'],
  'Diário': ['diario', 'Uma pergunta por dia e o seu humor'], Entregas: ['entregas', 'O que o Claude deixou pronto para você'] };
const tituloDe = (a) => (/^#\s+(.+)$/m.exec(a.txt)?.[1] || a.c.split('/').pop().replace(/\.md$/, '')).trim();
function resumoDe(a) {
  const txt = a.txt.replace(/^---[\s\S]*?\n---\n/, '');
  for (const l of txt.split('\n')) {
    const t = l.replace(/^[#>\-*\d.\s]+/, '').replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, x, y) => y || x.split('/').pop().replace(/\.md$/, '')).replace(/[*_`]/g, '').trim();
    if (t.split(/\s+/).length >= 4 && !/^\w+:\s/.test(t)) return t.length > 120 ? t.slice(0, 117).trimEnd() + '…' : t;
  }
  return '';
}
const NOMES_PASTA = { entrada: 'Caixa de entrada', ideias: 'Ideias', leituras: 'Leituras', pessoas: 'Pessoas', casa: 'Casa', trabalho: 'Trabalho', viagens: 'Viagens' };
/** Tudo que orbita o Claude: skills, rotinas, apps (com as notas de cada um), artefatos e as suas notas. */
export function corposDaGalaxia() {
  const out = [{ id: 'claude', tipo: 'claude', rotuloTipo: 'O centro', nome: 'Claude', desc: 'Tudo que orbita aqui ele lê e pode mudar: as skills que sabe rodar, as rotinas, os apps, os artefatos e as suas notas.', rota: 'claude' }];
  for (const s of loja.skills) out.push({ id: 'skill:' + s.nome, tipo: 'skill', rotuloTipo: 'Skill', nome: s.nome, desc: s.desc, rota: 'skills/' + (s.slug || s.nome.replace(/^\//, '')) });
  for (const r of loja.rotinas) out.push({ id: 'rotina:' + r.nome, tipo: 'rotina', rotuloTipo: 'Rotina', nome: r.nome, desc: [r.quando, r.desc].filter(Boolean).join(' · '), rota: r.id ? 'rotinas/' + r.id : 'rotinas' });
  // apps: os nativos com pasta de registros e os seus (Finanças, Treino, os que você criar)
  const pastasDe = {};
  for (const [pasta, [nome]] of Object.entries(APP_DA_PASTA)) (pastasDe[nome] ||= []).push(pasta);
  const apps = [...Object.entries(APPS_NATIVOS).map(([nome, [rota, desc]]) => ({ nome, rota, desc })), ...APPS.map((a) => ({ nome: a.nome, rota: 'apps/' + a.id, desc: a.desc }))];
  const artNotas = new Set(ARTEFATOS.map((a) => a.nota));
  for (const ap of apps) {
    const id = 'app:' + ap.nome;
    out.push({ id, tipo: 'app', rotuloTipo: 'App', nome: ap.nome, desc: ap.desc, rota: ap.rota });
    const notas = ARQUIVOS.filter((a) => a.c.endsWith('.md') && (pastasDe[ap.nome] || []).includes(a.c.split('/')[0]) && !a.c.endsWith('CLAUDE.md'))
      .sort((x, y) => y.quando - x.quando).slice(0, 600);
    for (const a of notas) out.push({ id: 'appnota:' + a.c, tipo: 'appnota', rotuloTipo: 'Nota de ' + ap.nome, pai: id, nome: tituloDe(a), grupo: a.c.replace(/\/[^/]+$/, '') + '/', desc: resumoDe(a), rota: 'memoria/' + a.c });
  }
  for (const a of ARTEFATOS) out.push({ id: 'artefato:' + a.id, tipo: 'artefato', rotuloTipo: 'Artefato', nome: a.titulo, grupo: TIPOS_ART[a.tipo]?.[0], desc: a.descricao, rota: 'memoria/' + a.nota });
  for (const a of ARQUIVOS) {
    const pasta = a.c.split('/')[0];
    if (!a.c.endsWith('.md') || !a.c.includes('/') || a.c.endsWith('CLAUDE.md') || gavetaDe(pasta) !== 'notas' || artNotas.has(a.c)) continue;
    out.push({ id: 'nota:' + a.c, tipo: 'nota', rotuloTipo: 'Nota', nome: tituloDe(a), grupo: NOMES_PASTA[pasta] || pasta, desc: resumoDe(a), rota: 'memoria/' + a.c });
  }
  return out;
}

// ------------------------------------------------------------------ o dado real (com a ponte) ou o de exemplo
const gradeHab = () => (I.LIGADA ? I.gradeDeHabitos() || Array.from({ length: 52 }, () => Array(7).fill(0)) : loja.habitos);
const nHab = () => (I.LIGADA ? I.habitosDiarios() || 1 : 6);
// o Uso do plano com a ponte, em %: as janelas do seu plano do Claude (o mesmo que o /usage, lido pela ponte sem chamar
// o modelo); sem leitura, "sem leitura ainda" com o motivo. "O que mais usou" soma o % (≈) de cada execução
const SEM_DADO = 'Sem leitura do plano ainda: a ponte lê o /usage do Claude Code ao subir, a cada 5 min enquanto o Claude trabalha e antes e depois de cada execução. O LifeOS não estima um percentual a partir do custo.';
function usoReal(el, { app, t }) {
  const pl = I.medidoresDoPlano(), nivel = (p) => (p >= 85 ? 'perigo' : p >= 60 ? 'atencao' : 'ok');
  const porque = atr(pl.motivo || SEM_DADO);
  const barra = (nome, m) => (m.pct === null
    ? `<div class="wd-pl wd-pl-sem" title="${porque}"><div class="wd-pl-t"><span>${nome}</span><b>—</b></div><div class="wd-pl-b" role="meter" aria-label="${nome}: sem leitura"><i style="width:0"></i></div><small>${pl.lido ? 'sem leitura ainda' : 'lendo…'}</small></div>`
    : `<div class="wd-pl"><div class="wd-pl-t"><span>${nome}</span><b>${m.pct}%</b></div>
      <div class="wd-pl-b ${nivel(m.pct)}" role="meter" aria-valuenow="${m.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${nome}: ${m.pct}% usado"><i style="width:${Math.min(100, m.pct)}%"></i></div>${m.reinicia ? `<small>reinicia ${app.esc(m.reinicia)}</small>` : ''}</div>`);
  // as janelas por modelo que o plano informa (Opus, Sonnet e as do servidor, como a Fable); sem nenhuma, a do Opus vazia
  const porModelo = [['Opus', pl.opus], ['Sonnet', pl.sonnet], ...pl.modelos.map((m) => [m.nome, m])].filter(([, m]) => m.pct !== null);
  const modelos = (porModelo.length ? porModelo : [['Opus', pl.opus]]).slice(0, t === 'g' ? 3 : 1).map(([n, m]) => barra(`Semana · ${app.esc(n)}`, m)).join('');
  const top = I.maisUsadosNaSemana(3);
  el.querySelector('#ini-uso').innerHTML = barra('Sessão de 5 h', pl.sessao) + barra('Semana · todos os modelos', pl.semana)
    + (t === 'p' ? '' : modelos)
    + (t === 'g' || t === 'm' ? `<div class="wd-pl-top"><span>O que mais usou nesta semana <small class="suave" title="A diferença do /usage antes e depois de cada execução: outras sessões do Claude no mesmo período contam junto.">(≈ % da semana)</small></span>${top.map(([f, v]) => `<div><code>${app.esc(f)}</code><b>${I.pctAproximado(v)}</b></div>`).join('') || `<div class="suave">${pl.semana.pct === null ? 'sem leitura ainda' : 'nada medido nesta semana'}</div>`}</div>` : '')
    + `<p class="wd-pl-pe">${pl.nome ? `Plano ${app.esc(pl.nome)} · ` : ''}do seu plano do Claude, o mesmo que o /usage${pl.semana.pct === null && pl.motivo ? ` · <span title="${porque}">${app.esc(pl.motivo)}</span>` : ''}</p>`;
}

// ------------------------------------------------------------------ o catálogo
// cada widget: { id, nome, ic, de: 'lifeos' | 'app' | 'artefato', rota, tam: [w, h] (padrão), min: [w, h], tour, html(ctx), ligar?(el, ctx), atualizar?(el, ctx) }
// ctx = { app, w, h, t: 'p' | 'm' | 'g' } (pequeno, médio, grande: o widget mostra mais quando cresce)
const NATIVOS = [
  { id: 'entregas', nome: 'O que o Claude deixou pronto', curto: 'Entregas', ic: 'box', rota: 'entregas', tam: [6, 4], min: [3, 2], tour: 'inicio.atividade',
    html: () => '<div id="ini-runs" class="wd-lista"></div>',
    atualizar(el, { app, h, t }) {
      const { esc, ha, svg } = app, naL = (r) => loja.naLente(loja.dominioDe(r)), lente = dominio(loja.lente);
      const n = Math.max(1, h * 2 - (t === 'p' ? 2 : 1));
      el.querySelector('#ini-runs').innerHTML = loja.entregas().filter(naL).slice(0, n).map((r) => `
        <div class="item compacto en-item ${r.entrega.lida ? 'lida' : ''}">${svg(TIPOS_ENTREGA[r.entrega.tipo]?.[1] || 'sparkle', 'en-ic ' + r.entrega.tipo)}<div class="corpo"><a class="tit" href="#/entregas/${r.id}">${esc(r.entrega.titulo)}</a>
          ${t === 'p' ? '' : `<div class="en-resumo p">${esc(r.entrega.resumo)}</div>`}</div>
          <div class="fim">${r.entrega.lida ? '' : '<i class="en-nova" title="Nova"></i>'}<span>${ha(r.entrega.quando)}</span></div></div>`).join('') || `<div class="vazio"><p>Nenhuma entrega${lente ? ' de ' + lente.nome : ''} por enquanto.</p></div>`;
    },
    conta: () => loja.novas().length },
  { id: 'aprovacoes', nome: 'Esperando o seu ok', curto: 'Aprovações', ic: 'inbox', rota: 'aprovacoes', tam: [3, 2], min: [3, 2], tour: 'inicio.aprovacoes',
    html: () => '<div id="ini-aviso" class="wd-avisos"></div>',
    atualizar(el, { app, h }) {
      const { svg, esc } = app, ag = loja.aguardando().filter((r) => loja.naLente(loja.dominioDe(r))), n = Math.max(1, h - 1);
      el.querySelector('#ini-aviso').innerHTML = ag.slice(0, n).map((r) => { const e = r.etapas.find((x) => x.estado === 'aguardando');
        return `<a class="wd-aviso" href="#/aprovacoes/${r.id}">${svg('relc', 'st feito')}<span><b>${esc(e?.aprova || r.titulo)}</b><small>${esc(r.entrega?.titulo || r.titulo)}</small></span></a>`; }).join('')
        + (ag.length > n ? `<a class="p wd-mais" href="#/aprovacoes">e mais ${ag.length - n}</a>` : '') || `<div class="wd-vazio">${svg('okc', 'st sucesso')}<span>Nada espera você.</span></div>`;
    },
    conta: () => loja.aguardando().length },
  { id: 'agenda', nome: 'Hoje na Agenda', curto: 'Agenda', ic: 'calcheck', rota: 'agenda/hoje', tam: [3, 4], min: [3, 2], tour: 'inicio.hoje',
    html: () => '<div class="wd-agenda" id="ini-agenda"></div><ul class="mini-tarefas" id="ini-tarefas"></ul>',
    atualizar(el, { app, h, t }) {
      const { esc, svg } = app, agora = I.LIGADA ? I.agoraEmHoras() : 10.5; // sem a ponte, o "agora" fixo do protótipo
      const com = (I.LIGADA ? I.compromissosDeHoje() : itensDoDia().filter((i) => i.ini !== null && i.tipo !== 'habito')).filter((i) => loja.naLente(i.dominio)).sort((a, b) => a.ini - b.ini);
      const prox = com.filter((i) => (i.fim ?? i.ini) >= agora);
      el.querySelector('#ini-agenda').innerHTML = (t === 'p' ? prox.slice(0, 1) : prox.slice(0, Math.max(1, h - 2))).map((i) => `<a class="wd-ev ${i.ini <= agora ? 'agora' : ''}" href="#/agenda/item/${atr(i.id)}">
        <span class="mono">${hh(i.ini)}</span><span class="wd-ev-t">${esc(i.titulo)}</span>${i.ini <= agora ? '<small>agora</small>' : ''}</a>`).join('') || `<p class="p suave">Nada mais com horário hoje.</p>`;
      const abertas = (I.LIGADA ? I.tarefasAbertas() : loja.tarefas.filter((x) => !x.feita && !x.descartada)).filter((x) => loja.naLente(x.dominio));
      el.querySelector('#ini-tarefas').innerHTML = t === 'p' ? `<li class="p suave">${abertas.length} ${abertas.length === 1 ? 'tarefa aberta' : 'tarefas abertas'}</li>`
        : abertas.slice(0, Math.max(1, h - 2)).map((x) => `<li><label><input type="checkbox" data-t="${atr(x.id)}"><span>${esc(x.txt)}</span></label>${x.skill ? `<span class="rotulo marca">${esc(x.skill)}</span>` : ''}</li>`).join('') || '<li class="suave p">Tudo feito por hoje.</li>';
    },
    conta: () => (I.LIGADA ? I.tarefasAbertas().length : loja.tarefas.filter((x) => !x.feita && !x.descartada).length) },
  { id: 'email', nome: 'E-mail', ic: 'mail', rota: 'email', tam: [3, 2], min: [3, 2], tour: 'inicio.email',
    html: () => '<div class="wd-lista" id="ini-email"></div>',
    atualizar(el, { app, h }) {
      const { esc } = app, ps = I.LIGADA ? I.emailsQuePrecisam() : emails.filter((x) => x.grupo === 'precisa' && naCaixa(x));
      el.querySelector('#ini-email').innerHTML = `<p class="wd-num"><b>${ps.length}</b> ${ps.length === 1 ? 'precisa' : 'precisam'} de você</p>`
        + ps.slice(0, Math.max(0, h - 2) * 2).map((x) => `<a class="wd-linha" href="#/email/${atr(x.id)}"><b>${esc(x.de)}</b><span>${esc(x.assunto)}</span><small>${esc(x.hora)}</small></a>`).join('');
    },
    conta: () => (I.LIGADA ? I.emailsQuePrecisam().length : precisamDeVoce()) },
  { id: 'diario', nome: 'Diário de hoje', curto: 'Diário', ic: 'notebook', rota: 'diario', tam: [4, 3], min: [3, 2], tour: 'inicio.diario',
    html: () => '<div id="ini-diario"></div>',
    atualizar(el, { app, t }) {
      const { svg, esc } = app, txt = (diarioHoje.respostas[0] || '').trim(), h = diarioHoje.humor;
      el.querySelector('#ini-diario').innerHTML = `${t === 'p' ? '' : `<p class="wd-pergunta">${esc(PERGUNTA)}</p>`}
        ${txt ? `<p class="wd-citacao">“${esc(txt.slice(0, 160))}${txt.length > 160 ? '…' : ''}”</p>` : ''}
        <div class="wd-faces">${[1, 2, 3, 4, 5].map((n) => `<a href="#/diario" class="${h === n ? 'on' : ''}" title="${['', 'Difícil', 'Cansado', 'Neutro', 'Bom', 'Ótimo'][n]}">${carinha(n)}</a>`).join('')}</div>
        <a class="btn p ${txt ? '' : 'pri'}" href="#/diario">${svg('pencil')}${txt ? 'Continuar' : 'Escrever'}</a>`;
    } },
  { id: 'habitos', nome: 'Hábitos', ic: 'flame', rota: 'agenda/habitos', tam: [8, 3], min: [3, 2], tour: 'inicio.habitos',
    html: ({ app, w, t }) => {
      const { svg } = app, grade = gradeHab(), dias = grade.flat().filter((v) => v > 0.02).length, semanas = t === 'p' ? 8 : Math.min(52, Math.max(12, Math.floor((w * 88) / 16)));
      const sem = grade.slice(-semanas), seq = I.LIGADA ? I.sequenciaDeHabitos(grade) : 18, de = nHab();
      return `<div class="wd-hab-topo"><span class="p suave"><b style="color:var(--marca)">${seq} ${seq === 1 ? 'dia' : 'dias'}</b> de sequência · ${dias} dias com hábitos no ano</span>
          ${t === 'g' || w >= 6 ? `<div class="seg direita" id="ini-modo" data-tour="inicio.habitos-modo"><button class="on" data-m="grafico">Gráfico</button><button data-m="skyline">${svg('cubo3')}Skyline 3D</button></div>` : ''}</div>
        <div id="ini-grafico"><div class="heat" id="ini-heat">${sem.map((s, k) => s.map((v, d) => `<i data-n="${nivel(v)}" title="${Math.round(v * de)} de ${de} hábitos · ${DSEM[d]}, há ${semanas - 1 - k} ${semanas - 1 - k === 1 ? 'semana' : 'semanas'}"></i>`).join('')).join('')}</div>
          ${t === 'p' ? '' : `<span class="heat-leg">Menos ${[0, 1, 2, 3, 4].map((n) => `<i style="background:var(--heat${n})"></i>`).join('')} Mais</span>`}</div>
        <div class="cena skyline" id="ini-skyline" hidden></div><div class="dica-3d" id="ini-dica" hidden></div>`;
    },
    ligar(el, { app }) {
      let sky = null, vivo = true;
      const alternar = (modo) => {
        el.querySelectorAll('#ini-modo button').forEach((b) => b.classList.toggle('on', b.dataset.m === modo));
        el.querySelector('#ini-grafico').hidden = modo !== 'grafico';
        const cena = el.querySelector('#ini-skyline'), dica = el.querySelector('#ini-dica'); cena.hidden = modo !== 'skyline';
        if (modo === 'skyline' && !sky) app.tres().then((t) => { if (!vivo) return;
          sky = t.skyline(cena, { semanas: gradeHab(), aoPassar(p) { dica.hidden = !p; if (p) { const de = nHab(); dica.textContent = `${Math.round(p.valor * de)} de ${de} hábitos · ${DSEM[p.dia]}`; dica.style.left = cena.offsetLeft + p.x + 'px'; dica.style.top = cena.offsetTop + p.y + 'px'; } } }); }).catch(() => cena.classList.add('sem-3d'));
      };
      const f = (e) => { const m = e.target.closest('#ini-modo button'); if (m) alternar(m.dataset.m); };
      el.addEventListener('click', f);
      return () => { vivo = false; el.removeEventListener('click', f); sky?.destruir(); };
    } },
  { id: 'memoria', nome: 'Memória', curto: 'Memória', ic: 'sparkle', rota: 'memoria', tam: [12, 5], min: [4, 3], tour: 'inicio.memoria',
    html: ({ app }) => `<div class="gx">
      <div class="gx-cena" id="ini-gx" data-tour="inicio.gx-cena"></div>
      <div class="gx-dica" id="ini-gx-dica" role="tooltip" hidden></div>
      <div class="gx-chips" id="ini-gx-chips" data-tour="inicio.gx-chips"></div>
      <div class="gx-legenda" id="ini-gx-leg" data-tour="inicio.gx-legenda">${GX_TIPOS.map(([t, nome]) => `<button class="gx-leg" data-tipo="${t}" aria-pressed="true" title="Mostrar ou esconder ${nome.toLowerCase()}"><i style="${gxCor(t)}"></i>${nome}<small data-n="${t}"></small></button>`).join('')}</div>
      <div class="gx-ctl" data-tour="inicio.gx-zoom"><button class="btn-ic nu" data-gx="mais" title="Aproximar">${app.svg('plus')}</button><button class="btn-ic nu" data-gx="menos" title="Afastar">${app.svg('minus')}</button><button class="btn-ic nu" data-gx="centro" title="Recentrar">${app.svg('target')}</button></div>
    </div>`,
    ligar(el, { app }) {
      const alvo = el.querySelector('#ini-gx'), dica = el.querySelector('#ini-gx-dica');
      const ocultos = gxOcultos();
      const contar = (corpos) => { for (const [t] of GX_TIPOS) {
        const n = corpos ? corpos.filter((c) => c.tipo === t).length : '', b = el.querySelector(`.gx-leg[data-tipo="${t}"]`);
        b.querySelector('small').textContent = n; b.setAttribute('aria-pressed', String(!ocultos.includes(t)));
      } };
      // com a ponte, os corpos vêm do índice do cofre (`GET /api/galaxia`); sem ela, dos dados de exemplo
      const corposP = I.LIGADA ? I.galaxia() : Promise.resolve(corposDaGalaxia());
      contar(null);
      let gx = null, vivo = true, ultimo = null;
      const passar = (c, pos) => {
        if (!c) { dica.hidden = true; ultimo = null; return; }
        if (c !== ultimo) {
          ultimo = c;
          dica.innerHTML = `<b>${app.esc(c.nome)}</b><small><i style="${gxCor(c.tipo)}"></i>${app.esc(c.rotuloTipo)}${c.grupo ? ' · ' + app.esc(c.grupo) : ''}</small>${c.desc ? `<p>${app.esc(c.desc)}</p>` : ''}<span class="gx-abrir">Clique para abrir</span>`;
        }
        dica.hidden = false;
        const W = el.clientWidth, H = el.clientHeight, dw = dica.offsetWidth, dh = dica.offsetHeight;
        let x = pos.x + 14, y = pos.y + 14;
        if (x + dw > W - 8) x = pos.x - dw - 14;
        if (y + dh > H - 8) y = pos.y - dh - 14;
        dica.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
      };
      corposP.then((corpos) => { if (vivo) contar(corpos); return Promise.all([corpos, app.tres()]); }).then(([corpos, t]) => {
        if (!vivo) return;
        gx = t.galaxia(alvo, { corpos, cores: GX_CORES, coresClaro: GX_CORES_CLARO, ocultos, aoPassar: passar, aoClicar: (c) => { if (c.rota) app.ir(c.rota); } });
        alvo.gx = gx;
      }).catch(() => alvo.classList.add('sem-3d'));
      const clique = (e) => {
        const l = e.target.closest('.gx-leg'), k = e.target.closest('[data-gx]');
        if (l) {
          const on = l.getAttribute('aria-pressed') !== 'true'; l.setAttribute('aria-pressed', String(on)); gx?.filtrar(l.dataset.tipo, on);
          const o = new Set(gxOcultos()); if (on) o.delete(l.dataset.tipo); else o.add(l.dataset.tipo);
          try { localStorage.setItem('lifeos-galaxia-ocultos', JSON.stringify([...o])); } catch { /* sem armazenamento */ }
        }
        if (k) ({ mais: () => gx?.zoom(0.7), menos: () => gx?.zoom(1 / 0.7), centro: () => gx?.recentrar() })[k.dataset.gx]();
      };
      el.addEventListener('click', clique);
      return () => { vivo = false; el.removeEventListener('click', clique); gx?.destruir(); };
    },
    atualizar(el, { app }) {
      const { esc } = app, k = I.LIGADA ? I.contasDaMemoria() : null;
      const ent = k ? k.entrada ?? '…' : entradaPendente().length, jar = k ? k.triagem ?? '…' : jardimPendente();
      el.querySelector('#ini-gx-chips').innerHTML = `<a href="#/memoria/entrada" title="Notas que esperam destino">Caixa de entrada<b>${ent || '0'}</b></a>
        <a href="#/memoria/triagem" title="Propostas da triagem">Triagem<b>${esc(String(jar || 0))}</b></a>`;
    } },
  { id: 'rotinas', nome: 'Próximas rotinas', curto: 'Rotinas', ic: 'clock', rota: 'rotinas', tam: [4, 2], min: [3, 2], tour: 'inicio.rotinas',
    html: ({ app, h }) => { const rs = I.LIGADA ? I.rotinasProximas() : loja.rotinas;
      return rs.length ? `<ul class="mini-lista">${rs.slice(0, Math.max(2, h * 2 - 1)).map((r) => `<li>${app.svg('clock')}<span>${app.esc(r.nome)}</span><small>${app.esc(r.proxima)}</small></li>`).join('')}</ul>`
        : '<p class="p suave">Nenhuma rotina ligada.</p>'; },
    atualizar: I.LIGADA ? (el, ctx) => { el.innerHTML = widget('rotinas').html(ctx); } : undefined },
  { id: 'uso', nome: 'Uso do plano', curto: 'Uso do plano', ic: 'pulso', rota: 'insights', tam: [4, 3], min: [3, 2], tour: 'inicio.uso',
    html: () => '<div id="ini-uso" class="wd-plano"></div>',
    atualizar(el, { app, t }) {
      if (I.LIGADA) return usoReal(el, { app, t });
      const pl = loja.plano, falta = Math.max(0, pl.sessao.reinicia - Date.now()), h = Math.floor(falta / 36e5), m = Math.round((falta % 36e5) / 6e4);
      const nivel = (p) => (p >= 85 ? 'perigo' : p >= 60 ? 'atencao' : 'ok');
      const barra = (nome, p, quando) => `<div class="wd-pl"><div class="wd-pl-t"><span>${nome}</span><b>${p}%</b></div>
        <div class="wd-pl-b ${nivel(p)}" role="meter" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="${nome}: ${p}% usado"><i style="width:${Math.min(100, p)}%"></i></div><small>reinicia ${quando}</small></div>`;
      const por = {}; for (const r of loja.execucoes) if (r.inicio > Date.now() - 7 * 864e5) por[r.fluxo] = (por[r.fluxo] || 0) + r.custo;
      const top = Object.entries(por).sort((a, b) => b[1] - a[1]).slice(0, 3);
      el.querySelector('#ini-uso').innerHTML = barra('Sessão atual', pl.sessao.pct, `em ${h ? `${h} h ` : ''}${m} min`) + barra('Semana · todos os modelos', pl.semana.pct, pl.semana.reinicia)
        + (t === 'p' ? '' : barra('Semana · Opus', pl.opus.pct, pl.opus.reinicia))
        + (t === 'g' || t === 'm' ? `<div class="wd-pl-top"><span>O que mais usou nesta semana</span>${top.map(([f, v]) => `<div><code>${app.esc(f)}</code><b>${app.usd(v)}</b></div>`).join('')}</div>` : '')
        + `<p class="wd-pl-pe">Plano ${app.esc(pl.nome)} · sem cobrança por uso: os limites reiniciam sozinhos</p>`;
    } },
  { id: 'passos', nome: 'Primeiros passos', ic: 'rocket', rota: '', tam: [6, 3], min: [4, 3], tour: 'inicio.passos',
    html: () => '<div id="ini-passos" class="passos"></div>',
    atualizar(el, { app }) {
      const { svg } = app, feitos = lerPassos(), n = PASSOS.filter(([k]) => feitos[k]).length;
      const lista = [...PASSOS].sort((a, b) => !!feitos[a[0]] - !!feitos[b[0]]); // os que faltam primeiro; o resto rola dentro do widget
      el.querySelector('#ini-passos').innerHTML = `<div class="wd-passos-topo"><span class="suave p">${n} de ${PASSOS.length}</span><div class="barra" style="flex:1"><i style="width:${(n / PASSOS.length) * 100}%"></i></div></div>
        ${lista.map(([k, tt, d]) => `<div class="item compacto passo ${feitos[k] ? 'feito' : ''}" data-passo="${k}">${svg(feitos[k] ? 'okc' : 'pontoc', 'st ' + (feitos[k] ? 'sucesso' : 'neutro'))}
          <div class="corpo"><span class="tit">${tt}</span><div class="meta"><span>${d}</span></div></div>${feitos[k] ? '' : `<button class="btn p" data-fazer="${k}">Fazer</button>`}</div>`).join('')}`;
    } },
];

// os apps: Finanças e Treino têm widget próprio; um app novo ganha o widget genérico (a pasta, as notas, as skills)
const WAPP = {
  financas: {
    html: () => '<div id="ini-fin"></div>',
    atualizar(el, { app, t }) {
      const { svg, esc } = app, gasto = fin.categorias.reduce((s, c) => s + c[1], 0), pc = gasto / fin.orcamento, boleto = loja.exec('1044')?.estado;
      const top = [...fin.categorias].sort((a, b) => b[1] / b[2] - a[1] / a[2]).slice(0, t === 'g' ? 4 : 2);
      el.querySelector('#ini-fin').innerHTML = `<p class="wd-grande">${brl0(gasto)}<small> de ${brl0(fin.orcamento)}</small></p>
        <div class="wd-medidor" role="img" aria-label="${Math.round(pc * 100)}% do orçamento"><i style="width:${Math.min(100, pc * 100)}%"></i></div>
        <p class="p suave">${Math.round(pc * 100)}% do orçamento de ${esc(fin.mes.split(' ')[0])}</p>
        ${t === 'p' ? '' : `<ul class="wd-cats">${top.map(([n, g, o]) => `<li><span>${esc(n)}</span><span class="wd-mini"><i style="width:${Math.min(100, (g / o) * 100)}%" class="${g > o * 0.9 ? 'alto' : ''}"></i></span><small>${Math.round((g / o) * 100)}%</small></li>`).join('')}</ul>`}
        ${boleto === 'aguardando' ? `<a class="wd-alerta" href="#/aprovacoes/1044">${svg('relc', 'st feito')}Condomínio R$ 742 espera o seu ok</a>` : boleto === 'feito' ? `<p class="wd-alerta ok">${svg('okc', 'st sucesso')}Condomínio pago</p>` : ''}`;
    } },
  treino: {
    html: () => '<div id="ini-treino"></div>',
    atualizar(el, { app, t }) {
      const { esc } = app, hoje = treino.semana.find((d) => d.estado === 'hoje'), feitas = treino.semana.filter((d) => d.estado === 'feito').length;
      const total = treino.semana.filter((d) => d.estado !== 'descanso').length, ex = treino.hoje.filter((x) => x.feito).length;
      el.querySelector('#ini-treino').innerHTML = `<p class="wd-grande">${esc(hoje?.nome || 'Descanso')}<small> · hoje, 19:00</small></p>
        <p class="p suave">${esc(hoje?.det || '')} · ${ex} de ${treino.hoje.length} exercícios</p>
        <div class="wd-semana">${treino.semana.map((d) => `<span class="${d.estado}" title="${esc(d.d)}: ${esc(d.nome)}"><i></i><small>${d.d[0]}</small></span>`).join('')}</div>
        <p class="p suave">${feitas} de ${total} sessões na semana</p>
        ${t === 'p' ? '' : `<p class="wd-citacao">${esc(treino.nota.split('.')[0])}.</p>`}`;
    } },
};
/** O tema do LifeOS agora: o cartão do app recebe `?tema=` ao abrir e `{ tipo: "tema", tema }` a cada troca (spec §8). */
const temaAgora = () => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');
const comTema = (u) => { const x = new URL(u); x.searchParams.set('tema', temaAgora()); return x.href; };
/**
 * O widget de um app plugin (docs/reestruturacao/spec.md §3.2, `widget`). Ligado e com a rota `widget` no contrato: o
 * cartão do próprio app, num iframe pequeno pelo portão (`/apps/<slug>/widget`), com o tema do LifeOS. Desligado, com
 * erro ou ligando: o aviso do estado, com Abrir e Ligar. Sem `widget` no contrato: o estado do container.
 */
function widgetDePlugin(a) {
  // o catálogo é refeito a cada consulta, mas o `ligar` fica com o `a` do primeiro desenho: o estado vem sempre da lista
  const atual = () => APPS.find((x) => x.id === a.id) || a;
  const estado = (p) => (ESTADOS[p?.estado] && p.estado !== 'parcial' ? p.estado : 'desligado');
  function mandarTema(c) {
    const f = c.querySelector('iframe.wd-pl-frame');
    try { if (f?.contentWindow && f.src) f.contentWindow.postMessage({ tipo: 'tema', tema: temaAgora() }, new URL(f.src).origin); } catch { /* ainda carregando */ }
  }
  function desenhar(c, ctx) {
    const { svg, esc } = ctx.app, ap = atual(), p = ap.plugin || {}, e = estado(p), wurl = urlLocal(p.widget), nome = ap.nome || a.nome;
    if (e === 'ligado' && wurl) {
      if (c.dataset.chave === 'f|' + wurl && c.querySelector('iframe')) return; // segue ligado: o iframe fica
      c.dataset.chave = 'f|' + wurl;
      c.innerHTML = `<iframe class="wd-pj-frame wd-pl-frame" data-plugin-widget="ligado" sandbox="${SANDBOX}" referrerpolicy="no-referrer" title="${atr(`O cartão do app ${nome}`)}"></iframe>`;
      const f = c.querySelector('iframe');
      f.addEventListener('load', () => mandarTema(c));
      f.src = comTema(wurl);
      return;
    }
    const k = `c|${e}|${ctx.t}|${wurl ? 1 : 0}`;
    if (k === c.dataset.chave) return;
    c.dataset.chave = k;
    const texto = e === 'desligado' ? `O ${nome} está desligado.${wurl ? ' Ligue para ver o cartão.' : ''}`
      : e === 'ligando' ? `Ligando o ${nome}…` : e === 'erro' ? 'O app parou com erro. Abra para ver os logs.' : ap.desc || '';
    const botao = e === 'desligado' ? ['ligar', 'play', 'Ligar'] : e === 'erro' ? ['reiniciar', 'refresh', 'Reiniciar'] : null;
    c.innerHTML = `<div class="wd-pj" data-plugin-widget="${e}">
      <div class="wd-pj-estado e-${e}">${ponto(e)}<b>${ESTADOS[e].nome}</b><span class="p suave">container</span></div>
      ${ctx.t === 'p' && e === 'ligado' ? '' : `<p class="p suave wd-pj-desc">${esc(texto)}</p>`}
      <div class="wd-pj-acoes"><a class="btn p pri" href="#/apps/${atr(a.id)}">${svg('apps')}Abrir</a>${botao ? `<button type="button" class="btn p" data-plugin-w="${botao[0]}">${svg(botao[1])}${botao[2]}</button>` : ''}</div></div>`;
  }
  return {
    id: 'app:' + a.id, nome: a.nome, ic: a.ic, de: 'app', rota: 'apps/' + a.id, tam: [3, 2], min: [3, 2], tour: 'inicio.app',
    html: () => '<div class="wd-pj-caixa"></div>',
    atualizar(el, ctx) { const c = el.querySelector('.wd-pj-caixa'); if (c) desenhar(c, ctx); },
    ligar(el, ctx) {
      const c = el.querySelector('.wd-pj-caixa');
      const aoClicar = async (ev) => {
        const b = ev.target.closest('[data-plugin-w]'); if (!b) return;
        b.disabled = true;
        try { await acaoNoPlugin(a.id, b.dataset.pluginW); } catch (err) { b.disabled = false; ctx.app.toast(`Não deu para ligar o app: ${ctx.app.esc(err.message)}`, 6000, { erro: true }); }
      };
      c?.addEventListener('click', aoClicar);
      const mo = new MutationObserver(() => c && mandarTema(c));
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
      return () => { c?.removeEventListener('click', aoClicar); mo.disconnect(); };
    },
  };
}
const widgetDeApp = (a) => {
  const d = INSTALADOS[a.id] || {}, w = WAPP[a.id];
  // o app de projeto (docs/apps-projeto.md): a rota `widget` do próprio app, ou um cartão com o estado
  if (a.projeto && I.LIGADA) return widgetDeProjeto(a);
  // o app em planejamento (onda 4.1): a entrevista do /spec-plan ou o plano pronto, sem container ainda
  if (a.planejamento) {
    return { id: 'app:' + a.id, nome: a.nome, ic: a.ic, de: 'app', rota: 'apps/' + a.id, tam: [3, 2], min: [3, 2], tour: 'inicio.app',
      html: ({ app }) => `<p class="wd-grande">${a.planejamento.plano ? 'Plano pronto' : `Etapa ${a.planejamento.etapa} de 7`}<small> · em planejamento</small></p><p class="p suave">${app.esc(a.desc)}</p>` };
  }
  // o app plugin (docs/reestruturacao/spec.md §3): o cartão do próprio app (`widget`), ou o estado do container
  if (a.plugin) return widgetDePlugin(a);
  // o widget desenhado pelo Claude (`widget.html`, docs/apps-vista.md): o iframe da origem isolada preenche o cartão
  if (a.widgetVista && I.LIGADA && origemIsolada()) {
    return { id: 'app:' + a.id, nome: a.nome, ic: a.ic, de: 'app', rota: 'apps/' + a.id, tam: [3, 3], min: [3, 2], tour: 'inicio.app',
      html: () => iframeDaVista({ nome: a.nome, classe: 'wd-app-vista', widget: true }),
      ligar(el, ctx) {
        const m = { slug: a.id, nome: a.nome, pasta: a.pasta, skill: a.skill, skills: a.skills, ...(a.manifesto || {}) };
        const l = ligarVista(el.querySelector('iframe.wd-app-vista'), { app: ctx.app, manifesto: m, tela: 'widget', largura: ctx.w, altura: ctx.h });
        return () => l.parar();
      } };
  }
  return { id: 'app:' + a.id, nome: a.nome, ic: a.ic, de: 'app', rota: 'apps/' + a.id, tam: [3, 3], min: [3, 2], tour: 'inicio.app',
    html: w?.html || (({ app }) => { const pasta = (d.pasta || a.pasta || a.id + '/').replace(/\/$/, ''), n = (I.LIGADA ? I.notasNaPasta(pasta) : null) ?? ARQUIVOS.filter((x) => x.c.startsWith(pasta + '/') && !x.c.endsWith('CLAUDE.md')).length;
      return `<p class="wd-grande">${n}<small> ${n === 1 ? 'nota' : 'notas'} em ${app.esc(pasta)}/</small></p><p class="p suave">${app.esc(a.desc)}</p>
        <div class="wd-pares">${(d.skills || a.skills || []).map((s) => `<span>${app.svg('zap')}<code>${app.esc(s)}</code></span>`).join('')}</div>`; }),
    atualizar: w?.atualizar };
};
// um artefato no Início: a caixa isolada com ele rodando (vivo: lê as notas)
const widgetDeArtefato = (a) => ({ id: 'artefato:' + a.id, nome: a.titulo, ic: TIPOS_ART[a.tipo]?.[1] || 'board', de: 'artefato', rota: 'memoria/' + a.nota, tam: [6, 5], min: [4, 3], tour: 'inicio.artefato',
  html: () => `<iframe class="art-frame wd-art" data-art="${atr(a.id)}" title="${atr(a.titulo)}"></iframe>` });

/** O catálogo inteiro, na hora (os apps e os artefatos mudam). */
export function catalogo() {
  const arts = [...ARTEFATOS, ...(I.LIGADA ? I.widgetsExtra().filter((x) => !ARTEFATOS.some((a) => a.id === x.id)) : [])];
  return [...NATIVOS.map((x) => ({ ...x, de: 'lifeos' })), ...APPS.map(widgetDeApp), ...arts.map(widgetDeArtefato)];
}
export const widget = (id) => catalogo().find((x) => x.id === id) || null;

// ------------------------------------------------------------------ o arranjo (12 colunas; linhas de 76 px)
export const COLS = 12;
export const PADRAO = [
  { id: 'entregas', x: 0, y: 0, w: 6, h: 4 }, { id: 'agenda', x: 6, y: 0, w: 3, h: 4 }, { id: 'aprovacoes', x: 9, y: 0, w: 3, h: 2 }, { id: 'email', x: 9, y: 2, w: 3, h: 2 },
  { id: 'memoria', x: 0, y: 4, w: 12, h: 5 },
  { id: 'passos', x: 0, y: 9, w: 6, h: 3 }, { id: 'app:financas', x: 6, y: 9, w: 3, h: 3 }, { id: 'app:treino', x: 9, y: 9, w: 3, h: 3 },
  { id: 'habitos', x: 0, y: 12, w: 8, h: 3 }, { id: 'diario', x: 8, y: 12, w: 4, h: 3 },
  { id: 'rotinas', x: 0, y: 15, w: 4, h: 2 }, { id: 'uso', x: 0, y: 17, w: 4, h: 4 },
  { id: 'artefato:guardar-lisboa', x: 4, y: 15, w: 8, h: 6 },
];
const CHAVE = 'lifeos-inicio-v2';
export const colide = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Assenta o arranjo: `fixo` (o que você está arrastando) fica onde está. Cada um dos outros sobe até encostar em quem está
 *  em cima dele, sem atravessar ninguém: um vizinho não pula para outra linha só porque abriu um buraco lá em cima.
 *  Quem está em lugar ocupado desce até caber. `antes`: quem ganha o empate na mesma linha (o que acabou de trocar de lugar). */
export function arrumar(itens, fixo = null, cols = COLS, antes = null) {
  for (const it of itens) { it.w = Math.min(it.w, cols); it.x = Math.max(0, Math.min(it.x, cols - it.w)); it.y = Math.max(0, it.y); }
  const ordem = [...itens].sort((a, b) => (a === fixo ? -1 : b === fixo ? 1 : 0) || a.y - b.y || (a === antes ? -1 : b === antes ? 1 : 0) || a.x - b.x);
  const postos = [], bate = (it) => postos.some((p) => colide(p, it));
  for (const it of ordem) {
    if (it !== fixo) {
      while (bate(it)) it.y++;
      while (it.y > 0) { it.y--; if (bate(it)) { it.y++; break; } }
    }
    postos.push(it);
  }
  return itens;
}
let TINHA_LOCAL = false; // este navegador já tinha um arranjo seu (senão, o das preferências vale)
function carregar() {
  try { const s = JSON.parse(localStorage.getItem(CHAVE) || 'null'); if (s?.itens) { TINHA_LOCAL = true; return s; } } catch { /* começa do padrão */ }
  try { // o arranjo de antes da galáxia: mantém o seu, e a Memória (agora a galáxia) vira uma faixa de ponta a ponta
    const v1 = JSON.parse(localStorage.getItem('lifeos-inicio-v1') || 'null');
    if (v1?.itens) { const m = v1.itens.find((x) => x.id === 'memoria'); if (m) Object.assign(m, { x: 0, w: COLS, h: 5 }); arrumar(v1.itens, m || null); arrumar(v1.itens); return v1; }
  } catch { /* começa do padrão */ }
  return { itens: PADRAO.map((x) => ({ ...x })), fora: [], vistos: [] };
}
export const arranjo = carregar();
const gravarLocal = () => { try { localStorage.setItem(CHAVE, JSON.stringify(arranjo)); } catch { /* sem armazenamento: vale só nesta visita */ } };
/** Guarda o arranjo neste navegador e, com a ponte, nas preferências do cofre (a cópia que outro navegador lê). */
export function salvar() { arranjo.quando = Date.now(); TINHA_LOCAL = true; gravarLocal(); I.guardarArranjo(arranjo); }
/**
 * Com a ponte: junta o arranjo deste navegador com o das preferências. Vale o mais novo (`quando`); um navegador sem
 * arranjo seu pega o das preferências; um arranjo daqui que as preferências ainda não têm vai para lá.
 * Devolve `true` quando o arranjo da tela mudou.
 */
export function sincronizarArranjo() {
  if (!I.LIGADA) return false;
  const p = I.arranjoDasPreferencias();
  if (p && (!TINHA_LOCAL || (p.quando || 0) > (arranjo.quando || 0))) {
    if (JSON.stringify(p.itens) === JSON.stringify(arranjo.itens) && JSON.stringify(p.fora || []) === JSON.stringify(arranjo.fora)) { arranjo.quando = p.quando; return false; }
    arranjo.itens = p.itens.filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, x: +x.x || 0, y: +x.y || 0, w: Math.max(1, +x.w || 1), h: Math.max(1, +x.h || 1), ...(x.novo ? { novo: true } : {}) }));
    arranjo.fora = Array.isArray(p.fora) ? p.fora.filter((x) => typeof x === 'string') : [];
    arranjo.vistos = Array.isArray(p.vistos) ? p.vistos : [];
    arranjo.quando = p.quando || 0; TINHA_LOCAL = true;
    arrumar(arranjo.itens); gravarLocal();
    return true;
  }
  if (TINHA_LOCAL && (!p || (arranjo.quando || 0) > (p.quando || 0))) { arranjo.quando ||= Date.now(); I.guardarArranjo(arranjo); }
  return false;
}
/** Tudo que existe e você não tirou entra no Início (um app novo chega no topo, marcado como novo). */
export function completar() {
  const cat = catalogo(), ids = new Set(cat.map((x) => x.id));
  arranjo.itens = arranjo.itens.filter((x) => ids.has(x.id));
  arranjo.vistos ||= [];
  let mudou = false;
  // os artefatos que viraram widget (a chave `widgets_extra`, da frente de artefatos) entram no topo, uma vez
  const extras = new Set(I.LIGADA ? I.widgetsExtra().map((x) => 'artefato:' + x.id) : []);
  for (const w of cat) {
    if ((w.de === 'artefato' && !extras.has(w.id)) || arranjo.fora.includes(w.id) || arranjo.itens.some((x) => x.id === w.id)) continue;
    if (w.id === 'passos' && lerPassos().fechado) continue;
    const novo = (w.de === 'app' || w.de === 'artefato') && !PADRAO.some((p) => p.id === w.id);
    const it = { id: w.id, x: 0, y: novo ? 0 : 999, w: w.tam[0], h: w.tam[1], ...(novo ? { novo: true } : {}) };
    arranjo.itens.push(it); arrumar(arranjo.itens, novo ? it : null); mudou = true;
  }
  if (mudou) { arrumar(arranjo.itens); salvar(); }
  return mudou;
}
export function tirar(id) { arranjo.itens = arranjo.itens.filter((x) => x.id !== id); if (!arranjo.fora.includes(id)) arranjo.fora.push(id); arrumar(arranjo.itens); salvar(); }
export function por(id) {
  const w = widget(id); if (!w || arranjo.itens.some((x) => x.id === id)) return;
  arranjo.fora = arranjo.fora.filter((x) => x !== id);
  const it = { id, x: 0, y: 0, w: w.tam[0], h: w.tam[1] }; arranjo.itens.push(it); arrumar(arranjo.itens, it); arrumar(arranjo.itens); salvar();
}
export function restaurar() { arranjo.itens = PADRAO.map((x) => ({ ...x })); arranjo.fora = []; completar(); arrumar(arranjo.itens); salvar(); }

// ------------------------------------------------------------------ um app novo (o /criar-app terminou): entra em Apps e ganha widget
loja.registrarEntrega('/criar-app', (r) => {
  const e = r.app || null; // o que ficou combinado na entrevista do "Novo app" (sem ela, sai tudo da frase do pedido)
  const desc = r.titulo.replace(/^\/criar-app\s*/, '').trim() || 'App novo';
  const nome = e?.nome || desc.split(':')[0].trim().replace(/^./, (m) => m.toUpperCase()).slice(0, 28);
  let id = nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'novo', k = 2;
  while (APPS.some((a) => a.id === id)) id = id.replace(/-\d+$/, '') + '-' + k++;
  const skills = e?.skills?.length ? e.skills.map((x) => (x === '/' + e.id ? '/' + id : x)) : ['/' + id];
  APPS.push({ id, nome, ic: e?.ic || (/leitur|livro/i.test(desc) ? 'book' : /viage/i.test(desc) ? 'plane' : /casa/i.test(desc) ? 'home' : /imag|v[ií]deo|est[uú]dio/i.test(desc) ? 'image' : 'apps'),
    desc: (e?.ideia ? e.ideia.replace(/^[^:]{1,30}:\s*/, '') : desc.includes(':') ? desc.split(':').slice(1).join(':').trim() : desc).replace(/^./, (m) => m.toUpperCase()), skill: skills[0], novo: true }); // a ideia inteira, e não o título cortado da execução
  INSTALADOS[id] = { criado: 'hoje', pasta: id + '/', usoSemana: 0, vivo: 'acabou de ser criado', sub: 'o Claude ainda não trabalhou aqui', skills, dominio: null, entrevista: e };
  r.appId = id;
  completar();
  const combinado = e ? `\n\n## O que ficou combinado\n- **Cada nota** é ${e.item}, com: ${e.props.join(', ')}.\n- **De onde vem:** ${e.fontes.join('; ')}.\n- **A tela** abre em: ${e.tela.toLowerCase()}.\n- **O que eu faço sozinho:** ${e.autos.length ? e.autos.join('; ').toLowerCase() : 'nada por enquanto'}.\n- **Quando roda:** ${e.quando.toLowerCase()}.\n- **Peço o seu ok:** ${e.aprova.charAt(0).toLowerCase() + e.aprova.slice(1)}.` : '';
  return { tipo: 'criado', titulo: `App novo pronto: ${nome}`, resumo: 'a pasta, a tela e a skill · ganhou um widget no Início',
    md: `## O que eu criei\n- **A pasta** \`${id}/\`, com o CLAUDE.md dela: o que guardar e como.\n- **A tela**, em Apps.\n- **${skills.length > 1 ? 'As skills' : 'A skill'}** ${skills.map((x) => '`' + x + '`').join(' e ')}, que ${skills.length > 1 ? 'mantêm' : 'mantém'} as notas em dia.${combinado}\n\n## No Início\nO app ganhou um **widget** no topo do Início. Arraste para onde quiser e puxe as bordas para mudar o tamanho.`,
    onde: [['Abrir o app', 'apps/' + id], ['Ver no Início', '']] };
});
export { artefato };
