// Artefatos: o meio do caminho entre a nota e o app. Um objeto pronto (página, gráfico, calculadora, linha do tempo, 3D)
// feito a partir de notas, guardado em artefatos/ com uma nota companheira (as propriedades e as anotações).
// Vivo lê as notas toda vez que abre; retrato fica congelado numa data. É o único que pode sair do LifeOS:
// publicar passa por Aprovações, com revisão de privacidade, e sai sempre como retrato. Pode ser promovido a app.
//
// Com a ponte (`ponte.ligada`), os artefatos vêm do cofre: `GET /api/estado` (fatia `artefatos`) pelo cliente
// `clientes/artefatos.js`, que chama `daPonte.carregar`/`daPonte.aplicar`. Cada versão roda na origem isolada
// (`http://127.0.0.1:<portaArtefatos>/v/<slug>/<n>`, `urlDaVersao`), e as ações tipo A vão direto à ponte, com escrita
// otimista. Sem a ponte, fica em memória com os dados de exemplo, como o protótipo.
import { artefatosGerados } from './_volume.js';
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { ARQUIVOS, COMMITS, PASTAS, GAVETAS, P, iso, arquivo, conteudo, registrar, diffLinhas, registrarVivo, registrarRota } from './memoria.js';
import { TIPOS_ENTREGA } from './entregas.js';
import { ACOES, REGRAS } from './agenda.js';
import { documento, docDeNota, docDeTabela } from './artefatos-docs.js';

const LIGADA = ponte.ligada;
const H = 36e5, D = 24 * H, agora = Date.now();
const antes = (ms) => agora - ms;
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// o protótipo vive em 26 nov 2026: as datas por extenso contam a partir dele
const D0 = new Date(2026, 10, 26).getTime();
const meiaNoite = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
// com a ponte, a data é a real
const fixa = (t) => (LIGADA ? new Date(t) : new Date(D0 - Math.round((meiaNoite(Date.now()) - meiaNoite(t)) / D) * D));
export const dataCurta = (t) => { const d = fixa(t); return `${d.getDate()} ${MES[d.getMonth()]}`; };
const dataLonga = (t) => { const d = fixa(t); return `${d.getDate()} ${MES[d.getMonth()]} ${d.getFullYear()}`; };
const isoFixa = (t) => iso(fixa(t).getTime());
const curto = (c) => c.split('/').pop().replace(/\.(md|csv)$/, '');

// ------------------------------------------------------------------ os tipos
export const TIPOS_ART = {
  pagina: ['Página', 'doc'], grafico: ['Gráfico', 'bars'], calculadora: ['Calculadora', 'coins'], linha: ['Linha do tempo', 'route'], '3d': ['3D', 'cubo3'], imagem: ['Imagem', 'image'],
};
export const MODOS = { vivo: ['Vivo', 'lê as notas toda vez que abre'], retrato: ['Retrato', 'congelado numa data: não muda mais'] };
const PASTA = 'artefatos';
PASTAS[PASTA] = ['board', 'Objetos prontos feitos das notas: páginas, gráficos, calculadoras'];
if (!GAVETAS.some((g) => g[0] === PASTA)) GAVETAS.splice(1, 0, [PASTA, 'Artefatos', 'objetos prontos feitos das notas; os únicos que podem sair do LifeOS', [PASTA]]);
TIPOS_ENTREGA.artefato ??= ['Artefatos', 'board'];
ACOES['/publicar-artefato'] ??= { tipo: 'publicar', acao: 'Publicar por link', verbo: 'publicar', conector: 'link do LifeOS (só leitura)', ic: 'globe', cls: 'feito', perm: 'Compartilhar: sempre requer aprovação', memoria: [] };
if (!REGRAS.some((r) => r[0].startsWith('Compartilhar'))) REGRAS.push(['Compartilhar um artefato', 'sempre requer', 'perigo']);

// ------------------------------------------------------------------ as notas de onde os artefatos de exemplo saem (as que faltavam no cofre)
function notaPronta(c, txt, props, { quando, autor = 'v', via = '', msg = 'nota criada' }) {
  if (arquivo(c)) return arquivo(c);
  const a = { c, txt, linhas: txt.split('\n').length, bytes: new Blob([txt]).size, quando, autor, via, msg, props };
  ARQUIVOS.push(a);
  return a;
}
if (!LIGADA) notaPronta('casa/apartamentos.md', `# Apartamentos que visitamos

O contrato do Ed. Aurora vence em dezembro. Antes de renovar, visitamos dois apartamentos de dois quartos perto do metrô. Teto de moradia: R$ 4.600 por mês ([[financas/contas-fixas.md]]).

| Bairro | Aluguel | Condomínio | Total | Área | Vaga | Metrô | Nota da Ana |
|---|---|---|---|---|---|---|---|
| Pinheiros (Ed. Aurora, onde moramos) | R$ 3.800 | R$ 742 | R$ 4.542 | 68 m² | 1 | 8 min a pé | 5 |
| Vila Madalena | R$ 3.500 | R$ 820 | R$ 4.320 | 74 m² | — | 15 min | 3 |
| Perdizes | R$ 3.200 | R$ 610 | R$ 3.810 | 62 m² | 1 | 22 min (ônibus) | 4 |

- **Pinheiros:** onde moramos. Ficamos: a renovação com a Imobiliária Lar tem reajuste de 4,1%.
- **Vila Madalena:** o maior, mas tem bar embaixo e barulho à noite.
- **Perdizes:** o mais barato, sem varanda e longe do metrô.

Decidimos com a [[pessoas/ana.md]]. A comparação lado a lado é o artefato [[artefatos/Comparar apartamentos.md]].
`, [P('tipo', 'texto', 'comparacao'), P('tags', 'lista', ['casa', 'apartamento']), P('decisao', 'texto', 'renovar o Ed. Aurora'), P('teto', 'numero', 4600), P('dominio', 'texto', 'casa'),
  P('criada', 'data', '2026-11-08'), P('atualizada', 'data', '2026-11-14')], { quando: antes(12 * D), msg: 'decidimos renovar o Ed. Aurora' });
if (!LIGADA) notaPronta(`${PASTA}/CLAUDE.md`, `# Artefatos

- Um artefato é **feito de notas** e nunca é a fonte de nada: o dado continua na nota. Se uma nota muda, o artefato vivo muda junto.
- Cada artefato tem uma nota companheira aqui, com as propriedades (tipo, modo, versão, de onde saiu) e as suas anotações.
- **Vivo** lê as notas toda vez que abre. **Retrato** fica congelado numa data. Publicar sempre gera um retrato.
- Ajuste pedido vira uma versão nova; a anterior continua guardada.
- Publicar é agir fora do LifeOS: passa por Aprovações, com revisão de privacidade. Tire caminhos de notas, preços e nomes de terceiros que não forem o assunto.
- Quando um artefato é aberto toda semana e as notas dele se repetem no mesmo formato, proponha promover a app.
`, [P('tipo', 'texto', 'regras'), P('tags', 'lista', ['regras']), P('escopo', 'texto', 'artefatos/'), P('lido_por', 'texto', 'Claude Code, antes de trabalhar aqui'),
  P('criada', 'data', '2026-11-08'), P('atualizada', 'data', '2026-11-20')], { quando: antes(6 * D), msg: 'regras dos artefatos' });

// ------------------------------------------------------------------ os artefatos
const V = (n, quando, autor, nota, v) => ({ n, quando, autor, nota, v: v ?? n });
const DIAS_DIARIO = Array.from({ length: 15 }, (_, k) => `diario/2026-11-${String(12 + k).padStart(2, '0')}.md`);
export const ARTEFATOS = LIGADA ? [] : [
  { id: 'apartamentos', titulo: 'Comparar apartamentos', tipo: 'pagina', dominio: 'casa', feito: 'pedido seu', fixado: true, modo: 'retrato', retratoEm: antes(12 * D),
    descricao: 'Renovar o Ed. Aurora ou mudar: o apartamento de hoje e os dois que visitamos, lado a lado, contra o teto de moradia, com a nota da Ana.',
    fontes: ['casa/apartamentos.md', 'pessoas/ana.md', 'financas/contas-fixas.md'],
    versoes: [V(1, antes(16 * D), 'c', 'primeira versão, a partir das visitas'), V(2, antes(15 * D), 'v', 'pedi para pôr a nota da Ana'), V(3, antes(12 * D), 'c', 'marquei a decisão (ficar) e congelei')],
    compartilhado: { link: 'lifeos.link/a/k7p2qe', com: 'Ana', desde: antes(12 * D), versao: 3, vistas: 6, expira: null } },
  { id: 'gastos-novembro', titulo: 'Gastos de novembro', tipo: 'grafico', dominio: 'financas', feito: '/check-financas', fixado: true, modo: 'vivo',
    descricao: 'Quanto foi para cada categoria do mês, contra a meta. Atualiza sozinho a cada fechamento da semana.',
    fontes: ['financas/2026-11.md', 'financas/2026-10.md'],
    versoes: [V(1, antes(7 * D), 'c', 'gerado no fechamento da semana 46'), V(2, antes(5 * D), 'v', 'pedi a meta de cada categoria no gráfico')] },
  { id: 'guardar-lisboa', titulo: 'Quanto guardar para Lisboa', tipo: 'calculadora', dominio: 'financas', feito: 'pedido seu', fixado: true, modo: 'vivo',
    descricao: 'Mexa no quanto guarda por mês e veja quando chega na meta da viagem. Lê a meta e o que já está guardado.',
    fontes: ['financas/metas.md', 'viagens/lisboa-2027.md'],
    versoes: [V(1, antes(4 * D), 'c', 'a calculadora, lendo a meta e o que já foi guardado')] },
  { id: 'lisboa-roteiro', titulo: 'Lisboa em 14 dias', tipo: 'linha', dominio: 'lazer', feito: 'pedido seu', modo: 'vivo',
    descricao: 'O roteiro de 12 a 26 de março, dia a dia, para combinar com a Ana.',
    fontes: ['viagens/lisboa-2027.md', 'viagens/documentos.md', 'pessoas/ana.md'],
    versoes: [V(1, antes(3 * D), 'c', 'Lisboa e Porto'), V(2, antes(2 * D), 'v', 'pedi para incluir Sintra e Cascais')] },
  { id: 'humor-treino', titulo: 'Humor e treino', tipo: 'grafico', dominio: 'saude', feito: '/diario', modo: 'vivo',
    descricao: 'O humor de cada dia do diário, separando os dias com e sem treino. Saiu do padrão que o /diario achou.',
    fontes: ['diario/padroes.md', 'ideias/Dias com treino melhoram meu humor.md', ...DIAS_DIARIO],
    versoes: [V(1, antes(2 * D), 'c', 'feito a partir de 15 entradas do diário')] },
  { id: 'habitos-3d', titulo: 'Hábitos do ano em 3D', tipo: '3d', dominio: 'saude', feito: '/revisar-habitos', modo: 'vivo',
    descricao: 'As 52 semanas do ano em colunas: quanto mais alta, mais hábitos feitos no dia. Arraste para girar.',
    fontes: ['habitos/2026-11.md', 'habitos/2026-10.md', 'habitos/sequencias.md'],
    versoes: [V(1, antes(6 * D), 'c', 'o ano em 3D, uma coluna por dia')] },
  { id: 'preco-passagem', titulo: 'Preço da passagem GRU → LIS', tipo: 'grafico', dominio: 'lazer', feito: 'Vigia de passagens', modo: 'vivo',
    descricao: 'Cada leitura da Vigia de passagens, contra o seu teto de R$ 3.600. Ganha uma versão a cada leitura nova.',
    fontes: ['viagens/precos.csv', 'viagens/lisboa-2027.md'],
    versoes: [V(1, antes(72 * H), 'c', 'as 2 primeiras leituras'), V(2, antes(48 * H), 'c', '2 leituras novas'), V(3, antes(24 * H), 'c', '2 leituras novas'), V(4, antes(3.5 * H), 'c', 'R$ 3.480: o menor preço em 30 dias')] },
  { id: 'proposta-atlas', titulo: 'Proposta Atlas · uma página', tipo: 'pagina', dominio: 'trabalho', feito: 'pedido seu', modo: 'retrato', retratoEm: antes(20 * H),
    descricao: 'A proposta para a Atlas Engenharia em uma página: três opções de escopo, a do meio recomendada.',
    fontes: ['trabalho/proposta-cliente.md', 'trabalho/reunioes/2026-11-24-kickoff.md', 'ideias/Proposta boa cabe em uma página.md'],
    versoes: [V(1, antes(28 * H), 'c', 'rascunho a partir da nota da proposta'), V(2, antes(20 * H), 'v', 'limpei e congelei para mandar ao cliente')] },
];
if (!LIGADA) for (const g of artefatosGerados(392, ARQUIVOS.map((x) => x.c))) { // o volume (dados/_volume.js): cada um feito de uma nota
  const t0 = antes(g.dias * D);
  ARTEFATOS.push({ id: g.id, titulo: g.titulo, tipo: g.tipo, dominio: g.dominio, feito: g.feito, modo: g.modo, ...(g.modo === 'retrato' ? { retratoEm: t0 } : {}), descricao: g.descricao, fontes: g.fontes, gerador: { kind: 'nota', c: g.fontes[0] },
    versoes: Array.from({ length: g.versoes }, (_, k) => V(k + 1, t0 - (g.versoes - 1 - k) * 2 * D, k ? 'v' : 'c', k ? 'pedi um ajuste' : 'primeira versão, a partir da nota')) });
}
for (const a of ARTEFATOS) { a.nota = `${PASTA}/${a.titulo}.md`; a.criado = a.versoes[0].quando; a.historico ||= []; a.livre ||= ''; }
if (!LIGADA) {
  ARTEFATOS.find((a) => a.id === 'apartamentos').historico.push({ quando: antes(12 * D), txt: 'publicado por link para a Ana (aprovado por você)' });
  ARTEFATOS.find((a) => a.id === 'apartamentos').livre = '- A Ana abriu 6 vezes. Decidimos ficar e renovar no dia seguinte.';
  ARTEFATOS.find((a) => a.id === 'gastos-novembro').livre = '- Lazer passou da meta por causa do show. Em dezembro volta para R$ 500.';
}

export const artefato = (id) => ARTEFATOS.find((a) => a.id === id) || null;
export const artefatoDaNota = (c) => ARTEFATOS.find((a) => a.nota === c)
  || (LIGADA && /^artefatos\/[a-z0-9-]+\/?$/.test(String(c)) ? artefato(String(c).split('/')[1]) : null) || null; // a rota `memoria/artefatos/<slug>` das entregas
export const ultima = (a) => a.versoes[a.versoes.length - 1];
/** A execução que está publicando o artefato agora (esperando o seu ok ou terminando), se houver. */
// com a ponte: os pedidos feitos desta tela (a execução não sabe de qual artefato é) e a aprovação pendente que a ponte achou
const PEDIDOS = new Map(); // `<fluxo>:<slug>` → a execução (a provisória vira a da ponte no mesmo objeto)
const doPedido = (fluxo, a, estados) => { const r = PEDIDOS.get(`${fluxo}:${a.id}`); return r && estados.includes(r.estado) ? r : null; };
export const publicando = (a) => {
  if (!LIGADA) return loja.execucoes.find((r) => r.artId === a.id && r.fluxo === '/publicar-artefato' && ['fila', 'rodando', 'aguardando'].includes(r.estado)) || null;
  if (a.esperando) return loja.exec(a.esperando.execucao) || { id: a.esperando.execucao, estado: 'aguardando', publicarCom: a.esperando.com, fluxo: '/publicar-artefato' };
  return doPedido('/publicar-artefato', a, ['fila', 'rodando', 'aguardando']);
};
export const ajustando = (a) => (LIGADA ? doPedido('/ajustar-artefato', a, ['fila', 'rodando'])
  : loja.execucoes.find((r) => r.artId === a.id && r.fluxo === '/ajustar-artefato' && ['fila', 'rodando'].includes(r.estado)) || null);
/** Os artefatos, do mais recente para o mais antigo (fixados primeiro). */
export const artefatos = () => [...ARTEFATOS].sort((x, y) => (!!y.fixado - !!x.fixado) || ultima(y).quando - ultima(x).quando);
/** As notas que incorporam o artefato com ![[…]] */
export const incorporadoEm = (a) => ARQUIVOS.filter((x) => x.c !== a.nota && x.c.endsWith('.md') && conteudo(x, loja).includes(`![[${a.nota}`)).map((x) => x.c);

// ------------------------------------------------------------------ o documento de cada artefato (o HTML que roda numa caixa isolada)
let renderNota = (c) => `<pre>${String(conteudo(arquivo(c) || { txt: '' }, loja)).replace(/[&<]/g, (m) => (m === '&' ? '&amp;' : '&lt;'))}</pre>`;
/** A página da Memória passa o seu leitor de markdown, para a nota virar página com a mesma cara. */
export const definirRenderNota = (fn) => { renderNota = fn; };
const linhasDaTabela = (pasta, k) => ARQUIVOS.filter((x) => x.c.startsWith(pasta + '/') && !x.c.slice(pasta.length + 1).includes('/') && typeof x.props?.find((p) => p.k === k)?.v === 'number')
  .map((x) => ({ rotulo: curto(x.c), valor: x.props.find((p) => p.k === k).v })).sort((x, y) => x.rotulo.localeCompare(y.rotulo, 'pt', { numeric: true }));
/** O HTML completo do artefato. `versao` = n da versão (null = a última); `publico` = a versão que sai do LifeOS. */
export function docDe(a, { tema = 'escuro', versao = null, publico = false } = {}) {
  const ver = versao ? a.versoes.find((x) => x.n === versao) || ultima(a) : ultima(a);
  const retratoDe = a.modo === 'retrato' || publico ? dataLonga(a.retratoEm || Date.now()) : null;
  const fontes = publico ? [] : a.fontes;
  const g = a.gerador;
  try {
    if (g?.kind === 'tabela') return docDeTabela({ titulo: a.titulo, coluna: g.coluna, linhas: linhasDaTabela(g.pasta, g.coluna), tema, publico, fontes: [g.pasta + '/'] });
    if (g?.kind === 'nota' || g?.kind === 'pedido') {
      const html = g.kind === 'nota' ? renderNota(g.c) : `<p>${String(g.texto).replace(/[&<]/g, (m) => (m === '&' ? '&amp;' : '&lt;'))}</p>` + a.fontes.map((c) => `<h2>${curto(c)}</h2>${renderNota(c)}`).join('');
      return docDeNota({ titulo: a.titulo, html, tema, publico, fontes });
    }
    return documento(a.id, { tema, versao: ver.v ?? null, publico, retratoDe });
  } catch (err) {
    console.warn('artefato', a.id, err);
    return `<!doctype html><html><body style="font:14px system-ui;padding:24px;background:${tema === 'claro' ? '#fff' : '#0d1117'};color:${tema === 'claro' ? '#1f2328' : '#f0f6fc'}">Não deu para montar este artefato.</body></html>`;
  }
}

// ------------------------------------------------------------------ a nota companheira (viva: muda quando o artefato muda)
const quemV = (x) => (x.autor === 'c' ? 'Claude' : 'você');
function textoDaNota(art) {
  if (typeof art.corpo === 'string') return art.corpo; // com a ponte, depois de abrir: o corpo de verdade da nota companheira
  const p = publicando(art), c = art.compartilhado;
  return `# ${art.titulo}

${art.descricao}

## Feito de
${art.fontes.slice(0, 8).map((f) => `- [[${f}]]`).join('\n')}${art.fontes.length > 8 ? `\n- e mais ${art.fontes.length - 8} entradas do diário` : ''}

## Versões
${[...art.versoes].reverse().map((x) => `- **v${x.n}** · ${dataCurta(x.quando)} · ${quemV(x)}: ${x.nota}`).join('\n')}

## Compartilhado
${c ? `- Link só de leitura para ${c.com}, desde ${dataCurta(c.desde)}: \`${c.link}\` · ${c.vistas} ${c.vistas === 1 ? 'visita' : 'visitas'}. Saiu como retrato da v${c.versao}.`
    : p ? `- Esperando o seu ok em Aprovações para sair por link${p.publicarCom ? ` para ${p.publicarCom}` : ''}.`
      : '- Não sai do LifeOS. Para compartilhar, use **Publicar**: passa por Aprovações, com revisão de privacidade.'}
${art.historico.length ? '\n' + art.historico.map((h) => `- ${dataCurta(h.quando)}: ${h.txt}`).join('\n') + '\n' : ''}
## Anotações
${art.livre || '*Nada ainda. Escreva aqui o que quiser lembrar sobre este artefato.*'}
`;
}
const linkFeito = (f) => (f === 'pedido seu' ? P('feito_por', 'texto', f) : P('feito_por', 'link', f, f.startsWith('/') ? 'skills/' + f.slice(1) : 'rotinas/' + f.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-')));
function propsDe(art) {
  return [P('tipo', 'texto', 'artefato'), P('tags', 'lista', ['artefato', TIPOS_ART[art.tipo][0].toLowerCase()]), P('formato', 'texto', TIPOS_ART[art.tipo][0].toLowerCase()),
    P('modo', 'texto', art.modo), P('versao', 'numero', ultima(art).n), linkFeito(art.feito), P('fontes', 'numero', art.fontes.length),
    P('compartilhado', 'caixa', !!art.compartilhado), P('dominio', 'texto', art.dominio), P('criada', 'data', isoFixa(art.criado)), P('atualizada', 'data', isoFixa(ultima(art).quando))];
}
function nota(art) {
  let a = arquivo(art.nota);
  if (a && !a.props) a.props = [];
  if (!a) {
    const u = ultima(art);
    a = notaPronta(art.nota, '', propsDe(art), { quando: u.quando, autor: u.autor, via: u.autor === 'c' ? (art.feito === 'pedido seu' ? '/artefato' : art.feito) : '', msg: `v${u.n}: ${u.nota}` });
  }
  return a;
}
// as propriedades acompanham o artefato (sem apagar uma que você tenha posto à mão)
function sincronizar(art) {
  const a = nota(art), novas = propsDe(art);
  for (const p of novas) { const x = a.props.find((y) => y.k === p.k); if (x) { if (['modo', 'versao', 'compartilhado', 'atualizada'].includes(p.k)) x.v = p.v; } else a.props.push(p); }
  a.txt = textoDaNota(art); a.linhas = a.txt.split('\n').length; a.bytes = new Blob([a.txt]).size;
}
registrarVivo((c) => c.startsWith(PASTA + '/') && !c.endsWith('CLAUDE.md') && !!artefatoDaNota(c), (a) => textoDaNota(artefatoDaNota(a.c)));
ARTEFATOS.forEach(sincronizar);

// o que muda num artefato entra no histórico da nota companheira (como seu ou do Claude)
function anotar(art, msg, linhas, comoClaude = null) {
  sincronizar(art);
  const k = registrar(art.nota, msg, linhas);
  if (comoClaude) { Object.assign(k, { autor: 'c', via: comoClaude.via, exec: comoClaude.exec }); Object.assign(arquivo(art.nota), { autor: 'c', via: comoClaude.via, exec: comoClaude.exec }); }
  loja.avisar();
}

// ------------------------------------------------------------------ as skills dos artefatos: fazer, ajustar, publicar
loja.FLUXOS['/artefato'] ??= { modelo: 'Sonnet', esforco: 'médio', custo: 0.05, etapas: [
  { id: 'ctx', nome: 'Ler as notas', dur: 2, deps: [], log: ['$ claude -p "/artefato" --model sonnet', 'artefatos/CLAUDE.md', 'as notas de onde ele sai'] },
  { id: 'forma', nome: 'Escolher a forma', dur: 2, deps: ['ctx'], log: ['página, gráfico, calculadora, linha do tempo ou 3D'] },
  { id: 'monta', nome: 'Montar o artefato', dur: 4, deps: ['forma'], log: ['um arquivo HTML, sem nada de fora', 'lê os dados das notas (vivo)'] },
  { id: 'confere', nome: 'Conferir nos dois temas', dur: 2, deps: ['monta'], log: ['claro e escuro · celular e computador'] },
  { id: 'escreve', nome: 'Guardar em artefatos/', dur: 1, deps: ['confere'], log: ['+ artefatos/'] },
] };
loja.FLUXOS['/ajustar-artefato'] ??= { modelo: 'Sonnet', esforco: 'médio', custo: 0.03, etapas: [
  { id: 'ctx', nome: 'Ler a versão atual', dur: 2, deps: [], log: ['$ claude -p "/ajustar-artefato" --model sonnet'] },
  { id: 'ajusta', nome: 'Aplicar o ajuste', dur: 4, deps: ['ctx'], log: ['a versão anterior continua guardada'] },
  { id: 'confere', nome: 'Conferir nos dois temas', dur: 2, deps: ['ajusta'], log: ['claro e escuro · celular e computador'] },
] };
loja.FLUXOS['/publicar-artefato'] ??= { modelo: 'Sonnet', esforco: 'médio', custo: 0.02, revisar: true, etapas: [ // revisar: sair do LifeOS sempre passa pela revisão de privacidade, mesmo pedido por você
  { id: 'ctx', nome: 'Ler o artefato', dur: 2, deps: [], log: ['$ claude -p "/publicar-artefato" --model sonnet', 'artefatos/CLAUDE.md'] },
  { id: 'privacidade', nome: 'Revisão de privacidade', dur: 3, deps: ['ctx'], log: ['tira caminhos de notas, preços e nomes de terceiros', 'confere o que mais aparece na tela'] },
  { id: 'retrato', nome: 'Gerar o retrato', dur: 2, deps: ['privacidade'], log: ['congela os dados de hoje: o link não lê mais as notas'] },
  { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['retrato'], aprova: 'Publicar por link', log: ['parado: compartilhar sempre exige aprovação'] },
  { id: 'publica', nome: 'Publicar o link', dur: 2, deps: ['aprova'], log: ['link só de leitura criado', 'você pode revogar quando quiser'] },
] };
registrarRota('/artefato', 'memoria/artefatos');

const RETIRAR = {
  'lisboa-roteiro': ['os preços da passagem e da hospedagem', 'a linha "vai comigo"', 'os caminhos das notas de onde ele saiu'],
  apartamentos: ['o nome do prédio e o número do apartamento', 'os caminhos das notas de onde ele saiu'],
  'proposta-atlas': ['as anotações internas da proposta', 'os caminhos das notas de onde ele saiu'],
};
const retirar = (art) => RETIRAR[art.id] || ['os caminhos das notas de onde ele saiu', 'nomes de pessoas que não são o assunto'];
function revisao(art, com, expira) {
  return `Artefato: ${art.titulo} (v${ultima(art).n}, sai como retrato de hoje)
Para: ${com} · por link, só leitura
Validade: ${expira || 'sem prazo'} (você pode revogar antes)

O que vai: ${art.descricao.split(/\.\s/)[0].replace(/\.$/, '').replace(/^./, (m) => m.toLowerCase())}.
O que eu tirei:
${retirar(art).map((x) => `- ${x}`).join('\n')}
O que nunca sai: as notas, o resto da memória, o seu e-mail.`;
}

/** Pede ao Claude um artefato novo. `gerador`: { kind: 'nota', c } | { kind: 'tabela', pasta, coluna } | { kind: 'pedido', texto }. Devolve a execução. */
export function criarArtefato({ titulo, tipo = 'pagina', fontes = [], gerador, descricao = '', dominio = null }) {
  const t = String(titulo || '').trim() || 'Artefato sem nome';
  if (LIGADA) { // a skill /artefato escreve artefatos/<slug>/v1.html e artefato.md; a galeria vê pela ponte
    const de = gerador?.kind === 'tabela' ? `a coluna ${gerador.coluna} das notas de ${gerador.pasta}/` : fontes.map((c) => `[[${c}]]`).join(', ');
    const pedido = `/artefato ${descricao || t} (forma: ${TIPOS_ART[tipo]?.[0] || 'a que servir'}${de ? `; feito de: ${de}` : ''}${gerador?.kind === 'pedido' || !descricao ? '' : `; título: ${t}`})`;
    const r = loja.criar(pedido, { modelo: 'Sonnet', origem: 'voce', contexto: gerador?.kind === 'tabela' ? [gerador.pasta + '/'] : fontes });
    r.titulo = 'Artefato: ' + (t.length > 48 ? t.slice(0, 46) + '…' : t);
    return r;
  }
  const r = loja.criar('/artefato ' + t, { modelo: 'Sonnet' });
  r.titulo = 'Artefato: ' + (t.length > 48 ? t.slice(0, 46) + '…' : t);
  r.artPedido = { titulo: t, tipo, fontes, gerador, descricao, dominio };
  if (dominio) r.dominio = dominio;
  return r;
}
loja.registrarEntrega('/artefato', (r) => {
  const p = r.artPedido || { titulo: r.titulo.replace(/^\/artefato\s*|^Artefato:\s*/, '') || 'Artefato', tipo: 'pagina', fontes: [], gerador: { kind: 'pedido', texto: r.titulo } };
  let id = p.titulo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'artefato', k = 2;
  while (artefato(id)) id = id.replace(/-\d+$/, '') + '-' + k++;
  let titulo = p.titulo, n = 2; while (arquivo(`${PASTA}/${titulo}.md`)) titulo = `${p.titulo} ${n++}`;
  const fontes = p.fontes.length ? p.fontes : p.gerador?.kind === 'tabela' ? [p.gerador.pasta + '/'] : [];
  const art = { id, titulo, tipo: p.tipo, dominio: p.dominio, feito: 'pedido seu', modo: 'vivo', fixado: false, fontes: fontes.filter((c) => arquivo(c)),
    descricao: p.descricao || (p.gerador?.kind === 'tabela' ? `A coluna ${p.gerador.coluna} das notas de ${p.gerador.pasta}/, em gráfico.` : p.gerador?.kind === 'nota' ? `A nota ${curto(p.gerador.c)} como uma página pronta para mostrar.` : 'Feito a partir do seu pedido.'),
    gerador: p.gerador, versoes: [V(1, Date.now(), 'c', 'primeira versão')], historico: [], livre: '', nota: `${PASTA}/${titulo}.md`, criado: Date.now(), exec: r.id };
  ARTEFATOS.push(art);
  sincronizar(art);
  Object.assign(arquivo(art.nota), { autor: 'c', via: '/artefato', exec: r.id, msg: 'v1: primeira versão', quando: Date.now() });
  r.artId = id; r.arquivos = [art.nota];
  return { tipo: 'artefato', artefato: id, titulo: `Pronto: ${titulo}`, resumo: `${TIPOS_ART[art.tipo][0]} feito de ${art.fontes.length || 'nenhuma'} ${art.fontes.length === 1 ? 'nota' : 'notas'} · vivo, fica só no LifeOS`,
    md: `## O que eu fiz\n${art.descricao}\n\n## De onde saiu\n${art.fontes.map((c) => `- [[${c}]]`).join('\n') || '- Do seu pedido, sem nota de origem.'}\n\n## Como fica\n- **Vivo:** quando as notas mudarem, ele muda junto. Para congelar como está, use **Congelar**.\n- Não sai do LifeOS. Para mandar a alguém, use **Publicar**: passa por Aprovações.`,
    onde: [['Abrir o artefato', 'memoria/' + art.nota], ['A galeria', 'memoria/artefatos']] };
});

/** Pede um ajuste: vira uma versão nova quando o Claude termina. */
export function pedirAjuste(art, texto) {
  const t = String(texto || '').trim(); if (!t) return null;
  if (LIGADA) { // a skill /ajustar-artefato escreve a vN+1 (nunca sobrescreve); a versão nova chega pelo `muda` de artefatos
    const n = ultima(art).n;
    const r = loja.criar(`/ajustar-artefato ${art.id}: ${t}`, { modelo: 'Sonnet', origem: 'voce', contexto: [art.nota, `${PASTA}/${art.id}/v${n}.html`] });
    r.titulo = `Ajustar: ${art.titulo}`;
    PEDIDOS.set(`/ajustar-artefato:${art.id}`, r); loja.avisar();
    return r;
  }
  const r = loja.criar('/ajustar-artefato ' + art.titulo, { modelo: 'Sonnet' });
  r.titulo = `Ajustar: ${art.titulo}`; r.artId = art.id; r.ajuste = t; r.dominio = art.dominio;
  loja.avisar();
  return r;
}
loja.registrarEntrega('/ajustar-artefato', (r) => {
  const art = artefato(r.artId); if (!art) return { tipo: 'problema', titulo: 'Artefato não encontrado', resumo: 'ele saiu do cofre', md: '## O que houve\nO artefato não está mais em artefatos/.', onde: [['A galeria', 'memoria/artefatos']] };
  const n = ultima(art).n + 1;
  art.versoes.push({ n, quando: Date.now(), autor: 'c', nota: r.ajuste, v: ultima(art).v, exec: r.id });
  anotar(art, `v${n}: ${r.ajuste}`, [`-versao: ${n - 1}`, `+versao: ${n}`, `+- **v${n}** · ${dataCurta(Date.now())} · Claude: ${r.ajuste}`], { via: '/ajustar-artefato', exec: r.id });
  r.arquivos = [art.nota];
  return { tipo: 'artefato', artefato: art.id, titulo: `Ajustado: ${art.titulo} (v${n})`, resumo: `“${r.ajuste.slice(0, 70)}” · a v${n - 1} continua guardada`,
    md: `## O que mudou\n- ${r.ajuste}\n\n## As versões\nA **v${n}** é a atual. As anteriores continuam guardadas: abra o artefato e escolha a versão para comparar.`,
    onde: [['Abrir o artefato', 'memoria/' + art.nota], ['A galeria', 'memoria/artefatos']] };
});

/** Vivo → retrato (congela os dados de hoje) ou retrato → vivo (volta a ler as notas, numa versão nova). */
export function alternarModo(art) {
  if (LIGADA) {
    const antes = { modo: art.modo, retratoEm: art.retratoEm };
    const vivo = art.modo !== 'vivo';
    Object.assign(art, { modo: vivo ? 'vivo' : 'retrato', retratoEm: vivo ? null : Date.now() }); sincronizar(art); loja.avisar();
    naPonte(`/api/artefatos/${encodeURIComponent(art.id)}/modo`, { vivo }, () => { Object.assign(art, antes); sincronizar(art); }, vivo ? 'Não deu para atualizar o artefato' : 'Não deu para congelar o artefato');
    return vivo ? `Atualizado com as notas de hoje: virou a v${ultima(art).n + 1}, viva.` : `Congelado como retrato de ${dataLonga(Date.now())}. Não muda mais quando as notas mudarem.`;
  }
  if (art.modo === 'vivo') {
    art.modo = 'retrato'; art.retratoEm = Date.now();
    anotar(art, `congelei ${art.titulo} como retrato`, ['-modo: vivo', '+modo: retrato']);
    return `Congelado como retrato de ${dataLonga(Date.now())}. Não muda mais quando as notas mudarem.`;
  }
  art.modo = 'vivo'; art.retratoEm = null;
  const n = ultima(art).n + 1;
  art.versoes.push({ n, quando: Date.now(), autor: 'v', nota: 'voltou a ser vivo, com as notas de hoje', v: ultima(art).v });
  anotar(art, `${art.titulo} voltou a ser vivo (v${n})`, ['-modo: retrato', '+modo: vivo', `+versao: ${n}`]);
  return `Atualizado com as notas de hoje: virou a v${n}, viva.`;
}
export function fixar(art) {
  art.fixado = !art.fixado; loja.avisar();
  if (LIGADA) naPonte(`/api/artefatos/${encodeURIComponent(art.id)}/fixar`, { fixado: art.fixado }, () => { art.fixado = !art.fixado; }, 'Não deu para fixar o artefato');
  return art.fixado;
}

/** Publicar por link: o Claude faz a revisão de privacidade e para em Aprovações. Devolve a execução. */
export function publicar(art, { com = 'quem tiver o link', expira = null } = {}) {
  const ja = publicando(art); if (ja) return ja;
  if (LIGADA) { // /publicar-artefato faz a revisão e chama mcp__lifeos__publicar_artefato, que sempre para em Aprovações
    const r = loja.criar(`/publicar-artefato ${art.id} · para: ${com} · validade: ${expira || 'sem prazo'}`, { modelo: 'Sonnet', origem: 'voce', contexto: [art.nota, `${PASTA}/${art.id}/v${ultima(art).n}.html`] });
    r.titulo = `Publicar: ${art.titulo}`; r.publicarCom = com; r.artId = art.id; // Aprovações mostra a prévia pelo artId
    PEDIDOS.set(`/publicar-artefato:${art.id}`, r); loja.avisar();
    return r;
  }
  const r = loja.criar('/publicar-artefato ' + art.titulo, { modelo: 'Sonnet' });
  r.titulo = `Publicar: ${art.titulo}`; r.artId = art.id; r.publicarCom = com; r.publicarAte = expira; r.dominio = art.dominio;
  r.etapas.find((e) => e.aprova).aprova = `Publicar por link: ${art.titulo}`;
  r.rascunho = revisao(art, com, expira);
  sincronizar(art); loja.avisar();
  return r;
}
const entregaPublicar = (r) => {
  const art = artefato(r.artId) || { titulo: r.titulo, nota: '', id: '' };
  return { tipo: 'artefato', artefato: art.id, titulo: `Pronto para publicar: ${art.titulo}`, resumo: `falta o seu ok · revisão de privacidade feita · para ${r.publicarCom || 'quem tiver o link'}`,
    md: `## O que vai sair\nUm **retrato** de ${art.titulo}, só de leitura, por link. Ele não lê mais as suas notas depois de publicado.\n\n## O que eu tirei antes\n${retirar(art).map((x) => `- ${x}`).join('\n')}\n\n## O que nunca sai\nAs notas, o resto da memória e o seu e-mail.\n\n## Depois\nVocê pode revogar o link quando quiser, na página do artefato.`,
    onde: [['Revisar em Aprovações', 'aprovacoes/' + r.id], ['Abrir o artefato', 'memoria/' + art.nota]] };
};
loja.registrarEntrega('/publicar-artefato', entregaPublicar);
export function revogar(art) {
  const c = art.compartilhado; if (!c) return;
  if (LIGADA) { // despublicar é tipo A (o clique é o ok): apaga só o gist que a ponte criou
    art.compartilhado = null; sincronizar(art); loja.avisar();
    naPonte(`/api/artefatos/${encodeURIComponent(art.id)}/despublicar`, {}, () => { art.compartilhado = c; sincronizar(art); }, 'Não deu para revogar o link');
    return;
  }
  art.compartilhado = null; art.historico.push({ quando: Date.now(), txt: `link revogado (era para ${c.com}, ${c.vistas} visitas)` });
  anotar(art, `revoguei o link de ${art.titulo}`, ['-compartilhado: true', '+compartilhado: false', `-link: ${c.link}`]);
}
// quando a publicação aprovada termina, o link passa a existir; recusada, nada sai
function aplicarPublicacoes() {
  for (const r of loja.execucoes) {
    if (r.fluxo !== '/publicar-artefato' || r.aplicado || !['feito', 'cancelado'].includes(r.estado)) continue;
    r.aplicado = true;
    const art = artefato(r.artId); if (!art) continue;
    if (r.estado === 'cancelado') { art.historico.push({ quando: Date.now(), txt: r.decisao?.tipo === 'recusado' ? 'publicação recusada por você: nada saiu' : 'publicação cancelada' }); sincronizar(art); continue; }
    const link = 'lifeos.link/a/' + (parseInt(r.id, 10) * 48271).toString(36).slice(-6);
    art.compartilhado = { link, com: r.publicarCom || 'quem tiver o link', desde: r.fim || Date.now(), versao: ultima(art).n, vistas: 0, expira: r.publicarAte };
    art.historico.push({ quando: r.fim || Date.now(), txt: `publicado por link para ${art.compartilhado.com} (aprovado por você)` });
    anotar(art, `publiquei ${art.titulo} por link`, ['-compartilhado: false', '+compartilhado: true', `+link: ${link}`], { via: '/publicar-artefato', exec: r.id });
    if (r.entrega) Object.assign(r.entrega, { titulo: `Publicado: ${art.titulo}`, resumo: `link só de leitura para ${art.compartilhado.com} · você pode revogar quando quiser`,
      md: `## O link\n\`${link}\`\n\nSó de leitura. É um retrato da v${art.compartilhado.versao}: não lê mais as suas notas.\n\n## O que eu tirei antes\n${retirar(art).map((x) => `- ${x}`).join('\n')}\n\n## Para tirar do ar\nAbra o artefato e use **Revogar o link**.`,
      onde: [['Abrir o artefato', 'memoria/' + art.nota], ['A galeria', 'memoria/artefatos']] });
  }
}
loja.em('muda', aplicarPublicacoes);

/** Escreve ![[artefato]] no fim de uma nota: o artefato passa a aparecer dentro dela. */
export function incorporar(art, c) {
  const a = arquivo(c); if (!a || c === art.nota) return false;
  const ant = conteudo(a, loja); if (ant.includes(`![[${art.nota}`)) return false;
  a.txt = ant.replace(/\s*$/, '\n') + `\n![[${art.nota}]]\n`; a.editada = true;
  if (LIGADA) naPonte(`/api/artefatos/${encodeURIComponent(art.id)}/incorporar`, { nota: c }, () => { a.txt = ant; }, 'Não deu para incorporar o artefato');
  registrar(c, `incorporei o artefato ${art.titulo}`, diffLinhas(ant, a.txt)); loja.avisar();
  return true;
}
/**
 * O "Promover a app": o pedido que abre a entrevista do /spec-plan com o artefato como ponto de partida (o Claude lê o
 * artefato e as notas de onde ele saiu antes de perguntar).
 */
export const pedidoDeApp = (art) => {
  const fontes = [...new Set((art.fontes || []).map((c) => c.split('/')[0]))].slice(0, 3);
  return `${art.titulo}: um app a partir do artefato "${art.titulo}" (artefatos/${art.id}/)${fontes.length ? `, que hoje lê ${fontes.join(', ')}/` : ''}`;
};

// ------------------------------------------------------------------ sementes: uma publicação esperando você e uma já aprovada
// (só sem a ponte: com ela, nada chama `loja.criar` na hora do import)
if (!LIGADA) {
  const comoSemente = (r, inicio) => { const L = loja.execucoes; L.splice(L.indexOf(r), 1); r.inicio = inicio; const k = L.findIndex((x) => x.inicio < inicio); L.splice(k < 0 ? L.length : k, 0, r); };
  const lis = artefato('lisboa-roteiro');
  const r = publicar(lis, { com: 'Ana', expira: '26 mar 2027' });
  r.etapas.forEach((e) => { if (e.aprova) { e.estado = 'aguardando'; e.linhas = [...e.log]; } else if (e.id !== 'publica') { e.estado = 'feito'; e.t = e.dur; e.linhas = [...e.log]; } });
  Object.assign(r, { estado: 'aguardando', custo: 0.011, tokens: 4300 }); comoSemente(r, antes(38 * 60e3));
  r.entrega = { ...entregaPublicar(r), quando: antes(37 * 60e3), lida: false };
  const ap = artefato('apartamentos');
  const v = loja.criar('/publicar-artefato ' + ap.titulo, { modelo: 'Sonnet' });
  v.titulo = `Publicar: ${ap.titulo}`; v.artId = ap.id; v.publicarCom = 'Ana'; v.aplicado = true; v.dominio = 'casa';
  v.etapas.forEach((e) => { e.estado = 'feito'; e.t = e.dur; e.linhas = [...e.log, ...(e.aprova ? ['aprovado por você'] : [])]; if (e.aprova) e.aprova = `Publicar por link: ${ap.titulo}`; });
  Object.assign(v, { estado: 'feito', fim: antes(12 * D - 5 * 60e3), custo: 0.02, tokens: 5100, decisao: { tipo: 'aprovado', quando: antes(12 * D - 6 * 60e3) } });
  v.rascunho = revisao(ap, 'Ana', null); comoSemente(v, antes(12 * D));
  v.entrega = { tipo: 'artefato', artefato: ap.id, titulo: `Publicado: ${ap.titulo}`, resumo: 'link só de leitura para Ana · você pode revogar quando quiser', quando: antes(12 * D - 5 * 60e3), lida: true,
    md: `## O link\n\`${ap.compartilhado.link}\`\n\nSó de leitura. É um retrato da v3: não lê mais as suas notas.\n\n## O que eu tirei antes\n${retirar(ap).map((x) => `- ${x}`).join('\n')}`,
    onde: [['Abrir o artefato', 'memoria/' + ap.nota], ['A galeria', 'memoria/artefatos']] };
  // dois artefatos já aparecem dentro de notas (incorporados com ![[…]])
  for (const [c, id] of [['viagens/lisboa-2027.md', 'preco-passagem'], ['financas/metas.md', 'guardar-lisboa']]) { const a = arquivo(c), art = artefato(id); if (a && !a.txt.includes(art.nota)) a.txt = a.txt.replace(/\s*$/, '\n') + `\n![[${art.nota}]]\n`; }
  sincronizar(lis);
}

// ------------------------------------------------------------------ a ponte (só com ela): o cache, a origem isolada e as ações tipo A
let ORIGEM = null; // `http://127.0.0.1:<portaArtefatos>`, da fatia `artefatos`
/** A origem isolada dos artefatos, ou `null` sem a ponte. */
export const origemDosArtefatos = () => ORIGEM;

/** Uma ação tipo A: a tela já mudou; se a ponte recusar, `desfazer()` e o toast de erro da casca. Devolve a resposta (ou null). */
async function naPonte(caminho, corpo, desfazer, mensagem) {
  try { return await ponte.post(caminho, corpo); } catch (e) {
    try { desfazer(); } catch { /* ok */ }
    loja.avisar(); loja.avisar('erro', { mensagem: `${mensagem}: ${e?.message || 'a ponte recusou.'}`, erro: e });
    return null;
  }
}

const doItem = (x) => ({ ...x, ponte: true, historico: x.historico || [], livre: x.livre || '', fontes: x.fontes || [], versoes: x.versoes?.length ? x.versoes : [{ n: 1, quando: Date.now(), autor: 'c', nota: 'primeira versão' }] });
function trocar(art, x) {
  const corpo = art.corpo; // o corpo vem do detalhe; o `muda` traz só o leve: o de antes fica até o novo chegar
  for (const k of Object.keys(art)) delete art[k];
  Object.assign(art, doItem(x));
  if (corpo !== undefined && x.corpo === undefined) Object.assign(art, { corpo, corpoVelho: true });
  sincronizar(art);
}

/**
 * Rotas antigas para um artefato: `memoria/artefatos/<Título>.md` (o protótipo, o tour e as entregas do motor
 * simulado) e `memoria/artefatos/<slug>` (o `onde` das skills) viram a nota companheira de verdade,
 * `memoria/artefatos/<slug>/artefato.md`, antes de a página desenhar.
 */
export function rotaDoArtefato(hash) {
  const m = /^#\/memoria\/(historico\/)?artefatos\/([^/?#]+?)(\.md)?\/?$/.exec(hash || '');
  if (!m || !ARTEFATOS.length) return null;
  let nome = m[2]; try { nome = decodeURIComponent(nome); } catch { /* ok */ }
  const a = m[3] ? ARTEFATOS.find((x) => x.titulo === nome) : artefato(nome);
  return a ? `#/memoria/${m[1] || ''}${a.nota}` : null;
}
function corrigirRota() {
  const nova = rotaDoArtefato(location.hash);
  if (nova && nova !== location.hash) history.replaceState(history.state, '', nova);
}
// na fase de captura, o `hashchange` daqui roda antes do da casca: ela já lê o endereço certo
if (LIGADA) addEventListener('hashchange', corrigirRota, true);

/** O que o cliente (`clientes/artefatos.js`) chama: a fatia do `/api/estado` e cada `muda` do recurso `artefatos`. */
export const daPonte = {
  carregar(fatia) {
    if (!fatia) return;
    ORIGEM = fatia.origem || ORIGEM;
    ARTEFATOS.length = 0;
    for (const x of fatia.itens || []) { const a = doItem(x); ARTEFATOS.push(a); sincronizar(a); }
    corrigirRota(); // a primeira tela ainda não desenhou
  },
  aplicar({ op, id, dado }) {
    const k = ARTEFATOS.findIndex((a) => a.id === id);
    if (op === 'removeu') { if (k >= 0) ARTEFATOS.splice(k, 1); return; }
    if (!dado) return;
    if (k >= 0) {
      const art = ARTEFATOS[k], antes = ultima(art).n;
      trocar(art, dado);
      // a versão nova chegou: o pedido de ajuste terminou, e o corpo da nota companheira mudou
      if (ultima(art).n !== antes) PEDIDOS.delete(`/ajustar-artefato:${id}`);
      if (dado.esperando || dado.compartilhado) PEDIDOS.delete(`/publicar-artefato:${id}`);
    } else { const a = doItem(dado); ARTEFATOS.push(a); sincronizar(a); }
  },
};

/** Busca a nota companheira de verdade (o corpo) para a página do artefato. */
const CARREGANDO = new Map();
export function carregarDetalhe(art) {
  if (!LIGADA || !art?.ponte || (typeof art.corpo === 'string' && !art.corpoVelho)) return Promise.resolve(art);
  if (CARREGANDO.has(art.id)) return CARREGANDO.get(art.id);
  const p = ponte.get(`/api/artefatos/${encodeURIComponent(art.id)}`).then((d) => {
    const a = artefato(d.id); if (!a) return null;
    Object.assign(a, { corpo: d.corpo, corpoVelho: false, de: d.de, publicos: d.publicos || [] }); sincronizar(a); loja.avisar();
    return a;
  }).catch(() => art).finally(() => CARREGANDO.delete(art.id));
  CARREGANDO.set(art.id, p);
  return p;
}

/** O endereço de uma versão na origem isolada (`publico`: o retrato revisado, se a ponte já gravou um). */
export function urlDaVersao(art, { versao = null, publico = false, tema = 'escuro' } = {}) {
  if (!ORIGEM || !art?.ponte) return null;
  const n = versao || ultima(art).n;
  const pub = publico && (art.publicos || []).includes(art.compartilhado?.versao || n) ? (art.compartilhado?.versao || n) : null;
  return `${ORIGEM}/v/${encodeURIComponent(art.id)}/${pub ? 'publico-' + pub : n}?tema=${encodeURIComponent(tema)}`;
}

/** A prévia exata de uma publicação esperando em Aprovações (`id` da aprovação ou da execução): a URL com o token. */
const PREVIAS = new Map();
export function urlDaPrevia(id) {
  if (!LIGADA || !id) return Promise.resolve(null);
  if (!PREVIAS.has(id)) PREVIAS.set(id, ponte.get(`/api/artefatos/previa/${encodeURIComponent(id)}`).then((r) => r.url, () => { PREVIAS.delete(id); return null; }));
  return PREVIAS.get(id);
}

/** Exportar (tipo A): `{ nome, html }` para baixar. `revisado`: o retrato que a ponte gravou ao publicar. */
export function exportarDaPonte(art, { revisado = false } = {}) {
  return ponte.post(`/api/artefatos/${encodeURIComponent(art.id)}/exportar`, { revisado });
}

/** "Virar widget no Início": a lista `inicio_artefatos` das preferências (a frente Início lê). Devolve se ficou. */
export const CHAVE_WIDGET = 'inicio_artefatos';
export const ehWidget = (art) => (loja.estadoDaPonte?.preferencias?.[CHAVE_WIDGET] || []).includes(art.id);
export async function alternarWidget(art) {
  const prefs = loja.estadoDaPonte?.preferencias || {};
  const antes = Array.isArray(prefs[CHAVE_WIDGET]) ? prefs[CHAVE_WIDGET] : [];
  const fica = !antes.includes(art.id);
  const novas = fica ? [...antes, art.id] : antes.filter((x) => x !== art.id);
  if (loja.estadoDaPonte) loja.estadoDaPonte.preferencias = { ...prefs, [CHAVE_WIDGET]: novas };
  loja.avisar();
  try { await ponte.put('/api/preferencias', { [CHAVE_WIDGET]: novas }); } catch (e) {
    if (loja.estadoDaPonte) loja.estadoDaPonte.preferencias = { ...loja.estadoDaPonte.preferencias, [CHAVE_WIDGET]: antes };
    loja.avisar(); loja.avisar('erro', { mensagem: `Não deu para mudar o Início: ${e?.message || 'a ponte recusou.'}`, erro: e });
    return !fica;
  }
  return fica;
}
