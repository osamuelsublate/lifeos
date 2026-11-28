// Claude: a visão geral da "máquina". As quatro partes (Skills, Rotinas, Atividade, Insights) ficam na faixa interna que a
// casca desenha; aqui é o resumo de como o Claude está trabalhando para você. É controle: os resultados moram em Entregas.
function render(el, app) {
  const { loja, svg, st, ha, usd, esc } = app;
  el.innerHTML = `
    <div class="titulo-pag"><div data-tour="claude.titulo"><h1>Claude</h1><p class="suave">Como o Claude trabalha para você: o que ele sabe fazer, o que faz sozinho, o que rodou e quanto do plano usou. O que ele entrega fica em <a href="#/entregas">Entregas</a>.</p></div>
      <div class="acoes"><button class="btn pri" id="cl-pedir" data-tour="claude.pedir">${svg('sparkle')}Pedir algo</button></div></div>
    <div class="cartoes cl-cartoes" data-tour="claude.partes" id="cl-cartoes"></div>
    <div class="colunas" style="margin-top:24px">
      <section class="caixa" data-tour="claude.agora"><div class="caixa-cab">${svg('play')}Agora e há pouco <a class="direita p" href="#/atividade" style="font-weight:400">Ver toda a atividade</a></div><div id="cl-runs"></div></section>
      <aside class="lateral">
        <section data-tour="claude.regras"><h3>As três regras dele</h3>
          <ul class="mini-lista cl-regras"><li>${svg('shield')}<span>Nunca age fora do LifeOS sem o seu ok.</span></li><li>${svg('box')}<span>O resultado mora aqui, em Entregas.</span></li><li>${svg('coins')}<span>Respeita o teto de uso de cada rotina.</span></li></ul></section>
        <section data-tour="claude.uso"><h3>Uso da semana</h3><div class="barra" style="margin:8px 0"><i id="cl-barra"></i></div><p class="p suave" id="cl-uso"></p></section>
      </aside>
    </div>`;
  const desenhar = () => {
    const rod = loja.rodando().length, erros = loja.execucoes.filter((r) => r.estado === 'erro').length, ativas = loja.rotinas.filter((r) => r.ligada !== false).length;
    const C = [
      ['skills', 'zap', 'Skills', `${loja.skills.length} coisas que ele sabe fazer`, 'O manual de cada uma, o que aprendeu e como está configurada.'],
      ['rotinas', 'clock', 'Rotinas', `${ativas} rodando sozinhas`, 'O que ele faz sem você pedir, e em que horário.'],
      ['atividade', 'play', 'Atividade', `${rod} em andamento${erros ? ` · ${erros} ${erros === 1 ? 'falha' : 'falhas'}` : ''}`, 'O passo a passo de cada execução: etapas, registros e uso do plano.'],
      ['insights', 'bars', 'Insights', `${usd(loja.uso.gastoSemana)} do limite semanal`, 'Quanto do plano foi usado, por onde e como usar menos.'],
    ];
    el.querySelector('#cl-cartoes').innerHTML = C.map(([rota, ic, nome, num, desc]) => `<a class="cartao" href="#/${rota}"><span class="tit">${svg(ic)}${nome}</span><b class="cl-num">${num}</b><p>${desc}</p></a>`).join('');
    el.querySelector('#cl-runs').innerHTML = loja.execucoes.slice(0, 6).map((r) => `<div class="item compacto">${st(r.estado)}<div class="corpo"><a class="tit" href="#/atividade/${r.id}">${esc(r.titulo)}</a>
      <div class="meta"><span>${r.gatilho === 'rotina' ? 'rotina' : r.gatilho === 'tarefa' ? 'de uma tarefa' : 'você pediu'}</span><span><i class="bolinha ${r.modelo.toLowerCase()}"></i> ${r.modelo}</span>${r.entrega ? `<a href="#/entregas/${r.id}">ver o resultado</a>` : ''}</div></div>
      <div class="fim"><span class="mono some-p">${usd(r.custo)}</span><span>${ha(r.inicio)}</span></div></div>`).join('');
    el.querySelector('#cl-barra').style.width = Math.min(100, loja.uso.gastoSemana / loja.uso.teto * 100) + '%';
    el.querySelector('#cl-uso').textContent = `${usd(loja.uso.gastoSemana)} do limite semanal · sessão atual em ${loja.plano.sessao.pct}% · ${loja.uso.cache}% das leituras vieram do cache`;
  };
  desenhar();
  el.querySelector('#cl-pedir').addEventListener('click', () => app.abrirPaleta());
  return loja.em('muda', desenhar);
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'claude', area: 'claude', titulo: null, render,
    tour: { nome: 'Claude', resumo: 'A máquina por trás do LifeOS: o que o Claude sabe fazer (Skills), o que faz sozinho (Rotinas), o que rodou (Atividade) e quanto do plano usou (Insights). Esta Visão geral resume as quatro e leva a cada uma. É controle: os resultados em si ficam em Entregas.', regioes: [
      { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba', tipo: ['A'], voce: 'Alterna entre Visão geral, Skills, Rotinas, Atividade e Insights. A faixa aparece no topo das cinco, e cada parte tem o seu endereço. Pelo teclado: `g` e depois `c` (Visão geral), `s` (Skills), `r` (Rotinas) ou `a` (Atividade).', claude: 'Nada: é navegação.', experimente: 'Aperte `g` e depois `s`.' },
      { sel: '[data-tour="claude.titulo"]', titulo: 'O que é esta aba', tipo: ['A'], voce: 'Lê o resumo da aba: aqui você confere e ajusta como o Claude trabalha. O que ele produz não fica aqui: o link "Entregas" leva aos resultados.', claude: 'Nada: é só o front.' },
      { sel: '[data-tour="claude.pedir"]', titulo: 'Pedir algo', tipo: ['B'], voce: 'Clica para levar o cursor ao chat flutuante, embaixo (o mesmo que a tecla `/` ou Ctrl+K). Escreva o pedido, ou `/` para escolher uma skill, e envie com Enter.', claude: 'Um pedido vira uma execução no modelo escolhido no chat. O resultado chega em Entregas e o próprio chat avisa quando fica pronto.', como: 'cada pedido é um `claude -p` que o servidor local acompanha' },
      { sel: '[data-tour="claude.partes"]', titulo: 'O resumo de cada parte', tipo: ['A'], voce: 'Vê de relance quantas skills existem, quantas rotinas estão ligadas, quantas execuções estão em andamento (e quantas falharam) e quanto do limite semanal do plano já foi usado. Cada cartão é um link para a parte.', claude: 'Mantém esses números em dia conforme trabalha: eles mudam sozinhos enquanto algo roda.', experimente: 'Clique no cartão Skills.' },
      { sel: '[data-tour="claude.agora"]', titulo: 'Agora e há pouco', tipo: ['B', 'C'], voce: 'Confere as 6 execuções mais recentes: o ícone é o estado; embaixo vêm quem disparou (rotina, uma tarefa ou você), o modelo e "ver o resultado" (abre a entrega). À direita, quanto do limite da semana ela usou e há quanto tempo. O título abre a execução em Atividade; "Ver toda a atividade" abre a lista completa.', claude: 'Cada linha é uma vez que ele trabalhou: a seu pedido ou numa rotina.', como: 'cada execução é um `claude -p` que o servidor local acompanha' },
      { sel: '[data-tour="claude.regras"]', titulo: 'As três regras', tipo: ['A'], voce: 'Lembra do que vale sempre: ok seu para agir fora do LifeOS, resultado dentro do LifeOS (em Entregas) e teto de uso por rotina.', claude: 'Segue as três em toda execução.' },
      { sel: '[data-tour="claude.uso"]', titulo: 'Uso da semana', tipo: ['A'], voce: 'Lê quanto do limite semanal do plano já foi usado (a barra), em quanto está a sessão atual (a janela de 5 horas) e que parte das leituras veio do cache. O uso aparece sempre em % do plano, nunca em dinheiro. O detalhe fica em Insights.', claude: 'Cada execução soma aqui o que consumiu.' },
      { sel: '[data-tour="topo.comando"]', titulo: 'O chat com o Claude', tipo: ['B'], voce: 'É aqui que "Pedir algo" põe o cursor. A etiqueta à esquerda mostra a tela que vai junto como contexto (dá para tirar no ×); o botão do modelo troca o modelo deste pedido.', claude: 'Responde aqui mesmo e, quando o pedido vira trabalho, avisa quando o resultado chega em Entregas.' },
    ] } },
];
