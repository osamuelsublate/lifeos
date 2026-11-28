// O lado vivo do cofre: caixa de entrada (capturar e triar), triagem (as propostas do Claude para as notas),
// perguntar à memória (respostas montadas das notas, com citação), a nota do dia (que é a entrada do Diário), o ressurgimento
// e as entregas como notas.
// Tudo que o Claude propõe para as notas é PROPOSTA: nada muda sem você aceitar. Fica em memória, como o resto do protótipo.
import { loja } from '../loja.js';
import { entrada as entradaDoDiario, diarioHoje, horasTxt, horasNum } from './diario.js';
import { ARQUIVOS, CAPTURAS, HOJE, P, iso, arquivo, conteudo, criarNota, registrar, diffLinhas, registrarVivo, registrarRota, rotaDaSkill, saidas, entradas, tagsDe, gavetaDe, COFRE } from './memoria.js';
import * as C from '../clientes/memoria.js';
// com a ponte, cada função abaixo lê do cache que clientes/memoria.js mantém e escreve pela ponte (tipo A, otimista)
const LIG = () => COFRE.ligado;
const semLink = (x) => String(x ?? '').trim().replace(/^!?\[\[|\]\]$/g, '').split('|')[0];
// a triagem cuida de todas as pastas de Notas (a gaveta sua); Registros e Artefatos ficam com as telas deles
export const deNotas = (c) => !!c && c.includes('/') && gavetaDe(c.split('/')[0]) === 'notas' && !c.startsWith('entrada/');

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const idc = (nome) => `ideias/${nome}.md`;
const curto = (c) => c.split('/').pop().replace(/\.md$/, '');
const prop = (a, k) => a?.props?.find((p) => p.k === k);
const defProp = (a, k, t, v, depoisDe = 'tags') => { const p = prop(a, k); if (p) { p.v = v; return; } const i = a.props.findIndex((x) => x.k === depoisDe); a.props.splice(i < 0 ? a.props.length : i + 1, 0, P(k, t, v)); };
// nome de arquivo legível: tira o que não pode entrar num caminho ou numa [[ligação]]
export const nomeDeArquivo = (s, max = 64) => s.replace(/(\d):(\d)/g, '$1h$2').replace(/:\s*/g, ', ').replace(/[\/\\\[\]|#^:?*"<>%]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.,;!\s]+$/, '').slice(0, max).trim() || 'sem nome';
// o protótipo vive em 26 nov 2026: "há 2 dias" vira 24 nov, seja qual for o dia em que você abrir
const meiaNoite = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const D0 = new Date(2026, 10, 26).getTime();
export const dataFixa = (t) => iso(D0 - Math.round((meiaNoite(Date.now()) - meiaNoite(t)) / 864e5) * 864e5);
export const dataPorExtenso = (d) => { const [a, m, dd] = d.split('-').map(Number), x = new Date(a, m - 1, dd); return `${SEMANA[x.getDay()]}, ${dd} de ${MESES[m - 1]}`; };
const diaMes = (d) => `${+d.slice(8)}/${d.slice(5, 7)}`;
const acrescentar = (a, bloco, msg) => { const antes = conteudo(a, loja); a.txt = antes.replace(/\s*$/, '\n') + bloco + '\n'; a.editada = true; registrar(a.c, msg, diffLinhas(antes, a.txt)); };

// ================================================================== 1. caixa de entrada
export const DESTINOS = {
  tarefa: ['Virar tarefa', 'calcheck', 'entra na lista de tarefas da Agenda'], registro: ['Virar registro', 'list', 'uma linha num registro: gasto, treino'],
  ideia: ['Virar rabisco em ideias', 'sprout', 'uma nota crua no Zettelkasten, para lapidar'], juntar: ['Juntar a uma nota', 'link', 'entra numa nota que já existe'],
  descartar: ['Descartar', 'trash', 'some da caixa; a nota fica no histórico'],
};
const SUG = new Map(CAPTURAS.map((k) => [k.c, { destino: k.destino, porque: k.porque, alvo: k.alvo, linha: k.linha }]));
const textoDe = (a) => conteudo(a, loja).replace(/^#.*\n+/, '').trim();
// a sugestão para o que você captura na hora (no produto, é o Claude que decide; aqui, regras simples)
function sugerir(txt) {
  if (/R\$\s*\d/.test(txt)) return { destino: 'registro', porque: 'Tem um valor em reais: parece um gasto do mês.', alvo: 'financas/2026-11.md' };
  if (/^https?:\/\//i.test(txt.trim())) return { destino: 'ideia', porque: 'É um link: vira rabisco em ideias/ até você ler.', alvo: '' };
  if (/^(ligar|comprar|pagar|marcar|enviar|mandar|levar|buscar|agendar|responder|fazer|revisar|escrever|lembrar|cobrar|trocar|renovar|reservar)\b/i.test(txt.trim())) return { destino: 'tarefa', porque: 'Começa com um verbo e depende de você.', alvo: '' };
  for (const a of ARQUIVOS) for (const al of prop(a, 'aliases')?.v || []) if (al.length > 2 && new RegExp(`(^|[^\\wà-ú])${al.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\wà-ú]|$)`).test(txt)) return { destino: 'juntar', porque: `Fala de ${al}: entra na nota ${curto(a.c)}.`, alvo: a.c };
  return { destino: 'ideia', porque: 'Não é tarefa nem registro: vira rabisco em ideias/, para lapidar depois.', alvo: '' };
}
const item = (a) => ({ c: a.c, caminho: a.c, titulo: curto(a.c), texto: textoDe(a), formato: String(prop(a, 'formato')?.v || 'texto'), origem: String(prop(a, 'origem')?.v || 'app'), quando: a.quando,
  triada: !!prop(a, 'triada')?.v, destino: prop(a, 'destino')?.v || '', foi: a.foi || '', sugestao: SUG.get(a.c) || sugerir(textoDe(a)) });
const capturas = () => ARQUIVOS.filter((a) => a.c.startsWith('entrada/') && a.c.endsWith('.md') && !a.c.endsWith('CLAUDE.md'));
/** O que falta triar, do mais novo para o mais antigo: [{ caminho, titulo, texto, formato, origem, quando, sugestao: { destino, porque, alvo } }] */
export const entradaPendente = () => (LIG() ? itensDaPonte(false) : capturas().filter((a) => !prop(a, 'triada')?.v).sort((a, b) => b.quando - a.quando).map(item));
export const entradaTriada = () => (LIG() ? itensDaPonte(true) : capturas().filter((a) => prop(a, 'triada')?.v).sort((a, b) => (b.triadaEm || 0) - (a.triadaEm || 0)).map(item));
// os destinos da ponte (`rabisco`) com os nomes desta tela (`ideia`)
const DA_PONTE = { tarefa: 'tarefa', registro: 'registro', rabisco: 'ideia', ideia: 'ideia', juntar: 'juntar', descartar: 'descartar' };
const PARA_PONTE = { tarefa: 'tarefa', registro: 'registro', ideia: 'rabisco', juntar: 'juntar', descartar: 'descartar' };
const ORIGENS = { captura: 'atalho de captura', chat: 'chat', email: 'e-mail', outro: 'app', app: 'app' };
/** As capturas do cofre (a árvore), com a sugestão do Claude: a proposta `destino` (GET /api/entrada) ou a do frontmatter. */
function itensDaPonte(triadas) {
  const api = new Map([...(COFRE.entrada?.esperando || []), ...(COFRE.entrada?.triadas || [])].map((i) => [i.caminho, i]));
  return capturas().filter((a) => !!prop(a, 'triada')?.v === triadas).map((a) => {
    const i = api.get(a.c), sug = i?.sugestao || null, destinoFm = prop(a, 'destino_sugerido')?.v;
    const texto = String(i?.texto ?? (a.carregada ? a.txt : '') ?? '').replace(/^#[^\n]*\n+/, '').trim() || a.titulo || curto(a.c);
    const destino = DA_PONTE[sug?.destino || destinoFm] || null, origem = String(prop(a, 'origem')?.v || 'app'), disp = prop(a, 'dispositivo')?.v;
    return { c: a.c, caminho: a.c, titulo: a.titulo || curto(a.c), texto, formato: String(prop(a, 'formato')?.v || 'texto'), origem: disp || ORIGENS[origem] || origem,
      quando: Date.parse(prop(a, 'criada')?.v) || a.quando, triada: triadas, destino: prop(a, 'destino')?.v || '', foi: a.foi || prop(a, 'destino')?.v || '', proposta: sug?.proposta || null,
      sugestao: destino ? { destino, porque: sug?.motivo || prop(a, 'porque')?.v || 'Sugestão do Claude.', alvo: semLink(sug?.alvo || prop(a, 'alvo_sugerido')?.v || '') }
        : { destino: null, porque: 'Ainda sem sugestão: o Claude sugere quando a caixa é triada.', alvo: '' } };
  }).sort((x, y) => (triadas ? (y.triadaEm || 0) - (x.triadaEm || 0) : 0) || y.quando - x.quando);
}
/** Captura qualquer coisa sem pensar onde vai. Devolve o caminho da nota criada em entrada/. */
export function capturar(texto, { tipo = 'texto', origem = 'app' } = {}) {
  const txt = String(texto || '').trim(); if (!txt) return null;
  if (LIG()) { // POST /api/captura grava entrada/AAAA-MM-DD-HHMMSS-<slug>.md; a sugestão vem depois, do /triar-entrada
    return C.criarCaptura(txt).then((a) => a?.c || null, (err) => { loja.avisar('erro', { mensagem: `A captura não foi guardada: ${err.message}` }); return null; });
  }
  const base = nomeDeArquivo(txt.replace(/^https?:\/\/(www\.)?/i, '').split(/\s+/).slice(0, 6).join(' '), 42);
  let c = `entrada/${base}.md`, n = 2; while (arquivo(c)) c = `entrada/${base} ${n++}.md`;
  const a = criarNota(c, `# ${curto(c)}\n\n${txt}\n`, [P('estagio', 'texto', 'rabisco'), P('formato', 'texto', /^https?:\/\//i.test(txt) ? 'link' : tipo), P('origem', 'texto', origem), P('triada', 'caixa', false)]);
  prop(a, 'tipo').v = 'captura'; prop(a, 'tags').v = ['captura'];
  SUG.set(c, sugerir(txt));
  loja.avisar();
  return c;
}
/** Aceita a sugestão (ou outro destino/alvo). Devolve { destino, rota, msg } para o aviso. */
export function triar(c, destino, alvoEscolhido) {
  const a = arquivo(c); if (!a || prop(a, 'triada')?.v) return null;
  if (LIG()) {
    const it = itensDaPonte(false).find((x) => x.c === c), d = destino || it?.sugestao.destino; if (!d) return null;
    const alvo = semLink(alvoEscolhido || (d === it?.sugestao.destino ? it?.sugestao.alvo : '') || '');
    if ((d === 'registro' || d === 'juntar') && !alvo) { loja.avisar('erro', { mensagem: d === 'registro' ? 'Diga em qual registro guardar: use Mudar destino.' : 'Escolha a nota: use Mudar destino → Juntar a uma nota…' }); return null; }
    const FOI = { tarefa: 'tarefa na Agenda', registro: `registro em ${alvo}`, ideia: 'rabisco em ideias/', juntar: `juntada a ${curto(alvo)}`, descartar: 'descartada' };
    const MSG = { tarefa: `Virou tarefa na <a href="#/agenda/tarefas">Agenda</a>: <b>${esc(it?.texto || curto(c))}</b>`, registro: `Registrado em <a href="#/memoria/${atr(alvo)}">${esc(curto(alvo))}</a>`,
      ideia: 'Virou rabisco em <a href="#/memoria/ideias">ideias</a>, para lapidar', juntar: `Juntada à nota <a href="#/memoria/${atr(alvo)}">${esc(curto(alvo))}</a>`, descartar: 'Descartada. Continua no histórico, se você precisar.' };
    C.triarCaptura(c, PARA_PONTE[d], alvo, FOI[d]);
    return { destino: d, rota: d === 'tarefa' ? 'agenda/tarefas' : alvo ? 'memoria/' + alvo : '', msg: MSG[d] };
  }
  const s = SUG.get(c) || sugerir(textoDe(a)), d = destino || s.destino, txt = textoDe(a).split('\n').filter(Boolean).pop() || curto(c);
  const dia = diaMes(dataFixa(a.quando));
  let rota = '', msg = '', foi = '';
  if (d === 'tarefa') {
    const id = Math.max(0, ...loja.tarefas.map((t) => t.id)) + 1;
    loja.tarefas.push({ id, txt, quando: 'depois', feita: false });
    rota = 'agenda/tarefas'; foi = 'tarefa na Agenda'; msg = `Virou tarefa na <a href="#/agenda/tarefas">Agenda</a>: <b>${txt}</b>`;
  } else if (d === 'registro') {
    const alvo = arquivo(alvoEscolhido || s.alvo) || arquivo('financas/2026-11.md'), csv = alvo.c.endsWith('.csv');
    const linha = (!alvoEscolhido && s.linha) || (csv ? `${dataFixa(a.quando)},${txt.replace(/,/g, ';')}` : `- ${dia} · ${txt}`);
    const antes = conteudo(alvo, loja);
    alvo.txt = csv ? antes.replace(/\s*$/, '\n') + linha + '\n' : (/## Da caixa de entrada/.test(antes) ? antes.replace(/\s*$/, '\n') : antes.replace(/\s*$/, '\n') + '\n## Da caixa de entrada\n') + linha + '\n';
    alvo.editada = true; registrar(alvo.c, `registro vindo da caixa de entrada: ${curto(c)}`, diffLinhas(antes, alvo.txt));
    rota = 'memoria/' + alvo.c; foi = `registro em ${alvo.c}`; msg = `Registrado em <a href="#/memoria/${alvo.c}">${curto(alvo.c)}</a>`;
  } else if (d === 'ideia') {
    const alvo = alvoEscolhido || s.alvo;
    let n = idc(nomeDeArquivo(curto(c))), k = 2; while (arquivo(n)) n = idc(`${nomeDeArquivo(curto(c))} ${k++}`);
    const nota = criarNota(n, `# ${curto(n)}\n\n${textoDe(a)}\n${alvo && arquivo(alvo) ? `\n**Talvez ligue com:** [[${alvo}]]\n` : ''}`, [P('estagio', 'texto', 'rabisco'), P('nasceu_de', 'link', c)]);
    prop(nota, 'tipo').v = 'ideia'; prop(nota, 'tags').v = ['ideia'];
    rota = 'memoria/' + n; foi = 'rabisco em ideias/'; msg = `Virou rabisco em <a href="#/memoria/${n}">ideias</a>, para lapidar`;
  } else if (d === 'juntar') {
    const alvo = arquivo(alvoEscolhido || s.alvo); if (!alvo) return null;
    acrescentar(alvo, alvo.c.startsWith('ideias/') ? `\n**Exemplo de ${dia}:** ${txt}` : `\n- ${txt} *(anotado em ${dia})*`, `juntei da caixa de entrada: ${curto(c)}`);
    rota = 'memoria/' + alvo.c; foi = `juntada a ${curto(alvo.c)}`; msg = `Juntada à nota <a href="#/memoria/${alvo.c}">${curto(alvo.c)}</a>`;
  } else { foi = 'descartada'; msg = 'Descartada. Continua no histórico, se você precisar.'; }
  defProp(a, 'triada', 'caixa', true); defProp(a, 'destino', 'texto', foi, 'triada');
  a.foi = foi; a.triadaEm = Date.now();
  loja.avisar();
  return { destino: d, rota, msg };
}

// ================================================================== 2. triagem: as propostas do Claude esperando você
// grupos: liga (A ↔ B) · nota (permanente escrita a partir de rabiscos) · dup (duas notas que dizem o mesmo) · solta (sem nenhuma ligação)
let seq = 0;
const prp = (grupo, o) => ({ id: 'j' + ++seq, grupo, estado: 'aberta', ...o });
const PROPOSTAS = [
  prp('liga', { a: 'diario/2026-11-24.md', b: idc('Sono curto pede treino leve, não folga'), porque: 'Na terça você dormiu 5 h 28 e treinou leve: é um exemplo direto desta ideia.' }),
  prp('liga', { a: idc('Dias com treino melhoram meu humor'), b: 'treino/plano-semana-48.md', porque: 'O plano da semana 48 mantém o treino de quinta, mesmo reduzido. A ideia explica por quê.' }),
  prp('liga', { a: 'trabalho/post-da-semana.md', b: idc('Delegar a triagem vale mais que delegar a resposta'), porque: 'O primeiro ponto do post é exatamente esta ideia, com outras palavras.' }),
  prp('liga', { a: idc('Planejar a semana no domingo tira peso da segunda'), b: idc('Escrever à noite esvazia a cabeça para dormir'), porque: 'As duas falam de fechar algo à noite para começar leve no dia seguinte.' }),
  prp('liga', { a: idc('Presente bom vem do que a pessoa disse sem pedir'), b: 'casa/compras.md', porque: 'A lista de compras tem "Presente da Ana": é onde esta ideia vira ação.' }),
  prp('liga', { a: 'viagens/documentos.md', b: 'pessoas/ana.md', porque: 'O seguro viagem cotado é para vocês dois; a nota da Ana não cita a viagem.' }),
  prp('liga', { a: 'leituras/Como tomar notas inteligentes.md', b: 'ideias/CLAUDE.md', porque: 'As regras do seu Zettelkasten vêm deste livro.' }),
  prp('nota', { titulo: 'Rever a semana sem tela me mostra o que importa', de: ['entrada/Revisão semanal andando.md'], liga: [idc('Planejar a semana no domingo tira peso da segunda')],
    txt: 'Quando eu revejo a semana na frente do computador, eu acabo respondendo coisas. Andando, só com o áudio, eu enxergo a semana inteira e decido o que cortar.', porque: 'Escrita a partir do seu rabisco de terça.' }),
  prp('nota', { titulo: 'Dormir bem depois de estudar fixa o que eu aprendi', de: ['entrada/Artigo sobre sono e memória.md'], liga: ['leituras/Por que nós dormimos.md', idc('Escrever à noite esvazia a cabeça para dormir')],
    txt: 'O que eu leio de dia só fica se eu dormir direito depois. Estudar até tarde e dormir pouco joga fora a metade.', porque: 'Junta o artigo que você salvou ontem com a sua leitura sobre sono.' }),
  prp('nota', { titulo: 'Nota só vale quando eu escrevo com as minhas palavras', de: ['leituras/Como tomar notas inteligentes.md'], liga: ['ideias/CLAUDE.md'],
    txt: 'Copiar o trecho do livro não me faz entender. Quando eu reescrevo a ideia do meu jeito, eu descubro se entendi, e a nota passa a servir daqui a um ano.', porque: 'É o primeiro ponto da sua nota de leitura, que ainda não virou ideia.' }),
  prp('dup', { a: idc('E-mail de manhã rouba a melhor hora'), b: idc('Responder e-mail cedo estraga a manhã'), porque: 'O rabisco diz o mesmo que a nota permanente, com um exemplo a mais.' }),
  prp('dup', { a: idc('Meta com data e valor anda; meta vaga não'), b: idc('Meta precisa de número'), porque: 'O rabisco é um resumo da nota permanente; não tem nada que ela não tenha.' }),
];
// quem recebe a ligação escrita é sempre a nota de Notas (um registro é das telas: a triagem só aponta para ele)
for (const p of PROPOSTAS) if (p.grupo === 'liga' && !deNotas(p.a) && deNotas(p.b)) [p.a, p.b] = [p.b, p.a];
// o que entra quando a triagem roda de novo
const RESERVA = [
  prp('liga', { a: 'habitos/2026-11.md', b: idc('Sequência longa vale mais que dia perfeito'), porque: 'Novembro tem média de 4,3 hábitos por dia sem nenhum dia perfeito: é esta ideia acontecendo.' }),
  prp('liga', { a: 'financas/2026-11.md', b: idc('Gasto pequeno e repetido pesa mais que o grande'), porque: 'O fechamento mostra Lazer acima da meta por causa de um gasto grande; a ideia fala do contrário e vale o contraste.' }),
];
for (const p of RESERVA) if (p.grupo === 'liga' && !deNotas(p.a) && deNotas(p.b)) [p.a, p.b] = [p.b, p.a];
const ligadas = (a, b) => { const x = arquivo(a), y = arquivo(b); return !x || !y || saidas(x, loja).includes(b) || saidas(y, loja).includes(a); };
const dispensadas = new Set();
const SOLTA_SUG = { 'casa/garantias.md': ['casa/manutencao.md', 'As duas tratam do que a casa vai pedir de você nos próximos meses: o filtro aparece nas duas.'],
  'trabalho/ideias-de-post.md': ['trabalho/post-da-semana.md', 'O post desta semana saiu da primeira ideia desta lista.'] };
// notas sem nenhuma ligação escrita (nem de ida, nem de volta), com a nota que mais parece ter a ver
// quem é apontado por alguma nota: um índice só, refeito quando algo muda (com milhares de notas, perguntar nota a nota trava a tela)
let alvosVer = -1, alvosN = -1, alvosSet = new Set(), versao = 0;
loja.em('muda', () => { versao++; });
function apontadas() {
  if (alvosVer !== versao || alvosN !== ARQUIVOS.length) { alvosSet = new Set(); for (const b of ARQUIVOS) for (const x of saidas(b, loja)) alvosSet.add(x); alvosVer = versao; alvosN = ARQUIVOS.length; }
  return alvosSet;
}
function soltas() {
  const out = [], ja = new Set(PROPOSTAS.filter((p) => p.estado === 'aberta' && p.grupo !== 'nota').flatMap((p) => [p.a, p.b])); // quem já está numa proposta não aparece duas vezes
  const alvos = apontadas();
  for (const a of ARQUIVOS) {
    if (out.length >= 5) break; // a triagem mostra no máximo 5 soltas por vez
    if (!a.c.endsWith('.md') || a.c.endsWith('CLAUDE.md') || !deNotas(a.c) || dispensadas.has(a.c) || ja.has(a.c)) continue;
    if (alvos.has(a.c) || saidas(a, loja).length) continue;
    const pasta = a.c.split('/')[0], tags = tagsDe(a, loja).filter((x) => !['ideia', 'leitura', 'indice', 'resposta', 'lista', pasta].includes(x));
    const cand = ARQUIVOS.filter((b) => b !== a && b.c.endsWith('.md') && deNotas(b.c))
      .map((b) => [b, tagsDe(b, loja).filter((t) => tags.includes(t)).length * 2 + (b.c === pasta + '/CLAUDE.md' ? 1 : 0)]).sort((x, y) => y[1] - x[1])[0];
    if (SOLTA_SUG[a.c] && arquivo(SOLTA_SUG[a.c][0])) { out.push({ id: 's:' + a.c, grupo: 'solta', a: a.c, b: SOLTA_SUG[a.c][0], porque: SOLTA_SUG[a.c][1] }); continue; }
    out.push({ id: 's:' + a.c, grupo: 'solta', a: a.c, b: cand && cand[1] > 0 ? cand[0].c : '', porque: cand && cand[1] > 1 ? 'Divide as mesmas tags.' : cand && cand[1] > 0 ? 'São as regras da pasta em que ela está.' : 'Não achei nada parecido: talvez seja solta mesmo.' });
  }
  return out;
}
/** As propostas abertas, por grupo: { liga: [...], nota: [...], dup: [...], solta: [...] } */
const GRUPO_DA_PONTE = { ligar: 'liga', nota_nova: 'nota', duplicada: 'dup', solta: 'solta' };
const lista = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(semLink).filter(Boolean);
/** Uma proposta da ponte (`mcp__lifeos__propor`) na forma desta tela. */
function daProposta(p) {
  const d = p.dados || {}, par = Array.isArray(d.notas) && d.notas.length >= 2 ? d.notas : [p.alvo ?? d.de ?? d.fica, d.para ?? d.sai ?? d.sugerida];
  return { id: p.id, grupo: GRUPO_DA_PONTE[p.tipo], tipo: p.tipo, estado: p.estado === 'pendente' ? 'aberta' : p.estado === 'aceita' ? 'aceita' : 'dispensada', porque: p.motivo || '',
    a: semLink(par[0]), b: semLink(par[1]), titulo: String(d.titulo || ''), txt: String(d.texto || ''), de: lista(d.nasceu_de), liga: lista(d.liga_com), execucao: p.execucao };
}
const propostas = (estado) => COFRE.propostas.filter((p) => GRUPO_DA_PONTE[p.tipo] && (!estado || (estado === 'aberta' ? p.estado === 'pendente' : p.estado !== 'pendente'))).map(daProposta);
export function jardim() {
  if (LIG()) { const ab = propostas('aberta'); return { liga: ab.filter((p) => p.grupo === 'liga'), nota: ab.filter((p) => p.grupo === 'nota'), dup: ab.filter((p) => p.grupo === 'dup'), solta: ab.filter((p) => p.grupo === 'solta').slice(0, 5) }; }
  const ab = PROPOSTAS.filter((p) => p.estado === 'aberta');
  return { liga: ab.filter((p) => p.grupo === 'liga' && deNotas(p.a) && !ligadas(p.a, p.b)), nota: ab.filter((p) => p.grupo === 'nota' && !arquivo(idc(p.titulo))),
    dup: ab.filter((p) => p.grupo === 'dup' && arquivo(p.a) && arquivo(p.b)), solta: soltas() };
}
export const jardimFeito = () => (LIG() ? propostas('feita').filter((p) => p.grupo !== 'solta') : PROPOSTAS.filter((p) => p.estado !== 'aberta'));
/** Quantas propostas esperam você. */
export const jardimPendente = () => Object.values(jardim()).reduce((s, l) => s + l.length, 0);
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const atr = (t) => esc(t).replace(/"/g, '&quot;');
const escreverLiga = (de, para) => { const a = arquivo(de); if (!a || saidas(a, loja).includes(para)) return;
  const antes = conteudo(a, loja); a.txt = /\*\*Ver também:\*\*/.test(antes) ? antes.replace(/(\*\*Ver também:\*\*[^\n]*)/, `$1 · [[${para}]]`) : antes.replace(/\s*$/, '\n') + `\n**Ver também:** [[${para}]]\n`;
  a.editada = true; registrar(a.c, `ligação aceita: ${curto(a.c)} → ${curto(para)}`, diffLinhas(antes, a.txt)); };
/** Aceita uma proposta (id). `alvo` troca o destino de uma ligação. Devolve { msg, rota }. */
export function aceitarProposta(id, alvo) {
  if (LIG()) {
    const p = propostas('aberta').find((x) => x.id === id); if (!p) return null;
    const dados = p.grupo === 'nota' ? { titulo: p.titulo, texto: p.txt } : alvo ? { notas: [p.a, semLink(alvo)] } : undefined;
    C.resolverProposta(id, 'aceitar', dados);
    const b = semLink(alvo || p.b);
    return { liga: { msg: `Ligação escrita em <a href="#/memoria/${atr(p.a)}">${esc(curto(p.a))}</a>.`, rota: 'memoria/' + p.a },
      solta: { msg: `Ligada: <b>${esc(curto(p.a))}</b> agora aponta para <b>${esc(curto(b))}</b>.`, rota: 'memoria/' + p.a },
      nota: { msg: `Nota permanente criada: <b>${esc(p.titulo)}</b>`, rota: 'memoria/ideias' },
      dup: { msg: `Juntadas em <a href="#/memoria/${atr(p.a)}">${esc(curto(p.a))}</a>. A outra nota foi para a lixeira.`, rota: 'memoria/' + p.a } }[p.grupo];
  }
  if (id.startsWith('s:')) { const c = id.slice(2), b = alvo || soltas().find((s) => s.a === c)?.b; if (!b) return null; escreverLiga(c, b); loja.avisar(); return { msg: `Ligada: <b>${curto(c)}</b> agora aponta para <b>${curto(b)}</b>.`, rota: 'memoria/' + c }; }
  const p = PROPOSTAS.find((x) => x.id === id); if (!p || p.estado !== 'aberta') return null;
  let r;
  if (p.grupo === 'liga') { escreverLiga(p.a, alvo || p.b); r = { msg: `Ligação escrita em <a href="#/memoria/${p.a}">${curto(p.a)}</a>.`, rota: 'memoria/' + p.a }; }
  else if (p.grupo === 'nota') {
    const c = idc(nomeDeArquivo(p.titulo));
    const nota = criarNota(c, `# ${p.titulo}\n\n${p.txt}\n\n**O que sustenta:** ${p.de.map((x) => `[[${x}]]`).join(' · ')}\n${p.liga.length ? `\n**Liga com:** ${p.liga.map((x) => `[[${x}]]`).join(' · ')}\n` : ''}`, [P('estagio', 'texto', 'permanente'), P('nasceu_de', 'link', p.de[0])]);
    prop(nota, 'tipo').v = 'ideia'; prop(nota, 'tags').v = ['ideia'];
    Object.assign(nota, { autor: 'c', via: '/triagem', msg: 'nota permanente proposta na triagem e aceita' });
    for (const d of p.de) { const x = arquivo(d); if (x?.c.startsWith('entrada/') && !prop(x, 'triada')?.v) { defProp(x, 'triada', 'caixa', true); defProp(x, 'destino', 'texto', 'virou nota permanente', 'triada'); x.foi = 'virou nota permanente'; x.triadaEm = Date.now(); } }
    r = { msg: `Nota permanente criada: <a href="#/memoria/${c}">${p.titulo}</a>`, rota: 'memoria/' + c };
  } else { // juntar: o que a segunda tem entra na primeira, as ligações passam a apontar para a primeira e a segunda sai
    const a = arquivo(p.a), b = arquivo(p.b), resto = conteudo(b, loja).replace(/^#.*\n+/, '').replace(/\n\*\*(O que sustenta|Liga com|Ver também):\*\*.*/g, '').trim();
    acrescentar(a, `\n**Também anotei:** ${resto.replace(/\n+/g, ' ')}`, `juntei "${curto(b.c)}" aqui`);
    for (const x of ARQUIVOS) if (x !== b && x.txt.includes(`[[${b.c}`)) { x.txt = x.txt.split(`[[${b.c}`).join(`[[${a.c}`); x.editada = true; }
    ARQUIVOS.splice(ARQUIVOS.indexOf(b), 1);
    r = { msg: `Juntadas em <a href="#/memoria/${a.c}">${curto(a.c)}</a>. A outra nota saiu do cofre.`, rota: 'memoria/' + a.c };
  }
  p.estado = 'aceita'; loja.avisar();
  return r;
}
export function dispensarProposta(id) {
  if (LIG()) { C.resolverProposta(id, 'recusar'); return; }
  if (id.startsWith('s:')) dispensadas.add(id.slice(2)); else { const p = PROPOSTAS.find((x) => x.id === id); if (p) p.estado = 'dispensada'; }
  loja.avisar();
}

// ================================================================== 3. perguntar à memória: a resposta vem das notas, citando cada uma
const R = [
  { q: 'O que eu já concluí sobre dormir cedo?', re: /dorm|sono|deitar/i,
    md: `## Resposta curta\nDormir pouco custa o seu dia seguinte, e o que mais ajuda você a pegar no sono é esvaziar a cabeça antes de deitar.\n\n## O que as suas notas dizem\n- Depois de uma noite curta, o que funciona é treino leve, e não folga. [[${idc('Sono curto pede treino leve, não folga')}]]\n- Responder o diário à noite encurta o tempo até dormir. [[${idc('Escrever à noite esvazia a cabeça para dormir')}]]\n- "Dormir às 23 h" é o hábito que mais quebra: em novembro a média está abaixo da meta. [[habitos/2026-11.md]]\n- Na terça e na quarta você dormiu menos de 6 h 30, e a quinta foi planejada mais leve por isso. [[diario/2026-11-24.md]] [[agenda/semana-48.md]]\n\n## O que ainda não está escrito\nNenhuma nota sua diz *por que* você vai dormir tarde. Vale um rabisco na próxima vez que acontecer.` },
  { q: 'O que sei sobre a viagem a Lisboa?', re: /lisboa|viagem|passagem/i,
    md: `## Resposta curta\nLisboa, de 12 a 26 de março de 2027, com a Ana. A passagem está abaixo do seu teto e falta guardar um terço da meta.\n\n## O que as suas notas dizem\n- O menor preço em 30 dias é R$ 3.480, com teto de R$ 3.600. A Vigia de passagens olha a cada 6 h. [[viagens/lisboa-2027.md]] [[viagens/precos.csv]]\n- A meta é R$ 14.000 até fevereiro; você tem R$ 9.350 guardados (67%). [[financas/metas.md]]\n- O seguro viagem está cotado, mas a lista de documentos ainda não está fechada. [[viagens/documentos.md]]\n- A Ana vai com você. [[pessoas/ana.md]]\n\n## O que ainda não está escrito\nNão há nota sobre hospedagem além de "Alfama ou Graça, até € 90 a diária".` },
  { q: 'O que a Ana gosta?', re: /\bana\b|presente/i,
    md: `## Resposta curta\nCerâmica e fotografia. O aniversário é em 3 de dezembro e o presente vai até R$ 200.\n\n## O que as suas notas dizem\n- Você anotou as duas ideias de presente: cerâmica ou fotografia. [[pessoas/ana.md]]\n- Há três dias ela comentou que quer **aprender** cerâmica: um curso pode valer mais que um objeto. [[entrada/Ana quer aprender cerâmica.md]]\n- O aniversário é em 3 de dezembro. [[agenda/aniversarios.md]]\n- "Presente da Ana (até R$ 200)" está na lista de compras, ainda aberto. [[casa/compras.md]]\n- A sua regra para presente: o que a pessoa disse sem pedir. [[${idc('Presente bom vem do que a pessoa disse sem pedir')}]]` },
  { q: 'Por que minhas quintas rendem menos?', re: /quinta|rend/i,
    md: `## Resposta curta\nPorque você chega nelas com duas noites curtas e, quase sempre, com a manhã ocupada por reunião.\n\n## O que as suas notas dizem\n- Na terça e na quarta o sono ficou abaixo da meta. [[habitos/2026-11.md]] [[diario/2026-11-25.md]]\n- Reunião antes das 10 h custa a sua manhã inteira. [[${idc('Reunião antes das 10 h custa o dia')}]]\n- O plano desta semana já deixa a quinta com menos volume. [[agenda/semana-48.md]]\n- Nos dias em que você treina, o dia rende melhor. O treino de quinta foi mantido, só reduzido. [[${idc('Dias com treino melhoram meu humor')}]] [[treino/plano-semana-48.md]]\n\n## O que ainda não está escrito\nSão só duas semanas de registro. Para confirmar, o diário precisa de mais três quintas.` },
  { q: 'O que eu aprendi sobre fazer propostas?', re: /propost|cliente/i,
    md: `## Resposta curta\nUma página, três opções, e a do meio é a que você faria.\n\n## O que as suas notas dizem\n- Se passa de uma página, você ainda não decidiu o que está propondo. [[${idc('Proposta boa cabe em uma página')}]]\n- Três opções fazem o cliente discutir qual, e não se. [[${idc('Três opções decidem mais rápido que uma')}]]\n- A proposta da Atlas Engenharia está na primeira versão, com 3 opções de escopo. [[trabalho/proposta-cliente.md]]\n- No kickoff ficou decidido: prioridade da quinzena é fechar a proposta. [[trabalho/reunioes/2026-11-24-kickoff.md]]` },
];
export const EXEMPLOS = R.map((r) => r.q);
const citadas = (md) => [...new Set([...md.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]))];
/** Monta a resposta de uma pergunta a partir das notas: { titulo, resumo, md, notas: [caminhos] } */
export function responder(pergunta) {
  if (LIG()) return respostaDaPonte(pergunta);
  const q = String(pergunta || '').trim(), pronta = R.find((r) => r.q.toLowerCase() === q.toLowerCase()) || R.find((r) => r.re.test(q));
  if (pronta) return { titulo: q, resumo: `Montada de ${citadas(pronta.md).length} notas suas`, md: pronta.md, notas: citadas(pronta.md) };
  // sem resposta pronta: procura as palavras nas notas e cita as que achou (honesto: é uma busca, não uma conclusão)
  const pal = [...new Set(q.toLowerCase().replace(/[?!.,;:]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !/^(sobre|como|qual|quais|quando|onde|porque|minha|minhas|meus|para|com|que|eu|já|sei|tenho|foi|está|isso|essa|esse)$/.test(w)))];
  const ach = ARQUIVOS.filter((a) => a.c.endsWith('.md') && !a.c.startsWith('entregas/')).map((a) => { const ls = conteudo(a, loja).split('\n');
    const bate = ls.filter((l) => !l.startsWith('#') && pal.some((w) => l.toLowerCase().includes(w)));
    return { a, n: bate.length + (pal.some((w) => a.c.toLowerCase().includes(w)) ? 2 : 0), l: bate[0] }; }).filter((x) => x.n && pal.length).sort((x, y) => y.n - x.n).slice(0, 5);
  if (!ach.length) return { titulo: q, resumo: 'Nenhuma nota fala disso ainda', notas: [], md: `## Resposta curta\nAs suas notas ainda não falam disso.\n\n## O que dá para fazer\n- Capture o que você sabe na caixa de entrada: vira rabisco e, depois, nota.\n- Ou peça ao Claude para pesquisar fora (isso sai da memória e vira uma entrega comum).` };
  return { titulo: q, resumo: `Achei ${ach.length} ${ach.length === 1 ? 'nota que fala' : 'notas que falam'} disso`, notas: ach.map((x) => x.a.c),
    md: `## Resposta curta\nNão há uma conclusão pronta nas suas notas. Estas são as que falam disso; a resposta está nelas.\n\n## O que as suas notas dizem\n${ach.map((x) => `- ${(x.l || curto(x.a.c)).replace(/^[-*>\s]+|\*\*|\[\[[^\]]*\]\]|`/g, '').trim().slice(0, 150) || curto(x.a.c)} [[${x.a.c}]]`).join('\n')}\n\n## O que ainda não está escrito\nNenhuma nota permanente sua trata disso diretamente. Se a pergunta importa, vale escrever uma.` };
}
const min = (m) => Date.now() - m * 60e3;
/** O histórico das perguntas: [{ q, quando, id (execução, se foi feita agora), salva (caminho, se virou nota) }] */
export const PERGUNTAS = [{ q: R[3].q, quando: min(26 * 60), id: null, salva: null }, { q: R[1].q, quando: min(4 * 1440), id: null, salva: null }];
const tituloPergunta = (r) => r.titulo.replace(/^\/perguntar-memoria\s*/, '').trim();
// com a ponte, as perguntas são as execuções de /perguntar-memoria (ficam na ponte: sobrevivem a recarregar)
const PERG_DE = new Map(); // id da execução → a pergunta inteira (o título da execução é cortado em 60 caracteres)
const perguntaDe = (r) => PERG_DE.get(r.id) || r.pergunta || tituloPergunta(r);
const salvaDe = (q) => ARQUIVOS.find((a) => a.c.startsWith('ideias/') && prop(a, 'pergunta')?.v === q)?.c || null;
/** As perguntas feitas, da mais nova para a mais antiga: [{ q, quando, id, salva }] */
export function perguntas() {
  if (!LIG()) return PERGUNTAS;
  const vistas = new Set();
  return loja.execucoes.filter((r) => r.fluxo === '/perguntar-memoria' || /^\/perguntar-memoria\b/.test(r.titulo || '')).sort((a, b) => (b.inicio || 0) - (a.inicio || 0))
    .map((r) => ({ q: perguntaDe(r), quando: r.inicio || Date.now(), id: r.id, salva: salvaDe(perguntaDe(r)) })).filter((p) => p.q && !vistas.has(p.q) && vistas.add(p.q));
}
const citadasDe = (md) => [...new Set([...String(md || '').matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim()))];
function respostaDaPonte(q) {
  const p = perguntas().find((x) => x.q === q), r = p?.id ? loja.exec(p.id) : null, en = r?.entrega;
  if (en) { const notas = citadasDe(en.md).filter((c) => arquivo(c) || arquivo(c + '.md')).map((c) => (arquivo(c) ? c : c + '.md'));
    return { titulo: q, resumo: en.resumo || `Montada de ${notas.length} notas suas`, md: en.md || '', notas }; }
  if (r && ['erro', 'cancelado', 'interrompida'].includes(r.estado)) return { titulo: q, resumo: 'sem resposta', notas: [], md: `## Resposta curta\nO Claude não chegou a responder (${r.estado === 'cancelado' ? 'a pergunta foi cancelada' : 'deu erro'}). Pergunte de novo.` };
  return { titulo: q, resumo: '', notas: [], md: '', esperando: true };
}
export function perguntar(q) {
  if (LIG()) {
    const t = q.trim(), r = loja.criar('/perguntar-memoria ' + t, { modelo: 'Sonnet', tela: 'Memória › Perguntar à memória' });
    PERG_DE.set(r.id, t); r.pergunta = t; r.pronto?.then((x) => { if (x) { PERG_DE.set(x.id, t); x.pergunta = t; } });
    return r;
  }
  const r = loja.criar('/perguntar-memoria ' + q.trim(), { modelo: 'Sonnet' });
  r.pergunta = q.trim();
  PERGUNTAS.unshift({ q: q.trim(), quando: Date.now(), id: r.id, salva: null });
  return r;
}
export function salvarResposta(q) {
  if (LIG()) {
    const ja = salvaDe(q); if (ja) return Promise.resolve(ja);
    const r = respostaDaPonte(q), hoje = loja.hoje(), base = `ideias/${nomeDeArquivo(q)}`;
    const pedido = (c) => C.criarNota({ caminho: c, fm: { tipo: 'resposta', titulo: q, pergunta: q, estagio: 'rabisco', tags: ['ideia', 'resposta'], notas_usadas: r.notas.length, criada: hoje, atualizada: hoje }, corpo: `# ${q}\n\n${r.md}\n` });
    return pedido(base + '.md').catch((e) => (e?.status === 409 ? pedido(`${base} ${Date.now() % 1000}.md`) : Promise.reject(e))).then((a) => a.c);
  }
  const p = PERGUNTAS.find((x) => x.q === q); if (p?.salva && arquivo(p.salva)) return p.salva;
  const r = responder(q);
  let c = idc(nomeDeArquivo(q)), n = 2; while (arquivo(c)) c = idc(`${nomeDeArquivo(q)} ${n++}`);
  const nota = criarNota(c, `# ${q}\n\n${r.md}\n`, [P('estagio', 'texto', 'rabisco'), P('notas_usadas', 'numero', r.notas.length)]);
  prop(nota, 'tipo').v = 'resposta'; prop(nota, 'tags').v = ['ideia', 'resposta'];
  if (p) p.salva = c;
  loja.avisar();
  return c;
}

// ================================================================== 4. entregas dentro do cofre: uma nota por entrega da loja, viva
const NOME_TIPO = { plano: 'plano', resumo: 'resumo', achado: 'achado', relatorio: 'relatório', rascunho: 'rascunho', resposta: 'resposta', criado: 'coisa nova', problema: 'problema' };
const APP_DA_SKILL = { '/planejar-semana': ['Agenda', 'agenda/semana'], '/agendar': ['Agenda', 'agenda/semana'], '/triagem-email': ['E-mail', 'email'], '/diario': ['Diário', 'diario'], '/check-financas': ['Finanças', 'apps/financas'],
  '/pagar-contas': ['Finanças', 'apps/financas'], '/treino': ['Treino', 'apps/treino'], 'Resumo do dia': ['Agenda', 'agenda'], '/revisar-habitos': ['Agenda', 'agenda/habitos'] };
const statusDe = (r) => (r.estado === 'aguardando' ? 'esperando ok' : r.decisao?.tipo === 'recusado' ? 'recusada' : r.decisao?.tipo === 'aprovado' && r.estado === 'feito' ? 'feito' : r.entrega.lida ? 'lida' : 'nova');
/** O caminho da nota (em entregas/) de uma execução que já tem entrega. */
export function caminhoDaEntrega(run) {
  if (!run?.entrega) return null;
  if (LIG()) return run.entrega.caminho || null; // a ponte grava a entrega em entregas/AAAA-MM-DD-<slug>.md
  if (!run.notaCofre) { const base = `entregas/${dataFixa(run.entrega.quando)} ${nomeDeArquivo(run.entrega.titulo, 58)}`; let c = base + '.md'; if (arquivo(c) && arquivo(c).exec !== run.id) c = `${base} (${run.id}).md`; run.notaCofre = c; }
  return run.notaCofre;
}
// as notas que a entrega cita ou escreve: os caminhos de `onde` que são da memória
function ligadasDaEntrega(en) {
  const out = [];
  for (const [, rota] of en.onde || []) { if (!rota.startsWith('memoria/')) continue; const c = rota.slice(8);
    if (arquivo(c)) out.push(c); else if (arquivo(c + '/CLAUDE.md')) out.push(c + '/CLAUDE.md'); }
  return [...new Set(out)];
}
let marcaEnt = '';
export function sincronizarEntregas() {
  if (LIG()) return false; // com a ponte, as entregas já são notas de verdade
  const es = loja.entregas(), marca = es.map((r) => r.id + statusDe(r)).join();
  if (marca === marcaEnt) return false;
  marcaEnt = marca;
  for (const r of es) {
    const en = r.entrega, c = caminhoDaEntrega(r), st = statusDe(r);
    let a = arquivo(c);
    if (!a) {
      const liga = ligadasDaEntrega(en), app = APP_DA_SKILL[r.fluxo];
      const txt = `# ${en.titulo}\n\n${en.resumo}.\n\n${en.md}\n${liga.length ? `\n## Notas ligadas\n${liga.map((x) => `- [[${x}]]`).join('\n')}\n` : ''}`;
      a = { c, txt, linhas: txt.split('\n').length, bytes: new Blob([txt]).size, quando: en.quando, autor: 'c', via: r.fluxo, exec: r.id, msg: en.resumo,
        props: [P('tipo', 'texto', 'entrega'), P('tags', 'lista', ['entrega', NOME_TIPO[en.tipo] || en.tipo]), P('resultado', 'texto', NOME_TIPO[en.tipo] || en.tipo), P('status', 'texto', st),
          P('skill', 'link', r.fluxo.startsWith('/') || rotaDaSkill(r.fluxo) ? r.fluxo : 'pedido seu', rotaDaSkill(r.fluxo) || (r.fluxo.startsWith('/') ? 'skills/' + r.fluxo.slice(1) : 'entregas/' + r.id)),
          P('quando', 'data', dataFixa(en.quando)), P('entrega', 'link', 'abrir a entrega', 'entregas/' + r.id), P('execucao', 'link', '#' + r.id, 'atividade/' + r.id),
          ...(loja.dominioDe?.(r) ? [P('dominio', 'texto', loja.dominioDe(r))] : []), ...(app ? [P('app', 'link', app[0], app[1])] : []), P('criada', 'data', dataFixa(en.quando)), P('atualizada', 'data', dataFixa(en.quando))] };
      ARQUIVOS.push(a);
    } else { const p = prop(a, 'status'); if (p && !a.editada) p.v = st; }
  }
  // as notas do dia contam o que chegou
  for (const a of ARQUIVOS) if (ehNotaDoDia(a.c)) { const d = curto(a.c); defProp(a, 'capturas', 'numero', capturas().filter((x) => dataFixa(x.quando) === d).length); defProp(a, 'entregas', 'numero', es.filter((r) => dataFixa(r.entrega.quando) === d).length); }
  return true;
}

// ================================================================== 5. a nota do dia = a entrada do Diário (uma só, gerada e viva)
// `diario/AAAA-MM-DD.md` tem três partes: Reflexão (a pergunta aberta do dia e o que você escreveu), O dia (capturas,
// entregas que chegaram, o que foi feito) e Anotações (o seu espaço livre). A aba Diário e a Memória mostram esta mesma nota.
const FEITO = { '2026-11-26': ['Responder e-mails', 'Organizar documentos da viagem', 'Hábitos: 2 de 6 até agora (Meditar, Água)'], '2026-11-25': ['Treino B: terra 90 kg', 'Primeira versão da proposta, com 3 opções', 'Hábitos: 4 de 6'],
  '2026-11-24': ['Kickoff com a Atlas Engenharia', 'Seguro viagem cotado', 'Hábitos: 3 de 6'], '2026-11-23': ['Treino A: agachamento 70 kg', 'Plano da semana revisado', 'Hábitos: 5 de 6'],
  '2026-11-22': ['Almoço em família', 'Feira e cozinha com a Ana', 'Hábitos: 4 de 6'], '2026-11-21': ['Corrida longa: 10 km em 56:40', 'Li 40 páginas', 'Hábitos: 5 de 6'], '2026-11-20': ['Post da semana publicado', 'Fechamento da semana 47', 'Hábitos: 4 de 6'] };
const RE_DIA = /^diario\/(\d{4}-\d{2}-\d{2})\.md$/;
export const ehNotaDoDia = (c) => RE_DIA.test(c || '');
export const diasComNota = () => ARQUIVOS.filter((a) => RE_DIA.test(a.c)).map((a) => curto(a.c)).sort();
/** O caminho da nota de hoje (a entrada de hoje do Diário). */
export const notaDoDia = () => `diario/${loja.hoje()}.md`;
/**
 * Tudo de um dia, num objeto só: é o que a aba Diário e a nota da Memória mostram.
 * { data, caminho, hoje, existe, titulo, perguntas: [{ p, r, de?, ic? }], respondido, resumo, exec, humor, sono, sonoH, treinou, temas,
 *   capturas: [{ c, titulo, formato, triada, foi }], entregas: [run], feitos: [texto], anotacoes: [texto], ligadas: [caminho] }
 */
export function diaDe(data) {
  const caminho = `diario/${data}.md`, a = arquivo(caminho), hoje = data === HOJE, e = entradaDoDiario(data);
  const caps = capturas().filter((x) => dataFixa(x.quando) === data).sort((x, y) => x.quando - y.quando);
  const ents = loja.entregas().filter((r) => dataFixa(r.entrega.quando) === data).sort((x, y) => x.entrega.quando - y.entrega.quando);
  const perguntas = hoje ? diarioHoje.perguntas.map((q, k) => ({ ...q, r: diarioHoje.respostas[k] || '' })) : e ? e.qa.map((q) => ({ ...q })) : [];
  const feitos = hoje ? [...loja.tarefas.filter((x) => x.feita).map((x) => x.txt), FEITO[data][2]]
    : FEITO[data] || (e ? [...(e.treinou ? ['Treino do dia feito'] : []), `Hábitos: ${3 + (+data.slice(8) % 3)} de 6`] : []);
  const sono = String(prop(a, 'sono')?.v ?? (e ? horasTxt(e.sono) : ''));
  return { data, caminho, hoje, existe: !!a, titulo: hoje ? 'Hoje' : e?.titulo || dataPorExtenso(data), perguntas,
    respondido: hoje ? !!diarioHoje.salvo : !!e, resumo: e?.resumo || '', exec: e?.exec || null,
    humor: +(prop(a, 'humor')?.v ?? e?.humor ?? 3), sono, sonoH: horasNum(sono), treinou: !!(prop(a, 'treinou')?.v ?? e?.treinou), temas: e?.temas || [],
    capturas: caps.map((x) => ({ c: x.c, titulo: curto(x.c), formato: String(prop(x, 'formato')?.v || 'texto').split(' ')[0], triada: !!prop(x, 'triada')?.v, foi: x.foi || '' })),
    entregas: ents, feitos, anotacoes: (a?.livre || '').split('\n').map((l) => l.replace(/^- /, '')).filter(Boolean),
    ligadas: [...new Set([...(e?.ligacoes || []).map((l) => l.caminho), ...ents.map((r) => caminhoDaEntrega(r))])].filter((c) => c && arquivo(c)) };
}
function textoDoDia(a) {
  const d = curto(a.c), x = diaDe(d), ext = dataPorExtenso(d);
  const reflexao = x.hoje && !x.perguntas.some((q) => q.r.trim())
    ? `> [!note] Ainda em branco\n> ${x.perguntas[0]?.p || 'Escreva sobre o seu dia.'} Escreva na aba Diário; o \`/diario\` fecha o dia às 22:30.`
    : x.perguntas.map((q) => `**${q.p}**\n\n${q.r.trim() || '*sem resposta*'}`).join('\n\n') || 'Sem reflexão neste dia.';
  return `# ${ext[0].toUpperCase() + ext.slice(1)}${x.hoje || !x.titulo ? '' : `\n\n**${x.titulo}**`}

## Reflexão
${reflexao}
${x.resumo ? `\n> [!tip] Resumo do Claude\n> ${x.resumo}\n` : ''}
## O dia

### Capturas
${x.capturas.map((k) => `- [[${k.c}]] · ${k.formato}${k.triada ? ` · ${k.foi || 'triada'}` : ' · **esperando destino**'}`).join('\n') || '- Nada capturado neste dia.'}

### Entregas que chegaram
${x.entregas.map((r) => `- [[${caminhoDaEntrega(r)}]]${r.estado === 'aguardando' ? ' · **falta o seu ok**' : ''}`).join('\n') || '- Nenhuma entrega neste dia.'}

### Feito
${x.feitos.map((f) => `- ${f}`).join('\n') || '- Nada registrado.'}

## Anotações
${x.anotacoes.map((l) => `- ${l}`).join('\n') || (x.hoje ? '*Nada ainda. Escreva na caixa abaixo: é o seu espaço livre.*' : '*Nenhuma anotação neste dia.*')}
${x.hoje ? '' : '\nVer [[diario/padroes.md]].\n'}`;
}
/** Escreve no espaço livre (Anotações) da nota de um dia. */
export function anotarNoDia(c, txt) {
  const a = arquivo(c), t = String(txt || '').trim(); if (!a || !t) return;
  const antes = a.livre || ''; a.livre = (antes ? antes + '\n' : '') + t.split('\n').filter((l) => l.trim()).map((l) => (l.startsWith('- ') ? l : '- ' + l)).join('\n');
  registrar(c, `anotei no dia: ${t.slice(0, 40)}`, diffLinhas(antes, a.livre)); loja.avisar();
}
/** Guarda o que você escreveu hoje (só em memória, enquanto você digita). */
export function responderHoje(k, txt) { diarioHoje.respostas[k] = String(txt ?? ''); }
/** Salva as respostas de hoje na nota do dia (vira um registro seu no histórico). Devolve false se não há nada escrito. */
export function salvarReflexao() {
  if (!diarioHoje.respostas.some((r) => r.trim())) return false;
  const a = arquivo(notaDoDia()), n = diarioHoje.respostas.filter((r) => r.trim()).length;
  diarioHoje.salvo = true;
  if (a) { defProp(a, 'respondido', 'caixa', true, 'treinou');
    registrar(a.c, n === 1 && diarioHoje.perguntas.length === 1 ? 'escrevi no diário de hoje' : `respondi ${n} perguntas do diário`, diarioHoje.perguntas.flatMap((q, k) => (diarioHoje.respostas[k].trim() ? [' ' + q.p, '+' + diarioHoje.respostas[k].trim()] : []))); }
  loja.avisar(); return true;
}
/** Muda uma propriedade do dia (humor, sono, treinou) na nota: vale para a aba Diário e para a Memória. */
export function marcarNoDia(data, k, v) {
  const a = arquivo(`diario/${data}.md`), p = prop(a, k); if (!p || p.v === v) return;
  const antes = p.v; p.v = v; registrar(a.c, `${k}: ${antes} → ${v}`, [`-${k}: ${antes}`, `+${k}: ${v}`]); loja.avisar();
}

// ================================================================== 6. ressurgimento: notas antigas que voltam na hora certa
const REVER = [
  [idc('Sequência longa vale mais que dia perfeito'), 'Há um ano você escreveu isto. Novembro está em 4,3 hábitos por dia, sem nenhum dia perfeito.'],
  [idc('Três opções decidem mais rápido que uma'), 'Tem a ver com a proposta que você entrega hoje às 15:00.'],
  [idc('Hábito novo precisa de gancho em um antigo'), 'Você não abre há 62 dias e ela tem 4 ligações. O hábito "Dormir às 23 h" está sem gancho.'],
  [idc('Sono curto pede treino leve, não folga'), 'O padrão desta nota se repetiu ontem: 5 h 50 de sono e treino reduzido hoje.'],
  ['pessoas/dra-helena.md', 'O retorno de 6 meses venceu: a última consulta foi em maio. O /agendar já achou horário na terça.'],
  ['leituras/Trabalho focado.md', 'Hoje você tem dois blocos de foco na agenda: é a leitura que sustenta esse jeito de trabalhar.'],
];
const revistas = new Map(); // caminho → 'revi' | 'adiar'
/** O que falta rever hoje (escolhido pela triagem, entre todas as pastas de Notas): [{ caminho, titulo, motivo }] */
const proposDe = (tipo) => COFRE.propostas.filter((p) => p.tipo === tipo && p.estado === 'pendente' && p.alvo && arquivo(p.alvo));
/** Com a ponte: as propostas `rever` da triagem e as notas cujas propriedades não batem com o tipo ("Para rever"). */
function reverDaPonte() {
  const da = proposDe('rever').map((p) => ({ caminho: p.alvo, titulo: curto(p.alvo), motivo: p.motivo, id: p.id }));
  const invalidas = ARQUIVOS.filter((a) => a.daPonte && a.valida === false && !da.some((x) => x.caminho === a.c))
    .map((a) => ({ caminho: a.c, titulo: curto(a.c), invalida: true, motivo: `As propriedades não batem com o tipo ${a.tipo || 'nota'}: ${(a.motivos || []).join('; ') || 'confira o frontmatter'}.` }));
  return [...invalidas, ...da];
}
export const ressurgir = () => (LIG() ? reverDaPonte() : REVER.filter(([c]) => arquivo(c) && deNotas(c) && !revistas.has(c)).map(([c, motivo]) => ({ caminho: c, titulo: curto(c), motivo })));
// continuar de onde parou: o que ficou pela metade nas suas notas, também escolhido pela triagem
const CONTINUAR = [
  ['viagens/documentos.md', 'A lista parou no meio: o passaporte está ok e o seguro cotado, falta comprar a passagem.'],
  ['pessoas/ana.md', 'O aniversário é dia 3 e a nota ainda não diz qual presente: cerâmica ou fotografia.'],
  ['trabalho/ideias-de-post.md', 'Três ideias de post anotadas; só uma virou post até agora.'],
  [idc('Responder e-mail cedo estraga a manhã'), 'Rabisco de terça, ainda sem ligação: está pronto para lapidar.'],
  ['casa/manutencao.md', 'Duas tarefas da casa estão abertas, sem data: o filtro de água e o ar-condicionado.'],
  ['leituras/Hábitos atômicos.md', 'As notas de leitura param no começo do livro: faltam os capítulos sobre ambiente.'],
];
/** O que continuar: [{ caminho, titulo, motivo }] (só o que existe e é de Notas) */
export const continuar = () => (LIG() ? proposDe('continuar').filter((p) => deNotas(p.alvo)).map((p) => ({ caminho: p.alvo, titulo: curto(p.alvo), motivo: p.motivo, id: p.id }))
  : CONTINUAR.filter(([c]) => arquivo(c) && deNotas(c)).map(([c, motivo]) => ({ caminho: c, titulo: curto(c), motivo })));
export function marcarRevista(c, como = 'revi') {
  if (LIG()) {
    const p = proposDe('rever').find((x) => x.alvo === c);
    if (p) C.resolverProposta(p.id, como === 'revi' ? 'aceitar' : 'recusar');
    if (como === 'revi') C.mudarNota(c, (a) => { const r = prop(a, 'revista'); if (r) { r.v = loja.hoje(); r.t = 'data'; } else a.props.push(P('revista', 'data', loja.hoje())); }, { erro: 'A revisão não foi marcada' });
    return;
  } revistas.set(c, como); if (como === 'revi') { const a = arquivo(c); if (a) defProp(a, 'revista', 'data', HOJE, 'estagio'); } loja.avisar(); }
/** Notas que têm a ver com esta (dividem tags) e que ainda não estão ligadas, nem de ida nem de volta. */
export function relacionadas(c, max = 3) {
  const a = arquivo(c); if (!a || !a.c.endsWith('.md')) return [];
  const GEN = new Set(['ideia', 'captura', 'entrega', 'diario', 'regras', 'lista', a.c.split('/')[0]]), tags = tagsDe(a, loja).filter((t) => !GEN.has(t));
  if (!tags.length) return [];
  const ja = new Set([...saidas(a, loja), ...entradas(c, loja).map((x) => x.a.c)]);
  return ARQUIVOS.filter((b) => b !== a && b.c.endsWith('.md') && !ja.has(b.c) && !/^(entregas|entrada)\//.test(b.c) && !ehNotaDoDia(b.c) && !b.c.endsWith('CLAUDE.md'))
    .map((b) => ({ c: b.c, tags: tagsDe(b, loja).filter((t) => tags.includes(t)) })).filter((x) => x.tags.length).sort((x, y) => y.tags.length - x.tags.length).slice(0, max);
}
export function ligar(de, para) {
  if (LIG()) { C.mudarNota(de, (a) => { if (saidas(a, loja).includes(para)) return false; a.txt = verTambem(a.txt, para); }, { erro: 'A ligação não foi escrita' }); return; }
  escreverLiga(de, para); loja.avisar();
}
/** Acrescenta `**Ver também:** [[para]]` ao corpo (ou à linha que já existe). */
export const verTambem = (txt, para) => (/\*\*Ver também:\*\*/.test(txt || '') ? txt.replace(/(\*\*Ver também:\*\*[^\n]*)/, `$1 · [[${para}]]`) : String(txt || '').replace(/\s*$/, '\n') + `\n**Ver também:** [[${para}]]\n`);

// ================================================================== as skills desta área: fluxos (as etapas) e entregas (o resultado)
loja.FLUXOS['/triar-entrada'] ??= { modelo: 'Haiku', esforco: 'baixo', custo: 0.01, etapas: [
  { id: 'ctx', nome: 'Ler a caixa de entrada', dur: 2, deps: [], log: ['$ claude -p "/triar-entrada" --model haiku', 'entrada/: capturas sem destino'] },
  { id: 'classifica', nome: 'Decidir o destino de cada uma', dur: 3, deps: ['ctx'], log: ['tarefa · registro · rabisco · juntar · descartar', 'regras em ideias/CLAUDE.md e CLAUDE.md'] },
  { id: 'escreve', nome: 'Guardar no lugar certo', dur: 2, deps: ['classifica'], log: ['+ hoje/tarefas.md', '+ financas/2026-11.md', '+ ideias/'] },
] };
loja.FLUXOS['/triagem'] ??= { modelo: 'Sonnet', esforco: 'médio', custo: 0.06, etapas: [
  { id: 'ctx', nome: 'Ler as regras do cofre', dur: 2, deps: [], log: ['cron 0 18 * * 0 → claude -p "/triagem"', 'ideias/CLAUDE.md'] },
  { id: 'rabiscos', nome: 'Reler os rabiscos', dur: 3, deps: ['ctx'], log: ['entrada/ e ideias/ com estagio: rabisco'] },
  { id: 'ligacoes', nome: 'Procurar ligações', dur: 4, deps: ['ctx'], log: ['em todas as pastas de Notas: ideias, leituras, pessoas, casa, trabalho, viagens…', 'notas que dividem assunto e não se citam'] },
  { id: 'duplicatas', nome: 'Achar duplicatas e soltas', dur: 3, deps: ['ctx'], log: ['2 pares parecidos', 'notas sem nenhuma ligação'] },
  { id: 'escolhe', nome: 'Escolher o que rever e o que continuar', dur: 2, deps: ['ctx'], log: ['todas as pastas de Notas', 'notas antigas que valem hoje · o que ficou pela metade'] },
  { id: 'propoe', nome: 'Escrever as propostas', dur: 3, deps: ['rabiscos', 'ligacoes', 'duplicatas', 'escolhe'], log: ['nada foi mudado: as propostas esperam em Memória → Triagem'] },
] };
loja.FLUXOS['/perguntar-memoria'] ??= { modelo: 'Sonnet', esforco: 'médio', custo: 0.02, etapas: [
  { id: 'ctx', nome: 'Entender a pergunta', dur: 1, deps: [], log: ['$ claude -p "/perguntar-memoria" --model sonnet'] },
  { id: 'busca', nome: 'Procurar nas notas', dur: 2, deps: ['ctx'], log: ['busca por texto, tags e ligações'] },
  { id: 'le', nome: 'Ler as notas que servem', dur: 2, deps: ['busca'], log: ['só leitura: nenhuma nota é alterada'] },
  { id: 'responde', nome: 'Montar a resposta com as citações', dur: 2, deps: ['le'], log: ['cada afirmação aponta para a nota de onde veio'] },
] };
registrarRota('Nota do dia', 'memoria/' + notaDoDia());
loja.registrarEntrega('/perguntar-memoria', (run) => { const r = responder(run.pergunta || tituloPergunta(run));
  return { tipo: 'resposta', titulo: r.titulo, resumo: r.resumo, md: r.md.replace(/\[\[([^\]|]+)\]\]/g, (_, c) => `*(${curto(c)})*`), onde: [['Abrir em Perguntar à memória', 'memoria/perguntar'], ...r.notas.slice(0, 2).map((c) => [curto(c), 'memoria/' + c])] }; });
loja.registrarEntrega('/triagem', () => {
  for (const p of RESERVA.splice(0)) PROPOSTAS.push(p);
  const j = jardim(), n = jardimPendente();
  return { tipo: 'relatorio', titulo: `Triagem da semana: ${j.liga.length} ligações e ${j.nota.length} notas novas sugeridas`, resumo: `${n} propostas esperam você; nada foi mudado nas notas`,
    md: `## O que eu proponho\n| O quê | Quantas |\n|---|---|\n| Ligações entre notas | ${j.liga.length} |\n| Notas permanentes escritas a partir de rabiscos | ${j.nota.length} |\n| Duplicatas para juntar | ${j.dup.length} |\n| Notas soltas, sem ligação | ${j.solta.length} |\n\n## Como funciona\nEu **não mudei nenhuma nota**. Cada proposta espera você na Triagem: você aceita, ajusta ou descarta, uma por uma.\n\n## A que eu olharia primeiro\n${j.nota[0] ? `A nota permanente "**${j.nota[0].titulo}**": ${j.nota[0].porque.toLowerCase()}` : j.liga[0] ? `A ligação entre **${curto(j.liga[0].a)}** e **${curto(j.liga[0].b)}**.` : 'Está tudo em dia.'}`,
    onde: [['Abrir a triagem', 'memoria/triagem'], ['ideias/CLAUDE.md', 'memoria/ideias/CLAUDE.md']] };
});
loja.registrarEntrega('/triar-entrada', () => {
  const pend = entradaPendente(), feitos = pend.map((i) => ({ i, r: triar(i.c) })).filter((x) => x.r);
  const n = (d) => feitos.filter((x) => x.r.destino === d).length;
  const partes = [[n('tarefa'), 'viraram tarefa', 'virou tarefa'], [n('registro'), 'viraram registro', 'virou registro'], [n('ideia'), 'viraram rabisco', 'virou rabisco'], [n('juntar'), 'foram juntadas a notas', 'foi juntada a uma nota'], [n('descartar'), 'foram descartadas', 'foi descartada']].filter((x) => x[0]).map(([k, pl, sg]) => `${k} ${k === 1 ? sg : pl}`);
  return { tipo: 'resumo', titulo: feitos.length ? `Sua caixa de entrada foi triada: ${feitos.length} ${feitos.length === 1 ? 'item' : 'itens'}` : 'A caixa de entrada já estava vazia', resumo: partes.join(', ') || 'nada para triar',
    md: feitos.length ? `## Para onde foi cada coisa\n| Captura | Destino |\n|---|---|\n${feitos.map((x) => `| ${x.i.titulo} | ${arquivo(x.i.c)?.foi || x.r.destino} |`).join('\n')}\n\n## Se eu errei\nAbra a captura em Memória → Caixa de entrada → Triadas e mova para o lugar certo. As capturas continuam guardadas em \`entrada/\`.` : '## Nada para fazer\nNão havia nenhuma captura esperando destino.',
    onde: [['Abrir a caixa de entrada', 'memoria/entrada'], ['Abrir as tarefas', 'agenda/tarefas']] };
});
registrarVivo((c) => ehNotaDoDia(c), (a) => textoDoDia(a));
sincronizarEntregas();
loja.em('muda', sincronizarEntregas);
