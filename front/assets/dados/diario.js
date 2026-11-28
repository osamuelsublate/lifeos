// O Diário: uma nota por dia, `diario/AAAA-MM-DD.md`, a mesma da Memória (não existem duas notas do dia).
//
// - Com a ponte: este módulo é o cache que `clientes/diario.js` enche a partir de `GET /api/diario` (a fatia `diario` do
//   estado, os dias leves) e de `GET /api/diario/:data` (o dia inteiro, sob demanda). As funções exportadas são as
//   mesmas do protótipo (`entrada`, `entradas`, `diarioHoje`, `HOJE`…), lendo do cache; `DIAS` tem todos os dias que a
//   ponte mandou (com ou sem texto), para o gráfico de humor.
// - Sem a ponte: os dados de exemplo do protótipo (as entradas, os padrões, o dia de hoje fixo).
import { diarioGerado } from './_volume.js';
import { ponte } from '../ponte.js';

// ------------------------------------------------------------------ datas
const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dt = (iso) => new Date(iso + 'T12:00:00Z');
/** O dia de hoje (`AAAA-MM-DD`). Com a ponte, a data do sistema no fuso dela (`definirHoje`, chamado pelo cliente). */
export let HOJE = '2026-11-26';
export const definirHoje = (iso) => { HOJE = iso; diarioHoje.data = iso; };
export const dataLonga = (iso) => { const d = dt(iso); return `${SEM[d.getUTCDay()]}, ${d.getUTCDate()} de ${MES[d.getUTCMonth()]}`; };
export const dataCurta = (iso) => { const d = dt(iso); return `${d.getUTCDate()} ${MES[d.getUTCMonth()].slice(0, 3)}`; };
export const diaSem = (iso) => SEM[dt(iso).getUTCDay()].slice(0, 3);

export const horasTxt = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
export const horasNum = (t) => { const m = /(\d+)\s*h\s*(\d+)?/.exec(String(t || '')); return m ? +m[1] + (+m[2] || 0) / 60 : 0; };
export const SEQUENCIA = 18; // dias seguidos com entrada

// ------------------------------------------------------------------ as entradas
// humor: 5 ótimo · 4 bom · 3 neutro · 2 cansado · 1 difícil
export const HUMOR = { 5: ['ótimo', 'sucesso'], 4: ['bom', 'link'], 3: ['neutro', ''], 2: ['cansado', 'atencao'], 1: ['difícil', 'perigo'] };

// hoje: uma folha em branco e uma pergunta só, aberta (o Claude não dirige: você escreve o que quiser)
export const PERGUNTA = 'Me conta: como tem sido o seu dia até agora?';
export const diarioHoje = {
  data: HOJE, salvo: false, humor: null,
  perguntas: [{ p: PERGUNTA, de: 'a pergunta do diário', ic: 'notebook' }],
  respostas: [''],
};
// as carinhas do humor (1 difícil … 5 ótimo): um rosto desenhado, a boca e os olhos mudam com o humor
const BOCA = { 1: 'M8.5 16.6c1.9-2 5.1-2 7 0', 2: 'M9 15.6h6', 3: 'M8.8 15.2h6.4', 4: 'M8.6 14.2c1.9 2.2 4.9 2.2 6.8 0', 5: 'M8 13.6h8c-.5 3.1-2.3 4.4-4 4.4s-3.5-1.3-4-4.4Z' };
const OLHOS = { 1: '<path d="M8.2 9.3 10 10.2M15.8 9.3 14 10.2"/><circle cx="9.3" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="14.7" cy="11" r=".9" fill="currentColor" stroke="none"/>',
  2: '<path d="M8.4 10.6h2M13.6 10.6h2"/>', 3: '<circle cx="9.3" cy="10.3" r="1" fill="currentColor" stroke="none"/><circle cx="14.7" cy="10.3" r="1" fill="currentColor" stroke="none"/>',
  4: '<circle cx="9.3" cy="10.1" r="1" fill="currentColor" stroke="none"/><circle cx="14.7" cy="10.1" r="1" fill="currentColor" stroke="none"/>', 5: '<path d="M8.2 10.6c.6-1.2 1.8-1.2 2.4 0M13.4 10.6c.6-1.2 1.8-1.2 2.4 0"/>' };
/** A carinha de um humor (1..5), em SVG; a cor vem da classe h1..h5. */
export const carinha = (n, cls = '') => `<svg class="carinha h${n} ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/>${OLHOS[n]}<path d="${BOCA[n]}" ${n === 5 ? 'fill="currentColor" fill-opacity=".18"' : ''}/></svg>`;

// [data, humor, sono (h), treinou, título, [[pergunta, resposta] ×3], resumo do Claude, temas, ligações na memória]
const E = [
  ['2026-11-25', 4, 5 + 40 / 60, true, 'Proposta entregue, corpo pedindo cama',
    [['Você fechou a proposta do cliente hoje, depois de três dias adiando. O que destravou?', 'Parar de tentar deixar perfeita. Mandei a versão de ontem com dois ajustes e pronto. O alívio veio na hora, o que mostra que o problema era eu, não a proposta.'],
     ['O treino de força B entrou mesmo com o dia cheio. Valeu a pena?', 'Valeu. Fui às 7 h, antes de abrir o e-mail. Supino a 47,5 kg saiu inteiro. O resto do dia rendeu mais do que a terça, em que não treinei pesado.'],
     ['O que você empurrou para amanhã e por quê?', 'Ligar para o dentista, de novo. Não é falta de tempo, é preguiça de telefone. Vou pedir para o Claude agendar.']],
    'Dia produtivo com pouco sono (5 h 40). Você entregou o que vinha adiando ao baixar a régua do "perfeito", e de novo o treino de manhã veio junto com um dia melhor. Atenção: é o segundo dia seguido abaixo da meta de sono.',
    ['trabalho', 'treino', 'sono'], [['habitos/2026-11.md', 'habitos/2026-11.md'], ['trabalho/proposta-cliente.md', 'trabalho/proposta-cliente.md']]],
  ['2026-11-24', 2, 6 + 5 / 60, true, 'Terça arrastada',
    [['A corrida leve de hoje saiu mais lenta que a da semana passada. Como estava o corpo?', 'Pesado. Dormi tarde vendo série e acordei no automático. Fiz os 5 km, mas sem prazer nenhum.'],
     ['Você respondeu só 2 dos 9 e-mails de trabalho. O que travou?', 'A proposta. Fiquei rodeando ela o dia inteiro e não sobrou cabeça para o resto.'],
     ['Uma coisa pequena que foi boa?', 'O almoço com a Ana. Vinte minutos sem celular.']],
    'Dia de baixa energia depois de dormir 6 h 05. A proposta do cliente ocupou a cabeça sem avançar: terceira entrada seguida em que ela aparece como peso.',
    ['sono', 'trabalho', 'Ana'], [['trabalho/proposta-cliente.md', 'trabalho/proposta-cliente.md']]],
  ['2026-11-23', 4, 7 + 35 / 60, true, 'Segunda que começou bem',
    [['Você abriu a semana com força A às 7 h. O que mudou em relação à segunda passada?', 'Deixei a roupa separada no domingo. Parece bobo, mas tirou a negociação da manhã.'],
     ['O plano da semana pedia três blocos de foco. Quantos aconteceram hoje?', 'Um, de 90 minutos, e foi o suficiente para estruturar a proposta.'],
     ['O que você quer repetir amanhã?', 'Celular fora do quarto. Li 20 páginas antes de dormir.']],
    'Boa segunda: sono na meta (7 h 35), treino cedo e um bloco de foco. A preparação na véspera apareceu como causa direta do bom começo.',
    ['treino', 'foco', 'leitura'], [['agenda/semana-48.md', 'agenda/semana-48.md']]],
  ['2026-11-22', 5, 8 + 10 / 60, false, 'Domingo sem relógio',
    [['Hoje não tinha nada na agenda. Como você usou o dia?', 'Feira de manhã, cozinhei com a Ana, cochilo de tarde. Não abri o notebook.'],
     ['Você pesquisou voos para Lisboa por 40 minutos. Animação ou ansiedade?', 'Animação. Ver que cabe no orçamento deixou a viagem real.'],
     ['O que você quer levar deste domingo para a semana?', 'A calma de fazer uma coisa por vez.']],
    'Descanso de verdade, com o melhor humor da quinzena e 8 h 10 de sono. A viagem a Lisboa aparece pela quarta vez no mês, sempre com tom positivo.',
    ['descanso', 'Ana', 'Lisboa'], [['viagens/lisboa-2027.md', 'viagens/lisboa-2027.md']]],
  ['2026-11-21', 5, 7.4, true, '10 km em 56:40',
    [['Recorde nos 10 km hoje. O que foi diferente?', 'Saí devagar de propósito. Os dois últimos quilômetros foram os mais rápidos, coisa que nunca tinha conseguido.'],
     ['O churrasco na casa do João terminou tarde. Como fica o domingo?', 'Sem alarme. Combinei comigo que domingo é descanso.'],
     ['Algo que te surpreendeu?', 'Não senti falta de olhar o e-mail. Nem lembrei.']],
    'Recorde pessoal na corrida longa e um sábado social. Padrão que se repete: dias com treino terminam com humor melhor.',
    ['treino', 'amigos'], []],
  ['2026-11-20', 3, 6.8, true, 'Sexta de pendências',
    [['Você passou a tarde em tarefas pequenas. Isso te aliviou ou te frustrou?', 'Os dois. Limpei a lista, mas a proposta continuou parada.'],
     ['O levantamento terra subiu para 80 kg. Como foi?', 'Firme. Cinco repetições sem perder a postura.'],
     ['O que você quer fechar antes do fim do mês?', 'A proposta e o contrato do apartamento.']],
    'Dia neutro: produtividade em coisas pequenas, evitando a principal. Bom treino (recorde no terra).',
    ['trabalho', 'treino'], []],
  ['2026-11-19', 2, 5.9, false, 'Sem treino, sem paciência',
    [['Você pulou o treino de hoje. O que pesou na decisão?', 'Reunião cedo e noite mal dormida. Achei que ganharia tempo. Não ganhei.'],
     ['A reunião das 9 h te irritou, pelo que você escreveu no chat. O que aconteceu?', 'Mudaram o escopo de novo. Em vez de falar na hora, engoli e fiquei remoendo.'],
     ['O que te ajudaria numa próxima vez?', 'Pedir cinco minutos antes de responder.']],
    'Dia difícil: pouco sono, sem treino, irritação com mudança de escopo. É o único dia da semana sem treino e o de pior humor.',
    ['sono', 'trabalho'], [['habitos/2026-11.md', 'habitos/2026-11.md']]],
  ['2026-11-18', 4, 7.2, true, 'Reunião de pais e um bom treino',
    [['A reunião na Escola Aurora foi hoje. Como você saiu de lá?', 'Tranquilo. A professora elogiou a leitura dele. Fiquei orgulhoso.'],
     ['Você treinou no horário do almoço pela primeira vez. Funcionou?', 'Funcionou, mas comi correndo. Prefiro de manhã.'],
     ['O que você agradece hoje?', 'A Ana ter ido comigo à escola.']],
    'Dia bom, centrado na família. Treino fora do horário habitual funcionou, com ressalva.',
    ['família', 'Escola Aurora', 'treino'], []],
  ['2026-11-17', 4, 7.5, true, 'Foco de manhã, leve à tarde',
    [['Dois blocos de foco seguidos. O que protegeu esse tempo?', 'Celular no modo avião e a porta fechada. Simples assim.'],
     ['Você recusou um convite para quinta. Foi difícil?', 'Um pouco. Mas a semana já está cheia e eu sabia que ia me arrepender.'],
     ['Uma coisa para amanhã?', 'Chegar dez minutos antes na escola.']],
    'Dia de foco protegido e de limite bem colocado. Sono na meta pelo terceiro dia.',
    ['foco', 'limites'], []],
  ['2026-11-16', 3, 7.0, true, 'Segunda morna',
    [['A semana começou sem plano escrito. Fez falta?', 'Fez. Fiquei reagindo ao que aparecia.'],
     ['O treino saiu?', 'Saiu, força A, sem brilho.'],
     ['O que mudaria?', 'Rodar o /planejar-semana no domingo à noite.']],
    'Dia neutro. Você mesmo ligou a falta de plano ao dia reativo; o /planejar-semana passou a rodar aos domingos depois desta entrada.',
    ['planejamento'], [['agenda/semana-47.md', 'agenda/semana-47.md']]],
  ['2026-11-15', 4, 8.0, false, 'Feira, livro e nada mais',
    [['Você leu 60 páginas hoje. O que está lendo?', 'O livro sobre Lisboa que a Ana me deu. Já estou montando roteiro de cabeça.'],
     ['Descanso completo, sem treino. Como o corpo respondeu?', 'Bem. As pernas pediam.'],
     ['O que te preocupa na semana que vem?', 'A proposta do cliente. Ainda nem comecei.']],
    'Domingo de descanso e leitura. Primeira menção à proposta do cliente como preocupação.',
    ['leitura', 'Lisboa', 'descanso'], []],
  ['2026-11-14', 5, 7.8, true, 'Sábado inteiro',
    [['Corrida longa e almoço em família. O que fez deste um dia bom?', 'Não ter pressa em nada. E ter corrido antes de todo mundo acordar.'],
     ['Você ficou 3 h sem pegar o celular. Percebeu?', 'Só agora, com a pergunta.'],
     ['O que guardar?', 'Sábado de manhã é meu.']],
    'Dia ótimo. Treino cedo, família e pouco celular.',
    ['treino', 'família'], []],
  ['2026-11-13', 3, 6.5, true, 'Sexta cansada',
    [['Fim de semana cheio pela frente e você chegou cansado. O que drenou?', 'Três reuniões seguidas sem intervalo.'],
     ['O treino ajudou ou atrapalhou?', 'Ajudou a desligar. Fui dormir mais leve.'],
     ['Uma coisa para a próxima sexta?', 'Bloquear a tarde.']],
    'Cansaço de reuniões em sequência. O treino funcionou como descompressão.',
    ['trabalho', 'treino'], []],
  ['2026-11-12', 4, 7.3, true, 'Visita ao apartamento',
    [['Vocês visitaram o apartamento de novo. O que confirmou a decisão?', 'A luz da tarde na sala. E o silêncio.'],
     ['Algum receio?', 'O valor do condomínio. Cabe, mas aperta.'],
     ['O que vem agora?', 'Esperar o contrato da Imobiliária Lar.']],
    'Decisão do apartamento amadurecendo. Receio financeiro pontual (condomínio).',
    ['apartamento', 'finanças'], []],
];
if (!ponte.ligada) E.push(...diarioGerado(E[E.length - 1][0])); // os dias antes destes, gerados (o volume de dois anos); com a ponte, vêm do cofre
export const entradas = (ponte.ligada ? [] : E).map(([data, humor, sono, treinou, titulo, qa, resumo, temas, lig]) => ({
  data, humor, sono, treinou, titulo, resumo, temas,
  qa: qa.map(([p, r]) => ({ p, r })),
  ligacoes: lig.map(([txt, caminho]) => ({ txt, caminho })),
  palavras: qa.reduce((s, [, r]) => s + r.split(/\s+/).length, 0) * 3 + 40,
  exec: data === '2026-11-25' ? '1038' : null,
}));
const POR_DATA = new Map();
/** A entrada (um dia com texto) daquela data, ou `undefined`. */
export const entrada = (data) => { if (POR_DATA.size !== entradas.length) { POR_DATA.clear(); for (const e of entradas) POR_DATA.set(e.data, e); } return POR_DATA.get(data); };
/** Com a ponte: todos os dias que ela mandou (`data → dia leve`), com ou sem texto; é de onde vem o humor do gráfico. */
export const DIAS = new Map();
/** Com a ponte: os dias inteiros já carregados (`data → { texto, anotacoes, … }`). */
export const COMPLETOS = new Map();
/** Troca as entradas pelo que veio da ponte (mantém o mesmo array, que outros módulos importam). */
export function trocarEntradas(lista) { entradas.splice(0, entradas.length, ...lista); POR_DATA.clear(); }

// mapa de humor: 12 semanas × 7 dias (seg..dom), 0 = sem entrada, 1..4 intensidade; as duas últimas semanas batem com as entradas
export const humorMapa = (() => {
  const mapa = Array.from({ length: 12 }, (_, s) => Array.from({ length: 7 }, (_, d) => {
    const v = (Math.sin(s * 2.1 + d * 1.3) + Math.cos(s * 0.9 - d * 0.7) + 2) / 4;
    return s < 2 && (d + s) % 4 === 0 ? 0 : 1 + Math.min(3, Math.floor(v * 4));
  }));
  // semana 11 = 23–29 nov (seg 23 … qui 26 = hoje); semana 10 = 16–22 nov; semana 9 = 9–15 nov (qui 12 … dom 15)
  const nivel = (h) => (h >= 5 ? 4 : h === 4 ? 3 : h === 3 ? 2 : 1);
  for (const e of entradas) {
    const d = dt(e.data), dia = (d.getUTCDay() + 6) % 7;
    const sem = 11 - Math.round((dt('2026-11-23') - d + dia * 864e5) / (7 * 864e5));
    if (mapa[sem]) mapa[sem][dia] = nivel(e.humor);
  }
  mapa[11][3] = 0; mapa[11][4] = 0; mapa[11][5] = 0; mapa[11][6] = 0; // hoje (ainda não respondido) e os dias que faltam
  return mapa;
})();

export const padroes = [
  { tit: 'Dias com treino terminam com humor melhor', ev: '6 das 7 últimas entradas com treino têm humor "bom" ou "ótimo"; o único dia sem treino da semana passada foi o pior.', forca: '6 de 7', datas: ['2026-11-25', '2026-11-21', '2026-11-19'], ideia: 'ideias/Dias com treino melhoram meu humor.md' },
  { tit: 'Menos de 6 h 30 de sono derruba o dia seguinte', ev: 'Nas 3 noites curtas do mês, a entrada do dia fala em "arrastado", "sem paciência" ou "pesado".', forca: '3 de 3', datas: ['2026-11-24', '2026-11-19'], ideia: 'ideias/Sono curto pede treino leve, não folga.md' },
  { tit: 'O que você adia volta como peso', ev: 'A proposta do cliente apareceu em 5 entradas seguidas até ser entregue no dia 25. O dentista já está em 3.', forca: '5 entradas', datas: ['2026-11-15', '2026-11-20', '2026-11-25'], ideia: 'ideias/Três opções decidem mais rápido que uma.md' },
  { tit: 'Preparar na véspera muda a manhã', ev: 'Roupa separada, plano escrito e celular fora do quarto aparecem nas manhãs que você descreve como boas.', forca: '4 de 5', datas: ['2026-11-23', '2026-11-17'], ideia: 'ideias/Planejar a semana no domingo tira peso da segunda.md' },
];
export const temas = [['treino', 9], ['trabalho', 7], ['sono', 5], ['Ana', 4], ['Lisboa', 3], ['foco', 3], ['família', 3], ['apartamento', 2], ['leitura', 2]];
