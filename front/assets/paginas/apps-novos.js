// A tela de um app que você acabou de criar pelo "Novo app": a pasta de notas (como tabela), a skill que a mantém e o
// widget que ele ganhou no Início. Finanças e Treino têm telas próprias (apps-vida.js), que vêm antes desta rota.
import { APPS } from './_apps.js';
import { INSTALADOS } from '../dados/apps.js';
import { ARQUIVOS } from '../dados/memoria.js';

function render(el, app) {
  const { svg, esc, params } = app;
  const a = APPS.find((x) => x.id === params.id);
  if (!a) { el.innerHTML = `<div class="caixa" data-tour="appnovo.naoexiste"><div class="vazio">${svg('apps')}<h3>Esse app não existe</h3><p>Ele pode ter sido tirado. Os seus apps estão em Apps.</p><a class="btn" href="#/apps">Ver os apps</a></div></div>`; return null; }
  const d = INSTALADOS[a.id] || {}, pasta = (d.pasta || a.id + '/').replace(/\/$/, '');
  const notas = ARQUIVOS.filter((x) => x.c.startsWith(pasta + '/') && !x.c.endsWith('CLAUDE.md'));
  const props = [...new Set(notas.flatMap((n) => (n.props || []).map((p) => p.k)))].filter((k) => !['tipo', 'tags', 'criada', 'atualizada', 'dominio'].includes(k)).slice(0, 3);
  const val = (n, k) => { const p = n.props?.find((x) => x.k === k); return p ? (Array.isArray(p.v) ? p.v.join(', ') : String(p.v)) : '—'; };
  el.innerHTML = `<div class="titulo-pag"><div data-tour="appnovo.titulo"><h1>${svg(a.ic)} ${esc(a.nome)}${a.novo ? ' <span class="rotulo marca">novo</span>' : ''}</h1><p class="suave">${esc(a.desc)}</p></div>
      <div class="acoes"><a class="btn" data-tour="appnovo.widget" href="#/">${svg('dash')}Ver o widget no Início</a></div></div>
    <div class="colunas">
      <section class="caixa" data-tour="appnovo.notas"><div class="caixa-cab">${svg('pasta')}<code>${esc(pasta)}/</code><span class="suave p" style="font-weight:400">${notas.length} ${notas.length === 1 ? 'nota' : 'notas'}</span>
          <a class="direita p" data-tour="appnovo.memoria" href="#/memoria/${esc(pasta)}" style="font-weight:400">Abrir na Memória</a></div>
        ${notas.length ? `<div class="mem-rolagem"><table class="mem-base-t"><thead><tr><th>Nota</th>${props.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>
          ${notas.map((n) => `<tr><td class="nome"><a href="#/memoria/${esc(n.c)}">${svg('file')}${esc(n.c.split('/').pop().replace(/\.md$/, ''))}</a></td>${props.map((k) => `<td>${esc(val(n, k))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
          : `<div class="vazio">${svg('pasta')}<h3>A pasta está pronta e vazia</h3><p>O que você capturar sobre isso, e o que a skill <code>/${esc(a.id)}</code> trouxer, cai aqui.</p></div>`}</section>
      <aside class="lateral">
        <section data-tour="appnovo.pecas"><h3>Do que este app é feito</h3>
          <ul class="mini-lista"><li>${svg('pasta')}<span>a pasta <code>${esc(pasta)}/</code></span></li><li>${svg('monitor')}<span>esta tela</span></li>
            ${(d.skills || ['/' + a.id]).map((s) => `<li>${svg('zap')}<span>a skill <code>${esc(s)}</code></span></li>`).join('')}<li>${svg('dash')}<span>um widget no Início</span></li></ul></section>
        ${d.entrevista ? `<section data-tour="appnovo.combinado"><h3>O que ficou combinado</h3>
          <ul class="mini-lista ent-combinado"><li>${svg('pasta')}<span>cada nota é ${esc(d.entrevista.item)}: ${esc(d.entrevista.props.join(', '))}</span></li>
            <li>${svg('database')}<span>${esc(d.entrevista.fontes.join('; '))}</span></li><li>${svg('monitor')}<span>${esc(d.entrevista.tela)}</span></li>
            ${d.entrevista.autos.map((x) => `<li>${svg('zap')}<span>${esc(x)}</span></li>`).join('')}
            <li>${svg('clock')}<span>${esc(d.entrevista.quando)}</span></li><li>${svg('shield')}<span>pede o seu ok: ${esc(d.entrevista.aprova.charAt(0).toLowerCase() + d.entrevista.aprova.slice(1))}</span></li></ul></section>` : ''}
        <section data-tour="appnovo.claude"><h3>O que o Claude faz aqui</h3><p class="p suave">A skill lê o que chega (e-mails, capturas, a agenda) e escreve as notas desta pasta. Você pode pedir um ajuste nesta tela a qualquer momento: vira uma versão nova, como um artefato.</p></section>
      </aside>
    </div>`;
  return null;
}

export const paginas = [{ classe: 'tela-cheia', rota: 'apps/:id', area: 'apps', titulo: (p) => [APPS.find((x) => x.id === p.id)?.nome || p.id], render,
  tour: { nome: 'Um app novo', resumo: 'O app que o Claude acabou de criar: uma pasta de notas, esta tela e a skill que mantém tudo em dia. Ele também ganhou um widget no Início.',
    regioes: [
      { sel: '[data-tour="appnovo.titulo"]', titulo: 'O app', tipo: ['A'], voce: 'Confere o ícone, o nome e a descrição que saíram da entrevista. A etiqueta "novo" marca o app que acabou de ser criado.', claude: 'Escolheu o ícone pelo assunto e escreveu a descrição a partir da sua primeira resposta.' },
      { sel: '[data-tour="appnovo.widget"]', titulo: 'Ver o widget no Início', tipo: ['A'], voce: 'Clica para ir ao Início, onde o app ganhou um widget no topo. Lá você arrasta o widget para onde quiser e puxa as bordas para mudar o tamanho.', claude: 'Criou o widget junto com o app: ele mostra quantas notas a pasta tem, a descrição e as skills.' },
      { sel: '[data-tour="appnovo.notas"]', titulo: 'As notas do app', tipo: ['A', 'C'], voce: 'Vê as notas da pasta do app numa tabela: o nome da nota e até três propriedades em colunas. O cabeçalho mostra a pasta e quantas notas ela tem. Clica no nome de uma nota para abri-la na Memória. Se a pasta ainda está vazia, a tela avisa que o que você capturar e o que a skill trouxer cai aqui.', claude: 'Escreve aqui o que a skill do app traz. É o dado: existe mesmo sem a tela.', como: 'as colunas são as três primeiras propriedades das notas, fora tipo, tags, datas e domínio' },
      { sel: '[data-tour="appnovo.memoria"]', titulo: 'Abrir na Memória', tipo: ['A'], voce: 'Clica para abrir a pasta do app na Memória, com todas as notas e o CLAUDE.md dela.', claude: 'Nada: é um atalho.' },
      { sel: '[data-tour="appnovo.pecas"]', titulo: 'Do que ele é feito', tipo: ['A'], voce: 'Confere as peças: a pasta, esta tela, a skill (ou as skills) e o widget no Início.', claude: 'Criou todas de uma vez quando você pediu o app.' },
      { sel: '[data-tour="appnovo.combinado"]', titulo: 'O que ficou combinado', tipo: ['A', 'C'], voce: 'Relê as respostas da entrevista: o que cada nota guarda, de onde vêm os dados, a tela, o que o Claude faz sozinho, quando roda e o que pede o seu ok.', claude: 'Segue este combinado: roda na frequência escolhida e para antes do que você disse que precisa do seu ok.', como: 'no produto, isto fica no CLAUDE.md da pasta e no SKILL.md da skill' },
      { sel: '[data-tour="appnovo.claude"]', titulo: 'O que o Claude faz aqui', tipo: ['B', 'C'], voce: 'Lê como o app se mantém. Para mudar esta tela, peça o ajuste no chat flutuante: vira uma versão nova, como num artefato.', claude: 'A skill lê o que chega (e-mails, capturas, a agenda) e escreve as notas desta pasta.' },
      { sel: '[data-tour="appnovo.naoexiste"]', titulo: 'App que não existe', tipo: ['A'], voce: 'Este endereço não é de nenhum app seu (no protótipo, um app criado some ao recarregar a página). Clique em "Ver os apps" para voltar à lista.', claude: 'Nada.' },
    ] } }];
