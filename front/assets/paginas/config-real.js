// Configurações com a ponte (prompt §8.11): as mesmas nove seções e o mesmo desenho do protótipo, agora lendo e gravando
// de verdade. Cada seção lê GET /api/config/<seção> (ou /api/conectores, /api/servidor) e grava com PUT, de forma otimista:
// a tela muda na hora e, se a ponte recusar, volta ao que era e mostra o motivo.
import * as cfg from '../clientes/config.js';
import { dinheiro } from '../clientes/uso.js';

const IDIOMAS = [['pt-BR', 'Português (Brasil)'], ['pt-PT', 'Português (Portugal)'], ['en', 'English'], ['es', 'Español']];
const MODELOS = [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus'], ['fable', 'Fable']];
const ESFORCOS = [['', 'o de quem disparou'], ['low', 'baixo'], ['medium', 'médio'], ['high', 'alto'], ['max', 'máximo']];
const AVISOS = [
  ['aprovacao', 'Aprovação esperando você', 'O Claude parou e precisa do seu ok'], ['problema', 'Execução falhou', 'Inclui o motivo e o link dos registros'],
  ['teto', 'Teto de uso atingido', 'Uma vez por teto e semana do plano'], ['rotina', 'Rotina terminou', 'Uma linha por rotina'],
  ['recomendacao', 'Recomendação nova', 'Quando o Claude achar onde economizar'], ['resumo', 'Resumo do dia', 'Pela rotina do resumo'],
];
const PERM = [['livre', 'Livre', 'allow'], ['aprova', 'Pede aprovação', 'ask'], ['bloq', 'Bloqueado', 'deny']];
const LISTA_DA = { livre: 'allow', aprova: 'ask', bloq: 'deny' };
const PALAVRA = { 'apagar-dados': 'apagar', demonstracao: 'recomeçar', 'trocar-cofre': 'trocar' };

export function renderReal(el, app, { SECOES, GRUPOS }) {
  const { loja, svg, esc, ha, params } = app;
  const sec = SECOES.some((s) => s[0] === params.sec) ? params.sec : 'geral';
  const [, titulo] = SECOES.find((s) => s[0] === sec);
  const escA = (s) => esc(String(s ?? '')).replace(/"/g, '&quot;');
  const opt = (lista, v) => lista.map(([k, n]) => `<option value="${escA(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const chave = (on, k, rot, t) => `<button class="cfg-chave ${on ? 'on' : ''}"${t ? ` data-tour="cfg.${t}"` : ''} role="switch" aria-checked="${!!on}" data-chave="${escA(k)}" title="${escA(rot)}"><i></i></button>`;
  const campo = (rot, dica, ctrl, t) => `<div class="cfg-campo"${t ? ` data-tour="cfg.${t}"` : ''}><div><label>${rot}</label>${dica ? `<p class="p suave">${dica}</p>` : ''}</div><div class="cfg-ctrl">${ctrl}</div></div>`;
  let D = null, vivo = true, relogio = 0, obs = null, espera = 0;

  el.innerHTML = `<div class="colunas esq cfg">
    <aside data-tour="cfg.menu"><nav class="menu-lat cfg-menu">${GRUPOS.map(([g, ids]) => `<h4>${g}</h4>${ids.map((id) => { const s = SECOES.find((x) => x[0] === id);
      return `<a href="#/config/${id}" class="${id === sec ? 'on' : ''} ${id === 'perigo' ? 'cfg-m-perigo' : ''}">${svg(s[2])}<span class="t">${s[1]}</span></a>`; }).join('')}`).join('')}</nav></aside>
    <div><div class="cfg-tit"><h1>${titulo}</h1><span id="cfg-tit-acoes"></span></div><div id="cfg-corpo" data-tour="cfg.${sec}"><div class="vazio">${svg('giro', 'st gira')}<p>Lendo as configurações…</p></div></div></div></div>`;
  const corpo = el.querySelector('#cfg-corpo');
  { const m = el.querySelector('.cfg-menu'), on = m.querySelector('.on'); if (on && m.scrollWidth > m.clientWidth) m.scrollLeft = on.offsetLeft - m.offsetLeft - 16; }

  const erro = (err) => app.toast(esc(err?.message || 'A ponte recusou.'), 6000, { erro: true });
  /** Grava otimista: aplica, chama, e se a ponte recusar desfaz e redesenha. */
  async function gravar(secao, campos, aplicar, desfazer, ok) {
    aplicar?.(); desenhar();
    try {
      const v = await cfg.gravar(secao, campos);
      if (secao === sec) D = v;
      else if (sec === 'geral' && secao === 'notificacoes') D.silencio = v.silencio; // o silêncio mora em Notificações
      desenhar(); if (ok) app.toast(ok); return v;
    }
    catch (err) { desfazer?.(); desenhar(); erro(err); return null; }
  }

  // ---------------------------------------------------------------- as seções
  const S = {
    geral: () => { const g = D, fusos = g.fusos.some((f) => f.id === g.fuso) ? g.fusos : [{ id: g.fuso, nome: g.fuso }, ...g.fusos];
      return `<p class="suave cfg-intro">Como o LifeOS se apresenta e em que ritmo ele trabalha.</p>
      ${g.avisoDoArquivo ? `<div class="aviso atencao" style="margin-bottom:16px">${svg('info', 'st atencao')}<div>${esc(g.avisoDoArquivo)}</div></div>` : ''}
      ${campo('Nome do sistema', 'Aparece nas mensagens e nas entregas.', `<input class="entrada" data-g="nome" maxlength="40" value="${escA(g.nome)}">`, 'geral.nome')}
      ${campo('Como o Claude te chama', 'Usado nos resumos e nas entregas.', `<input class="entrada" data-g="chama" maxlength="40" value="${escA(g.chama)}">`, 'geral.chama')}
      ${campo('Idioma', 'O idioma em que o Claude escreve notas, rascunhos e avisos.', `<select class="entrada" data-g="idioma">${opt(IDIOMAS, g.idioma)}</select>`, 'geral.idioma')}
      ${campo('Fuso horário', `As rotinas rodam neste horário, e o "hoje" do LifeOS é o deste fuso.${g.fusoDaVariavel ? ' A variável LIFEOS_FUSO da ponte vence esta escolha quando a ponte reinicia.' : ''}`, `<select class="entrada" data-g="fuso">${opt(fusos.map((f) => [f.id, f.nome]), g.fuso)}</select>`, 'geral.fuso')}
      ${campo('A semana começa na', 'Vale para os tetos da semana e para os gráficos.', `<div class="seg" data-seg-g="semana">${['domingo', 'segunda'].map((d) => `<button class="${g.semana === d ? 'on' : ''}" data-v="${d}">${d}</button>`).join('')}</div>`, 'geral.semana')}
      ${campo('Horário de silêncio', 'Nesse intervalo o Claude trabalha, mas os avisos não saem fora da aba. Deixe vazio para não ter silêncio.', `<div class="linha-flex"><input class="entrada cfg-hora" type="time" data-sil="inicio" value="${escA(g.silencio?.inicio || '')}"><span class="suave">até</span><input class="entrada cfg-hora" type="time" data-sil="fim" value="${escA(g.silencio?.fim || '')}"></div>`, 'geral.silencio')}
      ${campo('Pasta do LifeOS', 'Onde ficam a memória, as skills e as rotinas. Para mudar, use “Trocar o cofre” na Zona de perigo.', `<div class="cmd-box"><code>${esc(g.pasta)}</code><a class="btn-ic nu" href="#/memoria" title="Abrir a Memória">${svg('external')}</a></div>`, 'geral.pasta')}
      <div class="cfg-pe"><button class="btn pri" id="cfg-salvar" data-tour="cfg.geral.salvar">Salvar</button></div>`; },

    aparencia: () => { const t = app.temaAtual(); return `<p class="suave cfg-intro">Escolha o tema do painel. Ele também troca pelo botão de sol e lua no cabeçalho, ou pelo menu do perfil.</p>
      <div class="cfg-temas" data-tour="cfg.aparencia.temas">${[['claro', 'Claro'], ['escuro', 'Escuro']].map(([k, n]) => `<button class="cfg-tema ${t === k ? 'on' : ''}" data-tema-k="${k}" aria-pressed="${t === k}">
        <span class="cfg-previa ${k}" aria-hidden="true"><span class="b"><i class="l"></i><i class="c"></i><i class="a"></i></span><span class="t"><i></i><i></i><i class="on"></i><i></i></span>
          <span class="k"><span class="x"><i></i><i></i><i></i></span><span class="x l"><i class="m"></i><i></i></span></span></span>
        <span class="cfg-tema-pe"><span class="cfg-radio"></span><b>${n}</b>${t === k ? '<span class="rotulo marca direita">em uso</span>' : ''}</span></button>`).join('')}</div>
      <p class="p suave" style="margin-top:12px">Na primeira visita o painel segue o tema do seu sistema. Depois que você escolhe, a escolha fica guardada neste navegador.</p>
      <h2 class="cfg-h">Cenas 3D</h2>
      ${campo('Movimento', 'A esfera, o skyline dos hábitos, o pipeline e o grafo da memória giram sozinhos. Desligue para deixá-los parados (ainda dá para girar arrastando).', chave(D.movimento !== false, 'mov', 'Movimento das cenas 3D'), 'aparencia.movimento')}
      <p class="p suave">Se o seu sistema pede menos movimento, as cenas já ficam paradas.</p>`; },

    conectores: () => { const l = D.conectores || [];
      return `<p class="suave cfg-intro">As portas do LifeOS para fora: de onde o Claude lê e por onde ele age. O que cada um pode fazer está em <a href="#/config/permissoes">Permissões</a>.</p>
      <div class="aviso marca" data-tour="cfg.conectores.orientacao" style="margin-bottom:16px">${svg('link', 'ins-ic-marca')}<div><b>Conecte no claude.ai.</b><div class="p suave">${esc(D.orientacao || '')}</div></div></div>
      <div class="caixa"><div class="caixa-cab" data-tour="cfg.conectores.cab">${l.filter((c) => c.estado === 'conectado').length} conectados <span class="suave p" style="font-weight:400">de ${l.length}</span>
        <button class="btn p direita" id="cfg-reler">${svg('refresh')}Reler os conectores</button></div>
      ${l.length ? l.map((c, k) => { const [cls, txt] = c.estado === 'conectado' ? ['sucesso', 'conectado'] : c.estado === 'desligado' ? ['', 'desligado'] : c.estado === 'precisa_autorizar' ? ['atencao', 'precisa autorizar no claude.ai'] : c.estado === 'com_erro' ? ['perigo', 'com erro no claude.ai'] : ['atencao', 'ainda não visto pelo Claude'];
        return `<div class="item cfg-con" data-con="${escA(c.id)}"${k === 0 ? ' data-tour="cfg.conectores.item"' : ''}><span class="cfg-con-ic">${svg(c.recursos?.includes('email') ? 'mail' : c.recursos?.includes('agenda') ? 'calendar' : 'link')}</span>
          <div class="corpo"><span class="tit">${esc(c.nome)}</span> <span class="rotulo ${c.tipo === 'não oficial' ? 'atencao' : ''}">${esc(c.tipo)}</span> <span class="rotulo ${cls}">${txt}</span>
            <div class="meta"><span>${c.origem === 'claude.ai' ? 'da sua conta do Claude' : 'do .mcp.json do cofre'}</span><span>${c.ferramentas.length} ferramentas</span></div>
            ${c.permite?.length ? `<div class="meta">${c.permite.map((s) => `<span class="cfg-escopo">${svg('check')}${esc(s)}</span>`).join('')}</div>` : ''}</div>
          <div class="fim">${chave(c.ligado, 'con:' + c.id, (c.ligado ? 'Desligar ' : 'Ligar ') + c.nome, k === 0 ? 'conectores.chave' : '')}</div></div>`; }).join('')
        : `<div class="vazio">${svg('link')}<h3>Nenhum conector ainda</h3><p>${esc(D.orientacao || '')}</p></div>`}</div>
      <p class="p suave" data-tour="cfg.conectores.tipos" style="margin-top:12px"><b>oficial</b>: conector mantido pelo próprio serviço · <b>API</b>: usa a API pública com uma chave sua · <b>local</b>: roda no seu computador · <b>não oficial</b>: funciona, mas sem garantia.</p>`; },

    permissoes: () => {
      const regra = `<div class="aviso marca" data-tour="cfg.permissoes.regra" style="margin-bottom:16px">${svg('shield', 'ins-ic-marca')}<div><b>Regra de ouro: agir fora do LifeOS sempre passa por você.</b><div class="p suave">Ler é livre. Enviar e criar pedem aprovação numa rotina, a menos que você libere. Pagar, publicar e mudar o próprio LifeOS pedem aprovação sempre e não podem ser liberados; o shell e as pastas do LifeOS ficam bloqueados.</div></div></div>`;
      if (!D.legivel) return regra + `<div class="aviso atencao">${svg('info', 'st atencao')}<div>${esc(D.mensagem)}</div></div>`;
      const prot = new Set(D.protegidas), linhas = [...D.deny.map((r) => [r, 'bloq']), ...D.ask.map((r) => [r, 'aprova']), ...D.allow.map((r) => [r, 'livre'])];
      return regra + `<div class="caixa cfg-rolagem" data-tour="cfg.permissoes.tabela"><table class="cfg-tabela cfg-perms"><thead><tr><th>Regra (do .claude/settings.json)</th><th>O que o Claude faz</th><th></th></tr></thead><tbody>
        ${linhas.map(([r, v]) => `<tr><th><code>${esc(r)}</code></th><td>${prot.has(r) ? `<span class="rotulo perigo" title="Proteção do LifeOS: não pode sair do bloqueio">${svg('shield')}sempre bloqueado</span>`
          : `<select class="entrada cfg-sel ${v}" data-perm="${escA(r)}" aria-label="${escA(r)}">${PERM.map(([o, n]) => `<option value="${o}" ${o === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`}</td>
          <td>${prot.has(r) ? '' : `<button class="btn-ic nu" data-perm-x="${escA(r)}" title="Tirar a regra">${svg('trash')}</button>`}</td></tr>`).join('')}
      </tbody></table></div>
      <h2 class="cfg-h">Uma regra nova</h2><p class="p suave" style="margin-bottom:8px">O nome de uma ferramenta (<code>mcp__claude_ai_Gmail__create_draft</code>) ou uma regra com caminho (<code>Edit(/diario/**)</code>). O que pede aprovação sempre não fica livre.</p>
      <div class="linha-flex cfg-perm-nova" data-tour="cfg.permissoes.nova"><input class="entrada" id="cfg-perm-r" placeholder="Ex.: Edit(/leituras/**)" aria-label="A regra"><select class="entrada" id="cfg-perm-v" aria-label="O que o Claude faz">${PERM.map(([o, n]) => `<option value="${o}" ${o === 'aprova' ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn" id="cfg-perm-add">${svg('plus')}Adicionar</button></div>`; },

    modelos: () => { const m = D, alvos = [...loja.skills.map((s) => ['/' + String(s.nome).replace(/^\//, ''), '/' + String(s.nome).replace(/^\//, '')]), ...loja.rotinas.map((r) => [r.id, `rotina: ${r.nome}`])];
      const nomeDo = (a) => alvos.find(([k]) => k === a)?.[1] || a;
      return `<p class="suave cfg-intro">Qual modelo o Claude usa em cada skill ou rotina. O modelo vai para a execução, nunca para a skill: sem regra, vale o de quem disparou (o do chat ou o da rotina).</p>
      ${campo('Modelo padrão do chat', 'O modelo que o chat abre selecionado.', `<select class="entrada" id="cfg-padrao">${opt(MODELOS, m.padrao)}</select>`, 'modelos.padrao')}
      ${campo('Roteador', 'Ligado: as regras abaixo valem. Desligado: cada execução usa o modelo de quem disparou.', chave(m.roteador, 'roteador', 'Roteador'), 'modelos.roteador')}
      <h2 class="cfg-h">Regras de roteamento</h2>
      <div class="caixa cfg-rolagem" data-tour="cfg.modelos.regras">${m.regras.length ? `<table class="cfg-tabela"><thead><tr><th>Skill ou rotina</th><th>Modelo</th><th>Esforço</th><th></th></tr></thead><tbody>
        ${m.regras.map((r, k) => `<tr><th><span>${esc(nomeDo(r.alvo))}</span><small class="suave">${esc(r.alvo)}</small></th>
          <td><span class="linha-flex"><i class="bolinha ${escA(r.modelo)}"></i><select class="entrada cfg-sel" data-regra="${k}:modelo" aria-label="Modelo para ${escA(r.alvo)}">${opt(MODELOS, r.modelo)}</select></span></td>
          <td><select class="entrada cfg-sel" data-regra="${k}:esforco" aria-label="Esforço para ${escA(r.alvo)}">${opt(ESFORCOS, r.esforco || '')}</select></td>
          <td><button class="btn-ic nu" data-regra-x="${k}" title="Remover a regra">${svg('trash')}</button></td></tr>`).join('')}
      </tbody></table>` : '<div class="item compacto suave">Nenhuma regra: cada execução usa o modelo de quem disparou.</div>'}</div>
      <div class="cfg-pe"><button class="btn" id="cfg-regra-nova" data-tour="cfg.modelos.nova">${svg('plus')}Nova regra</button><a class="btn nu" data-tour="cfg.modelos.uso" href="#/insights">${svg('bars')}Ver o uso por modelo</a></div>`; },

    tetos: () => { const t = D, usoDe = (id) => t.uso.find((u) => u.id === id), pl = t.limites || {}, conv = t.conversao || {};
      const fmt = (v) => String(Math.round((Number(v) || 0) * 10) / 10).replace('.', ',');
      const usadoTxt = (u) => (u.usado === null ? (typeof pl.semana?.pct === 'number' ? 'nada medido nesta semana' : 'sem leitura ainda') : `${u.aproximado ? '≈' : ''}${fmt(u.usado)}% da semana usados (${u.pct}% do teto)`);
      const linha = (rot, dica, k, v, u, tour) => `<div class="cfg-campo" data-tour="cfg.tetos.${tour}"><div><label>${rot}</label><p class="p suave">${dica}</p>
          ${u ? `<div class="barra ${(u.pct ?? 0) >= 80 ? 'ins-alto' : ''}" style="margin-top:8px;max-width:360px"><i style="width:${Math.min(100, u.pct ?? 0)}%"></i></div><p class="p suave" style="margin-top:4px"${u.aproximado ? ' title="A diferença do /usage antes e depois de cada execução: outras sessões do Claude no mesmo período contam junto."' : ''}>${usadoTxt(u)}</p>` : ''}</div>
          <div class="cfg-ctrl"><label class="cfg-dinheiro"><input class="entrada" type="number" min="0" max="100" step="0.5" data-teto="${escA(k)}" value="${v}" aria-label="${escA(rot)} em % da semana"><span>% da semana</span></label></div></div>`;
      const semana = pl.semana?.pct;
      const estadoDoPlano = semana === null || semana === undefined
        ? `<div class="aviso" style="margin-bottom:16px">${svg('info', 'st neutro')}<div><b>Sem leitura do plano ainda.</b> ${esc(pl.motivo || '')} Sem a leitura, os tetos em % não seguram nada; o teto em US$ de baixo continua valendo por execução.</div></div>`
        : `<p class="p suave" style="margin-bottom:16px">A semana do plano está em <b>${fmt(semana)}%</b>${pl.semana?.reinicia ? `, e reinicia ${esc(new Date(pl.semana.reinicia).toLocaleString('pt-BR', { weekday: 'long', hour: '2-digit', minute: '2-digit' }))}` : ''} (${esc(pl.nome ? `plano ${pl.nome}, ` : '')}do seu plano do Claude, o mesmo que o /usage).</p>`;
      const conversao = conv.usdPorPct ? `Pela média do seu histórico (${conv.amostras} ${conv.amostras === 1 ? 'execução medida' : 'execuções medidas'}), 1% da semana ≈ ${dinheiro(conv.usdPorPct)} na estimativa do Claude Code: é assim que o teto vira o limite de custo da execução (maxBudgetUsd).` : 'Ainda não há histórico para converter % da semana no limite de custo da execução (maxBudgetUsd): até lá, vale o teto em US$ de baixo.';
      return `<p class="suave cfg-intro">Os tetos são em <b>% do limite semanal do seu plano do Claude</b>, o mesmo número do /usage. A ponte lê o plano no Claude Code (sem chamar o modelo) e mede o quanto cada execução usou pela diferença antes e depois dela (≈: outras sessões do Claude no mesmo período contam junto).</p>
      ${t.avisoDoArquivo ? `<div class="aviso atencao" style="margin-bottom:16px">${svg('info', 'st atencao')}<div>${esc(t.avisoDoArquivo)}</div></div>` : ''}
      ${estadoDoPlano}
      ${linha('Por execução', `O máximo que uma execução pode usar. A barra mostra a que mais usou nesta semana. ${conversao}`, 'porExecucaoPct', t.porExecucaoPct, usoDe('execucao'), 'exec')}
      ${linha('A semana inteira', 'Ao chegar a esta % da semana do plano, o LifeOS pausa as execuções ou só avisa (abaixo). É o teto que aparece no Início e nos Insights.', 'semanaPct', t.semanaPct, usoDe('semana'), 'semana')}
      ${campo('Ao chegar no teto', 'Pausar: a execução não começa e vira uma entrega de problema, até a semana do plano reiniciar ou você aumentar o teto. Só avisar: ela segue, e você recebe um aviso.', `<div class="seg" data-seg-t="aoBater">${[['pausar', 'Pausar e avisar'], ['avisar', 'Só avisar']].map(([k, n]) => `<button class="${t.aoBater === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join('')}</div>`, 'tetos.aobater')}
      <h2 class="cfg-h">Por rotina (na semana do plano)</h2>
      ${linha('Padrão de cada rotina', 'Vale para a rotina que não tem teto próprio abaixo: a soma do que ela usou na semana.', 'porRotinaPct', t.porRotinaPct, null, 'padrao')}
      ${t.rotinasDoCofre.map((r, k) => linha(esc(r.nome), r.ligada ? 'Rotinas passivas rodam muitas vezes: o teto evita surpresa.' : 'Pausada agora.', 'rot:' + r.id, r.teto, usoDe('rotina:' + r.id), 'rot-' + k)).join('') || '<p class="p suave">Nenhuma rotina no cofre.</p>'}
      <h2 class="cfg-h">Enquanto não há histórico</h2>
      ${campo('Limite de custo por execução', 'O Claude Code só aceita o limite de uma execução em dólares (maxBudgetUsd, a estimativa a preço de lista; não é cobrança). Sem histórico para converter a %, vale este.', `<label class="cfg-dinheiro"><span>US$</span><input class="entrada" type="number" min="0.01" max="50" step="0.05" data-teto="porExecucaoUsdSemHistorico" value="${t.porExecucaoUsdSemHistorico}" aria-label="Limite de custo por execução sem histórico, em dólares"></label>`, 'tetos.usd')}`; },

    notificacoes: () => { const n = D;
      return `<p class="suave cfg-intro">O que chega até você e por onde. O resultado sempre fica em Entregas e o sino do cabeçalho avisa. Aqui você escolhe quais avisos aparecem no sino e quais também iriam para o celular (só o título e o link).</p>
      <div class="caixa cfg-rolagem" data-tour="cfg.notificacoes.tabela"><table class="cfg-tabela cfg-notifs"><thead><tr><th>Quando</th><th>No LifeOS</th><th>Espelhar no celular</th></tr></thead><tbody>
        ${AVISOS.map(([k, t, d]) => `<tr><th><span>${t}</span><small class="suave">${d}</small></th><td>${chave(n.tipos[k]?.lifeos, `not:${k}:lifeos`, `${t}: no LifeOS`)}</td><td>${chave(n.tipos[k]?.celular, `not:${k}:celular`, `${t}: no celular`)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="p suave" data-tour="cfg.notificacoes.silencio" style="margin-top:12px">${n.silencio ? `Horário de silêncio: das ${esc(n.silencio.inicio)} às ${esc(n.silencio.fim)}` : 'Sem horário de silêncio'} (<a href="#/config/geral">mudar em Geral</a>). O espelho no celular depende de um conector de mensagens (como o Telegram), que ainda não vem com o LifeOS: veja <a href="#/config/conectores">Conectores</a>.</p>
      <div class="cfg-pe"><button class="btn" id="cfg-teste" data-tour="cfg.notificacoes.teste">${svg('bell')}Enviar uma notificação de teste</button></div>`; },

    servidor: () => { const s = D, demo = s.motor === 'simulado', c = s.claude;
      return `${demo ? `<div class="aviso atencao" data-tour="cfg.servidor.aviso" style="margin-bottom:16px">${svg('info', 'st atencao')}<div><b>Modo de demonstração: o motor é o simulado.</b><div class="p suave">As execuções andam e entregam como as de verdade, mas nada é enviado ao Claude. Troque o motor abaixo para usar o Claude Code.</div></div></div>` : ''}
      <div class="caixa" data-tour="cfg.servidor.estado"><div class="caixa-cab"><span class="cfg-pulso"></span>Ponte ${esc(s.estado)} <span class="rotulo ${demo ? 'atencao' : 'sucesso'}">${demo ? 'simulado' : 'Claude Code'}</span>
        <button class="btn p direita" id="cfg-reindexar" data-tour="cfg.servidor.reindexar">${svg('refresh')}Reindexar</button></div>
        <dl class="cfg-pares"><dt>Endereço</dt><dd class="mono">${esc(s.endereco)}</dd>
          <dt>Claude Code</dt><dd class="mono" id="cfg-claude">${c === undefined ? 'lendo…' : c?.versao ? `${esc(c.versao)}${c.login ? ` <span class="rotulo sucesso">com login</span>` : ' <span class="rotulo atencao">sem login</span>'}` : '<span class="suave">não encontrado nesta máquina</span>'}</dd>
          <dt>Pasta do LifeOS</dt><dd class="mono">${esc(s.pasta)}</dd>
          <dt>Motor</dt><dd><div class="seg" data-tour="cfg.servidor.motor" id="cfg-motor">${['claude', 'simulado'].map((m) => `<button class="${s.motor === m ? 'on' : ''}" data-motor="${m}" ${s.motores.includes(m) ? '' : 'disabled'}>${m === 'claude' ? 'Claude Code' : 'simulado'}</button>`).join('')}</div>${s.motorDaVariavel && s.motorDaVariavel !== s.motor ? `<small class="suave">ao reiniciar, a variável LIFEOS_MOTOR (${esc(s.motorDaVariavel)}) vence</small>` : ''}</dd>
          <dt>Na fila agora</dt><dd id="cfg-fila"></dd><dt>Execuções ao mesmo tempo</dt><dd>até ${s.maximoAoMesmoTempo}</dd><dt>No ar desde</dt><dd>${esc(new Date(s.iniciadoEm).toLocaleString('pt-BR'))} (${esc(ha(Date.parse(s.iniciadoEm)))})</dd><dt>Versão</dt><dd class="mono">${esc(s.versao)}</dd></dl></div>
      <h2 class="cfg-h">Como ligar</h2><p class="p suave" style="margin-bottom:8px">Roda no seu computador e só aceita conexões dele mesmo (127.0.0.1).</p>
      <div class="cmd-box" data-tour="cfg.servidor.comando"><code>${esc(s.comando)}</code><button class="btn-ic nu" id="cfg-copiar" title="Copiar">${svg('copy')}</button></div>
      <h2 class="cfg-h">Últimas linhas</h2><div class="log" data-tour="cfg.servidor.log"><pre class="cfg-log" id="cfg-log"></pre></div>`; },

    perigo: () => { const ligadas = loja.rotinas.filter((r) => r.ligada).length;
      return `<p class="suave cfg-intro">Ações que mudam muita coisa de uma vez. As que apagam ou trocam pedem que você digite uma palavra. Nenhuma apaga nota: as notas só saem pela lixeira, e o git guarda o histórico.</p>
      <div class="caixa cfg-perigo">
        <div class="item" data-tour="cfg.perigo.pausar"><div class="corpo"><b>Pausar todas as rotinas</b><p class="p suave">${ligadas ? `As ${ligadas} rotinas ligadas param de rodar sozinhas. Você ainda pode pedir coisas e rodar skills à mão; para religar, use Rotinas.` : 'Nenhuma rotina ligada agora.'}</p></div><div class="fim"><button class="btn perigo" data-perigo="pausar" ${ligadas ? '' : 'disabled'}>Pausar tudo</button></div></div>
        <div class="item" data-tour="cfg.perigo.desligar"><div class="corpo"><b>Desligar todos os conectores</b><p class="p suave">O LifeOS fica só com os arquivos locais. As rotinas que dependem de um conector falham até você religar.</p></div><div class="fim"><button class="btn perigo" data-perigo="desligar">Desligar todos</button></div></div>
        <div class="item" data-tour="cfg.perigo.apagar"><div class="corpo"><b>Apagar os dados operacionais</b><p class="p suave">Apaga do banco da ponte a Atividade, as aprovações, o sino, os números dos Insights e o índice das entregas. As notas (inclusive as entregas em entregas/) ficam.</p></div><div class="fim"><button class="btn perigo" data-perigo="apagar-dados">Apagar dados</button></div></div>
        <div class="item" data-tour="cfg.perigo.demonstracao"><div class="corpo"><b>Voltar o cofre de demonstração ao início</b><p class="p suave">Os dados de exemplo voltam ao começo, como no primeiro dia. Só vale para o cofre de demonstração.</p></div><div class="fim"><button class="btn perigo" data-perigo="demonstracao">Recomeçar</button></div></div>
        <div class="item" data-tour="cfg.perigo.trocar"><div class="corpo"><b>Trocar o cofre</b><p class="p suave">Passa a usar outra pasta (vazia, com notas suas, ou um cofre de demonstração novo). O cofre de agora não é tocado.</p></div><div class="fim"><button class="btn perigo" data-perigo="trocar-cofre">Trocar</button></div></div>
        <div class="item" data-tour="cfg.perigo.exportar"><div class="corpo"><b>Levar tudo</b><p class="p suave">O cofre é uma pasta comum, com git: para levar a memória, as skills, as rotinas e estas configurações, copie a pasta.</p></div><div class="fim"><button class="btn" data-perigo="exportar">${svg('copy')}Copiar o caminho</button></div></div>
      </div>`; },
  };

  function desenhar() {
    if (!vivo || !D) return;
    corpo.innerHTML = S[sec]();
    if (sec === 'servidor') aoVivo();
  }
  function aoVivo() {
    const fila = el.querySelector('#cfg-fila'), log = el.querySelector('#cfg-log');
    if (!fila) return;
    const rod = loja.execucoes.filter((r) => r.estado === 'rodando').length, fl = loja.execucoes.filter((r) => r.estado === 'fila').length, ag = loja.aguardando().length;
    fila.textContent = `${rod} rodando · ${fl} na fila · ${ag} esperando você`;
    const hora = (t) => new Date(t).toLocaleTimeString('pt-BR');
    const linhas = (D.registros || []).slice(-24);
    log.innerHTML = linhas.map((r) => `<span class="${r.nivel === 'ok' ? 'ok' : 'av'}"><b class="fraco">${hora(r.quando)}</b> ${esc(r.linha)}</span>`).join('') + `<span><b class="fraco">${hora(Date.now())}</b> batimento ok</span>`;
  }

  async function carregar() {
    try {
      if (sec === 'conectores') D = await cfg.conectores();
      else if (sec === 'servidor') { D = await cfg.servidor(); cfg.motor().then((m) => { if (!vivo || !D) return; D.claude = m?.claude || null; const x = el.querySelector('#cfg-claude'); if (x) desenhar(); }).catch(() => { if (D) { D.claude = null; desenhar(); } }); }
      else if (sec === 'perigo') D = {};
      else D = await cfg.ler(sec, { fresco: true });
      desenhar();
    } catch (err) { if (vivo) corpo.innerHTML = `<div class="aviso atencao">${svg('info', 'st atencao')}<div>Não deu para ler esta seção: ${esc(err.message)}</div></div>`; }
  }
  carregar();
  if (sec === 'servidor') relogio = setInterval(async () => { try { const s = await cfg.servidor(); if (vivo && D) { D = { ...s, claude: D.claude }; aoVivo(); } } catch { /* fica o de antes */ } }, 5000);
  if (sec === 'aparencia') { obs = new MutationObserver(() => desenhar()); obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] }); }

  /** A janela da Zona de perigo: o botão só acende com a palavra digitada. */
  function confirmarDigitando(tit, txt, botao, palavra, extra, feito) {
    const j = app.janela(`<div class="janela-cab">${svg('flag', 'st perigo')}${tit}</div><div class="janela-corpo"><p>${txt}</p>${extra || ''}
      <label class="p suave" for="cfg-palavra" style="display:block;margin-top:12px">Para confirmar, digite <b>${esc(palavra)}</b>:</label><input class="entrada" id="cfg-palavra" autocomplete="off" spellcheck="false"></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" id="cfg-conf" disabled>${botao}</button></div>`);
    const inp = j.el.querySelector('#cfg-palavra'), ok = j.el.querySelector('#cfg-conf');
    const confere = () => { ok.disabled = inp.value.trim().toLocaleLowerCase('pt-BR') !== palavra; };
    inp.addEventListener('input', confere); inp.focus();
    ok.addEventListener('click', async () => { if (ok.disabled) return; ok.disabled = true; ok.innerHTML = svg('giro', 'st gira') + 'Fazendo…';
      try { await feito(inp.value, j); j.fechar(); } catch (err) { ok.disabled = false; ok.textContent = botao; erro(err); } });
  }
  const confirmar = (tit, txt, botao, feito) => {
    const j = app.janela(`<div class="janela-cab">${svg('flag', 'st perigo')}${tit}</div><div class="janela-corpo"><p>${txt}</p></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" id="cfg-conf">${botao}</button></div>`);
    j.el.querySelector('#cfg-conf').addEventListener('click', () => { j.fechar(); feito(); });
  };

  // ---------------------------------------------------------------- eventos
  const permissoesCom = (mudar) => { const l = { allow: [...D.allow], ask: [...D.ask], deny: [...D.deny] }; mudar(l); return l; };
  el.addEventListener('click', async (e) => {
    const alvo = (s) => e.target.closest(s);
    let b;
    if (!D) return;
    if (alvo('#cfg-salvar')) {
      const campos = Object.fromEntries([...el.querySelectorAll('input[data-g]')].map((i) => [i.dataset.g, i.value.trim()]));
      const v = await gravar('geral', campos); if (v) app.toast('Configurações gerais salvas');
    }
    else if ((b = alvo('[data-seg-g] button'))) { const antes = D.semana, v = b.dataset.v; if (antes !== v) gravar('geral', { semana: v }, () => { D.semana = v; }, () => { D.semana = antes; }, `A semana começa na <b>${v}</b>`); }
    else if ((b = alvo('[data-seg-t] button'))) { const antes = D.aoBater, v = b.dataset.v; if (antes !== v) gravar('tetos', { aoBater: v }, () => { D.aoBater = v; }, () => { D.aoBater = antes; }, v === 'pausar' ? 'Ao chegar no teto: pausar e avisar' : 'Ao chegar no teto: só avisar'); }
    else if ((b = alvo('[data-tema-k]'))) { if (app.temaAtual() !== b.dataset.temaK) document.getElementById('btn-tema').click(); }
    else if ((b = alvo('[data-chave]'))) {
      const [k, a, c] = b.dataset.chave.split(':');
      if (k === 'mov') { const antes = D.movimento !== false; gravar('aparencia', { movimento: !antes }, () => { D.movimento = !antes; cfg.aplicarMovimento(D); }, () => { D.movimento = antes; cfg.aplicarMovimento(D); }, !antes ? 'Cenas 3D em movimento' : 'Cenas 3D paradas'); }
      else if (k === 'roteador') { const antes = D.roteador; gravar('modelos', { roteador: !antes }, () => { D.roteador = !antes; }, () => { D.roteador = antes; }, `Roteador ${!antes ? 'ligado' : 'desligado'}`); }
      else if (k === 'not') { const antes = !!D.tipos[a]?.[c], nome = AVISOS.find((x) => x[0] === a)?.[1] || a;
        gravar('notificacoes', { tipos: { [a]: { [c]: !antes } } }, () => { D.tipos[a] = { ...D.tipos[a], [c]: !antes }; }, () => { D.tipos[a] = { ...D.tipos[a], [c]: antes }; }, `${nome}: ${c === 'lifeos' ? 'no LifeOS' : 'espelho no celular'} ${!antes ? 'ligado' : 'desligado'}`); }
      else if (k === 'con') { const x = D.conectores.find((y) => y.id === a); if (!x) return; const antes = x.ligado; x.ligado = !antes; desenhar();
        try { const novo = await cfg.ligarConector(a, !antes); Object.assign(x, novo); desenhar(); app.toast(`${esc(x.nome)} ${x.ligado ? 'ligado' : 'desligado'}`); }
        catch (err) { x.ligado = antes; desenhar(); erro(err); } }
    }
    else if (alvo('#cfg-reler')) { const bt = alvo('#cfg-reler'); bt.disabled = true; try { await cfg.relerConectores(); D = await cfg.conectores(); desenhar(); app.toast('Conectores relidos'); } catch (err) { bt.disabled = false; erro(err); } }
    else if ((b = alvo('[data-perm-x]'))) { const r = b.dataset.permX, antes = D; const l = permissoesCom((x) => { for (const k of ['allow', 'ask', 'deny']) x[k] = x[k].filter((y) => y !== r); });
      D = { ...D, ...l }; desenhar(); try { D = await cfg.gravar('permissoes', l); desenhar(); app.toast(`Regra tirada: <code>${esc(r)}</code>`); } catch (err) { D = antes; desenhar(); erro(err); } }
    else if (alvo('#cfg-perm-add')) { const r = el.querySelector('#cfg-perm-r').value.trim(), v = el.querySelector('#cfg-perm-v').value; if (!r) return;
      const antes = D, l = permissoesCom((x) => { for (const k of ['allow', 'ask', 'deny']) x[k] = x[k].filter((y) => y !== r); x[LISTA_DA[v]].push(r); });
      D = { ...D, ...l }; desenhar(); try { D = await cfg.gravar('permissoes', l); desenhar(); app.toast(`Regra nova: <code>${esc(r)}</code>`); } catch (err) { D = antes; desenhar(); erro(err); const i = el.querySelector('#cfg-perm-r'); if (i) i.value = r; } }
    else if ((b = alvo('[data-regra-x]'))) { const k = +b.dataset.regraX, antes = D.regras, r = antes[k]; const regras = antes.filter((_, i) => i !== k);
      gravar('modelos', { regras }, () => { D.regras = regras; }, () => { D.regras = antes; }, `Regra removida: ${esc(r.alvo)} volta para o modelo de quem disparou`); }
    else if (alvo('#cfg-regra-nova')) {
      const alvos = [...loja.skills.map((s) => '/' + String(s.nome).replace(/^\//, '')), ...loja.rotinas.map((r) => r.id)];
      const j = app.janela(`<div class="janela-cab">${svg('shuffle')}Nova regra de roteamento<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div><div class="janela-corpo">
        <label class="p suave" for="cfg-rn-t">Skill (/nome) ou id da rotina</label><input class="entrada" id="cfg-rn-t" list="cfg-rn-lista" placeholder="Ex.: /diario ou resumo-do-dia"><datalist id="cfg-rn-lista">${alvos.map((a) => `<option value="${escA(a)}">`).join('')}</datalist>
        <div class="cfg-duas"><div><label class="p suave">Modelo</label><select class="entrada" id="cfg-rn-m">${opt(MODELOS, 'sonnet')}</select></div><div><label class="p suave">Esforço</label><select class="entrada" id="cfg-rn-e">${opt(ESFORCOS, '')}</select></div></div></div>
        <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="cfg-rn-ok">Criar regra</button></div>`);
      j.el.querySelector('#cfg-rn-t').focus();
      j.el.querySelector('#cfg-rn-ok').addEventListener('click', () => { const t = j.el.querySelector('#cfg-rn-t').value.trim(); if (!t) return;
        const e2 = j.el.querySelector('#cfg-rn-e').value, regra = { alvo: t, modelo: j.el.querySelector('#cfg-rn-m').value, ...(e2 ? { esforco: e2 } : {}) }, antes = D.regras, regras = [...antes.filter((r) => r.alvo !== t), regra];
        j.fechar(); gravar('modelos', { regras }, () => { D.regras = regras; }, () => { D.regras = antes; }, 'Regra criada'); });
    }
    else if (alvo('#cfg-teste')) { try { await cfg.notificacaoDeTeste(); app.toast('Notificação de teste enviada: olhe o sino'); } catch (err) { erro(err); } }
    else if (alvo('#cfg-copiar')) { navigator.clipboard?.writeText(D.comando).catch(() => {}); app.toast('Comando copiado'); }
    else if (alvo('#cfg-reindexar')) { const bt = alvo('#cfg-reindexar'); bt.disabled = true; try { const r = await cfg.reindexar(); app.toast(`Índice refeito: ${r.notas} notas em ${r.ms} ms`); D = { ...(await cfg.servidor()), claude: D.claude }; desenhar(); } catch (err) { erro(err); } finally { bt.disabled = false; } }
    else if ((b = alvo('[data-motor]'))) { const m = b.dataset.motor; if (m === D.motor) return;
      confirmar(`Trocar o motor para ${m === 'claude' ? 'o Claude Code' : 'o simulado'}?`, m === 'claude' ? 'As próximas execuções vão para o Claude Code de verdade, com o seu login (e contam no seu plano). As que já estão rodando terminam no motor em que começaram.' : 'As próximas execuções passam a ser simuladas pela própria ponte: nada vai para o Claude. As que já estão rodando terminam no motor em que começaram.', 'Trocar', async () => {
        try { const r = await cfg.trocarMotor(m); app.toast(`Motor: <b>${esc(m)}</b>. ${esc(r.aoReiniciar)} Recarregando…`, 4000); setTimeout(() => location.reload(), 1200); } catch (err) { erro(err); } }); }
    else if ((b = alvo('[data-perigo]'))) {
      const a = b.dataset.perigo;
      if (a === 'exportar') { try { const g = await cfg.ler('geral'); navigator.clipboard?.writeText(g.pasta).catch(() => {}); app.toast(`Caminho copiado: <code>${esc(g.pasta)}</code>`); } catch (err) { erro(err); } }
      else if (a === 'pausar') { const ligadas = loja.rotinas.filter((r) => r.ligada);
        confirmar('Pausar todas as rotinas?', `As <b>${ligadas.length} rotinas ligadas</b> param de rodar sozinhas. As execuções em andamento terminam.`, 'Pausar tudo', async () => {
          let falhas = 0; for (const r of ligadas) { try { await app.ponte.post(`/api/rotinas/${encodeURIComponent(r.id)}/pausar`, {}); } catch { falhas++; } }
          app.toast(falhas ? `${ligadas.length - falhas} rotinas pausadas; ${falhas} não deram` : 'Rotinas pausadas. Para religar, use Rotinas.', 5000, falhas ? { erro: true } : undefined); desenhar(); }); }
      else if (a === 'desligar') confirmar('Desligar todos os conectores?', 'O Claude deixa de ler e agir por eles. Você religa um a um em Conectores.', 'Desligar todos', async () => {
        let falhas = 0; try { const { conectores } = await cfg.conectores(); for (const c of conectores.filter((x) => x.ligado)) { try { await cfg.ligarConector(c.id, false); } catch { falhas++; } } } catch (err) { erro(err); return; }
        app.toast(falhas ? `Alguns conectores não desligaram (${falhas})` : 'Conectores desligados', 5000, falhas ? { erro: true } : undefined); app.ir('config/conectores'); });
      else if (a === 'apagar-dados') confirmarDigitando('Apagar os dados operacionais?', 'A Atividade, as aprovações, o sino, os números dos Insights e o índice das entregas saem do banco da ponte. <b>Isto não pode ser desfeito.</b> As notas do cofre não são tocadas.', 'Apagar dados', PALAVRA[a], '',
        async (v) => { const r = await cfg.perigo({ acao: a, confirmacao: v }); app.toast(`Dados apagados (${r.apagadas?.execucoes ?? 0} execuções). Recarregando…`, 4000); setTimeout(() => location.reload(), 1200); });
      else if (a === 'demonstracao') confirmarDigitando('Voltar o cofre de demonstração ao início?', 'O cofre de demonstração volta ao começo, com os dados de exemplo do primeiro dia. Leva alguns segundos.', 'Recomeçar', PALAVRA[a], '',
        async (v) => { const r = await cfg.perigo({ acao: a, confirmacao: v }); app.toast('O cofre de demonstração voltou ao início. Recarregando…', 4000); setTimeout(() => location.reload(), 1800); });
      else if (a === 'trocar-cofre') confirmarDigitando('Trocar o cofre?', 'O LifeOS passa a usar outra pasta. O cofre de agora não é tocado: para voltar, troque de novo para ele.', 'Trocar', PALAVRA[a],
        `<label class="p suave" for="cfg-pasta-nova" style="display:block;margin-top:12px">A pasta do cofre novo</label><input class="entrada" id="cfg-pasta-nova" placeholder="~/lifeos-novo">
         <label class="p suave" for="cfg-comeco" style="display:block;margin-top:8px">Começar com</label><select class="entrada" id="cfg-comeco"><option value="vazio">a pasta como está (vazia, ou as suas notas)</option><option value="demonstracao">um cofre de demonstração (pasta vazia)</option></select>`,
        async (v, j) => { const pasta = j.el.querySelector('#cfg-pasta-nova').value.trim(); if (!pasta) throw new Error('Escolha a pasta do cofre novo.');
          const r = await cfg.perigo({ acao: a, confirmacao: v, pasta, comeco: j.el.querySelector('#cfg-comeco').value }); app.toast(`Agora o cofre é <code>${esc(r.pasta)}</code>. Recarregando…`, 4000); setTimeout(() => location.reload(), 1200); });
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (!D) return;
    if (t.dataset.g) {
      const k = t.dataset.g, antes = D[k], v = t.value.trim();
      if (v === antes || (!v && k !== 'fuso')) { if (!v) t.value = antes; return; }
      gravar('geral', { [k]: v }, () => { D[k] = v; }, () => { D[k] = antes; }, k === 'fuso' ? `Fuso: <b>${esc(t.selectedOptions?.[0]?.textContent || v)}</b>. As rotinas passam a rodar neste horário.` : null)
        .then((r) => { if (r && k === 'fuso' && loja.estadoDaPonte) loja.estadoDaPonte.fuso = r.fuso; });
    }
    else if (t.dataset.sil) {
      const ini = el.querySelector('[data-sil="inicio"]').value, fim = el.querySelector('[data-sil="fim"]').value, antes = D.silencio;
      if ((ini && !fim) || (!ini && fim)) return; // espera o outro campo
      const silencio = ini && fim ? { inicio: ini, fim } : null;
      gravar('notificacoes', { silencio }, () => { D.silencio = silencio; }, () => { D.silencio = antes; }, silencio ? `Silêncio das <b>${esc(ini)}</b> às <b>${esc(fim)}</b>` : 'Sem horário de silêncio');
    }
    else if (t.dataset.perm) {
      const r = t.dataset.perm, v = t.value, antes = D;
      const l = permissoesCom((x) => { for (const k of ['allow', 'ask', 'deny']) x[k] = x[k].filter((y) => y !== r); x[LISTA_DA[v]].push(r); });
      D = { ...D, ...l }; desenhar();
      cfg.gravar('permissoes', l).then((novo) => { D = novo; desenhar(); app.toast(`<code>${esc(r)}</code> → <b>${esc(PERM.find((p) => p[0] === v)[1].toLowerCase())}</b>`); }).catch((err) => { D = antes; desenhar(); erro(err); });
    }
    else if (t.dataset.regra) {
      const [k, c] = t.dataset.regra.split(':'), antes = D.regras, regras = antes.map((r, i) => (i === +k ? (c === 'esforco' && !t.value ? (({ esforco, ...x }) => x)(r) : { ...r, [c]: t.value }) : r));
      gravar('modelos', { regras }, () => { D.regras = regras; }, () => { D.regras = antes; }, `${esc(regras[+k].alvo)} agora usa <b>${esc(MODELOS.find((m) => m[0] === regras[+k].modelo)?.[1] || '')}${regras[+k].esforco ? ' · ' + esc(ESFORCOS.find((x) => x[0] === regras[+k].esforco)?.[1] || '') : ''}</b>`);
    }
    else if (t.id === 'cfg-padrao') { const antes = D.padrao, v = t.value; gravar('modelos', { padrao: v }, () => { D.padrao = v; }, () => { D.padrao = antes; }, `Modelo padrão do chat: <b>${esc(MODELOS.find((m) => m[0] === v)?.[1] || v)}</b>`); }
    else if (t.dataset.teto) {
      const k = t.dataset.teto;
      const pctTxt = (v) => String(v).replace('.', ',');
      if (k === 'porExecucaoUsdSemHistorico') { const v = Math.max(0.01, Math.min(50, Math.round((+t.value || 0) * 100) / 100)), antes = D[k]; gravar('tetos', { [k]: v }, () => { D[k] = v; }, () => { D[k] = antes; }, `Sem histórico, cada execução para em <b>${dinheiro(v)}</b> (estimativa)`); return; }
      const v = Math.max(0, Math.min(100, Math.round((+t.value || 0) * 10) / 10));
      if (k.startsWith('rot:')) { const id = k.slice(4), r = D.rotinasDoCofre.find((x) => x.id === id), antes = r.teto;
        gravar('tetos', { rotinasPct: { [id]: v } }, () => { r.teto = v; }, () => { r.teto = antes; }, `Teto de ${esc(r.nome)}: <b>${pctTxt(v)}% da semana</b>`).then((n) => { if (n) cfg.esquecer('tetos'); }); }
      else { const antes = D[k]; gravar('tetos', { [k]: v }, () => { D[k] = v; }, () => { D[k] = antes; }, `Teto atualizado para <b>${pctTxt(v)}% da semana</b>`); }
    }
  });
  const parar = loja.em('muda', (ev) => { if (sec === 'servidor' && D) aoVivo(); if (ev.detail?.recurso === 'uso' && sec === 'tetos') { clearTimeout(espera); espera = setTimeout(async () => { try { const v = await cfg.ler('tetos', { fresco: true }); if (vivo && sec === 'tetos' && !el.contains(document.activeElement)) { D = v; desenhar(); } } catch { /* fica */ } }, 800); } });
  return () => { vivo = false; clearInterval(relogio); clearTimeout(espera); obs?.disconnect(); parar(); };
}
