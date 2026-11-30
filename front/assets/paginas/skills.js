// Skills: o que o Claude sabe fazer. A lista segue a de repositórios do GitHub; a página de uma skill, a de um
// repositório (o SKILL.md como README, execuções, aprendizados como commits, configuração).
//
// Com a ponte, tudo vem do cofre: a lista lê `.claude/skills/` (nome e descrição do cabeçalho, "Lê / Escreve" do corpo,
// conectores das ferramentas `mcp__` de `allowed-tools`); a página carrega o SKILL.md inteiro (`GET /api/skills/:nome`),
// as execuções e os aprendizados (os commits do arquivo). Editar o arquivo é tipo A (`PUT /api/skills/:nome`, que
// confere o cabeçalho e recusa `model`/`effort`); "Editar com o Claude" e "Nova skill" rodam `/criar-skill` (tipo B).
// Sem a ponte, o protótipo: o SKILL.md gerado dos dados de exemplo.
import { loja } from '../loja.js';
import { CONECTOR_IC, REGRAS, skillDe, execsDe, etapasDe, antigas } from '../dados/skills.js';
import { LIGADA, custo, tituloDoCusto, usoTxt, tituloDoUso, lerSkill, gravarSkill, diffDoAprendizado, aplicarBlocos, trocarListaNoCabecalho, ferramentasDe, acaoDaFerramenta, conectorDaFerramenta, ligarRotina, excluirSkill, skillDeManutencao, avisarExcluido } from '../clientes/claude.js';

const GATILHO = { rotina: 'rotina agendada', tarefa: 'de uma tarefa', 'você': 'você pediu', 'sugestão': 'de uma sugestão' };
const fluxosDe = (s) => [s.nome, s.fluxo, ...loja.rotinas.filter((r) => r.skill === s.nome).map((r) => r.nome)];
const execs = (s) => execsDe(...fluxosDe(s));
const antigasDe = (s) => (LIGADA ? [] : antigas(loja.skills.indexOf(s) + 1, 5, { cadaHoras: Math.max(8, Math.round(24 * 84 / Math.max(s.usos, 1))), custo: s.custoMedio }));
const rotinasDa = (s) => loja.rotinas.filter((r) => (r.skill || '').split(/\s+/)[0] === s.nome);
// "pede aprovação": no protótipo, uma etapa com `aprova` no fluxo; com a ponte, uma rotina que a usa tem a coluna "pede o seu ok"
const temAprovacao = (s) => (LIGADA ? rotinasDa(s).some((r) => r.aprova?.length) || (s.perms || []).some((p) => p.regra === 'aprova') : etapasDe(s.fluxo).some((e) => e.aprova));
const quando = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
const MANUTENCAO_TXT = 'É uma skill de manutenção do LifeOS: a agenda e o e-mail dependem dela, por isso não se exclui.';
const semAcento = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// mini gráfico de usos (12 semanas)
function faisca(v) {
  const max = Math.max(...v, 1), L = 96, A = 24;
  const pts = v.map((n, i) => `${(i * L / (v.length - 1)).toFixed(1)},${(A - 2 - (n / max) * (A - 5)).toFixed(1)}`).join(' ');
  return `<svg class="sk-faisca some-p" viewBox="0 0 ${L} ${A}" aria-hidden="true"><polygon points="0,${A} ${pts} ${L},${A}"/><polyline points="${pts}"/></svg>`;
}

// ------------------------------------------------------------------ o SKILL.md do protótipo (gerado dos dados) e um leitor de markdown seguro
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
/** O cabeçalho (frontmatter) de um SKILL.md, separado do corpo, sem ler YAML de verdade (a ponte já mandou o `fm`). */
function separarCabecalho(md) {
  const linhas = md.split('\n');
  if (linhas[0]?.trim() !== '---') return { cab: [], corpo: md };
  const fim = linhas.findIndex((l, k) => k > 0 && l.trim() === '---');
  return fim < 0 ? { cab: [], corpo: md } : { cab: linhas.slice(1, fim), corpo: linhas.slice(fim + 1).join('\n') };
}
const valorDoCabecalho = (v) => (Array.isArray(v) ? v.join(', ') : v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));
/**
 * Markdown sem HTML cru: tudo é escapado antes; depois só código, negrito, itálico, títulos, listas, citações e blocos
 * de código. `fm` (o cabeçalho já lido pela ponte) vira a tabela do topo; sem ele, as linhas `chave: valor`.
 */
function lerMd(md, esc, fm = null) {
  const emLinha = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1');
  const { cab, corpo } = separarCabecalho(md);
  let html = '';
  const pares = fm && typeof fm === 'object' ? Object.entries(fm).filter(([k]) => !k.startsWith('__')).map(([k, v]) => [k, valorDoCabecalho(v)])
    : cab.filter((l) => /^[\w-]+\s*:/.test(l)).map((l) => { const k = l.indexOf(':'); return [l.slice(0, k), l.slice(k + 1).trim()]; });
  if (pares.length) html += `<table class="sk-frente"><tbody>${pares.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`;
  const linhas = corpo.split('\n');
  let secao = '', passo = 0;
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (!l.trim()) continue;
    if (/^\s*(```|~~~)/.test(l)) { // bloco de código
      const bloco = []; for (i++; i < linhas.length && !/^\s*(```|~~~)/.test(linhas[i]); i++) bloco.push(linhas[i]);
      html += `<pre class="sk-bloco">${esc(bloco.join('\n'))}</pre>`; continue;
    }
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (h) { const n = Math.min(h[1].length, 3); if (n === 2) secao = semAcento(h[2]); html += `<h${n}>${emLinha(h[2])}</h${n}>`; continue; }
    if (/^\s{0,3}>/.test(l)) { const q = []; for (; i < linhas.length && /^\s{0,3}>/.test(linhas[i]); i++) q.push(linhas[i].replace(/^\s{0,3}>\s?/, '')); i--; html += `<blockquote>${emLinha(q.join(' '))}</blockquote>`; continue; }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (item) { // uma lista (com sub-itens e linhas de continuação)
      const ordenada = /\d/.test(item[2]);
      const itens = [];
      for (; i < linhas.length; i++) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(linhas[i]);
        if (m) { itens.push({ sub: m[1].length >= 2, txt: m[3] }); continue; }
        if (/^\s{2,}\S/.test(linhas[i]) && itens.length) { itens[itens.length - 1].txt += ' ' + linhas[i].trim(); continue; }
        break;
      }
      i--;
      const tag = ordenada ? 'ol' : 'ul';
      html += `<${tag}>${itens.map((x) => `<li${x.sub ? ' class="sub"' : ''}${ordenada && !x.sub && secao === 'passos' ? ` data-p="${passo++}"` : ''}>${emLinha(x.txt)}</li>`).join('')}</${tag}>`;
      continue;
    }
    if (/^\s*\|/.test(l)) { // tabela simples
      const t = []; for (; i < linhas.length && /^\s*\|/.test(linhas[i]); i++) if (!/^\s*\|[\s:|-]+\|\s*$/.test(linhas[i])) t.push(linhas[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      i--; html += `<table class="sk-frente"><tbody>${t.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${emLinha(c)}</td>` : `<th>${emLinha(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table>`; continue;
    }
    const p = [l.trim()]; // parágrafo: as linhas seguidas
    for (i++; i < linhas.length && linhas[i].trim() && !/^(#{1,6}\s|\s*([-*+]|\d+[.)])\s|\s*(```|~~~)|\s{0,3}>|\s*\|)/.test(linhas[i]); i++) p.push(linhas[i].trim());
    i--; html += `<p>${emLinha(p.join(' '))}</p>`;
  }
  return html;
}
/** As etapas de "## Passos" do SKILL.md (uma depois da outra): o pipeline de uma skill que ainda não rodou. */
function passosDe(corpo) {
  const linhas = String(corpo || '').split('\n');
  const saida = [];
  let dentro = false;
  for (const l of linhas) {
    const h = /^(#{1,6})\s+(.+?)\s*$/.exec(l);
    if (h) { dentro = h[1].length === 2 && semAcento(h[2]) === 'passos'; if (!dentro && saida.length) break; continue; }
    if (!dentro) continue;
    const m = /^\d+[.)]\s+(.*)$/.exec(l);
    if (m) saida.push(m[1]);
    else if (/^\s{2,}\S/.test(l) && saida.length) saida[saida.length - 1] += ' ' + l.trim();
  }
  return saida.map((t, k) => {
    const negrito = /^\s*\*\*([^*]+)\*\*/.exec(t)?.[1]; // "**Ler a agenda**: …" dá o nome; um negrito no meio, não
    let nome = (negrito || t.replace(/[`*_]/g, '').split(/[.:;(—]|, /)[0]).trim();
    if (nome.length > 38) nome = nome.slice(0, 36).replace(/\s+\S*$/, '') + '…';
    return { id: `p${k + 1}`, nome: nome || `Passo ${k + 1}`, deps: k ? [`p${k}`] : [], log: [t] };
  });
}

// janela "descreva em uma frase" (nova skill, editar skill)
function pedirFrase(app, { titulo, rotulo, exemplo, ideias = [], botao, nota, aoConfirmar }) {
  const { svg, esc } = app;
  const j = app.janela(`
    <div class="janela-cab">${svg('zap')}${esc(titulo)}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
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
// "Editar com o Claude": `/criar-skill` sobre a skill que existe, com o arquivo dela como contexto
function editarComClaude(app, s) {
  pedirFrase(app, { titulo: `Editar ${s.nome}`, rotulo: 'O que deve mudar nesta skill?', exemplo: 'Não marcar nada na sexta à tarde', botao: 'Pedir ao Claude',
    nota: 'O Claude muda o <code>SKILL.md</code> e a mudança aparece em Aprendizados, onde dá para desfazer.',
    aoConfirmar: (t) => {
      const r = LIGADA ? loja.criar(`/criar-skill ajustar ${s.nome}: ${t}`, { modelo: 'Sonnet', tela: `Skills › ${s.nome}`, contexto: [`.claude/skills/${s.slug}/SKILL.md`] })
        : loja.criar(`Editar ${s.nome}: ${t}`, { modelo: 'Sonnet' });
      if (!LIGADA) r.fluxo = 'pedido avulso';
      app.toast(`Pedido enviado. Aviso quando estiver pronto.`); app.ir('entregas/' + r.id);
    } });
}
// rodar uma skill é pedir no chat: ela roda no modelo que está escolhido lá (a skill não tem modelo próprio)
function rodar(app, s) { app.abrirPaleta(s.nome + ' '); }

// ------------------------------------------------------------------ lista
// sem a ponte, as sugestões de exemplo; com ela, as sugestões vêm de uma rotina semanal opcional (ainda não há nenhuma)
const SUGESTOES = LIGADA ? [] : [
  { nome: '/resumir-pdf', frase: 'Resumir um PDF em 5 pontos e salvar na memória', porque: 'Você pediu "resume esse PDF" 4 vezes em novembro.' },
  { nome: '/preparar-reuniao', frase: 'Preparar o contexto antes de uma reunião', porque: 'Antes de 6 reuniões você pediu o histórico do cliente.' },
];
const ORDENS = { usos: 'Mais usadas', recentes: 'Usadas há pouco', nome: 'Nome' };
const lista3 = (xs, esc) => (xs.length > 3 ? xs.slice(0, 3).map((x) => `<code>${esc(x)}</code>`).join(', ') + ` +${xs.length - 3}` : xs.map((x) => `<code>${esc(x)}</code>`).join(', '));

function lista(el, app) {
  const { svg, st, ha, esc, usd } = app;
  const f = { q: '', ordem: 'usos' };
  const ultima = (s) => {
    if (LIGADA) { const u = s.ultima; if (!u) return null; const vivo = loja.exec(u.id); return { t: vivo?.inicio ?? u.quando, estado: vivo?.estado ?? u.estado, id: u.id }; }
    const r = execs(s)[0]; return r ? { t: r.inicio, estado: r.estado, id: r.id } : { t: antigasDe(s)[0].quando, estado: 'feito' };
  };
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
          ${SUGESTOES.length ? `<ul class="pilha" style="gap:12px">${SUGESTOES.map((x, k) => `<li class="sk-sug"><div><code>${x.nome}</code><p class="p suave">${x.porque}</p></div><button class="btn p" data-sug="${k}">Criar</button></li>`).join('')}</ul>`
            : '<p class="p suave">Nenhuma sugestão por enquanto. Quando você pede a mesma coisa várias vezes, o Claude sugere aqui transformar o pedido numa skill.</p>'}</section>
        <section data-tour="skills.onde"><h3>Onde ficam</h3><p class="p suave">Em <code>.claude/skills/&lt;nome&gt;/SKILL.md</code>, dentro da pasta do LifeOS. São arquivos de texto: dá para ler, editar e versionar.</p></section>
      </aside>
    </div>`;
  const desenhar = () => {
    const ql = f.q.toLowerCase();
    const vis = loja.skills.filter((s) => s?.nome && (!ql || (s.nome + s.desc + (s.conectores || []).join(' ')).toLowerCase().includes(ql)))
      .sort((a, b) => f.ordem === 'usos' ? b.usos - a.usos || a.nome.localeCompare(b.nome) : f.ordem === 'recentes' ? (ultima(b)?.t || 0) - (ultima(a)?.t || 0) : a.nome.localeCompare(b.nome));
    el.querySelector('.sk-ordem-t').textContent = ORDENS[f.ordem];
    el.querySelector('#sk-n').textContent = `${vis.length} ${vis.length === 1 ? 'skill' : 'skills'}`;
    el.querySelector('#sk-lista').innerHTML = vis.map((s, k) => {
      const u = ultima(s), con = s.conectores || [];
      return `<div class="item sk-linha"${k ? '' : ' data-tour="skills.linha"'}><div class="corpo">
          <div class="linha-flex quebra"><a class="tit mono" href="#/skills/${esc(s.slug)}">${esc(s.nome)}</a>
            ${temAprovacao(s) ? `<span class="rotulo feito" title="Tem uma etapa que para e espera o seu ok">pede aprovação</span>` : ''}
            ${(s.rotinas || []).length ? `<span class="rotulo link" title="Uma rotina dispara esta skill sozinha">${svg('clock')}rotina</span>` : ''}</div>
          <p class="sk-desc">${esc(s.desc)}</p>
          ${LIGADA && (s.le.length || s.escreve.length) ? `<div class="meta sk-le">${s.le.length ? `<span>Lê ${lista3(s.le, esc)}</span>` : ''}${s.escreve.length ? `<span>Escreve ${lista3(s.escreve, esc)}</span>` : ''}</div>` : ''}
          <div class="meta"><span>${svg('play')} ${s.usos} ${s.usos === 1 ? 'uso' : 'usos'}</span>
            ${con.length ? `<span>${con.map((c) => `${svg(CONECTOR_IC[c] || 'link')} ${esc(c)}`).join(' &nbsp; ')}</span>` : `<span>${svg('book')} só a memória</span>`}
            <span>${u ? `${st(u.estado)} ${u.id ? `<a href="#/atividade/${esc(u.id)}">#${esc(u.id)}</a> · ` : ''}${ha(u.t)}` : 'ainda não rodou'}</span></div></div>
        <div class="fim">${faisca(s.semanas)}<button class="btn p" data-rodar="${esc(s.slug)}"${k ? '' : ' data-tour="skills.rodar"'} title="Rodar pelo chat, no modelo escolhido lá">${svg('play')}Rodar</button></div></div>`;
    }).join('') || `<div class="vazio">${svg('search')}<h3>Nenhuma skill</h3><p>${f.q ? 'Nada bate com esse filtro. Quer que o Claude crie uma?' : 'Ainda não há skills em <code>.claude/skills/</code>. Quer que o Claude crie uma?'}</p>${f.q ? `<button class="btn pri" data-criar-busca>${svg('plus')}Criar “${esc(f.q)}”</button>` : ''}</div>`;
    const tot = loja.skills.reduce((n, s) => n + (s.usos || 0), 0);
    const medio = loja.skills.reduce((n, s) => n + (s.custoMedio || 0) * (s.usos || 0), 0) / Math.max(tot, 1);
    el.querySelector('#sk-prop').innerHTML = `<p class="p suave" style="margin-top:8px">${tot.toLocaleString('pt-BR')} ${tot === 1 ? 'execução' : 'execuções'} · ${LIGADA ? `<span title="${esc(tituloDoCusto(medio))}">uso médio ${custo(app, medio)} da semana por execução</span>` : `uso médio ${usd(medio)}`}</p>`;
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
function naoExiste(el, app, nome) {
  const { svg, esc } = app;
  el.innerHTML = `<div class="caixa" data-tour="skill.topo"><div class="vazio">${svg('search')}<h3>A skill /${esc(nome)} não existe</h3><p>Ela pode ter sido arquivada, ou o nome mudou.</p><a class="btn" href="#/skills">Ver todas as skills</a></div></div>`;
}
function detalhe(el, app) {
  const { svg, esc, params } = app;
  if (!LIGADA) { const s = skillDe(params.nome); if (!s) { naoExiste(el, app, params.nome); return null; } return montarSkill(el, app, s, null); }
  // com a ponte: o SKILL.md e o resto da página vêm sob demanda
  let parar = null, vivo = true;
  el.innerHTML = `<div class="caixa"><div class="vazio">${svg('giro', 'st gira')}<h3>Abrindo /${esc(params.nome)}</h3><p>Lendo <code>.claude/skills/${esc(params.nome)}/SKILL.md</code> no cofre.</p></div></div>`;
  lerSkill(params.nome).then((pag) => {
    if (!vivo) return;
    const s = skillDe(params.nome) || (() => { const { texto, corpo, fm, aprendizados, execucoes, rotinasQueUsam, ...resumo } = pag; loja.skills.push(resumo); return resumo; })();
    parar = montarSkill(el, app, s, pag);
  }, (e) => { if (vivo) (e?.status === 404 || e?.status === 400 ? naoExiste(el, app, params.nome) : (el.innerHTML = `<div class="caixa" data-tour="skill.topo"><div class="vazio">${svg('xc')}<h3>Não deu para abrir /${esc(params.nome)}</h3><p>${esc(e?.message || 'A ponte não respondeu.')}</p><a class="btn" href="#/skills">Ver todas as skills</a></div></div>`)); });
  return () => { vivo = false; parar?.(); };
}

function montarSkill(el, app, s, pag) {
  const { svg, st, ha, dur, usd, esc } = app;
  let aba = 'skill', modo = innerWidth < 640 ? 'lista' : '3d', cru = false, editando = false, pipe = null, vivo = true, saindo = false; // no celular o grafo 3D fica apertado: começa em Lista
  const desfeitos = new Set(), abertos = new Set(), diffs = new Map(); // por commit (com a ponte) ou pela posição (no protótipo)
  const velhas = antigasDe(s);
  const manutencao = skillDeManutencao(s); // as três de manutenção não se excluem (a ponte responde 403)
  const caminho = `.claude/skills/${s.slug}/SKILL.md`;
  // com a ponte, a lista das execuções é a da página (as da skill e as das rotinas que a usam), com o estado do cache
  const execsDaSkill = () => {
    if (!pag) return execs(s);
    const ids = new Set(pag.execucoes.map((x) => x.id));
    const vivas = loja.execucoes.filter((r) => !ids.has(r.id) && (r.fluxo === s.nome || rotinasDa(s).some((x) => x.id === r.rotina)));
    return [...vivas, ...pag.execucoes.map((x) => loja.exec(x.id) || { ...x, inicio: x.quando, fim: x.dur != null ? x.quando + x.dur * 1000 : null, etapas: [], modelo: '' })]
      .sort((a, b) => b.inicio - a.inicio);
  };
  const ultimaExec = () => execsDaSkill()[0];
  const passos = () => (pag ? passosDe(pag.corpo) : etapasDe(s.fluxo));
  const etapas3d = () => {
    const r = ultimaExec();
    if (r?.etapas?.length) return r.etapas.map((e) => ({ id: e.id, nome: e.nome, estado: e.estado, dur: e.estado === 'fila' || e.aprova ? '' : `${e.t} s`, deps: e.deps }));
    return passos().map((e) => ({ id: e.id, nome: e.nome, estado: pag ? 'fila' : 'feito', dur: pag || e.aprova ? '' : `${e.dur} s`, deps: e.deps }));
  };
  const texto = () => (pag ? pag.texto : markdown(s));
  el.innerHTML = `
    <div class="titulo-pag sk-topo" data-tour="skill.topo"><span class="sk-emblema">${svg('zap')}</span>
      <div class="sk-tit"><h1 class="mono">${esc(s.nome)}</h1><p class="suave">${esc(s.desc)}</p></div>
      <div class="acoes"><button class="btn" id="sk-editar" data-tour="skill.editar">${svg('pencil')}Editar com o Claude</button><button class="btn pri" id="sk-rodar" data-tour="skill.rodar">${svg('play')}Rodar</button>
        <button class="btn-ic nu" id="sk-mais" data-tour="skill.mais" title="Mais" aria-label="Mais ações da skill">${svg('dots')}</button></div></div>
    <div class="colunas">
      <div>
        <nav class="abas internas" id="sk-abas" data-tour="skill.abas"></nav>
        <div id="sk-corpo" class="pilha g"></div>
      </div>
      <aside class="lateral" id="sk-sobre" data-tour="skill.sobre"></aside>
    </div>`;

  const nAprend = () => (pag ? pag.aprendizados.length : s.aprendizados.length);
  const desenharAbas = () => {
    el.querySelector('#sk-abas').innerHTML = [['skill', 'file', 'SKILL.md'], ['exec', 'play', 'Execuções', execsDaSkill().length + velhas.length], ['aprend', 'branch', 'Aprendizados', nAprend()], ['config', 'gear', 'Configuração']]
      .map(([id, ic, nome, n]) => `<button class="${aba === id ? 'on' : ''}" data-aba="${id}" data-tour="skill.aba-${id}">${svg(ic)}${nome}${n ? `<span class="contador">${n}</span>` : ''}</button>`).join('');
  };
  const desenharSobre = () => {
    const rots = rotinasDa(s), con = s.conectores || [];
    el.querySelector('#sk-sobre').innerHTML = `
      <section data-tour="skill.resumo"><h3>Sobre</h3><p class="suave">${esc(s.desc)}${/[.!?]$/.test(s.desc) ? '' : '.'}</p>
        <ul class="mini-lista" style="margin-top:12px">
          <li>${svg('sparkle')}<span>roda no modelo de quem chama: o do chat ou o da rotina</span></li>
          <li>${svg('play')}<span>${s.usos} ${s.usos === 1 ? 'uso' : 'usos'}</span></li>
          <li>${svg('coins')}<span${LIGADA ? ` title="${esc(tituloDoCusto(s.custoMedio))}"` : ''}>${custo(app, s.custoMedio)}${LIGADA ? ' da semana' : ''} por execução, em média</span></li>
          <li>${svg('calendar')}<span>criada em ${esc((pag || s).criada || '—')}</span></li></ul></section>
      <section data-tour="skill.conectores"><h3>Conectores</h3>${con.length ? `<ul class="mini-lista">${con.map((c) => `<li>${svg(CONECTOR_IC[c] || 'link')}<span>${esc(c)}</span></li>`).join('')}</ul>` : `<p class="p suave">Nenhum. Esta skill só lê e escreve na memória.</p>`}</section>
      <section data-tour="skill.dispara"><h3>Quem dispara</h3><ul class="mini-lista"><li>${svg('user')}<span>Você, pelo chat flutuante</span></li>
        ${rots.map((r) => `<li>${svg('clock')}<span><a href="#/rotinas/${esc(r.id)}">${esc(r.nome)}</a> <small class="suave"><i class="bolinha ${esc((r.modelo || '').toLowerCase())}"></i> ${esc(r.modelo || '')}</small></span><small>${esc(r.ligada ? r.proxima || '' : 'pausada')}</small></li>`).join('')}</ul></section>
      <section data-tour="skill.memoria"><h3>Arquivos da memória</h3><p class="p suave">Lê</p><ul class="sk-arqs">${s.le.map((a) => `<li><a class="mono" href="#/memoria">${esc(a)}</a></li>`).join('') || '<li class="p suave">só o CLAUDE.md</li>'}</ul>
        <p class="p suave" style="margin-top:8px">Escreve</p><ul class="sk-arqs">${s.escreve.map((a) => `<li><a class="mono" href="#/memoria">${esc(a)}</a></li>`).join('') || '<li class="p suave">nada</li>'}</ul></section>`;
  };

  // ---- aba SKILL.md: o pipeline (3D) e o arquivo
  const legendaPipe = () => {
    const r = ultimaExec(), c = el.querySelector('#sk-pcap'); if (!c) return;
    if (r) c.innerHTML = `${r.etapas?.length ? '' : 'os passos do arquivo · '}última execução <a href="#/atividade/${esc(r.id)}">#${esc(r.id)}</a> · ${esc(app.ESTADOS[r.estado]?.[2].toLowerCase() || r.estado)}`;
    else c.innerHTML = velhas[0] ? `última execução #${velhas[0].id} · ${ha(velhas[0].quando)}` : 'os passos do arquivo · ainda não rodou';
  };
  const desenharMd = () => {
    const md = texto(), alvo = el.querySelector('#sk-md'); if (!alvo) return;
    el.querySelector('#sk-linhas').textContent = `${md.split('\n').length - (md.endsWith('\n') ? 1 : 0)} linhas · ${(new Blob([md]).size / 1024).toFixed(1).replace('.', ',')} KB`;
    el.querySelectorAll('#sk-cru button').forEach((b) => b.classList.toggle('on', b.dataset.c === (cru ? '1' : '0')));
    if (editando) { // edição direta (tipo A): o arquivo inteiro, gravado pela ponte, que confere o cabeçalho
      alvo.innerHTML = `<div class="sk-editor"><textarea class="entrada mono" id="sk-texto" spellcheck="false" aria-label="O SKILL.md">${esc(md)}</textarea>
        <div class="sk-editor-pe"><span class="p suave">O cabeçalho leva só <code>name</code>, <code>description</code> e <code>allowed-tools</code>: sem <code>model</code> nem <code>effort</code> (o modelo é de quem roda).</span>
          <button class="btn" id="sk-ed-cancelar">Cancelar</button><button class="btn pri" id="sk-ed-salvar">${svg('check')}Salvar</button></div></div>`;
      const t = alvo.querySelector('#sk-texto'); t.style.height = Math.min(640, Math.max(240, md.split('\n').length * 20 + 24)) + 'px';
      return;
    }
    alvo.innerHTML = cru ? `<pre class="sk-cod">${md.split('\n').map((l, n) => `<span data-n="${n + 1}">${esc(l) || ' '}</span>`).join('')}</pre>` : `<article class="sk-md">${lerMd(md, esc, pag?.fm)}</article>`;
  };
  const focarPasso = (id) => {
    const r = ultimaExec();
    if (pag && r?.etapas?.length) { app.ir('atividade/' + r.id); return; } // a etapa de uma execução real: os registros dela
    if (editando) return;
    if (cru) { cru = false; desenharMd(); }
    const li = el.querySelector(`#sk-md [data-p="${passos().findIndex((e) => e.id === id)}"]`); if (!li) return;
    li.scrollIntoView({ behavior: 'smooth', block: 'center' });
    li.classList.add('sk-alvo'); setTimeout(() => li.classList.remove('sk-alvo'), 1800);
  };
  const desenharPipeLista = () => {
    const alvo = el.querySelector('#sk-pipe-lista'); if (!alvo) return;
    const et = etapas3d();
    alvo.innerHTML = et.map((x) => `<button class="item compacto" data-passo="${esc(x.id)}">${st(x.estado || 'fila')}<div class="corpo"><span class="tit">${esc(x.nome)}</span>
      <div class="meta"><span>${x.deps.length ? 'depois de ' + esc(x.deps.map((d) => et.find((y) => y.id === d)?.nome || d).join(' + ')) : 'início'}</span>${passos().find((y) => y.id === x.id)?.aprova ? `<span class="rotulo feito">pede aprovação</span>` : ''}</div></div></button>`).join('')
      || '<p class="p suave" style="padding:12px 16px">O arquivo não tem a seção <code>## Passos</code>: o desenho aparece quando a skill rodar.</p>';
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
        <div class="caixa-cab sk-cab">${svg('file')}<span class="mono sk-caminho">${esc(caminho)}</span><span class="suave p" style="font-weight:400" id="sk-linhas"></span>
          <div class="linha-flex direita">${pag ? `<button class="btn p" id="sk-ed-abrir" title="Editar o arquivo aqui mesmo (sem o Claude)">${svg('pencil')}Editar</button>` : ''}
            <div class="seg" id="sk-cru"><button class="${cru ? '' : 'on'}" data-c="0">Leitura</button><button class="${cru ? 'on' : ''}" data-c="1">Código</button></div></div></div>
        <div id="sk-md"></div>
      </section>`;
    legendaPipe(); desenharMd();
    desenharPipeLista();
    if (modo === '3d') ligarPipe();
  };
  const salvarArquivo = async () => {
    const t = el.querySelector('#sk-texto'); if (!t) return;
    const novo = t.value, b = el.querySelector('#sk-ed-salvar');
    if (b) b.disabled = true;
    try {
      await gravarSkill(s.slug, novo, pag);
      editando = false; montar(); desenharSobre();
      app.toast(`<code>${esc(caminho)}</code> salvo`);
    } catch (e) {
      // a ponte recusou: o arquivo fica como estava e o que você escreveu continua no editor
      app.toast(esc(e?.message || 'A ponte recusou.'), 7000, { erro: true });
      editando = true; desenharMd();
      const t2 = el.querySelector('#sk-texto'); if (t2) { t2.value = novo; t2.focus(); }
    }
  };

  // ---- aba Execuções
  const abaExec = (corpo) => {
    const vivas = execsDaSkill();
    const total = s.usos;
    corpo.innerHTML = `<div class="caixa"><div class="caixa-cab"><span>${total} ${total === 1 ? 'execução' : 'execuções'} no total</span><span class="direita p suave" style="font-weight:400">${vivas.length + velhas.length ? `as ${vivas.length + velhas.length} mais recentes` : ''}</span></div>
      ${vivas.map((r) => {
        const e = (r.etapas || []).find((x) => x.estado === 'aguardando' || x.estado === 'rodando' || x.estado === 'erro');
        return `<div class="item">${st(r.estado)}<div class="corpo"><a class="tit" href="#/atividade/${esc(r.id)}">${esc(r.titulo)}</a>
          <div class="meta"><span>#${esc(r.id)}</span><span>${GATILHO[r.gatilho] || esc(r.gatilho || '')}</span>
            ${r.estado === 'aguardando' ? `<span class="rotulo feito">aguarda você: ${esc(e?.aprova || '')}</span>` : r.estado === 'erro' ? `<span class="rotulo perigo">falhou${e ? ` em ${esc(e.nome)}` : ''}</span>` : r.estado === 'rodando' ? `<span class="rotulo atencao">${esc(e?.nome || 'iniciando')}</span>` : ''}</div></div>
          <div class="fim"><span class="mono some-p" title="${esc(tituloDoUso(r))}">${usoTxt(app, r)}</span><span style="min-width:88px;text-align:right">${svg('calendar')} ${ha(r.inicio)}<br>${svg('clock')} ${r.estado === 'fila' ? '—' : dur(r)}</span></div></div>`;
      }).join('')}
      ${velhas.map((v, k) => `<div class="item sk-velha">${st(v.estado)}<div class="corpo"><span class="tit">${esc(s.nome)}</span>
          <div class="meta"><span>#${v.id}</span><span>${s.rotinas.length && k % 3 ? 'rotina agendada' : 'você pediu'}</span><span class="rotulo" title="Os registros de execuções antigas são compactados">arquivada</span></div></div>
          <div class="fim"><span class="mono some-p">${usd(v.custo)}</span><span style="min-width:88px;text-align:right">${svg('calendar')} ${quando(v.quando)}<br>${svg('clock')} ${v.dur} s</span></div></div>`).join('')}
      ${vivas.length + velhas.length ? '' : `<div class="vazio">${svg('play')}<h3>Ainda não rodou</h3><p>Rode pelo chat ("Rodar", no topo) ou ligue uma rotina que a use.</p></div>`}</div>
      <p class="p suave">${LIGADA ? 'Cada execução guarda o passo a passo, os registros e quanto usou do plano.' : 'Execuções com mais de 7 dias ficam só com o resumo.'} <a href="#/atividade">Ver toda a atividade</a></p>`;
  };

  // ---- aba Aprendizados (no molde de commits: com a ponte, os commits que mudaram o SKILL.md)
  const aprendizados = () => (pag ? pag.aprendizados : s.aprendizados);
  const chave = (k) => aprendizados()[k]?.commit || String(k);
  abertos.add(chave(0)); // o primeiro já vem aberto
  const desenharDiff = (k) => {
    const a = aprendizados()[k], alvo = el.querySelector(`[data-diff="${k}"]`); if (!alvo) return;
    if (!pag) { alvo.innerHTML = `<div class="diff"><div class="cab">${esc(caminho)} · seção Regras</div>${a.menos.map((l) => `<div class="menos">${esc(l.replace(/^- /, '− ').replace(/\*\*/g, ''))}</div>`).join('')}${a.mais.map((l) => `<div class="mais">${esc(l.replace(/^- /, '+ ').replace(/\*\*/g, ''))}</div>`).join('')}</div>`; return; }
    const d = diffs.get(a.commit);
    if (!d) { alvo.innerHTML = `<p class="p suave">${svg('giro', 'st gira')} Lendo o commit <code>${esc(a.hash)}</code>…</p>`; return; }
    if (d.erro) { alvo.innerHTML = `<p class="p suave">${esc(d.erro)}</p>`; return; }
    const linhas = d.blocos.flatMap((b) => { const antes = new Set(b.antes), depois = new Set(b.depois); return [...b.antes.filter((l) => !depois.has(l)).map((l) => ['menos', '− ' + l]), ...b.depois.filter((l) => !antes.has(l)).map((l) => ['mais', '+ ' + l])]; });
    alvo.innerHTML = `<div class="diff"><div class="cab">${esc(caminho)} · ${d.novo ? 'o arquivo foi criado neste commit' : `commit ${esc(a.hash)}`}</div>${(d.novo ? linhas.slice(0, 12) : linhas.slice(0, 80)).map(([c, l]) => `<div class="${c}">${esc(l) || ' '}</div>`).join('')}${d.novo && linhas.length > 12 ? `<div class="cab">… mais ${linhas.length - 12} linhas</div>` : ''}${linhas.length ? '' : '<div class="cab">Nenhuma linha mudou neste arquivo.</div>'}</div>`;
  };
  const carregarDiff = (k) => {
    const a = aprendizados()[k]; if (!pag || !a || diffs.has(a.commit)) { desenharDiff(k); return; }
    desenharDiff(k);
    diffDoAprendizado(a.commit, caminho).then((d) => { diffs.set(a.commit, d); desenharDiff(k); }, (e) => { diffs.set(a.commit, { erro: `Não deu para ler o commit: ${e?.message || 'a ponte recusou.'}` }); desenharDiff(k); });
  };
  const abaAprend = (corpo) => {
    const lista = aprendizados();
    const grupos = [...new Set(lista.map((a) => a.data))];
    corpo.innerHTML = `<div class="aviso">${svg('info', 'st neutro')}<span>Quando você corrige, edita ou recusa algo, o Claude propõe uma mudança no <code>SKILL.md</code>. Cada linha abaixo é uma dessas mudanças${pag ? ' (um commit do arquivo, no histórico do cofre)' : ''}, e dá para desfazer.</span></div>
      ${grupos.map((g) => `<div class="sk-grupo"><div class="sk-data">${svg('branch')}Aprendizados de ${esc(g)}</div><div class="caixa">${lista.map((a, k) => a.data !== g ? '' : `
        <div class="sk-aprend ${abertos.has(chave(k)) ? 'aberto' : ''} ${desfeitos.has(chave(k)) ? 'desfeito' : ''}">
          <div class="item"><span class="avatar p claude lead" title="Claude">${svg('sparkle')}</span>
            <div class="corpo"><button class="tit sk-msg" data-abrir="${k}">${esc(a.txt)}</button><div class="meta"><span>${esc(a.origem)}</span>${desfeitos.has(chave(k)) ? `<span class="rotulo perigo">desfeito</span>` : ''}</div></div>
            <div class="fim"><code class="some-p">${esc(a.hash)}</code><button class="btn p" data-desfazer="${k}">${desfeitos.has(chave(k)) ? 'Refazer' : 'Desfazer'}</button><button class="btn-ic nu" data-abrir="${k}" title="Ver o que mudou no SKILL.md">${svg('seta', 'sk-seta')}</button></div></div>
          <div class="sk-diff" data-diff="${k}"></div>
        </div>`).join('')}</div></div>`).join('') || `<div class="caixa"><div class="vazio">${svg('branch')}<h3>Nada aprendido ainda</h3><p>Use a skill algumas vezes. Quando você corrigir algo, a mudança aparece aqui.</p></div></div>`}`;
    lista.forEach((_, k) => { if (abertos.has(chave(k))) carregarDiff(k); });
  };
  /** Desfazer (ou refazer) um aprendizado: aplica o commit ao contrário no arquivo e grava (tipo A). */
  const desfazer = async (k) => {
    const a = aprendizados()[k];
    const c = chave(k);
    if (!pag) { desfeitos.has(c) ? desfeitos.delete(c) : desfeitos.add(c); abaAprend(el.querySelector('#sk-corpo')); app.toast(desfeitos.has(c) ? 'Desfeito: a regra saiu do <code>SKILL.md</code>' : 'Refeito: a regra voltou'); return; }
    let d = diffs.get(a.commit);
    try { if (!d) { d = await diffDoAprendizado(a.commit, caminho); diffs.set(a.commit, d); } } catch (e) { app.toast(`Não deu para ler o commit: ${esc(e?.message || '')}`, 6000, { erro: true }); return; }
    if (d.novo) { app.toast('Este commit criou o arquivo: desfazer apagaria a skill. Para mudar o texto, use "Editar".', 6000, { erro: true }); return; }
    const voltar = !desfeitos.has(c);
    const novo = aplicarBlocos(pag.texto, d.blocos, voltar ? 'depois' : 'antes', voltar ? 'antes' : 'depois');
    if (novo === null) { app.toast('O arquivo mudou depois deste aprendizado: não dá para desfazer sozinho. Use "Editar" ou "Editar com o Claude".', 7000, { erro: true }); return; }
    try {
      await gravarSkill(s.slug, novo, pag);
      voltar ? desfeitos.add(c) : desfeitos.delete(c);
      desenharAbas(); abaAprend(el.querySelector('#sk-corpo')); desenharSobre();
      app.toast(voltar ? 'Desfeito: a mudança saiu do <code>SKILL.md</code>' : 'Refeito: a mudança voltou');
    } catch (e) { app.toast(esc(e?.message || 'A ponte recusou.'), 6000, { erro: true }); }
  };

  // ---- aba Configuração
  // com a ponte, as três colunas da skill são o cabeçalho do arquivo: `allowed-tools` (livre), `disallowed-tools` (nunca);
  // o que não está em nenhuma das duas pede o seu ok numa rotina ou tarefa (num pedido seu, o pedido já é o ok)
  let permsReais = null;
  const lerPermsReais = () => {
    const fm = pag?.fm || {};
    const livres = ferramentasDe(fm['allowed-tools']), nunca = ferramentasDe(fm['disallowed-tools']);
    const todas = [...new Set([...livres, ...nunca, ...(permsReais || []).map((p) => p.f)])];
    permsReais = todas.map((f) => ({ f, con: conectorDaFerramenta(f), acao: acaoDaFerramenta(f), regra: livres.includes(f) ? 'livre' : nunca.includes(f) ? 'nunca' : 'aprova' }));
    return permsReais;
  };
  const abaConfig = (corpo) => {
    const rots = rotinasDa(s);
    const perms = pag ? lerPermsReais() : s.perms;
    corpo.innerHTML = `
      <section class="caixa"><div class="caixa-cab">Modelo</div><div class="caixa-corpo pilha">
        <p class="suave">Esta skill não tem modelo próprio. Quem roda escolhe: pelo chat, vale o modelo da barra; numa rotina, o modelo da rotina.</p>
        ${rots.map((r) => `<div class="sk-campo"><div><b><a href="#/rotinas/${esc(r.id)}">${esc(r.nome)}</a></b><p class="p suave">rotina · ${esc(r.quando || '')}</p></div><span><i class="bolinha ${esc((r.modelo || '').toLowerCase())}"></i> ${esc(r.modelo || '')}</span></div>`).join('') || '<p class="p suave">Nenhuma rotina usa esta skill: ela só roda quando você pede.</p>'}
      </div></section>
      <section class="caixa"><div class="caixa-cab">Permissões <span class="suave p direita" style="font-weight:400">valem só para esta skill</span></div>
        ${perms.map((p, k) => `<div class="item compacto sk-perm">${svg(CONECTOR_IC[p.con] || 'link', 'lead')}<div class="corpo"><span class="tit">${esc(p.acao)}</span><div class="meta"><span>${esc(p.con)}</span>${pag ? `<code>${esc(p.f)}</code>` : ''}<span id="sk-pr-${k}">${REGRAS[p.regra][2]}</span></div></div>
          <select class="entrada sk-sel" data-perm="${k}" aria-label="Regra para ${esc(p.acao)}">${Object.entries(REGRAS).map(([v, [n]]) => `<option value="${v}" ${v === p.regra ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`).join('')
          || '<div class="caixa-corpo p suave">O cabeçalho não lista ferramentas: tudo o que agir fora do LifeOS pede o seu ok.</div>'}
        <div class="caixa-corpo p suave" style="border-top:1px solid var(--borda-sutil)">${pag ? 'Livre vai para <code>allowed-tools</code> e Nunca para <code>disallowed-tools</code>, no cabeçalho do <code>SKILL.md</code>; o resto pede o seu ok quando uma rotina ou uma tarefa dispara a skill. ' : ''}Agir fora do LifeOS (enviar, criar, pagar) nunca fica "livre" por padrão. As regras gerais de cada conector ficam em <a href="#/config">Configurações</a>.</div></section>
      <section class="caixa"><div class="caixa-cab">Teto por execução</div><div class="caixa-corpo pilha">
        ${pag ? `<div class="sk-campo"><div><b>Quem roda define o teto</b><p class="p suave">Uma execução que chega ao teto para e te avisa. No chat, vale o teto por execução de <a href="#/config/tetos">Configurações → Tetos</a>; numa rotina, o teto da rotina.</p></div></div>
          ${rots.map((r) => `<div class="sk-campo"><div><b><a href="#/rotinas/${esc(r.id)}">${esc(r.nome)}</a></b><p class="p suave">teto por execução</p></div><span class="mono" title="${esc(tituloDoCusto(r.teto))}">${custo(app, r.teto)}</span></div>`).join('')}
          <p class="p suave" title="${esc(tituloDoCusto(s.custoMedio))}">Em média ela usa ${custo(app, s.custoMedio)} da semana do plano por execução.</p>`
          : `<div class="sk-campo"><div><b>Parar se passar de</b><p class="p suave">Uma execução que chega ao teto para e te avisa.</p></div>
          <label class="linha-flex"><input class="entrada mono" id="sk-teto" type="number" min="0.1" step="0.1" value="${+(s.teto / app.LIMITE * 100).toFixed(1)}" style="width:80px"> % da semana</label></div>
        <div><div class="barra"><i id="sk-teto-b"></i></div><p class="p suave" style="margin-top:6px" id="sk-teto-t"></p></div>`}
      </div></section>
      <section class="caixa sk-perigo"><div class="caixa-cab">Zona de perigo</div>
        <div class="item compacto"><div class="corpo"><span class="tit">Pausar a skill</span><div class="meta"><span>As rotinas que a usam param de disparar. Nada é apagado.</span></div></div><button class="btn perigo" data-zona="pausada">Pausar</button></div>
        <div class="item compacto"><div class="corpo"><span class="tit">Excluir a skill</span><div class="meta"><span>${manutencao ? MANUTENCAO_TXT : 'A pasta da skill vai para a lixeira. Dá para restaurar em Memória › Lixeira.'}</span></div></div><button class="btn perigo" data-zona="excluir"${manutencao ? ` disabled title="${esc(MANUTENCAO_TXT)}"` : ''}>${svg('trash')}Excluir</button></div></section>`;
    desenharTeto();
  };
  const desenharTeto = () => {
    const b = el.querySelector('#sk-teto-b'); if (!b) return;
    b.style.width = Math.min(100, s.custoMedio / s.teto * 100).toFixed(0) + '%';
    el.querySelector('#sk-teto-t').textContent = `Em média ela usa ${usd(s.custoMedio)} do limite semanal por execução: ${Math.round(s.custoMedio / s.teto * 100)}% do teto de ${usd(s.teto)}.`;
  };
  /** Muda uma permissão: com a ponte, reescreve as listas do cabeçalho e grava o arquivo (tipo A). */
  const mudarPermissao = async (k, regra) => {
    const p = (pag ? permsReais : s.perms)[k]; if (!p) return;
    const antes = p.regra; p.regra = regra;
    el.querySelector(`#sk-pr-${k}`).textContent = REGRAS[regra][2];
    if (!pag) { app.toast(`${esc(p.acao)}: <b>${REGRAS[regra][0].toLowerCase()}</b>`); return; }
    let novo = trocarListaNoCabecalho(pag.texto, 'allowed-tools', permsReais.filter((x) => x.regra === 'livre').map((x) => x.f));
    novo = trocarListaNoCabecalho(novo, 'disallowed-tools', permsReais.filter((x) => x.regra === 'nunca').map((x) => x.f));
    try {
      await gravarSkill(s.slug, novo, pag);
      desenharSobre();
      app.toast(`${esc(p.acao)}: <b>${REGRAS[regra][0].toLowerCase()}</b> · salvo no <code>SKILL.md</code>`);
    } catch (e) {
      p.regra = antes; abaConfig(el.querySelector('#sk-corpo'));
      app.toast(esc(e?.message || 'A ponte recusou.'), 6000, { erro: true });
    }
  };
  const zona = async (qual) => {
    if (!LIGADA && qual !== 'excluir') { app.toast(`No protótipo a skill não é ${qual} de verdade.`); return; }
    if (qual === 'excluir') { confirmarExcluir(); return; }
    const ligadas = rotinasDa(s).filter((r) => r.ligada);
    if (!ligadas.length) { app.toast(`Nenhuma rotina ligada usa ${esc(s.nome)}: ela só roda quando você pede.`); return; }
    const feitas = (await Promise.all(ligadas.map((r) => ligarRotina(r, false)))).filter(Boolean);
    if (feitas.length) app.toast(`${feitas.length === 1 ? `<b>${esc(feitas[0].nome)}</b> pausada` : `${feitas.length} rotinas pausadas`}: ${esc(s.nome)} não roda sozinha até você religar.`);
  };

  /**
   * Excluir (tipo A, decisão de 30/11/2026): a janela de confirmação e `DELETE /api/skills/:nome`. A skill sai da lista
   * na hora; com o ok da ponte, o aviso (com "Desfazer") e a volta para a lista; se a ponte recusar (as de manutenção
   * respondem 403), ela volta e a página fica, com a mensagem da ponte.
   */
  const confirmarExcluir = () => {
    if (manutencao) { app.toast(MANUTENCAO_TXT, 6000, { erro: true }); return; }
    const rots = rotinasDa(s);
    const j = app.janela(`<div class="janela-cab">${svg('trash')}Excluir a skill ${esc(s.nome)}?</div>
      <div class="janela-corpo pilha"><p>A skill <b>${esc(s.nome)}</b> vai para a lixeira. Dá para restaurar em Memória › Lixeira.</p>
        <p class="p suave">${LIGADA ? `A pasta <code>.claude/skills/${esc(s.slug)}/</code> sai do cofre, com o <code>SKILL.md</code> e o que mais houver nela. ` : ''}${rots.length ? `${rots.length === 1 ? 'A rotina' : 'As rotinas'} ${rots.map((r) => `<b>${esc(r.nome)}</b>`).join(', ')} ${rots.length === 1 ? 'continua, mas falha' : 'continuam, mas falham'} sem ela: pause ou exclua ${rots.length === 1 ? 'a rotina' : 'as rotinas'} também.` : 'Nenhuma rotina usa esta skill.'}</p></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" id="sk-ex-ok">${svg('trash')}Excluir</button></div>`);
    const ok = j.el.querySelector('#sk-ex-ok');
    ok.addEventListener('click', async () => {
      if (ok.disabled) return;
      ok.disabled = true; ok.innerHTML = `${svg('giro', 'st gira')}Excluindo…`;
      saindo = true;
      try {
        const x = await excluirSkill(s);
        j.fechar();
        avisarExcluido(app, `Skill <b>${esc(s.nome)}</b> foi para a lixeira.`, x?.idLixeira, s.nome);
        app.ir('skills');
      } catch (e) {
        saindo = false;
        j.fechar();
        app.toast(`A skill não foi excluída: ${esc(e?.message || 'a ponte recusou.')}`, 6000, { erro: true });
      }
    });
  };

  const ABAS = { skill: abaSkill, exec: abaExec, aprend: abaAprend, config: abaConfig };
  const montar = () => { pipe?.destruir(); pipe = null; desenharAbas(); const c = el.querySelector('#sk-corpo'); c.innerHTML = ''; ABAS[aba](c); };
  desenharSobre(); montar();

  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-aba]'); if (a) { aba = a.dataset.aba; montar(); return; }
    if (e.target.closest('#sk-rodar')) { rodar(app, s); return; }
    if (e.target.closest('#sk-editar')) { editarComClaude(app, s); return; }
    const mais = e.target.closest('#sk-mais');
    if (mais) {
      app.menu(mais, manutencao
        ? `<button data-sm="excluir" class="perigo" disabled title="${esc(MANUTENCAO_TXT)}">${svg('trash')}Excluir a skill</button><p class="p suave sk-mais-nota">${MANUTENCAO_TXT}</p>`
        : `<button data-sm="excluir" class="perigo">${svg('trash')}Excluir a skill</button>`)
        ?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-sm="excluir"]'); if (b && !b.disabled) confirmarExcluir(); });
      return;
    }
    const m = e.target.closest('#sk-modo button');
    if (m) { modo = m.dataset.m; el.querySelectorAll('#sk-modo button').forEach((b) => b.classList.toggle('on', b === m)); el.querySelector('#sk-pipe').hidden = modo !== '3d'; el.querySelector('#sk-pipe-lista').hidden = modo === '3d'; if (modo === '3d') ligarPipe(); return; }
    const c = e.target.closest('#sk-cru button'); if (c) { cru = c.dataset.c === '1'; editando = false; desenharMd(); return; }
    if (e.target.closest('#sk-ed-abrir')) { editando = true; desenharMd(); el.querySelector('#sk-texto')?.focus(); return; }
    if (e.target.closest('#sk-ed-cancelar')) { editando = false; desenharMd(); return; }
    if (e.target.closest('#sk-ed-salvar')) { salvarArquivo(); return; }
    const p = e.target.closest('[data-passo]'); if (p) { focarPasso(p.dataset.passo); return; }
    const d = e.target.closest('[data-desfazer]'); if (d) { desfazer(+d.dataset.desfazer); return; }
    const ab = e.target.closest('[data-abrir]'); if (ab) { const k = +ab.dataset.abrir, c = chave(k); abertos.has(c) ? abertos.delete(c) : abertos.add(c); ab.closest('.sk-aprend').classList.toggle('aberto', abertos.has(c)); if (abertos.has(c)) carregarDiff(k); return; }
    const z = e.target.closest('[data-zona]'); if (z) zona(z.dataset.zona);
  });
  el.addEventListener('keydown', (e) => { if (e.target.id === 'sk-texto' && (e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); salvarArquivo(); } });
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-perm]'); if (sel) { mudarPermissao(+sel.dataset.perm, sel.value); return; }
    if (e.target.id === 'sk-teto') { s.teto = Math.max(0.01, ((+e.target.value || 0) * app.LIMITE) / 100 || s.teto); desenharTeto(); app.toast(`Teto por execução: <b>${usd(s.teto)}</b>`); }
  });
  const parar = loja.em('muda', (ev) => {
    const m = ev.detail;
    // a skill mudou no cofre (fora do app, ou pelo Claude): relê o arquivo, a não ser que você esteja editando
    if (saindo) return; // excluindo: a página vai sair, nada de reler a skill que não existe mais
    if (pag && m?.recurso === 'skills' && (m.id === s.slug || m.op === 'recarregar') && !editando) {
      lerSkill(s.slug).then((nova) => {
        if (!vivo || nova === pag || editando) return;
        const mudou = nova.texto !== pag.texto || nova.aprendizados.length !== pag.aprendizados.length;
        Object.assign(pag, nova);
        if (mudou) { desenharSobre(); montar(); }
      }).catch(() => {});
    }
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
        { sel: '[data-tour="skills.nova"]', titulo: 'Nova skill', tipo: ['B'], voce: 'Abre a janela "Nova skill": descreva em uma frase o que ela deve fazer (ou clique numa das ideias prontas, que preenchem o campo) e confirme em "Criar com o Claude". Esc, o × ou um clique fora fecham sem criar; com o campo vazio nada acontece.', claude: 'Escreve o SKILL.md, faz uma rodada de teste sem agir fora do LifeOS e te mostra. A skill só entra em uso depois que você olhar.', como: 'vira uma execução de `/criar-skill`, que grava o arquivo pela ferramenta `mcp__lifeos__skill_gravar`; o app te leva para a entrega dela, e o passo a passo fica em Atividade' },
        { sel: '[data-tour="skills.busca"]', titulo: 'Busca', tipo: ['A'], voce: 'Digite para filtrar a lista na hora: a busca olha o nome, a descrição e os conectores. Se nada bater, aparece o botão "Criar “o que você digitou”", que pede a skill ao Claude com esse texto.', claude: 'Nada: é um filtro. Só entra em cena se você clicar em Criar.', experimente: 'Digite o nome de um conector, como "gmail".' },
        { sel: '[data-tour="skills.ordem"]', titulo: 'Ordem da lista', tipo: ['A'], voce: 'Abre o menu "Ordenar por": Mais usadas (o padrão), Usadas há pouco ou Nome. O ✓ marca a ordem atual. A escolha vale enquanto você está nesta tela.', claude: 'Nada: é só a ordem.' },
        { sel: '[data-tour="skills.lista"]', titulo: 'As skills', tipo: ['A', 'B'], voce: 'O cabeçalho conta quantas skills a lista mostra agora. Cada linha é uma skill; o gráfico à direita são os usos por semana, nas últimas 12.', claude: 'Quando você roda uma skill (ou uma rotina dispara), ele segue o SKILL.md dela, passo a passo.', como: 'cada skill é a pasta `.claude/skills/<nome>/` com um `SKILL.md`; a ponte lê o cabeçalho (nome e descrição), as seções "Lê" e "Escreve" e os conectores de `allowed-tools`' },
        { sel: '[data-tour="skills.linha"]', titulo: 'O que cada linha mostra', tipo: ['A'], voce: 'O nome é o comando (clique para abrir a página da skill). Ao lado, "pede aprovação" (ela tem uma etapa que age fora do LifeOS: quando uma rotina ou uma tarefa a dispara, ela para e espera o seu ok) e "rotina" (alguma rotina a dispara sozinha). Embaixo: a descrição, o que ela lê e escreve na memória, quantas vezes rodou, os conectores que usa (ou "só a memória") e a última execução, com estado, número (abre em Atividade) e há quanto tempo.', claude: 'Nada: são os dados da skill.', experimente: 'Clique no nome de uma skill.' },
        { sel: '[data-tour="skills.rodar"]', titulo: 'Rodar', tipo: ['B'], voce: 'Clique para abrir o chat flutuante já com `/nome-da-skill ` escrito. Complete o pedido se quiser e envie com Enter. Nada roda só com o clique.', claude: 'Roda a skill no modelo que estiver escolhido no chat: a skill não tem modelo próprio. Como foi você que pediu, o pedido já é o ok: ela não para em Aprovações. O resultado chega em Entregas.', como: 'o envio vira `claude -p "/<nome> …"` no modelo do chat', experimente: 'Clique em Rodar e veja o chat, embaixo.' },
        { sel: '[data-tour="skills.modelos"]', titulo: 'E o modelo?', tipo: ['A'], voce: 'Entende quem escolhe o modelo: a skill diz o que fazer; no chat vale o modelo da barra do chat, e numa rotina, o modelo da rotina. Embaixo, o total de execuções de todas as skills e o custo médio estimado por execução.', claude: 'Roda a skill no modelo de quem chamou.' },
        { sel: '[data-tour="skills.sugestoes"]', titulo: 'Sugestões do Claude', tipo: ['C', 'B'], voce: 'Decide se quer transformar em skill algo que você pede sempre. "Criar" pede a skill na hora, sem abrir a janela. Sem sugestão, a seção diz que ainda não há nenhuma.', claude: 'Repara nos pedidos avulsos que se repetem e sugere, com o motivo. Só cria se você clicar em Criar.', como: 'as sugestões vêm de uma rotina semanal opcional que lê os pedidos repetidos' },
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
        { sel: '[data-tour="skill.editar"]', titulo: 'Editar com o Claude', tipo: ['B'], voce: 'Abre uma janela: escreva em português o que deve mudar ("não marcar nada na sexta à tarde") e confirme em "Pedir ao Claude". Você não edita o arquivo à mão aqui.', claude: 'Muda o SKILL.md e registra a mudança em Aprendizados, onde dá para desfazer.', como: 'vira uma execução de `/criar-skill` sobre esta skill, com o arquivo dela como contexto; o app te leva para a entrega dela' },
        { sel: '[data-tour="skill.mais"]', titulo: 'Mais: excluir', tipo: ['A'], voce: 'Abre o menu com "Excluir a skill". Uma janela confirma (e avisa se alguma rotina usa a skill); ao excluir, ela sai da lista e o aviso traz "Desfazer". Dá também para restaurar depois em Memória › Lixeira. Nas três skills de manutenção (`/aplicar-acoes`, `/espelhar-agenda` e `/espelhar-email`) o item fica apagado: a agenda e o e-mail dependem delas.', claude: 'Nada: sem a skill, ele deixa de saber fazer aquilo. As rotinas que a usavam falham até você restaurar a skill.', como: '`DELETE /api/skills/:nome`: a pasta `.claude/skills/<nome>/` vai para a `.lixeira/` do cofre (nada se apaga de verdade); as de manutenção a ponte recusa' },
        { sel: '[data-tour="skill.abas"]', titulo: 'As abas da skill', tipo: ['A'], voce: 'Troca entre SKILL.md (como ela trabalha e o arquivo), Execuções, Aprendizados e Configuração. Os números são quantas execuções e quantos aprendizados há.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="skill.pipeline"]', titulo: 'Como ela trabalha', tipo: ['A'], voce: 'Vê as etapas da skill e a ordem: o que roda em paralelo e a etapa que age fora do LifeOS (onde ela para e pede o seu ok quando é uma rotina que dispara; num pedido seu, passa direto). As cores são da última execução (verde concluída, âmbar rodando, cinza na fila, vermelho falhou, roxo aguardando você). Em "3D", arraste para girar e clique numa etapa; em "Lista", clique na linha: os dois levam ao passo correspondente no arquivo abaixo. No celular abre em Lista.', claude: 'Percorre essas etapas da esquerda para a direita toda vez que a skill roda.', experimente: 'Clique numa etapa do pipeline.' },
        { sel: '[data-tour="skill.arquivo"]', titulo: 'O SKILL.md', tipo: ['A', 'B'], voce: 'Lê o que a skill faz: quando usar, os passos, as regras, exemplos e os arquivos que lê e escreve. "Leitura" mostra o texto formatado; "Código", o arquivo cru com números de linha. "Editar" abre o arquivo inteiro para você mudar à mão e salvar, sem o Claude (Ctrl+S também salva). Ao lado do caminho vêm o número de linhas e o tamanho.', claude: 'Lê este arquivo antes de cada execução e segue o que está escrito. As regras vêm do que ele aprendeu com as suas correções.', como: 'salvar é `PUT /api/skills/:nome`: a ponte confere o cabeçalho (só `name`, `description` e `allowed-tools`) e recusa `model` e `effort`, porque o modelo é de quem roda; a mudança entra no histórico do cofre', experimente: 'Clique em "Código".' },
        { sel: '[data-tour="skill.aba-exec"]', titulo: 'Aba Execuções', tipo: ['B', 'C'], voce: 'Abre a lista das vezes que esta skill rodou: estado, número, quem disparou (você ou uma rotina), a etapa em que está ou falhou, o custo estimado, quando e quanto durou. Cada uma abre em Atividade.', claude: 'Cada linha é uma vez que ele seguiu este SKILL.md.' },
        { sel: '[data-tour="skill.aba-aprend"]', titulo: 'Aba Aprendizados', tipo: ['A', 'C'], voce: 'Abre o histórico de mudanças que o Claude fez na skill, por data. Clique no texto ou na seta para ver o antes e o depois no SKILL.md; "Desfazer" tira a regra (e "Refazer" a traz de volta).', claude: 'Quando você corrige, edita ou recusa algo, ele propõe uma mudança no SKILL.md e a registra aqui, com a origem.', como: 'cada aprendizado é um commit do `SKILL.md` no git do cofre; "Desfazer" aplica o commit ao contrário e grava o arquivo' },
        { sel: '[data-tour="skill.aba-config"]', titulo: 'Aba Configuração', tipo: ['A'], voce: 'Abre quatro blocos. Modelo: só informa que a skill não tem modelo e lista as rotinas que a usam, cada uma com o seu. Permissões: para cada ferramenta, escolha Livre (faz sem perguntar), Pede aprovação (para e espera o seu ok) ou Nunca (bloqueado nesta skill). Teto por execução: o de quem roda (Configurações no chat, a rotina numa rotina). Zona de perigo: pausar as rotinas que a usam ou excluir a skill (vai para a lixeira; as três de manutenção não se excluem).', claude: 'Respeita as permissões e o teto em toda execução desta skill: no que pede aprovação ele para; ao chegar no teto, para e avisa.', como: 'Livre vai para `allowed-tools` e Nunca para `disallowed-tools`, no cabeçalho do `SKILL.md`', experimente: 'Abra Configuração e mude uma permissão.' },
        { sel: '[data-tour="skill.resumo"]', titulo: 'Sobre', tipo: ['A'], voce: 'Confere que ela roda no modelo de quem chama (o do chat ou o da rotina), quantas vezes já rodou, quanto usa do plano por execução, em média (≈ % da semana), e quando foi criada.', claude: 'Nada: são os dados da skill.' },
        { sel: '[data-tour="skill.conectores"]', titulo: 'Conectores', tipo: ['A'], voce: 'Vê quais conectores (agenda, e-mail, banco…) esta skill pode usar. Sem nenhum, ela só lê e escreve na memória.', claude: 'Só toca nos conectores listados aqui, e dentro das permissões da aba Configuração.' },
        { sel: '[data-tour="skill.dispara"]', titulo: 'Quem dispara', tipo: ['A', 'C'], voce: 'Vê quem pode rodar a skill: você (pelo chat) e as rotinas que a usam, cada uma com o seu modelo e a próxima vez. O nome da rotina abre a página dela.', claude: 'Nas rotinas listadas, roda sozinho no horário, com o modelo da rotina.' },
        { sel: '[data-tour="skill.memoria"]', titulo: 'Arquivos da memória', tipo: ['A'], voce: 'Confere o que ela lê e o que ela escreve na memória. Cada caminho leva para a Memória.', claude: 'Só lê e escreve nos arquivos listados aqui (além do CLAUDE.md da área).' },
        { sel: '[data-tour="topo.comando"]', titulo: 'O chat: onde a skill roda', tipo: ['B'], voce: 'É para cá que "Rodar" te leva. O botão do modelo, à direita, define com qual modelo este pedido roda.', claude: 'Executa a skill e avisa aqui quando o resultado chega em Entregas.' },
      ],
    } },
];
