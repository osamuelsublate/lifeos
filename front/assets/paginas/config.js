// Configurações, no molde do Settings: menu lateral de seções e, à direita, formulários simples.
// Sem a ponte (o protótipo aberto por um servidor de arquivos), tudo fica em memória e vale até recarregar a página; com a
// ponte, as seções leem e gravam de verdade (config-real.js).
import { ponte } from '../ponte.js';
import { renderReal } from './config-real.js';
const SECOES = [
  ['geral', 'Geral', 'gear'], ['aparencia', 'Aparência', 'sol'], ['conectores', 'Conectores', 'link'], ['permissoes', 'Permissões', 'shield'],
  ['modelos', 'Modelos e roteamento', 'shuffle'], ['tetos', 'Tetos de uso', 'coins'], ['notificacoes', 'Notificações', 'bell'],
  ['servidor', 'Servidor local', 'terminal'], ['perigo', 'Zona de perigo', 'flag'],
];
const GRUPOS = [['Você', ['geral', 'aparencia', 'notificacoes']], ['O que o Claude pode', ['conectores', 'permissoes', 'modelos', 'tetos']], ['Sistema', ['servidor', 'perigo']]];
const MODELOS = ['Haiku 5.5', 'Sonnet 5.5', 'Opus 5.5', 'Fable 5.2'];
const ESFORCOS = ['baixo', 'médio', 'alto'];
const min = (m) => Date.now() - m * 60e3;

// ------------------------------------------------------------------ estado (em memória)
const E = {
  geral: { nome: 'LifeOS', chama: 'você', idioma: 'Português (Brasil)', fuso: 'São Paulo (UTC−3)', semana: 'segunda', pasta: '~/lifeos', de: '22:30', ate: '07:00' },
  conectores: [
    { id: 'gmail', nome: 'Gmail', ic: 'mail', tipo: 'oficial', estado: 'ok', sync: min(34), conta: 'voce@exemplo.com', escopos: ['ler e-mails', 'criar rascunhos', 'enviar (com aprovação)'], usa: ['/triagem-email', '/pagar-contas'] },
    { id: 'gcal', nome: 'Google Agenda', ic: 'calendar', tipo: 'oficial', estado: 'ok', sync: min(1), conta: 'voce@exemplo.com', escopos: ['ler eventos', 'criar e mover eventos (com aprovação)'], usa: ['/planejar-semana', '/agendar', 'Resumo do dia'] },
    { id: 'telegram', nome: 'Telegram', ic: 'send', tipo: 'API', estado: 'ok', sync: min(94), conta: 'bot @meu_lifeos_bot', escopos: ['espelhar o título dos avisos, com o link para abrir no LifeOS'], usa: ['espelho dos avisos (opcional)'], nota: 'Opcional. O resultado nunca vai para cá: o Telegram só repete o título do aviso e o link. O conteúdo mora no LifeOS.' },
    { id: 'banco', nome: 'Banco', ic: 'card', tipo: 'API', estado: 'erro', erro: 'token expirado há 4 h', sync: min(260), conta: 'conta corrente ····4821', escopos: ['ler o extrato', 'agendar pagamento (sempre com aprovação)'], usa: ['/check-financas', '/pagar-contas'] },
    { id: 'navegador', nome: 'Navegador', ic: 'globe', tipo: 'local', estado: 'ok', sync: min(213), conta: 'sessão isolada, sem as suas senhas', escopos: ['abrir páginas públicas', 'ler preços'], usa: ['Vigia de passagens', 'Vigia de preços', '/compras'] },
    { id: 'whatsapp', nome: 'WhatsApp', ic: 'at', tipo: 'não oficial', estado: 'ok', sync: min(12), conta: 'ponte pelo WhatsApp Web', escopos: ['ler mensagens (só leitura)'], usa: ['Resumo do dia'], nota: 'Ponte não oficial: pode parar de funcionar sem aviso. Enviar está bloqueado.' },
    { id: 'notion', nome: 'Notion', ic: 'notebook', tipo: 'oficial', estado: 'desligado', sync: min(60 * 24 * 12), conta: 'workspace Pessoal', escopos: ['ler páginas'], usa: [] },
  ],
  // conector → [ler, escrever/criar, enviar, pagar]: 'livre' | 'aprova' | 'bloq' | null (não se aplica) | 'sempre' (travado)
  perms: {
    arquivos: ['livre', 'livre', null, null], gmail: ['livre', 'livre', 'aprova', null], gcal: ['livre', 'aprova', 'aprova', null],
    telegram: [null, null, 'livre', null], banco: ['livre', null, null, 'sempre'], navegador: ['livre', 'aprova', null, 'sempre'], whatsapp: ['livre', null, 'bloq', null],
  },
  excecoes: ['Espelhar o título de um aviso no seu celular: livre', 'Criar evento "Bloco de foco" de até 90 min: livre a partir da 3ª aprovação seguida'],
  padrao: 'Sonnet 5.5', roteador: true,
  regras: [
    ['Triagem, listas e classificação', 'Haiku 5.5', 'baixo', '/triagem-email, /compras, /agendar'], ['Resumos e mensagens curtas', 'Sonnet 5.5', 'médio', 'Resumo do dia, vigias'],
    ['Planejamento e análise', 'Opus 5.5', 'alto', '/planejar-semana, /check-financas'], ['Diário e reflexão', 'Opus 5.5', 'alto', '/diario'],
    ['Criar apps e skills', 'Fable 5.2', 'alto', 'pedidos de "novo app", "nova skill"'],
  ],
  tetos: { exec: 0.5, dia: 3, rotinas: [['Vigia de preços', 5, 4.0], ['Vigia de passagens', 10, 6.2], ['/diario', 4, 2.52]], aviso: 80, aoBater: 'pausar' },
  notifs: [
    ['Aprovação esperando você', 'O Claude parou e precisa do seu ok', true, true], ['Execução falhou', 'Inclui o motivo e o link dos registros', true, true],
    ['Teto de uso a 80%', 'Antes de pausar a rotina', true, false], ['Rotina terminou', 'Uma linha por rotina', false, false],
    ['Recomendação nova', 'Quando o Claude achar onde economizar', true, false], ['Resumo do dia', 'Às 07:00, pela rotina', false, true],
  ],
  pausadas: false, reconectado: false,
};

function renderPrototipo(el, app) {
  const { loja, svg, esc, usd, ha, params } = app;
  const sec = SECOES.some((s) => s[0] === params.sec) ? params.sec : 'geral';
  const [, titulo] = SECOES.find((s) => s[0] === sec);
  const opt = (lista, v) => lista.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('');
  const chave = (on, k, rot, t) => `<button class="cfg-chave ${on ? 'on' : ''}"${t ? ` data-tour="cfg.${t}"` : ''} role="switch" aria-checked="${!!on}" data-chave="${k}" title="${rot}"><i></i></button>`;
  const campo = (rot, dica, ctrl, t) => `<div class="cfg-campo"${t ? ` data-tour="cfg.${t}"` : ''}><div><label>${rot}</label>${dica ? `<p class="p suave">${dica}</p>` : ''}</div><div class="cfg-ctrl">${ctrl}</div></div>`;
  let relogio = 0, obs = null;

  el.innerHTML = `<div class="colunas esq cfg">
    <aside data-tour="cfg.menu"><nav class="menu-lat cfg-menu">${GRUPOS.map(([g, ids]) => `<h4>${g}</h4>${ids.map((id) => { const s = SECOES.find((x) => x[0] === id);
      return `<a href="#/config/${id}" class="${id === sec ? 'on' : ''} ${id === 'perigo' ? 'cfg-m-perigo' : ''}">${svg(s[2])}<span class="t">${s[1]}</span>${id === 'conectores' && E.conectores.some((c) => c.estado === 'erro') ? '<span class="contador cfg-alerta">1</span>' : ''}</a>`; }).join('')}`).join('')}</nav></aside>
    <div><div class="cfg-tit"><h1>${titulo}</h1><span id="cfg-tit-acoes"></span></div><div id="cfg-corpo" data-tour="cfg.${sec}"></div></div></div>`;
  const corpo = el.querySelector('#cfg-corpo');
  { const m = el.querySelector('.cfg-menu'), on = m.querySelector('.on'); if (on && m.scrollWidth > m.clientWidth) m.scrollLeft = on.offsetLeft - m.offsetLeft - 16; } // celular: o menu vira uma faixa que rola

  // ---------------------------------------------------------------- as seções
  const S = {
    geral: () => `<p class="suave cfg-intro">Como o LifeOS se apresenta e em que ritmo ele trabalha.</p>
      ${campo('Nome do sistema', 'Aparece no cabeçalho e nas mensagens.', `<input class="entrada" data-g="nome" value="${esc(E.geral.nome)}">`, 'geral.nome')}
      ${campo('Como o Claude te chama', 'Usado nos resumos e nas entregas.', `<input class="entrada" data-g="chama" value="${esc(E.geral.chama)}">`, 'geral.chama')}
      ${campo('Idioma', 'O idioma em que o Claude escreve notas, rascunhos e avisos.', `<select class="entrada" data-g="idioma">${opt(['Português (Brasil)', 'Português (Portugal)', 'English', 'Español'], E.geral.idioma)}</select>`, 'geral.idioma')}
      ${campo('Fuso horário', 'As rotinas rodam neste horário.', `<select class="entrada" data-g="fuso">${opt(['São Paulo (UTC−3)', 'Manaus (UTC−4)', 'Lisboa (UTC+0)'], E.geral.fuso)}</select>`, 'geral.fuso')}
      ${campo('A semana começa na', 'Vale para a Agenda, o /planejar-semana e os gráficos.', `<div class="seg" data-seg-g="semana">${['domingo', 'segunda'].map((d) => `<button class="${E.geral.semana === d ? 'on' : ''}" data-v="${d}">${d}</button>`).join('')}</div>`, 'geral.semana')}
      ${campo('Horário de silêncio', 'Nesse intervalo o Claude trabalha, mas não manda notificação. Aprovações esperam até de manhã.', `<div class="linha-flex"><input class="entrada cfg-hora" type="time" data-g="de" value="${E.geral.de}"><span class="suave">até</span><input class="entrada cfg-hora" type="time" data-g="ate" value="${E.geral.ate}"></div>`, 'geral.silencio')}
      ${campo('Pasta do LifeOS', 'Onde ficam a memória, as skills e as rotinas. Para mudar, mova a pasta e reinicie o servidor local.', `<div class="cmd-box"><code>${esc(E.geral.pasta)}</code><a class="btn-ic nu" href="#/memoria" title="Abrir a Memória">${svg('external')}</a></div>`, 'geral.pasta')}
      <div class="cfg-pe"><button class="btn pri" id="cfg-salvar" data-tour="cfg.geral.salvar">Salvar</button></div>`,

    aparencia: () => { const t = app.temaAtual(); return `<p class="suave cfg-intro">Escolha o tema do painel. Ele também troca pelo botão de sol e lua no cabeçalho, ou pelo menu do perfil.</p>
      <div class="cfg-temas" data-tour="cfg.aparencia.temas">${[['claro', 'Claro'], ['escuro', 'Escuro']].map(([k, n]) => `<button class="cfg-tema ${t === k ? 'on' : ''}" data-tema-k="${k}" aria-pressed="${t === k}">
        <span class="cfg-previa ${k}" aria-hidden="true"><span class="b"><i class="l"></i><i class="c"></i><i class="a"></i></span><span class="t"><i></i><i></i><i class="on"></i><i></i></span>
          <span class="k"><span class="x"><i></i><i></i><i></i></span><span class="x l"><i class="m"></i><i></i></span></span></span>
        <span class="cfg-tema-pe"><span class="cfg-radio"></span><b>${n}</b>${t === k ? '<span class="rotulo marca direita">em uso</span>' : ''}</span></button>`).join('')}</div>
      <p class="p suave" style="margin-top:12px">Na primeira visita o painel segue o tema do seu sistema. Depois que você escolhe, a escolha fica guardada neste navegador.</p>
      <h2 class="cfg-h">Cenas 3D</h2>
      ${campo('Movimento', 'A esfera, o skyline dos hábitos, o pipeline e o grafo da memória giram sozinhos. Desligue para deixá-los parados (ainda dá para girar arrastando).', chave(!E.semMov, 'mov', 'Movimento das cenas 3D'), 'aparencia.movimento')}
      <p class="p suave">Se o seu sistema pede menos movimento, as cenas já ficam paradas.</p>`; },

    conectores: () => `<p class="suave cfg-intro">As portas do LifeOS para fora: de onde o Claude lê e por onde ele age. O que cada um pode fazer está em <a href="#/config/permissoes">Permissões</a>.</p>
      ${E.reconectado ? `<div class="aviso cfg-ok" data-tour="cfg.conectores.reexec" style="margin-bottom:16px">${svg('okc', 'st sucesso')}<div><b>Banco reconectado.</b> A execução #1037 (/check-financas) tinha falhado por causa do token.</div><div class="acoes"><button class="btn p" id="cfg-reexec">${svg('repetir')}Reexecutar</button></div></div>` : ''}
      <div class="caixa"><div class="caixa-cab" data-tour="cfg.conectores.cab">${E.conectores.filter((c) => c.estado !== 'desligado').length} ligados <span class="suave p" style="font-weight:400">de ${E.conectores.length}</span>
        <button class="btn p direita" id="cfg-add-con">${svg('plus')}Adicionar</button></div>
      ${E.conectores.map((c, k) => { const [cls, txt] = c.estado === 'ok' ? ['sucesso', 'conectado'] : c.estado === 'erro' ? ['perigo', c.erro] : ['', 'desligado'];
        return `<div class="item cfg-con" data-con="${c.id}"${k === 0 ? ' data-tour="cfg.conectores.item"' : ''}><span class="cfg-con-ic">${svg(c.ic)}</span>
          <div class="corpo"><span class="tit">${c.nome}</span> <span class="rotulo ${c.tipo === 'não oficial' ? 'atencao' : ''}">${c.tipo}</span> <span class="rotulo ${cls}">${txt}</span>
            <div class="meta"><span>${esc(c.conta)}</span><span>última sincronização ${ha(c.sync)}</span></div>
            <div class="meta">${c.escopos.map((s) => `<span class="cfg-escopo">${svg('check')}${s}</span>`).join('')}</div>
            ${c.usa.length ? `<div class="meta"><span>usado por ${c.usa.map((u) => `<code>${esc(u)}</code>`).join(' ')}</span></div>` : ''}
            ${c.nota ? `<div class="p cfg-nota">${svg('info')}${c.nota}</div>` : ''}</div>
          <div class="fim">${c.estado === 'erro' ? `<button class="btn p pri" data-con-a="reconectar" data-tour="cfg.conectores.reconectar">${svg('refresh')}Reconectar</button>` : ''}${chave(c.estado !== 'desligado', 'con:' + c.id, (c.estado === 'desligado' ? 'Ligar ' : 'Desligar ') + c.nome, k === 0 ? 'conectores.chave' : '')}</div></div>`; }).join('')}</div>
      <p class="p suave" data-tour="cfg.conectores.tipos" style="margin-top:12px"><b>oficial</b>: conector mantido pelo próprio serviço · <b>API</b>: usa a API pública com uma chave sua · <b>local</b>: roda no seu computador · <b>não oficial</b>: funciona, mas sem garantia.</p>`,

    permissoes: () => { const linhas = [['arquivos', 'Arquivos do LifeOS', 'pasta'], ...E.conectores.filter((c) => E.perms[c.id]).map((c) => [c.id, c.nome, c.ic])];
      const ROT = { livre: 'Livre', aprova: 'Pede aprovação', bloq: 'Bloqueado' };
      return `<div class="aviso marca" data-tour="cfg.permissoes.regra" style="margin-bottom:16px">${svg('shield', 'ins-ic-marca')}<div><b>Regra de ouro: agir fora do LifeOS sempre passa por você.</b><div class="p suave">Ler é livre. Enviar e criar pedem aprovação, a menos que você libere. Pagar pede aprovação sempre e não pode ser liberado.</div></div></div>
      <div class="caixa cfg-rolagem" data-tour="cfg.permissoes.tabela"><table class="cfg-tabela cfg-perms"><thead><tr><th>Conector</th><th>Ler</th><th>Escrever e criar</th><th>Enviar</th><th>Pagar</th></tr></thead><tbody>
        ${linhas.map(([id, nome, ic]) => `<tr><th>${svg(ic)}${nome}</th>${E.perms[id].map((v, k) => `<td>${v === null ? '<span class="fraco">—</span>' : v === 'sempre' ? `<span class="rotulo feito" title="Não pode ser liberado">${svg('shield')}sempre aprovação</span>`
          : `<select class="entrada cfg-sel ${v}" data-perm="${id}:${k}" aria-label="${nome}: ${['ler', 'escrever e criar', 'enviar', 'pagar'][k]}">${Object.entries(ROT).map(([o, r]) => `<option value="${o}" ${o === v ? 'selected' : ''}>${r}</option>`).join('')}</select>`}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      <h2 class="cfg-h">Exceções</h2><p class="p suave" style="margin-bottom:8px">Casos em que você já disse "pode fazer sem perguntar". O Claude sugere uma exceção quando você aprova a mesma coisa várias vezes seguidas.</p>
      <div class="caixa" data-tour="cfg.permissoes.excecoes">${E.excecoes.map((x, k) => `<div class="item compacto">${svg('okc', 'st sucesso')}<div class="corpo">${esc(x)}</div><div class="fim"><button class="btn-ic nu" data-exc="${k}" title="Remover a exceção">${svg('trash')}</button></div></div>`).join('') || `<div class="item compacto suave">Nenhuma exceção: tudo que sai do LifeOS pede aprovação.</div>`}</div>`; },

    modelos: () => `<p class="suave cfg-intro">Qual modelo o Claude usa em cada tipo de tarefa. Tarefas simples em modelos baratos; planejamento e reflexão nos mais capazes.</p>
      ${campo('Modelo padrão', 'Usado quando nenhuma regra abaixo se aplica.', `<select class="entrada" id="cfg-padrao">${opt(MODELOS, E.padrao)}</select>`, 'modelos.padrao')}
      ${campo('Roteador automático', 'Nos pedidos avulsos, o Claude escolhe o modelo e o esforço pelo tamanho da tarefa. Desligado, tudo vai para o modelo padrão.', chave(E.roteador, 'roteador', 'Roteador automático'), 'modelos.roteador')}
      <h2 class="cfg-h">Regras de roteamento</h2>
      <div class="caixa cfg-rolagem" data-tour="cfg.modelos.regras"><table class="cfg-tabela"><thead><tr><th>Tipo de tarefa</th><th>Modelo</th><th>Esforço</th><th></th></tr></thead><tbody>
        ${E.regras.map(([t, m, e, ex], k) => `<tr><th><span>${esc(t)}</span><small class="suave">${esc(ex)}</small></th>
          <td><span class="linha-flex"><i class="bolinha ${m.split(' ')[0].toLowerCase()}"></i><select class="entrada cfg-sel" data-regra="${k}:1" aria-label="Modelo para ${esc(t)}">${opt(MODELOS, m)}</select></span></td>
          <td><select class="entrada cfg-sel" data-regra="${k}:2" aria-label="Esforço para ${esc(t)}">${opt(ESFORCOS, e)}</select></td>
          <td><button class="btn-ic nu" data-regra-x="${k}" title="Remover a regra">${svg('trash')}</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="cfg-pe"><button class="btn" id="cfg-regra-nova" data-tour="cfg.modelos.nova">${svg('plus')}Nova regra</button><a class="btn nu" data-tour="cfg.modelos.uso" href="#/insights">${svg('bars')}Ver o uso por modelo</a></div>`,

    tetos: () => { const u = loja.uso, linha = (rot, dica, k, v, usado) => { const p = Math.round((usado / v) * 100);
        return `<div class="cfg-campo" data-tour="cfg.tetos.${k.replace(':', '-')}"><div><label>${rot}</label><p class="p suave">${dica}</p>
          <div class="barra ${p >= E.tetos.aviso ? 'ins-alto' : ''}" style="margin-top:8px;max-width:360px"><i style="width:${Math.min(100, p)}%"></i></div><p class="p suave" style="margin-top:4px">${usd(usado)} usados (${p}%)</p></div>
          <div class="cfg-ctrl"><label class="cfg-dinheiro"><input class="entrada" type="number" min="0" step="0.5" data-teto="${k}" value="${+(v / app.LIMITE * 100).toFixed(1)}"><span>%</span></label></div></div>`; };
      return `<p class="suave cfg-intro">Limites de uso do plano, em % do limite da semana. Ao bater num teto, o Claude para e avisa, em vez de continuar consumindo.</p>
      ${linha('Por execução', 'A maior desta semana usou 2,1% (/planejar-semana).', 'exec', E.tetos.exec, 0.31)}
      ${linha('Por dia', 'Soma de tudo que roda hoje.', 'dia', E.tetos.dia, 1.12)}
      ${linha('Por semana', 'O teto que aparece no Início e nos Insights.', 'semana', u.teto, u.gastoSemana)}
      <h2 class="cfg-h">Por rotina (no mês)</h2>
      ${E.tetos.rotinas.map(([n, v, usado], k) => linha(n, 'Rotinas passivas rodam muitas vezes: o teto evita surpresa.', 'rot:' + k, v, usado)).join('')}
      <h2 class="cfg-h">Ao chegar perto</h2>
      ${campo('Avisar em', 'Você recebe uma notificação quando um teto passar deste ponto.', `<label class="cfg-dinheiro"><input class="entrada" type="number" min="50" max="100" step="5" data-teto="aviso" value="${E.tetos.aviso}"><span>%</span></label>`, 'tetos.aviso')}
      ${campo('Ao bater no teto', 'Pausar é o padrão: a rotina fica esperando você aumentar o teto ou o período virar.', `<div class="seg" data-seg-t="aoBater">${[['pausar', 'Pausar e avisar'], ['avisar', 'Só avisar']].map(([k, n]) => `<button class="${E.tetos.aoBater === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join('')}</div>`, 'tetos.aobater')}`; },

    notificacoes: () => `<p class="suave cfg-intro">O que chega até você e por onde. O resultado sempre fica em Entregas e o sino do cabeçalho avisa. Aqui você escolhe quais avisos também são espelhados no celular (só o título e o link: o conteúdo continua no LifeOS).</p>
      <div class="caixa cfg-rolagem" data-tour="cfg.notificacoes.tabela"><table class="cfg-tabela cfg-notifs"><thead><tr><th>Quando</th><th>No LifeOS</th><th>Espelhar no celular</th></tr></thead><tbody>
        ${E.notifs.map(([n, d, a, t], k) => `<tr><th><span>${n}</span><small class="suave">${d}</small></th><td>${chave(a, `not:${k}:2`, `${n}: no LifeOS`)}</td><td>${chave(t, `not:${k}:3`, `${n}: Telegram`)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="p suave" data-tour="cfg.notificacoes.silencio" style="margin-top:12px">Horário de silêncio: das ${E.geral.de} às ${E.geral.ate} (<a href="#/config/geral">mudar em Geral</a>). O espelho no celular usa o conector do Telegram: <a href="#/config/conectores">Telegram</a>.</p>
      <div class="cfg-pe"><button class="btn" id="cfg-teste" data-tour="cfg.notificacoes.teste">${svg('bell')}Enviar uma notificação de teste</button></div>`,

    servidor: () => `<div class="aviso atencao" data-tour="cfg.servidor.aviso" style="margin-bottom:16px">${svg('info', 'st atencao')}<div><b>Neste protótipo a ponte é simulada.</b><div class="p suave">O painel roda com dados de exemplo e nada é executado no seu computador. No produto, é este servidor que lê os arquivos do LifeOS e chama o Claude Code.</div></div></div>
      <div class="caixa" data-tour="cfg.servidor.estado"><div class="caixa-cab"><span class="cfg-pulso"></span>Ponte ${E.pausadas ? 'no ar · rotinas pausadas' : 'no ar'} <span class="rotulo atencao">simulada</span>
        <button class="btn p direita" id="cfg-reiniciar" data-tour="cfg.servidor.reiniciar">${svg('refresh')}Reiniciar</button></div>
        <dl class="cfg-pares"><dt>Endereço</dt><dd class="mono">http://localhost:4747</dd><dt>Claude Code</dt><dd class="mono">2.1.326 <span class="rotulo sucesso">atualizado</span></dd>
          <dt>Pasta do LifeOS</dt><dd class="mono">${esc(E.geral.pasta)}</dd><dt>Último batimento</dt><dd id="cfg-bat">há 2 s</dd>
          <dt>Na fila agora</dt><dd id="cfg-fila"></dd><dt>Execuções ao mesmo tempo</dt><dd>até 2</dd><dt>No ar desde</dt><dd>segunda, 23 nov, 08:02 (3 d 6 h)</dd></dl></div>
      <h2 class="cfg-h">Como ligar</h2><p class="p suave" style="margin-bottom:8px">Roda no seu computador e só aceita conexões dele mesmo.</p>
      <div class="cmd-box" data-tour="cfg.servidor.comando"><code>lifeos servir --porta 4747 --pasta ${esc(E.geral.pasta)}</code><button class="btn-ic nu" id="cfg-copiar" title="Copiar">${svg('copy')}</button></div>
      <h2 class="cfg-h">Últimas linhas</h2><div class="log" data-tour="cfg.servidor.log"><pre class="cfg-log" id="cfg-log"></pre></div>`,

    perigo: () => `<p class="suave cfg-intro">Ações que mudam muita coisa de uma vez. As que param ou desligam algo pedem confirmação.</p>
      <div class="caixa cfg-perigo">
        <div class="item" data-tour="cfg.perigo.pausar"><div class="corpo"><b>${E.pausadas ? 'Retomar todas as rotinas' : 'Pausar todas as rotinas'}</b><p class="p suave">${E.pausadas ? 'As rotinas estão pausadas. Nada roda sozinho até você retomar.' : 'O Claude para de rodar sozinho. Você ainda pode pedir coisas e rodar skills à mão.'}</p></div><div class="fim"><button class="btn ${E.pausadas ? '' : 'perigo'}" data-perigo="pausar">${E.pausadas ? 'Retomar' : 'Pausar tudo'}</button></div></div>
        <div class="item" data-tour="cfg.perigo.desligar"><div class="corpo"><b>Desligar todos os conectores</b><p class="p suave">O LifeOS fica só com os arquivos locais. As rotinas que dependem de um conector vão falhar até você religar.</p></div><div class="fim"><button class="btn perigo" data-perigo="desligar">Desligar todos</button></div></div>
        <div class="item" data-tour="cfg.perigo.apagar"><div class="corpo"><b>Apagar o histórico de execuções</b><p class="p suave">Remove os registros da Atividade e os números dos Insights. A memória (suas notas) não é tocada.</p></div><div class="fim"><button class="btn perigo" data-perigo="apagar">Apagar histórico</button></div></div>
        <div class="item" data-tour="cfg.perigo.exportar"><div class="corpo"><b>Exportar tudo</b><p class="p suave">Um .zip com a memória, as skills, as rotinas e estas configurações.</p></div><div class="fim"><button class="btn" data-perigo="exportar">${svg('fileup')}Exportar</button></div></div>
      </div>`,
  };

  function desenhar() {
    corpo.innerHTML = S[sec]();
    if (sec === 'servidor') vivo();
  }
  function vivo() {
    const fila = el.querySelector('#cfg-fila'), log = el.querySelector('#cfg-log');
    if (!fila) return;
    const rod = loja.execucoes.filter((r) => r.estado === 'rodando').length, fl = loja.execucoes.filter((r) => r.estado === 'fila').length, ag = loja.aguardando().length;
    fila.textContent = `${rod} rodando · ${fl} na fila · ${ag} esperando você`;
    const hora = (t) => new Date(t).toLocaleTimeString('pt-BR');
    log.innerHTML = [...loja.execucoes].sort((x, y) => (y.fim || y.inicio) - (x.fim || x.inicio)).slice(0, 7).reverse().map((r) => {
      const t = r.estado === 'feito' ? ['ok', `execução #${r.id} concluída`] : r.estado === 'erro' ? ['av', `execução #${r.id} falhou`] : r.estado === 'aguardando' ? ['av', `execução #${r.id} parada: aguardando aprovação`] : r.estado === 'fila' ? ['', `execução #${r.id} na fila`] : r.estado === 'cancelado' ? ['', `execução #${r.id} cancelada`] : ['cmd', `claude -p "${r.titulo}" --model ${r.modelo.toLowerCase()}`];
      return `<span class="${t[0]}"><b class="fraco">${hora(r.fim || r.inicio)}</b> ${esc(t[1])}</span>`;
    }).join('') + `<span><b class="fraco">${hora(Date.now())}</b> batimento ok</span>`;
  }
  desenhar();
  if (sec === 'servidor') {
    const t0 = Date.now() - 2000;
    relogio = setInterval(() => { const b = el.querySelector('#cfg-bat'); if (b) b.textContent = `há ${Math.round((Date.now() - t0) / 1000) % 5} s`; }, 1000);
  }
  if (sec === 'aparencia') { obs = new MutationObserver(desenhar); obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] }); }

  const confirmar = (tit, txt, botao, feito) => {
    const j = app.janela(`<div class="janela-cab">${svg('flag', 'st perigo')}${tit}</div><div class="janela-corpo"><p>${txt}</p></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" id="cfg-conf">${botao}</button></div>`);
    j.el.querySelector('#cfg-conf').addEventListener('click', () => { j.fechar(); feito(); });
  };

  // ---------------------------------------------------------------- eventos
  el.addEventListener('click', (e) => {
    const alvo = (s) => e.target.closest(s);
    let b;
    if (alvo('#cfg-salvar')) app.toast('Configurações gerais salvas');
    else if ((b = alvo('[data-seg-g] button'))) { E.geral[b.parentElement.dataset.segG] = b.dataset.v; desenhar(); app.toast(`A semana começa na <b>${b.dataset.v}</b>`); }
    else if ((b = alvo('[data-seg-t] button'))) { E.tetos.aoBater = b.dataset.v; desenhar(); app.toast(b.dataset.v === 'pausar' ? 'Ao bater no teto: pausar e avisar' : 'Ao bater no teto: só avisar'); }
    else if ((b = alvo('[data-tema-k]'))) { if (app.temaAtual() !== b.dataset.temaK) document.getElementById('btn-tema').click(); }
    else if ((b = alvo('[data-chave]'))) {
      const [k, a, c] = b.dataset.chave.split(':');
      if (k === 'con') { const x = E.conectores.find((y) => y.id === a); x.estado = x.estado === 'desligado' ? (x.erro ? 'erro' : 'ok') : 'desligado'; if (x.estado === 'ok') x.sync = Date.now(); app.toast(`${x.nome} ${x.estado === 'ok' ? 'ligado' : x.estado === 'erro' ? 'ligado, mas ainda com erro: reconecte' : 'desligado'}`); }
      else if (k === 'not') { E.notifs[+a][+c] = !E.notifs[+a][+c]; app.toast(`${E.notifs[+a][0]}: ${c === '2' ? 'no LifeOS' : 'espelho no celular'} ${E.notifs[+a][+c] ? 'ligado' : 'desligado'}`); }
      else if (k === 'roteador') { E.roteador = !E.roteador; app.toast(`Roteador automático ${E.roteador ? 'ligado' : 'desligado'}`); }
      else if (k === 'mov') { E.semMov = !E.semMov; if (E.semMov) document.documentElement.dataset.movimento = 'parado'; else delete document.documentElement.dataset.movimento; app.toast(E.semMov ? 'Cenas 3D paradas' : 'Cenas 3D em movimento'); }
      desenhar();
    }
    else if ((b = alvo('[data-con-a="reconectar"]'))) {
      b.disabled = true; b.innerHTML = svg('giro', 'st gira') + 'Reconectando…';
      setTimeout(() => { const x = E.conectores.find((y) => y.id === 'banco'); x.estado = 'ok'; x.sync = Date.now(); delete x.erro; E.reconectado = true; loja.FLUXOS['/check-financas']?.etapas.forEach((e2) => delete e2.falha); if (el.isConnected) { app.toast('Banco reconectado: token novo guardado'); el.querySelector('.cfg-alerta')?.remove(); if (sec === 'conectores') desenhar(); } }, 1300);
    }
    else if (alvo('#cfg-reexec')) { const n = loja.reexecutar('1037'); E.reconectado = false; if (n) { app.toast(`Tentando de novo. Aviso quando o resultado estiver pronto.`); app.ir('entregas/' + n.id); } }
    else if (alvo('#cfg-add-con')) {
      const m = app.menu(alvo('#cfg-add-con'), `<h4>Conectores disponíveis</h4>${[['Google Drive', 'cloud'], ['Slack', 'calchat'], ['Strava', 'heartpulse'], ['Spotify', 'headphones']].map(([n, ic]) => `<button data-novo="${n}">${svg(ic)}${n}</button>`).join('')}<hr><button data-novo="">${svg('sparkle')}Outro: pedir ao Claude</button>`);
      m?.addEventListener('click', (ev) => { const x = ev.target.closest('[data-novo]'); if (!x) return; if (!x.dataset.novo) { app.abrirPaleta('conectar o LifeOS com '); return; }
        const r = loja.criar(`Instalar o conector ${x.dataset.novo}`, { modelo: 'Sonnet' }); app.toast(`O Claude está preparando o conector. Aviso quando estiver pronto.`); app.ir('entregas/' + r.id); });
    }
    else if ((b = alvo('[data-exc]'))) { E.excecoes.splice(+b.dataset.exc, 1); desenhar(); app.toast('Exceção removida: volta a pedir aprovação'); }
    else if ((b = alvo('[data-regra-x]'))) { const [r] = E.regras.splice(+b.dataset.regraX, 1); desenhar(); app.toast(`Regra removida: “${esc(r[0])}” volta para o modelo padrão`); }
    else if (alvo('#cfg-regra-nova')) {
      const j = app.janela(`<div class="janela-cab">${svg('shuffle')}Nova regra de roteamento<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div><div class="janela-corpo">
        <label class="p suave">Tipo de tarefa</label><input class="entrada" id="cfg-rn-t" placeholder="Ex.: traduções, revisão de texto">
        <div class="cfg-duas"><div><label class="p suave">Modelo</label><select class="entrada" id="cfg-rn-m">${opt(MODELOS, 'Sonnet 5.5')}</select></div><div><label class="p suave">Esforço</label><select class="entrada" id="cfg-rn-e">${opt(ESFORCOS, 'médio')}</select></div></div></div>
        <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="cfg-rn-ok">Criar regra</button></div>`);
      j.el.querySelector('#cfg-rn-t').focus();
      j.el.querySelector('#cfg-rn-ok').addEventListener('click', () => { const t = j.el.querySelector('#cfg-rn-t').value.trim(); if (!t) return;
        E.regras.push([t, j.el.querySelector('#cfg-rn-m').value, j.el.querySelector('#cfg-rn-e').value, 'regra sua']); j.fechar(); desenhar(); app.toast('Regra criada'); });
    }
    else if (alvo('#cfg-teste')) { loja.notificacoes.unshift({ txt: '<b>Teste</b>: é assim que uma notificação chega', quando: Date.now(), lida: false, rota: 'config/notificacoes' }); loja.avisar('notif'); app.toast('Notificação de teste enviada: olhe o sino'); }
    else if (alvo('#cfg-reiniciar')) app.toast('Ponte reiniciada (simulada): nenhuma execução foi interrompida');
    else if (alvo('#cfg-copiar')) { navigator.clipboard?.writeText(`lifeos servir --porta 4747 --pasta ${E.geral.pasta}`).catch(() => {}); app.toast('Comando copiado'); }
    else if ((b = alvo('[data-perigo]'))) {
      const a = b.dataset.perigo;
      if (a === 'exportar') app.toast('Exportação pedida (protótipo: nenhum arquivo foi gerado)');
      else if (a === 'pausar' && E.pausadas) { E.pausadas = false; desenhar(); app.toast('Rotinas retomadas'); }
      else if (a === 'pausar') confirmar('Pausar todas as rotinas?', `As <b>${loja.rotinas.filter((r) => r.ligada).length} rotinas ligadas</b> param de rodar sozinhas até você retomar. As execuções em andamento terminam.`, 'Pausar tudo', () => { E.pausadas = true; desenhar(); app.toast('Rotinas pausadas. Retome aqui quando quiser.'); });
      else if (a === 'desligar') confirmar('Desligar todos os conectores?', 'O Claude deixa de ler e-mail, agenda e banco. Você religa um a um em Conectores.', 'Desligar todos', () => { E.conectores.forEach((c) => { c.estado = 'desligado'; }); app.toast('Conectores desligados'); app.ir('config/conectores'); });
      else confirmar('Apagar o histórico de execuções?', 'Os registros da Atividade e os números dos Insights são apagados. <b>Isto não pode ser desfeito.</b>', 'Apagar histórico', () => app.toast('Protótipo: nada foi apagado'));
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.g) { E.geral[t.dataset.g] = t.value; }
    else if (t.dataset.perm) { const [id, k] = t.dataset.perm.split(':'); E.perms[id][+k] = t.value; t.className = 'entrada cfg-sel ' + t.value; app.toast(`${t.getAttribute('aria-label')} → <b>${t.selectedOptions[0].textContent.toLowerCase()}</b>`); }
    else if (t.dataset.regra) { const [k, c] = t.dataset.regra.split(':'); E.regras[+k][+c] = t.value; desenhar(); app.toast(`“${esc(E.regras[+k][0])}” agora usa <b>${E.regras[+k][1]} · ${E.regras[+k][2]}</b>`); }
    else if (t.id === 'cfg-padrao') { E.padrao = t.value; app.toast(`Modelo padrão: <b>${t.value}</b>`); }
    else if (t.dataset.teto) {
      const k = t.dataset.teto, v = k === 'aviso' ? Math.max(50, Math.min(100, +t.value || 0)) : (Math.max(0, +t.value || 0) * app.LIMITE) / 100;
      if (k === 'semana') { loja.uso.teto = v; loja.avisar(); } else if (k.startsWith('rot:')) E.tetos.rotinas[+k.slice(4)][1] = v; else E.tetos[k] = v;
      desenhar(); app.toast(k === 'aviso' ? `Aviso a partir de <b>${v}%</b>` : `Teto atualizado para <b>${usd(v)}</b> do limite semanal`);
    }
  });
  const parar = loja.em('muda', () => { if (sec === 'servidor') vivo(); });
  return () => { clearInterval(relogio); obs?.disconnect(); parar(); };
}

function render(el, app) {
  return app.ponte?.ligada ? renderReal(el, app, { SECOES, GRUPOS }) : renderPrototipo(el, app);
}

// Um tour só para /config e /config/:sec: o motor pula as regiões que não estão na tela, então cada seção mostra o menu,
// o resumo dela e as suas próprias regiões.
const SO_FRONT = 'Nada: é só o front.';
const TOUR_PROTOTIPO = {
  nome: 'Configurações',
  resumo: 'Onde você decide o que o Claude pode fazer, com quais modelos, até quanto do plano pode usar e como ele te avisa. São nove seções no menu da esquerda; cada mudança vale na hora e é confirmada num aviso. Neste protótipo quase tudo fica só em memória: volta ao padrão ao recarregar a página (o tema é a exceção).',
  regioes: [
    { sel: '[data-tour="cfg.menu"]', titulo: 'As seções', tipo: ['A'], voce: 'Clica numa seção para abri-la; cada uma tem o seu endereço (por exemplo `#/config/conectores`). Estão em três grupos: **Você** (Geral, Aparência, Notificações), **O que o Claude pode** (Conectores, Permissões, Modelos e roteamento, Tetos de uso) e **Sistema** (Servidor local, Zona de perigo). O número vermelho em Conectores avisa que um conector está com erro. Em telas estreitas o menu vira uma faixa que rola para os lados.', claude: 'Nada: é navegação.', como: 'Configurações não tem aba: abre pelo menu do perfil (o avatar do cabeçalho), em "Configurações" ou "Conectores"' },

    // ---------------------------------------------------------------- Geral
    { sel: '[data-tour="cfg.geral"]', titulo: 'Geral', tipo: ['A'], voce: 'Define como o LifeOS se apresenta e em que ritmo trabalha: nome, tratamento, idioma, fuso, primeiro dia da semana e horário de silêncio.', claude: 'Segue essas preferências em tudo que escreve e nos horários das rotinas.', como: 'no produto, viram linhas no CLAUDE.md da raiz e no arquivo de configuração do servidor; no protótipo ficam em memória' },
    { sel: '[data-tour="cfg.geral.nome"]', titulo: 'Nome do sistema', tipo: ['A'], voce: 'Escreve o nome que aparece no cabeçalho e nas mensagens. O valor é registrado quando você sai do campo.', claude: 'Usa esse nome nas mensagens.', como: 'no protótipo o nome fica guardado em memória, mas o cabeçalho não muda' },
    { sel: '[data-tour="cfg.geral.chama"]', titulo: 'Como o Claude te chama', tipo: ['A'], voce: 'Escreve o tratamento que o Claude usa com você.', claude: 'Usa esse tratamento nos resumos e nas entregas.' },
    { sel: '[data-tour="cfg.geral.idioma"]', titulo: 'Idioma', tipo: ['A'], voce: 'Escolhe na lista: Português (Brasil), Português (Portugal), English ou Español.', claude: 'Escreve notas, rascunhos e avisos nesse idioma.' },
    { sel: '[data-tour="cfg.geral.fuso"]', titulo: 'Fuso horário', tipo: ['A', 'C'], voce: 'Escolhe o fuso: São Paulo, Manaus ou Lisboa.', claude: 'Roda as rotinas no horário desse fuso.' },
    { sel: '[data-tour="cfg.geral.semana"]', titulo: 'A semana começa na', tipo: ['A'], voce: 'Clica em "domingo" ou "segunda". Vale na hora e um aviso confirma.', claude: 'Usa esse dia na Agenda, no /planejar-semana e nos gráficos.' },
    { sel: '[data-tour="cfg.geral.silencio"]', titulo: 'Horário de silêncio', tipo: ['A', 'C'], voce: 'Escolhe a hora de início e a de fim. O intervalo também aparece em Notificações.', claude: 'Nesse intervalo ele trabalha, mas não manda notificação. As aprovações esperam até de manhã.' },
    { sel: '[data-tour="cfg.geral.pasta"]', titulo: 'Pasta do LifeOS', tipo: ['A'], voce: 'Vê onde ficam a memória, as skills e as rotinas. Não se edita aqui: para mudar, mova a pasta e reinicie o servidor local. O botão ao lado abre a Memória.', claude: 'Lê e escreve só dentro dessa pasta.' },
    { sel: '[data-tour="cfg.geral.salvar"]', titulo: 'Salvar', tipo: ['A'], voce: 'Clica para confirmar as mudanças dos campos acima; um aviso diz "Configurações gerais salvas".', claude: SO_FRONT, como: 'no protótipo cada campo já vale ao ser alterado; o botão só mostra o aviso' },

    // ---------------------------------------------------------------- Aparência
    { sel: '[data-tour="cfg.aparencia"]', titulo: 'Aparência', tipo: ['A'], voce: 'Escolhe o tema do painel e se as cenas 3D se movem sozinhas.', claude: SO_FRONT },
    { sel: '[data-tour="cfg.aparencia.temas"]', titulo: 'Tema claro ou escuro', tipo: ['A'], voce: 'Clica no cartão do tema que quer: a troca é na hora e o cartão em uso ganha a etiqueta "em uso". O tema também troca pelo botão de sol e lua do cabeçalho e pelo menu do perfil. Na primeira visita o painel segue o tema do seu sistema.', claude: SO_FRONT, como: 'chave `lifeos-tema` do navegador (`claro` ou `escuro`): é a única configuração que sobrevive a recarregar a página', experimente: 'Clique no outro tema.' },
    { sel: '[data-tour="cfg.aparencia.movimento"]', titulo: 'Movimento das cenas 3D', tipo: ['A'], voce: 'Liga ou desliga o giro automático das cenas 3D (a esfera, o skyline, o pipeline, o grafo da memória e os anéis do Treino). Desligado, elas ficam paradas, mas ainda giram quando você arrasta. Se o seu sistema pede menos movimento, já ficam paradas.', claude: SO_FRONT, como: 'atributo `data-movimento="parado"` na página; em memória, volta a ligado ao recarregar' },

    // ---------------------------------------------------------------- Conectores
    { sel: '[data-tour="cfg.conectores"]', titulo: 'Conectores', tipo: ['A', 'B'], voce: 'Liga, desliga e reconecta os serviços de fora (e-mail, agenda, banco). Vê o que cada um permite e quais skills o usam. O que cada conector pode fazer fica em Permissões (o link está no texto do topo).', claude: 'Só enxerga e age por conectores ligados. Se um token expira, a execução falha e ele avisa.', como: 'cada conector é um servidor MCP ligado ao Claude Code' },
    { sel: '[data-tour="cfg.conectores.reexec"]', titulo: 'Reexecutar o que tinha falhado', tipo: ['B'], voce: 'Depois de reconectar, clica em "Reexecutar" para rodar de novo a execução que falhou por causa do token. Você é levado à entrega do novo pedido.', claude: 'Roda a skill de novo, agora com o conector funcionando, e entrega o resultado em Entregas.' },
    { sel: '[data-tour="cfg.conectores.cab"]', titulo: 'Ligados e Adicionar', tipo: ['A', 'B'], voce: 'Vê quantos conectores estão ligados, do total. "Adicionar" abre a lista "Conectores disponíveis": escolher um vira um pedido ao Claude e você é levado à entrega; "Outro: pedir ao Claude" abre o chat flutuante com "conectar o LifeOS com " já escrito.', claude: 'Prepara o conector escolhido e avisa em Entregas quando estiver pronto.', como: 'pedido "Instalar o conector …", no Sonnet', experimente: 'Clique em "Adicionar" e veja a lista.' },
    { sel: '[data-tour="cfg.conectores.item"]', titulo: 'Um conector', tipo: ['A'], voce: 'Lê, em cada linha: o nome, o tipo (oficial, API, local ou não oficial), o estado (conectado, o erro ou desligado), a conta, a última sincronização, o que ele permite, quais skills e rotinas o usam e, quando há, uma observação.', claude: 'Usa o conector dentro do que está listado em "o que ele permite".' },
    { sel: '[data-tour="cfg.conectores.chave"]', titulo: 'Ligar e desligar', tipo: ['A'], voce: 'Clica na chave para desligar ou religar o conector. Vale na hora e um aviso confirma. Um conector com o token vencido continua em erro ao ser religado: aí é preciso reconectar.', claude: 'Com o conector desligado, as skills e rotinas que dependem dele falham até você religar.', como: 'em memória: volta ao estado inicial ao recarregar' },
    { sel: '[data-tour="cfg.conectores.reconectar"]', titulo: 'Reconectar', tipo: ['A'], voce: 'Aparece no conector com erro. Clica: o botão mostra "Reconectando…" e, em seguida, o conector volta a "conectado", o número vermelho some do menu e surge no topo a faixa verde com "Reexecutar".', claude: 'Volta a ler pelo conector: o /check-financas passa de novo, pelo "Reexecutar" daqui ou pelo "Rodar /check-financas" de Finanças. A execução que falhou não roda sozinha: você decide.', como: 'no protótipo a reconexão é simulada (cerca de 1 segundo); no produto abre a autorização do serviço', experimente: 'Clique em "Reconectar" no Banco.' },
    { sel: '[data-tour="cfg.conectores.tipos"]', titulo: 'Os tipos de conector', tipo: ['A'], voce: 'Lê a legenda: oficial (mantido pelo próprio serviço), API (usa a API pública com uma chave sua), local (roda no seu computador) e não oficial (funciona, mas sem garantia).', claude: SO_FRONT },

    // ---------------------------------------------------------------- Permissões
    { sel: '[data-tour="cfg.permissoes"]', titulo: 'Permissões', tipo: ['A'], voce: 'Decide, por conector e por tipo de ação, se o Claude age livre, pede aprovação ou fica bloqueado. Pagar pede aprovação sempre.', claude: 'Antes de cada ação fora do LifeOS, confere esta tabela. Se pede aprovação, ele para e a execução aparece em Aprovações.', como: 'as regras de permissão do Claude Code (allow / ask / deny) por ferramenta' },
    { sel: '[data-tour="cfg.permissoes.regra"]', titulo: 'A regra de ouro', tipo: ['A'], voce: 'Lê a regra que vale para tudo: ler é livre; enviar e criar pedem aprovação, a menos que você libere; pagar pede aprovação sempre e não pode ser liberado.', claude: 'Nunca age fora do LifeOS sem passar por essa regra.' },
    { sel: '[data-tour="cfg.permissoes.tabela"]', titulo: 'A tabela de permissões', tipo: ['A'], voce: 'Em cada linha (os arquivos do LifeOS e cada conector) e em cada coluna (Ler, Escrever e criar, Enviar, Pagar), escolhe na lista: **Livre**, **Pede aprovação** ou **Bloqueado**. O traço quer dizer que a ação não existe naquele conector; "sempre aprovação" é travado e não muda. A mudança vale na hora e um aviso confirma. Em telas estreitas a tabela rola para os lados.', claude: 'Livre: faz sem perguntar. Pede aprovação: para e espera em Aprovações. Bloqueado: não faz.', como: 'em memória: volta ao padrão ao recarregar' },
    { sel: '[data-tour="cfg.permissoes.excecoes"]', titulo: 'Exceções', tipo: ['A', 'C'], voce: 'Vê os casos em que você já disse "pode fazer sem perguntar". A lixeira remove a exceção: aquela ação volta a pedir aprovação. Não há botão de criar aqui.', claude: 'Sugere uma exceção quando você aprova a mesma coisa várias vezes seguidas.' },

    // ---------------------------------------------------------------- Modelos e roteamento
    { sel: '[data-tour="cfg.modelos"]', titulo: 'Modelos e roteamento', tipo: ['A', 'C'], voce: 'Define qual modelo e quanto esforço cada tipo de tarefa usa: tarefas simples em modelos baratos; planejamento e reflexão nos mais capazes.', claude: 'Em cada execução, escolhe o modelo por estas regras. Nos pedidos avulsos, o roteador decide pelo tamanho da tarefa.', como: 'as opções --model e --effort do claude -p' },
    { sel: '[data-tour="cfg.modelos.padrao"]', titulo: 'Modelo padrão', tipo: ['A'], voce: 'Escolhe na lista o modelo usado quando nenhuma regra se aplica: Haiku 5.5, Sonnet 5.5, Opus 5.5 ou Fable 5.2.', claude: 'Cai nesse modelo sempre que a tarefa não bate com nenhuma regra.' },
    { sel: '[data-tour="cfg.modelos.roteador"]', titulo: 'Roteador automático', tipo: ['A', 'C'], voce: 'Liga ou desliga a chave. Desligado, todo pedido avulso vai para o modelo padrão.', claude: 'Ligado, escolhe o modelo e o esforço de cada pedido avulso pelo tamanho da tarefa.' },
    { sel: '[data-tour="cfg.modelos.regras"]', titulo: 'Regras de roteamento', tipo: ['A', 'C'], voce: 'Em cada regra (o tipo de tarefa e exemplos de quem cai nela), escolhe o **modelo** e o **esforço** (baixo, médio ou alto) nas listas. A lixeira remove a regra, e aquele tipo de tarefa volta para o modelo padrão. Tudo vale na hora.', claude: 'Aplica a regra do tipo de tarefa em cada execução.' },
    { sel: '[data-tour="cfg.modelos.nova"]', titulo: 'Nova regra', tipo: ['A'], voce: 'Abre a janela "Nova regra de roteamento": escreve o tipo de tarefa (obrigatório), escolhe o modelo e o esforço e clica em "Criar regra". A regra entra no fim da tabela, marcada como "regra sua". "Cancelar", o ×, Esc ou um clique fora fecham sem criar.', claude: 'Passa a usar a regra nova nas próximas execuções.' },
    { sel: '[data-tour="cfg.modelos.uso"]', titulo: 'Ver o uso por modelo', tipo: ['A'], voce: 'Clica para abrir os Insights, onde aparece quanto do plano cada modelo usou.', claude: 'Nada: é um atalho.' },

    // ---------------------------------------------------------------- Tetos de uso
    { sel: '[data-tour="cfg.tetos"]', titulo: 'Tetos de uso', tipo: ['A', 'C'], voce: 'Define os limites de uso do plano por execução, por dia, por semana e por rotina, e o que acontece ao chegar perto e ao bater neles. Tudo é medido em % do limite da semana do seu plano.', claude: 'Acompanha o uso e, ao bater num teto, para e avisa em vez de continuar consumindo.' },
    { sel: '[data-tour="cfg.tetos.exec"]', titulo: 'Teto por execução', tipo: ['A', 'C'], voce: 'Digita no campo o máximo que uma única execução pode usar, em % do limite da semana. A barra mostra quanto a maior execução da semana já usou: o primeiro número é a fração do plano, o que vem entre parênteses é a fração deste teto.', claude: 'Interrompe a execução que passar desse limite.' },
    { sel: '[data-tour="cfg.tetos.dia"]', titulo: 'Teto por dia', tipo: ['A', 'C'], voce: 'Digita o máximo para a soma de tudo que roda no dia. A barra mostra o uso de hoje.', claude: 'Soma as execuções do dia e para ao bater no teto.' },
    { sel: '[data-tour="cfg.tetos.semana"]', titulo: 'Teto por semana', tipo: ['A', 'C'], voce: 'Digita o teto da semana. É o mesmo que aparece no Início e nos Insights: mudando aqui, muda lá.', claude: 'Usa este teto como o limite geral da semana.', experimente: 'Mude para 50 e veja a barra mudar de cor: o uso passou do ponto de aviso.' },
    { sel: '[data-tour="cfg.tetos.rot-0"]', titulo: 'Teto por rotina', tipo: ['A', 'C'], voce: 'Cada rotina desta lista tem o seu campo e a sua barra, com o uso do mês. A barra muda de cor quando o uso passa do ponto de aviso.', claude: 'Rotinas passivas rodam muitas vezes: ele confere o teto da rotina antes de cada rodada.' },
    { sel: '[data-tour="cfg.tetos.aviso"]', titulo: 'Avisar em', tipo: ['A', 'C'], voce: 'Digita a porcentagem do teto a partir da qual você quer ser avisado (entre 50 e 100, de 5 em 5; começa em 80; um valor fora da faixa é ajustado para o limite mais próximo). As barras acima mudam de cor a partir desse ponto.', claude: 'Manda uma notificação quando um teto passa desse ponto.' },
    { sel: '[data-tour="cfg.tetos.aobater"]', titulo: 'Ao bater no teto', tipo: ['A', 'C'], voce: 'Escolhe "Pausar e avisar" (o padrão) ou "Só avisar".', claude: 'Pausar: a rotina espera você aumentar o teto ou o período virar. Só avisar: ele continua e te avisa.' },

    // ---------------------------------------------------------------- Notificações
    { sel: '[data-tour="cfg.notificacoes"]', titulo: 'Notificações', tipo: ['A', 'C'], voce: 'Escolhe o que aparece no sino e quais avisos são espelhados no celular (só o título e o link). O resultado sempre fica em Entregas.', claude: 'Manda os avisos pelos canais ligados, respeitando o horário de silêncio.' },
    { sel: '[data-tour="cfg.notificacoes.tabela"]', titulo: 'O que avisa e por onde', tipo: ['A', 'C'], voce: 'Em cada linha (aprovação esperando, execução que falhou, teto de uso a 80%, rotina que terminou, recomendação nova, resumo do dia) há duas chaves: **No LifeOS** (o sino) e **Espelhar no celular**. Clica para ligar ou desligar; vale na hora.', claude: 'Avisa só pelos canais ligados em cada linha.', como: 'em memória: volta ao padrão ao recarregar' },
    { sel: '[data-tour="cfg.notificacoes.silencio"]', titulo: 'Silêncio e Telegram', tipo: ['A'], voce: 'Confere o horário de silêncio em vigor; "mudar em Geral" leva ao campo. O espelho no celular depende do conector do Telegram: o link "Telegram" abre Conectores.', claude: 'Não manda notificação dentro do horário de silêncio.' },
    { sel: '[data-tour="cfg.notificacoes.teste"]', titulo: 'Notificação de teste', tipo: ['A'], voce: 'Clica para receber uma notificação de exemplo: ela aparece no sino do cabeçalho.', claude: SO_FRONT, experimente: 'Clique e depois abra o sino.' },

    // ---------------------------------------------------------------- Servidor local
    { sel: '[data-tour="cfg.servidor"]', titulo: 'Servidor local', tipo: ['A', 'C'], voce: 'Confere se a ponte entre o painel e o Claude Code está no ar e vê as últimas linhas do que ela fez.', claude: 'É por aqui que ele é chamado: o servidor lê os arquivos, dispara o claude -p e devolve o andamento ao painel.', como: 'um processo no seu computador, só acessível por ele mesmo. Neste protótipo, simulado.' },
    { sel: '[data-tour="cfg.servidor.aviso"]', titulo: 'A ponte é simulada', tipo: ['A'], voce: 'Lê o aviso: o protótipo roda com dados de exemplo e nada é executado no seu computador.', claude: 'No produto, é este servidor que lê os arquivos do LifeOS e chama o Claude Code.' },
    { sel: '[data-tour="cfg.servidor.estado"]', titulo: 'Estado da ponte', tipo: ['A', 'C'], voce: 'Vê o endereço, a versão do Claude Code, a pasta, o último batimento, o que está na fila agora (rodando, na fila e esperando você), quantas execuções rodam ao mesmo tempo e desde quando está no ar. O cabeçalho avisa se as rotinas estão pausadas.', claude: 'Cada execução dele passa por aqui; a linha "Na fila agora" acompanha ao vivo.' },
    { sel: '[data-tour="cfg.servidor.reiniciar"]', titulo: 'Reiniciar', tipo: ['A'], voce: 'Clica para reiniciar a ponte. Um aviso confirma.', claude: 'Nenhuma execução é interrompida.', como: 'no protótipo é simulado: só mostra o aviso' },
    { sel: '[data-tour="cfg.servidor.comando"]', titulo: 'Como ligar', tipo: ['A'], voce: 'Vê o comando que sobe o servidor, com a porta e a pasta. O botão ao lado copia o comando.', claude: SO_FRONT, experimente: 'Clique em copiar.' },
    { sel: '[data-tour="cfg.servidor.log"]', titulo: 'Últimas linhas', tipo: ['C'], voce: 'Acompanha, com a hora, as execuções mais recentes: concluída, falhou, parada aguardando aprovação, na fila, cancelada ou o comando da que está rodando. A lista se atualiza sozinha.', claude: 'Cada linha é uma chamada dele ou o resultado de uma.' },

    // ---------------------------------------------------------------- Zona de perigo
    { sel: '[data-tour="cfg.perigo"]', titulo: 'Zona de perigo', tipo: ['A'], voce: 'Reúne as ações que mudam muita coisa de uma vez: pausar as rotinas, desligar os conectores, apagar o histórico e exportar tudo. As que param ou desligam algo pedem confirmação.', claude: 'Com as rotinas pausadas, ele só trabalha quando você pede.' },
    { sel: '[data-tour="cfg.perigo.pausar"]', titulo: 'Pausar todas as rotinas', tipo: ['A', 'C'], voce: 'Clica em "Pausar tudo" e confirma na janela, que diz quantas rotinas ligadas vão parar. Com tudo pausado, o botão vira "Retomar", que volta ao normal com um clique, sem confirmação.', claude: 'Para de rodar sozinho; as execuções em andamento terminam. Você ainda pode pedir coisas e rodar skills à mão.' },
    { sel: '[data-tour="cfg.perigo.desligar"]', titulo: 'Desligar todos os conectores', tipo: ['A'], voce: 'Clica em "Desligar todos" e confirma. Você é levado a Conectores, onde religa um a um.', claude: 'Fica só com os arquivos locais: as rotinas que dependem de um conector falham até você religar.' },
    { sel: '[data-tour="cfg.perigo.apagar"]', titulo: 'Apagar o histórico de execuções', tipo: ['A'], voce: 'Clica em "Apagar histórico" e confirma: remove os registros da Atividade e os números dos Insights. As suas notas não são tocadas.', claude: 'Nada.', como: 'no protótipo nada é apagado: só aparece o aviso' },
    { sel: '[data-tour="cfg.perigo.exportar"]', titulo: 'Exportar tudo', tipo: ['A'], voce: 'Clica em "Exportar" para pedir um .zip com a memória, as skills, as rotinas e estas configurações. Não pede confirmação.', claude: 'Nada.', como: 'no protótipo nenhum arquivo é gerado: só aparece o aviso' },
  ],
};

/**
 * O tour com a ponte: as mesmas regiões, descrevendo o mecanismo real (o arquivo, a rota), e as regiões novas (a
 * orientação dos conectores, a regra nova de permissão, o motor, reindexar, recomeçar a demonstração, trocar o cofre).
 */
function tourReal(proto) {
  const COFRE = '`.lifeos/config.json` do cofre (`PUT /api/config/<seção>`), com um commit no histórico';
  const muda = {
    '[data-tour="cfg.geral"]': { como: `nome, tratamento, idioma e semana no ${COFRE}; o fuso no \`config.json\` da ponte (fora do cofre), e o silêncio em \`.lifeos/preferencias.json\`` },
    '[data-tour="cfg.geral.nome"]': { como: '`geral.nome` no `.lifeos/config.json`, gravado quando você sai do campo' },
    '[data-tour="cfg.geral.fuso"]': { voce: 'Escolhe o fuso. Vale na hora: o "hoje" do LifeOS e o horário das rotinas passam a ser os deste fuso.', como: 'o `config.json` da ponte; a variável `LIFEOS_FUSO`, se houver, vence ao reiniciar' },
    '[data-tour="cfg.geral.semana"]': { claude: 'Usa esse dia para contar a semana dos tetos e dos gráficos.' },
    '[data-tour="cfg.geral.silencio"]': { voce: 'Escolhe a hora de início e a de fim (os dois vazios: sem silêncio). O intervalo também aparece em Notificações.', claude: 'Nesse intervalo ele trabalha, mas os avisos não saem fora da aba.', como: 'a chave `notificacoes.silencio` de `.lifeos/preferencias.json`, que a casca lê' },
    '[data-tour="cfg.geral.pasta"]': { voce: 'Vê onde fica o cofre. Não se edita aqui: para usar outra pasta, vá a Zona de perigo → Trocar o cofre. O botão ao lado abre a Memória.' },
    '[data-tour="cfg.geral.salvar"]': { como: 'grava os campos de texto de uma vez; as listas e os botões já gravam ao mudar' },
    '[data-tour="cfg.aparencia.movimento"]': { como: '`aparencia.movimento` no `.lifeos/config.json`: vale em qualquer navegador, e ao recarregar' },
    '[data-tour="cfg.conectores"]': { voce: 'Vê os conectores que o Claude enxerga (os da sua conta do claude.ai e os do `.mcp.json` do cofre) e liga ou desliga cada um.', como: '`GET /api/conectores`, das ferramentas que o último `system/init` do Claude Code trouxe' },
    '[data-tour="cfg.conectores.cab"]': { titulo: 'Ligados e Reler', voce: 'Vê quantos conectores estão ligados, do total. "Reler os conectores" pergunta de novo ao Claude Code quais ferramentas ele vê, sem mandar mensagem ao modelo.', claude: 'Nada: não chama o modelo.', como: '`POST /api/motor/conectores`', experimente: undefined },
    '[data-tour="cfg.conectores.item"]': { voce: 'Lê, em cada linha: o nome, o tipo, o estado (conectado, desligado ou ainda não visto pelo Claude), de onde vem (a sua conta ou o `.mcp.json`), quantas ferramentas tem e o que ele permite.' },
    '[data-tour="cfg.conectores.chave"]': { voce: 'Clica na chave para desligar ou religar o conector. Vale na próxima execução.', como: 'um `deny` `mcp__<conector>__*` no `.claude/settings.json` do cofre (`POST /api/conectores/<id>/ligar`)' },
    '[data-tour="cfg.permissoes"]': { voce: 'Decide, regra por regra do `.claude/settings.json`, se o Claude age livre, pede aprovação ou fica bloqueado. As proteções do LifeOS ficam travadas.', como: '`permissions.allow`, `ask` e `deny` do `.claude/settings.json` (`PUT /api/config/permissoes`)' },
    '[data-tour="cfg.permissoes.tabela"]': { voce: 'Em cada regra, escolhe **Livre**, **Pede aprovação** ou **Bloqueado**; a lixeira tira a regra. "sempre bloqueado" é uma proteção do LifeOS (o shell, o git, a lixeira, as pastas do LifeOS e os CLAUDE.md) e não muda. Pôr em Livre o que pede aprovação sempre (publicar, pagar, mudar o LifeOS) é recusado, e a tela volta ao que era.', como: 'um settings.json ilegível não é regravado: a tela mostra o aviso' },
    '[data-tour="cfg.modelos"]': { voce: 'Define o modelo que o chat abre selecionado e as regras por skill ou rotina.', claude: 'Em cada execução de uma skill ou rotina com regra, usa o modelo e o esforço da regra. A skill nunca guarda modelo.', como: '`modelos` no `.lifeos/config.json`; a ponte grava o modelo na execução antes de chamar o Claude' },
    '[data-tour="cfg.modelos.padrao"]': { voce: 'Escolhe o modelo que o chat abre selecionado: Haiku, Sonnet, Opus ou Fable.', claude: 'No pedido avulso, trabalha no modelo do chat.' },
    '[data-tour="cfg.modelos.roteador"]': { titulo: 'Roteador', voce: 'Liga ou desliga as regras abaixo. Desligado, cada execução usa o modelo de quem disparou (o do chat ou o da rotina).', claude: 'Ligado, aplica a regra da skill ou da rotina.' },
    '[data-tour="cfg.modelos.regras"]': { voce: 'Em cada regra (a skill ou a rotina), escolhe o **modelo** e o **esforço**. A lixeira remove a regra. Tudo vale na próxima execução.' },
    '[data-tour="cfg.modelos.nova"]': { voce: 'Abre a janela "Nova regra de roteamento": escreve a skill (`/nome`) ou o id da rotina (a lista sugere), escolhe o modelo e o esforço e clica em "Criar regra".' },
    '[data-tour="cfg.tetos"]': { voce: 'Define até quanto do plano o Claude pode usar: por execução, a semana inteira e por rotina, em % do limite semanal do seu plano (o mesmo do /usage), e o que acontece ao chegar no teto.', claude: 'Antes de cada execução, a ponte confere a última leitura do plano. Com "pausar", a que passaria do teto não começa e vira uma entrega de problema; a que começa leva o teto por execução convertido em US$ como limite.', como: '`tetos` no `.lifeos/config.json`; a ponte lê o plano pelo método de uso do Agent SDK, sem chamar o modelo; o limite vai no `maxBudgetUsd`, convertido de % pela média do histórico' },
    '[data-tour="cfg.tetos.exec"]': { voce: 'Digita o máximo de uma execução, em % da semana do plano. A barra mostra a execução que mais usou nesta semana (≈: a diferença antes e depois dela).', claude: 'O Claude Code para a execução que passar desse limite (`error_max_budget_usd`), e ela vira uma entrega de problema.', como: 'o SDK só aceita o limite em dólares: a % vira US$ pela razão do histórico (soma do custo ÷ soma dos % das execuções medidas nos últimos 28 dias)' },
    '[data-tour="cfg.tetos.semana"]': { titulo: 'A semana inteira', voce: 'Digita a % da semana do plano em que o LifeOS pausa ou avisa. É o mesmo teto que aparece no Início e nos Insights.', experimente: undefined },
    '[data-tour="cfg.tetos.rot-0"]': { voce: 'Cada rotina do cofre tem o seu campo e a sua barra, com o que ela usou na semana do plano (≈). Sem um valor próprio, vale o padrão de cima.', como: 'o teto próprio fica em `tetos.rotinasPct` do `.lifeos/config.json`' },
    '[data-tour="cfg.tetos.aobater"]': { titulo: 'Ao chegar no teto', claude: 'Pausar: com a semana do plano no teto (ou a rotina no dela), a execução não começa e vira uma entrega de problema, até a semana reiniciar. Só avisar: ela segue, e você recebe um aviso, uma vez por semana.' },
    '[data-tour="cfg.notificacoes.tabela"]': { como: '`notificacoes.tipos` no `.lifeos/config.json`. O espelho no celular fica guardado para quando houver um conector de mensagens' },
    '[data-tour="cfg.notificacoes.teste"]': { claude: 'Nada: é a ponte que manda.', como: '`POST /api/notificacoes/teste`: o aviso chega ao sino pelo SSE' },
    '[data-tour="cfg.servidor"]': { voce: 'Confere a ponte (o servidor local entre o painel e o Claude Code), troca o motor, refaz o índice e vê as últimas linhas do que ela fez.', como: '`GET /api/servidor` (nunca mostra o token)' },
    '[data-tour="cfg.servidor.aviso"]': { titulo: 'O modo de demonstração', voce: 'Lê o aviso: com o motor simulado, as execuções andam e entregam como as de verdade, mas nada é enviado ao Claude.', claude: 'Nada: no modo de demonstração ele não é chamado.' },
    '[data-tour="cfg.servidor.estado"]': { voce: 'Vê o endereço, a versão do Claude Code (e se há login), a pasta, o motor, o que está na fila agora, quantas execuções rodam ao mesmo tempo e desde quando a ponte está no ar.', como: 'a versão e o login vêm de `GET /api/motor` (`claude --version` e `claude auth status`, sem chamar o modelo)' },
    '[data-tour="cfg.servidor.log"]': { voce: 'Acompanha, com a hora, os últimos pedidos à ponte (o método, o caminho e o resultado, sem a query nem o token) e as trocas de motor e de cofre. A lista se atualiza sozinha.', claude: 'As execuções dele aparecem aqui como pedidos à ponte.' },
    '[data-tour="cfg.servidor.comando"]': { voce: 'Vê o comando que sobe a ponte com esta porta e esta pasta. O botão ao lado copia o comando.' },
    '[data-tour="cfg.perigo"]': { voce: 'Reúne as ações que mudam muita coisa de uma vez: pausar as rotinas, desligar os conectores, apagar os dados operacionais, recomeçar a demonstração e trocar o cofre. As que apagam ou trocam pedem que você digite uma palavra.', claude: 'Nada apaga nota: as notas só saem pela lixeira, e o git guarda o histórico.' },
    '[data-tour="cfg.perigo.pausar"]': { voce: 'Clica em "Pausar tudo" e confirma na janela, que diz quantas rotinas ligadas vão parar. Para religar, use Rotinas.', como: '`POST /api/rotinas/<id>/pausar` em cada rotina ligada' },
    '[data-tour="cfg.perigo.apagar"]': { titulo: 'Apagar os dados operacionais', voce: 'Clica em "Apagar dados", digita **apagar** e confirma: a Atividade, as aprovações, o sino, os números dos Insights e o índice das entregas saem do banco da ponte. As notas ficam.', claude: 'Nada.', como: 'as tabelas operacionais do SQLite (`POST /api/servidor/perigo`); recusa com execuções em andamento' },
    '[data-tour="cfg.perigo.exportar"]': { titulo: 'Levar tudo', voce: 'O cofre é uma pasta comum, com git. "Copiar o caminho" copia onde ela fica, para você copiar a pasta inteira.', como: 'nenhum arquivo é gerado: a pasta já é o pacote' },
  };
  const novas = {
    '[data-tour="cfg.conectores.tipos"]': [{ sel: '[data-tour="cfg.conectores.orientacao"]', titulo: 'Conecte no claude.ai', tipo: ['A'], voce: 'Lê como ligar um serviço novo: o Google Agenda, o Gmail e os outros são conectores da sua conta do Claude (claude.ai → Configurações → Conectores). A ponte não tem login próprio com o Google.', claude: 'Na próxima execução, ele passa a ver as ferramentas do conector, e elas aparecem aqui.' }],
    '[data-tour="cfg.permissoes.excecoes"]': [{ sel: '[data-tour="cfg.permissoes.nova"]', titulo: 'Uma regra nova', tipo: ['A'], voce: 'Escreve o nome de uma ferramenta (ou uma regra com caminho, como `Edit(/diario/**)`), escolhe Livre, Pede aprovação ou Bloqueado e clica em "Adicionar". Uma regra que liberaria o que pede aprovação sempre é recusada, com o motivo.', claude: 'Segue a regra na próxima execução.' }],
    '[data-tour="cfg.tetos.semana"]': [{ sel: '[data-tour="cfg.tetos.padrao"]', titulo: 'O padrão de cada rotina', tipo: ['A', 'C'], voce: 'Digita o teto, em % da semana do plano, que vale para toda rotina sem um valor próprio.', claude: 'Soma o que a rotina usou na semana do plano e, com "pausar", não abre a execução dela depois do teto.' }],
    '[data-tour="cfg.tetos.aobater"]': [{ sel: '[data-tour="cfg.tetos.usd"]', titulo: 'Limite de custo sem histórico', tipo: ['A', 'C'], voce: 'Digita o limite de custo de uma execução, em dólares, que vale enquanto ainda não há execuções medidas para converter % em US$.', claude: 'O Claude Code para a execução que passar dele.', como: '`porExecucaoUsdSemHistorico` (estimativa a preço de lista; não é cobrança)' }],
    '[data-tour="cfg.servidor.estado"]': [
      { sel: '[data-tour="cfg.servidor.motor"]', titulo: 'O motor', tipo: ['A'], voce: 'Escolhe entre o Claude Code (de verdade, com o seu login) e o simulado (a demonstração), e confirma. Vale na hora para as execuções novas; a página recarrega.', claude: 'Com o Claude Code, as execuções vão para ele; as que já rodavam terminam no motor em que começaram.', como: '`POST /api/servidor/motor`, gravado no `config.json` da ponte (a variável `LIFEOS_MOTOR` vence ao reiniciar)' },
      { sel: '[data-tour="cfg.servidor.reindexar"]', titulo: 'Reindexar', tipo: ['A'], voce: 'Clica para refazer o índice da Memória (a busca, as ligações e o grafo) a partir dos arquivos do cofre. Um aviso diz quantas notas entraram.', claude: 'Nada: é a ponte que lê os arquivos.', como: '`POST /api/servidor/reindexar`' },
    ],
    '[data-tour="cfg.perigo.apagar"]': [
      { sel: '[data-tour="cfg.perigo.demonstracao"]', titulo: 'Voltar o cofre de demonstração ao início', tipo: ['A'], voce: 'Clica em "Recomeçar", digita **recomeçar** e confirma: os dados de exemplo voltam ao começo, como no primeiro dia. Só vale para o cofre de demonstração.', claude: 'Nada.', como: 'o serviço de demonstração da ponte (`POST /api/servidor/perigo`); sem ele, a ponte responde que ainda não está disponível' },
      { sel: '[data-tour="cfg.perigo.trocar"]', titulo: 'Trocar o cofre', tipo: ['A'], voce: 'Clica em "Trocar", escreve a pasta do cofre novo, escolhe como começar, digita **trocar** e confirma. O cofre de agora não é tocado: para voltar, troque de novo.', claude: 'Passa a ler e escrever só na pasta nova.', como: 'a instalação do primeiro uso, que grava a pasta no `config.json` da ponte' },
    ],
  };
  const fora = new Set(['[data-tour="cfg.conectores.reexec"]', '[data-tour="cfg.conectores.reconectar"]', '[data-tour="cfg.permissoes.excecoes"]', '[data-tour="cfg.tetos.dia"]', '[data-tour="cfg.tetos.aviso"]', '[data-tour="cfg.servidor.reiniciar"]']);
  const regioes = [];
  for (const r of proto.regioes) {
    if (!fora.has(r.sel)) regioes.push(Object.fromEntries(Object.entries({ ...r, ...(muda[r.sel] || {}) }).filter(([, v]) => v !== undefined)));
    for (const n of novas[r.sel] || []) regioes.push(n);
  }
  return { ...proto, resumo: 'Onde você decide o que o Claude pode fazer, com quais modelos, até quanto do plano ele pode usar e como ele te avisa. São nove seções no menu da esquerda; cada mudança vale na hora, fica gravada (no cofre ou no config.json da ponte) e é confirmada num aviso. Se a ponte recusar, a tela volta ao que era e diz por quê.', regioes };
}

const tour = ponte.ligada ? tourReal(TOUR_PROTOTIPO) : TOUR_PROTOTIPO;

export const paginas = [
  { classe: 'tela-cheia', rota: 'config', area: 'config', titulo: null, render, tour },
  { classe: 'tela-cheia', rota: 'config/:sec', area: 'config', titulo: (p) => [SECOES.find((s) => s[0] === p.sec)?.[1] || p.sec], render, tour },
];
