// Agenda: os dados de exemplo e o modelo único. Tarefa, hábito e compromisso são a mesma coisa ("algo a fazer no tempo")
// com propriedades opcionais: domínio, dia + início/fim (se tiver, aparece no calendário), repete (se tiver, é hábito, com
// sequência), prazo, skill (o Claude pode fazer) e origem (lifeos, ou google: veio do Google Agenda pelo conector).
// As tarefas moram em `loja.tarefas` (o Início, a caixa de entrada e o E-mail escrevem lá); hábitos e compromissos, aqui.
// No fim do arquivo ficam os dados das Aprovações (ACOES, ENVELOPES, PREVIAS, REGRAS), que antes viviam em dados/hoje.js.
//
// Com a ponte, `clientes/agenda.js` troca o conteúdo destes arrays pelo que vem dela (tarefas, listas, agendas, eventos,
// hábitos, foco, conflitos), muda o "hoje" (`fixarHoje`) e põe em `ganchos` as funções que levam cada mudança à ponte.
// Sem a ponte, os ganchos ficam vazios e tudo é local, como no protótipo.
import { eventosGerados } from './_volume.js';
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { corSegura } from './dominios.js';

const min = (m) => Date.now() - m * 60e3;

// ------------------------------------------------------------------ o calendário: os dias são índices a partir da segunda da semana de hoje
// Sem a ponte, o de exemplo: seg 23 nov → dom 6 dez de 2026, com hoje na quinta, 26. Com ela, `fixarHoje(loja.hoje())`.
export let DIA0 = new Date(2026, 10, 23);
export let HOJE = 3; // quinta, 26 de novembro
/** O que liga o modelo à ponte (preenchido por clientes/agenda.js): criar, mudar e tirar eventos, hábitos e foco. */
export const ganchos = {};
export const N_DIAS = 14;
export const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const dataDe = (d) => new Date(DIA0.getFullYear(), DIA0.getMonth(), DIA0.getDate() + d);
export const isoDe = (d) => { const x = dataDe(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const diaDe = (iso) => { if (!iso) return null; const [a, m, d] = iso.split('-').map(Number); return Math.round((new Date(a, m - 1, d) - DIA0) / 864e5); };
export let HOJE_ISO = isoDe(HOJE);
/** Muda o "hoje" (AAAA-MM-DD): a semana começa na segunda dele, e os índices de dia contam a partir daí. */
export function fixarHoje(iso) {
  const [a, m, d] = String(iso).split('-').map(Number); if (!a) return;
  const h = new Date(a, m - 1, d), seg = (h.getDay() + 6) % 7;
  DIA0 = new Date(a, m - 1, d - seg); HOJE = seg; HOJE_ISO = isoDe(HOJE);
}
export const hh = (h) => `${String(Math.floor(h + 1e-6)).padStart(2, '0')}:${String(Math.round(((h + 1e-6) % 1) * 60)).padStart(2, '0')}`;
export const emH = (s) => (s ? +s.slice(0, 2) + +s.slice(3) / 60 : null);
export const rotDia = (d) => (d === HOJE ? 'hoje' : d === HOJE + 1 ? 'amanhã' : `${DIAS[((d % 7) + 7) % 7]} ${dataDe(d).getDate()}${dataDe(d).getMonth() === dataDe(HOJE).getMonth() ? '' : ' ' + MESES[dataDe(d).getMonth()]}`);
export const REPETE = { '': 'Não repete', dia: 'Todo dia', uteis: 'Dias úteis', semana: 'Toda semana' };

// ------------------------------------------------------------------ tarefas: o que entra na loja além das 7 de lá, e os campos novos
const NOVAS = [
  { id: 8, txt: 'Assinar o contrato do apartamento', quando: 'agora', feita: false },
  { id: 9, txt: 'Confirmar presença na reunião de pais', quando: 'depois', feita: true },
  { id: 10, txt: 'Renovar o seguro do carro', quando: 'depois', feita: false },
  { id: 11, txt: 'Reservar hotel em Lisboa', quando: 'depois', feita: false },
  { id: 12, txt: 'Fazer as compras da semana', quando: 'depois', feita: false, skill: '/compras' },
  { id: 13, txt: 'Terminar o capítulo 4 de “Como tomar notas”', quando: 'depois', feita: false },
];
// domínio e, quando tem, dia/horário e prazo (dia do prazo em `ate`, para ordenar)
const CAMPOS = {
  1: { dominio: 'trabalho', dia: isoDe(3), prazo: 'hoje, 15:00', ate: 3 },
  2: { dominio: 'financas', prazo: 'seg, 30 nov', ate: 7 },
  3: { dominio: 'saude', prazo: 'esta semana', ate: 6 },
  4: { dominio: 'trabalho', prazo: 'sex, 27 nov', ate: 4 },
  5: { dominio: 'pessoas', prazo: 'sáb, 5 dez', ate: 12 },
  6: { dominio: 'trabalho' }, 7: { dominio: 'lazer' },
  8: { dominio: 'casa', dia: isoDe(4), inicio: '10:00', fim: '10:30', prazo: 'sex, 27 nov', ate: 4 },
  9: { dominio: 'pessoas' },
  10: { dominio: 'financas', prazo: 'sáb, 5 dez', ate: 12 },
  11: { dominio: 'lazer' },
  12: { dominio: 'casa', dia: isoDe(3), inicio: '17:30', fim: '18:15', prazo: 'hoje', ate: 3 },
  13: { dominio: 'estudos', dia: isoDe(5), inicio: '09:00', fim: '10:00' },
};
if (!ponte.ligada && !loja.tarefas.some((t) => t.id === 8)) loja.tarefas.push(...NOVAS);
for (const t of loja.tarefas) if (CAMPOS[t.id] && t.dominio === undefined) Object.assign(t, CAMPOS[t.id]);

// ------------------------------------------------------------------ a lista de tarefas (no molde dos apps de tarefas): prioridade, tags,
// subtarefas e data de entrega. prioridade: 0 nenhuma · 1 baixa · 2 média · 3 alta. Sem `dominio` = caixa de entrada (sem lista).
const MAIS = [
  { id: 14, txt: 'Responder a Marina sobre o prazo de 15/01', dominio: 'trabalho', dia: isoDe(2), prioridade: 3, tags: ['atlas'] },
  { id: 15, txt: 'Mandar o comprovante do IPTU para o contador', dominio: 'financas', dia: isoDe(1), prioridade: 2, tags: ['contas'] },
  { id: 16, txt: 'Levar o terno para a lavanderia', dominio: 'casa', dia: isoDe(4), prioridade: 1 },
  { id: 17, txt: 'Separar a sobremesa para a festa da Ana', dominio: 'pessoas', dia: isoDe(5), prioridade: 2, tags: ['ana'] },
  { id: 18, txt: 'Pedir orçamento da obra da fachada', dominio: 'casa', dia: isoDe(10), prioridade: 1, tags: ['condominio'] },
  { id: 19, txt: 'Tirar a segunda via do RG' },
  { id: 20, txt: 'Trocar a lâmpada do corredor' },
  { id: 21, txt: 'Ver o documentário sobre o Porto', tags: ['lisboa'] },
  { id: 22, txt: 'Curso de inglês: lição 12', dominio: 'estudos', dia: isoDe(4), inicio: '07:30', fim: '08:00', prioridade: 1, tags: ['ingles'] },
  { id: 23, txt: 'Montar a planilha de gastos de dezembro', dominio: 'financas', dia: isoDe(7), prioridade: 1, skill: '/check-financas' },
  { id: 24, txt: 'Comprar adaptador de tomada europeu', dominio: 'lazer', dia: isoDe(16), tags: ['lisboa'] },
  { id: 25, txt: 'Marcar a revisão do carro', dominio: 'casa', prioridade: 1, tags: ['carro'] },
  { id: 26, txt: 'Enviar o relatório Q4 revisado', dominio: 'trabalho', dia: isoDe(1), feita: true, prioridade: 2 },
  { id: 27, txt: 'Agendar um café com o Bruno', dominio: 'trabalho', dia: isoDe(8), tags: ['rede'] },
  { id: 28, txt: 'Ligar para a mãe', dominio: 'pessoas', dia: isoDe(6), prioridade: 1 },
].map((t) => ({ quando: 'depois', feita: false, ...t }));
if (!ponte.ligada && !loja.tarefas.some((t) => t.id === 14)) loja.tarefas.push(...MAIS);
const sub = (...l) => l.map(([txt, f]) => ({ txt, feito: !!f }));
const DETALHES = {
  1: { prioridade: 3, tags: ['proposta', 'atlas'], sub: sub(['Conferir o escopo das 3 opções', 1], ['Checar o reajuste contra o IPCA', 1], ['Ajustar o prazo de entrega para 15/01'], ['Enviar a versão final até 15:00']) },
  2: { prioridade: 3, tags: ['contas', 'condominio'], dia: isoDe(4) },
  3: { prioridade: 2, tags: ['dentista'], dia: isoDe(6) },
  4: { prioridade: 2, tags: ['linkedin'], dia: isoDe(4), sub: sub(['Escolher um dos 3 temas', 1], ['Primeiro rascunho'], ['Revisar o tom']) },
  5: { prioridade: 2, tags: ['ana', 'presente'], dia: isoDe(5), sub: sub(['Ver o curso de cerâmica do ateliê da Vila', 1], ['Comparar com um kit de fotografia'], ['Comprar e embrulhar']) },
  6: { tags: ['email'] }, 7: { tags: ['lisboa'] }, 8: { prioridade: 3, tags: ['apartamento'] }, 9: { tags: ['escola'] },
  10: { prioridade: 2, tags: ['contas', 'carro'], dia: isoDe(12) },
  11: { prioridade: 1, tags: ['lisboa'], dia: isoDe(9), sub: sub(['Filtrar Chiado e Baixa', 1], ['Só com cancelamento grátis'], ['Até R$ 600 a diária']) },
  12: { prioridade: 1, tags: ['compras'], sub: sub(['Conferir a lista em casa/compras.md', 1], ['Comparar os 3 mercados']) },
  13: { prioridade: 1, tags: ['leitura'] },
};
for (const t of loja.tarefas) {
  if (t.prioridade === undefined) { const d = DETALHES[t.id] || {}; t.prioridade = d.prioridade || 0; t.tags = d.tags || t.tags || []; t.sub = d.sub || t.sub || []; if (d.dia && !t.dia) t.dia = d.dia; }
  if (!t.dia && t.ate !== undefined) t.dia = isoDe(t.ate); // o prazo vira a data de entrega
}
export const PRIORIDADES = { 0: ['Sem prioridade', 'neutro'], 1: ['Baixa', 'link'], 2: ['Média', 'atencao'], 3: ['Alta', 'perigo'] };
export const LEMBRETES = { '': 'Sem lembrete', 0: 'Na hora', 5: '5 min antes', 30: '30 min antes', 1440: '1 dia antes' };
/** A data de entrega de uma tarefa da loja (índice do dia) ou null. */
export const diaDaTarefa = (t) => (t.dia ? diaDe(t.dia) : null);
/** Muda um campo de uma tarefa da loja: txt, prioridade, tags, sub, dominio, lembrete, ordem, descartada. Data e horário passam por `definir`. */
export function defTarefa(id, campo, valor) {
  const t = loja.tarefas.find((x) => x.id === +id); if (!t) return;
  if (valor === null || valor === undefined || valor === '') delete t[campo]; else t[campo] = valor;
  loja.avisar();
}
/** Tarefa nova já com tudo o que a adição rápida reconheceu (data, hora, prioridade, tags, lista). */
export function novaTarefaCompleta({ txt, dominio = null, dia = null, inicio = null, prioridade = 0, tags = [] }) {
  const id = novaTarefa(txt, { dominio, dia });
  const t = loja.tarefas.find((x) => x.id === id);
  Object.assign(t, { prioridade, tags, sub: [] });
  if (inicio) { t.inicio = inicio; t.fim = hh(emH(inicio) + 1); if (!t.dia) t.dia = HOJE_ISO; }
  loja.avisar();
  return id;
}

// por id da tarefa: descrição, quem criou, a execução ligada e a linha do tempo
// linha = [{ quem: 'voce' | 'claude' | 'rotina', ic, txt (html), quando }]
export const EXTRA = {
  1: { criada: min(2 * 1440 + 40), por: 'você',
    desc: 'Proposta de renovação do contrato com a Atlas Engenharia (12 meses). Conferir escopo, prazo e o reajuste antes da call das 11:00 e enviar a versão final até as 15:00.',
    pedido: 'Revisar a proposta da Atlas e listar o que falta antes de enviar',
    arquivos: ['trabalho/proposta-cliente.md'],
    linha: [
      { quem: 'claude', ic: 'file', txt: 'resumiu a proposta em 5 pontos e apontou 2 riscos (reajuste acima do índice, prazo de entrega apertado)', quando: min(190) },
      { quem: 'rotina', ic: 'target', txt: '<b>Resumo do dia</b> marcou esta tarefa como o foco de hoje: o prazo é às 15:00', quando: min(95) },
    ] },
  2: { criada: min(5 * 1440), por: 'você', exec: '1044',
    desc: 'Boleto do Condomínio Ed. Aurora, referente a novembro. Costuma chegar por e-mail perto do dia 25.',
    arquivos: ['financas/2026-11.md'],
    linha: [
      { quem: 'rotina', ic: 'mail', txt: '<b>/pagar-contas</b> achou o boleto no Gmail e conferiu o valor: R$ 742,00, igual a outubro', quando: min(52) },
      { quem: 'claude', ic: 'relc', txt: 'preparou o pagamento para 27/11 e parou: pagar sempre passa por você', quando: min(51) },
    ] },
  3: { criada: min(6 * 1440), por: 'você', exec: '1045',
    desc: 'Marcar a limpeza semestral com a Dra. Helena (Clínica Sorriso). De preferência de manhã.',
    arquivos: ['pessoas/dra-helena.md'],
    linha: [
      { quem: 'voce', ic: 'sparkle', txt: 'pediu ao Claude: “agenda o dentista pra mim”', quando: min(141) },
      { quem: 'claude', ic: 'calendar', txt: 'achou dois horários livres na sua agenda: ter 1 dez, 10:00 e qui 3 dez, 09:30', quando: min(140) },
      { quem: 'claude', ic: 'relc', txt: 'escolheu terça, 10:00 e parou: criar eventos passa por você', quando: min(139) },
    ] },
  4: { criada: min(3 * 1440), por: 'você',
    desc: 'Post para o LinkedIn sobre o que aprendi montando o LifeOS. Tom pessoal, até 1.200 caracteres, sem cara de anúncio.',
    linha: [{ quem: 'claude', ic: 'file', txt: 'sugeriu 3 temas a partir do seu diário da semana', quando: min(1500) }] },
  5: { criada: min(4 * 1440), por: 'você',
    desc: 'O aniversário da Ana é na quinta, 3 de dezembro; a festa é no sábado, 28, na casa dela. Teto de **R$ 200**.',
    pedido: 'Sugerir 3 presentes para a Ana até R$ 200',
    arquivos: ['pessoas/ana.md'],
    linha: [{ quem: 'claude', ic: 'book', txt: 'lembrou de uma nota do diário (14 nov): a Ana comentou que quer fazer um curso de cerâmica', quando: min(2900) }] },
  6: { criada: min(1440), por: 'você', feitaEm: min(180),
    desc: 'Zerar o que precisa de resposta minha na caixa de entrada.',
    linha: [
      { quem: 'rotina', ic: 'mail', txt: '<b>/triagem-email</b> separou 3 e-mails que precisam de você e escreveu os rascunhos', quando: min(1470) },
      { quem: 'voce', ic: 'send', txt: 'respondeu 2 direto do rascunho', quando: min(200) },
    ] },
  7: { criada: min(8 * 1440), por: 'você', feitaEm: min(1600),
    desc: 'Juntar passaporte, seguro viagem e comprovantes para Lisboa (12 a 26 de março de 2027).',
    arquivos: ['viagens/lisboa-2027.md'],
    linha: [{ quem: 'claude', ic: 'list', txt: 'listou o que falta em <code>viagens/lisboa-2027.md</code>: passaporte ok (vence em 2031), seguro viagem pendente', quando: min(3 * 1440) }] },
  8: { criada: min(34), por: 'Claude, pela rotina /triagem-email', exec: '1041',
    desc: 'Contrato de locação enviado pela Imobiliária Lar. Revisar, assinar e devolver até sexta-feira.',
    linha: [
      { quem: 'rotina', ic: 'mail', txt: '<b>/triagem-email</b> achou o e-mail da Imobiliária Lar com o contrato e criou esta tarefa', quando: min(34) },
      { quem: 'claude', ic: 'relc', txt: 'escreveu a resposta confirmando a assinatura e parou: enviar passa por você', quando: min(33) },
    ] },
  9: { criada: min(1470), por: 'Claude, pela rotina /triagem-email', exec: '1046', feitaEm: min(1466),
    desc: 'Convite da Escola Aurora para a reunião de pais de sexta, 27 de novembro, às 16:30.',
    linha: [
      { quem: 'rotina', ic: 'mail', txt: '<b>/triagem-email</b> achou o convite da Escola Aurora e escreveu a confirmação', quando: min(1470) },
      { quem: 'voce', ic: 'check', txt: 'aprovou o envio depois de editar o rascunho', quando: min(1467) },
      { quem: 'claude', ic: 'send', txt: 'enviou a confirmação e fechou a tarefa', quando: min(1466) },
    ] },
  10: { criada: min(2 * 1440), por: 'Claude, pela rotina /check-financas',
    desc: 'A apólice do carro vence em 5 de dezembro. No ano passado custou R$ 2.180.',
    pedido: 'Comparar 3 cotações de seguro do carro com a apólice atual',
    linha: [{ quem: 'rotina', ic: 'wallet', txt: '<b>/check-financas</b> avisou: o seguro vence em 9 dias e não há débito automático', quando: min(2 * 1440) }] },
  11: { criada: min(213), por: 'Claude, pela rotina Vigia de passagens',
    desc: 'Hotel para 12 a 26 de março de 2027, perto do Chiado ou da Baixa, com cancelamento grátis.',
    pedido: 'Pesquisar hotéis em Lisboa de 12 a 26 de março, até R$ 600 a diária',
    arquivos: ['viagens/lisboa-2027.md', 'viagens/precos.csv'],
    linha: [{ quem: 'rotina', ic: 'plane', txt: '<b>Vigia de passagens</b> achou o voo por R$ 3.480 (<a href="#/entregas/1039">ver o achado</a>) e sugeriu já segurar um hotel com cancelamento grátis', quando: min(213) }] },
  12: { criada: min(300), por: 'você', exec: '1043',
    desc: 'A lista está em casa/compras.md. Comparar os três mercados de sempre.',
    linha: [{ quem: 'voce', ic: 'sparkle', txt: 'pediu ao Claude por esta tarefa: <code>/compras</code>', quando: min(1) }] },
  13: { criada: min(3 * 1440), por: 'você',
    desc: 'Capítulo sobre notas permanentes. Depois, passar os rabiscos da caixa de entrada para ideias/.',
    arquivos: ['leituras'],
    linha: [] },
};
Object.assign(EXTRA, {
  14: { criada: min(1500), por: 'Claude, pela rotina /triagem-email', desc: 'A Marina perguntou se dá para entregar até 15/01. A resposta depende do escopo escolhido na proposta.', linha: [{ quem: 'rotina', ic: 'mail', txt: '<b>/triagem-email</b> marcou o e-mail da Marina como “precisa de você”', quando: min(1500) }] },
  15: { criada: min(3 * 1440), por: 'você', desc: 'O contador pediu o comprovante do IPTU 2026 para fechar a declaração.', linha: [] },
  17: { criada: min(600), por: 'Claude, pela rotina /triagem-email', desc: 'A Ana pediu uma sobremesa para a festa de sábado. Torta de limão?', linha: [{ quem: 'rotina', ic: 'mail', txt: '<b>/triagem-email</b> leu o convite da Ana e criou esta tarefa', quando: min(600) }] },
  19: { criada: min(2 * 1440), por: 'você, pela caixa de entrada', desc: '', linha: [] },
  22: { criada: min(9 * 1440), por: 'você', desc: 'Lição 12: *present perfect*. 30 minutos antes do trabalho.', linha: [] },
  23: { criada: min(1440), por: 'Claude, pela rotina /check-financas', pedido: '/check-financas montar a planilha de dezembro', desc: 'Com as contas fixas, a meta de Lisboa e o teto de lazer de R$ 500.', linha: [] },
  26: { criada: min(6 * 1440), por: 'você', feitaEm: min(2 * 1440), desc: 'Versão com os ajustes do Bruno.', linha: [] },
});
export const extra = (id) => (EXTRA[id] ||= { criada: Date.now(), por: 'você', linha: [] });

// ------------------------------------------------------------------ hábitos: itens que repetem, com sequência
// seq = dias seguidos até ontem · hoje = já fez hoje · hist = últimos 34 dias (o mais antigo primeiro)
// inicio/fim (opcionais) e dias (0 = seg … 6 = dom; sem `dias`, todo dia): quando tem horário, aparece no calendário
const hist = (seq, furos) => Array.from({ length: 34 }, (_, k) => (34 - k <= seq ? 1 : k === 33 - seq || furos.includes(k) ? 0 : 1));
export const HABITOS = [
  { id: 'h-meditar', nome: 'Meditar', ic: 'lotus', meta: '10 min pela manhã', dominio: 'saude', repete: 'dia', inicio: '07:00', fim: '07:15', seq: 18, hoje: true, hist: hist(18, [3, 9, 15]) },
  { id: 'h-ler', nome: 'Ler', ic: 'book', meta: '20 páginas', dominio: 'estudos', repete: 'dia', seq: 9, hoje: false, hist: hist(9, [1, 6, 7, 13, 20, 24]) },
  { id: 'h-treinar', nome: 'Treinar', ic: 'dumbbell', meta: '4 vezes por semana', dominio: 'saude', repete: 'semana', dias: [0, 2, 3, 5], inicio: '19:00', fim: '20:00', seq: 3, hoje: false,
    hist: hist(3, [0, 2, 5, 7, 9, 12, 14, 16, 19, 21, 23, 26, 28, 30]), nota: 'Hoje: Força C, com volume reduzido (você dormiu pouco).' },
  { id: 'h-agua', nome: 'Água', ic: 'drop', meta: '2 litros', dominio: 'saude', repete: 'dia', seq: 26, hoje: true, hist: hist(26, [4, 7]) },
  { id: 'h-dormir', nome: 'Dormir às 23h', ic: 'bed', meta: 'ontem: 00:20', dominio: 'saude', repete: 'dia', seq: 0, hoje: false, hist: hist(0, [2, 8, 9, 16, 22, 27, 33]) },
  { id: 'h-celular', nome: 'Sem celular', ic: 'moon', meta: 'na cama, após as 22:30', dominio: 'saude', repete: 'dia', seq: 5, hoje: false, hist: hist(5, [5, 11, 12, 18, 25, 28]) },
  { id: 'h-revisao', nome: 'Revisão da semana', ic: 'calcheck', meta: 'o que andou e o que fica', dominio: 'trabalho', repete: 'semana', dias: [4], inicio: '12:00', fim: '12:30', seq: 6, hoje: false, semanal: true,
    hist: Array.from({ length: 34 }, (_, k) => ((((HOJE - 34 + k) % 7) + 7) % 7 === 4 ? 1 : -1)) }, // -1 = não era dia
];
// o hábito cai neste dia? (d = índice do dia no calendário de exemplo)
export const habitoNoDia = (h, d) => !h.pausado && (h.dias ? h.dias.includes(((d % 7) + 7) % 7) : h.repete === 'uteis' ? d % 7 < 5 : true);
export function sincHabitos() { // a fração de hoje alimenta o gráfico de contribuição do Início (a última semana, no dia de hoje)
  const diarios = HABITOS.filter((h) => !h.semanal && habitoNoDia(h, HOJE));
  if (loja.habitos[51]) loja.habitos[51][((HOJE % 7) + 7) % 7] = diarios.length ? diarios.filter((h) => h.hoje).length / diarios.length : 0;
}
sincHabitos();

// ------------------------------------------------------------------ compromissos: vieram do Google Agenda (origem google)
// e os blocos que o Claude propôs (origem lifeos, tracejados até você aprovar na execução que os segura)
const e = (id, dia, ini, fim, nome, dominio, mais = {}) => ({ id: 'e-' + id, dia, ini, fim, nome, dominio, origem: 'google', ...mais });
export const eventos = [
  e('semanal', 0, 11.5, 12.5, 'Reunião semanal da equipe', 'trabalho', { onde: 'Sala Jatobá', com: 'Equipe (8)' }),
  e('umaum', 0, 14, 14.75, '1:1 com Rafael', 'trabalho', { onde: 'Vídeo', com: 'Rafael Nunes' }),
  e('q4', 1, 10, 11.5, 'Revisão do relatório Q4', 'trabalho', { onde: 'Sala Ipê', com: 'Bruno Teixeira' }),
  e('daily', 3, 9, 9.5, 'Daily do time', 'trabalho', { onde: 'Google Meet', com: 'Equipe (8)' }),
  e('atlas', 3, 11, 11.75, 'Call com a Atlas Engenharia', 'trabalho', { onde: 'Zoom', com: 'Marina Costa (cliente)', nota: 'Ela quer a resposta sobre o prazo de 15/01. A proposta sai até as 15:00.' }),
  e('almoco', 3, 13, 14, 'Almoço com a Ana', 'pessoas', { onde: 'Cantina da Praça' }),
  e('workshop', 3, 14, 15.5, 'Workshop de produto', 'trabalho', { onde: 'Sala Ipê', com: 'Equipe Produto', conflito: 'c1' }),
  e('imobiliaria', 3, 15, 15.5, 'Ligar para a Imobiliária Lar', 'casa', { onde: 'Telefone', conflito: 'c1' }),
  e('pais', 4, 16.5, 17.5, 'Reunião de pais', 'pessoas', { onde: 'Escola Aurora, sala 12', conflito: 'c2' }),
  e('fechamento', 4, 17, 18, 'Fechamento com o financeiro', 'trabalho', { onde: 'Vídeo', com: 'Financeiro', conflito: 'c2' }),
  e('ana', 5, 13, 16, 'Aniversário da Ana', 'pessoas', { onde: 'Casa da Ana', nota: 'Levar sobremesa e o presente.' }),
  e('mae', 6, 12.5, 15, 'Almoço na casa da mãe', 'pessoas', { onde: 'Casa da mãe', conflito: 'c3' }),
  e('futebol', 6, 14, 15.5, 'Futebol com o Pedro', 'lazer', { onde: 'Quadra do clube', conflito: 'c3' }),
  // ---- semana seguinte
  e('semanal2', 7, 11.5, 12.5, 'Reunião semanal da equipe', 'trabalho', { onde: 'Sala Jatobá', com: 'Equipe (8)' }),
  e('marina2', 9, 15, 16, 'Fechamento da proposta com a Atlas', 'trabalho', { onde: 'Vídeo', com: 'Marina Costa (cliente)' }),
  e('assembleia', 10, 19.5, 21, 'Assembleia do condomínio', 'casa', { onde: 'Salão do Ed. Aurora', nota: 'Pauta: orçamento 2027 e obra da fachada.' }),
  e('rh', 11, 10, 10.5, 'Prazo: pedir dias extras ao RH', 'trabalho', { onde: 'E-mail' }),
  // ---- semanas anteriores (para o mês não parecer vazio)
  e('p-semanal1', -14, 11.5, 12.5, 'Reunião semanal da equipe', 'trabalho', { onde: 'Sala Jatobá', com: 'Equipe (8)' }),
  e('p-show', -17, 21, 23, 'Show no Espaço das Américas', 'lazer', { onde: 'Barra Funda', com: 'Ana' }),
  e('p-jantar', -10, 20, 22, 'Jantar com a Ana', 'pessoas', { onde: 'Restaurante Lilia' }),
  e('p-tri', -7, 10, 12, 'Planejamento trimestral', 'trabalho', { onde: 'Sala Ipê', com: 'Liderança' }),
  e('p-semanal2', -7, 11.5, 12.5, 'Reunião semanal da equipe', 'trabalho', { onde: 'Sala Jatobá', com: 'Equipe (8)' }),
  e('p-retro', -4, 16, 17, 'Retro do time', 'trabalho', { onde: 'Google Meet', com: 'Equipe (8)' }),
  e('p-corrida', -2, 7, 8, 'Corrida longa: 10 km', 'saude', { onde: 'Parque Villa-Lobos' }),
  e('p-kickoff', 1, 9, 10, 'Kickoff com a Atlas Engenharia', 'trabalho', { onde: 'Zoom', com: 'Marina Costa (cliente)' }),
  e('p-pais', 13, 19, 20, 'Reunião do conselho do condomínio', 'casa', { onde: 'Salão do Ed. Aurora' }),
  // ---- propostos pelo Claude: seguem a execução (exec) e a etapa que os cria
  e('foco-qui', 3, 9.5, 11, 'Foco: proposta do cliente', 'trabalho', { origem: 'lifeos', foco: true, exec: '1042', etapa: 'eventos', nota: 'Bloco sem reuniões para revisar a proposta antes da call das 11:00.' }),
  e('foco-sex', 4, 14, 16, 'Foco: post da semana', 'trabalho', { origem: 'lifeos', foco: true, exec: '1042', etapa: 'eventos', nota: 'Sexta à tarde costuma ficar livre; termina antes da reunião de pais.' }),
  e('foco-seg', 7, 9, 11, 'Foco: planejamento de dezembro', 'trabalho', { origem: 'lifeos', foco: true, exec: '1042', etapa: 'eventos', nota: 'Segunda cedo, antes da reunião semanal.' }),
  e('dentista', 8, 10, 11, 'Dentista (Dra. Helena)', 'saude', { exec: '1045', etapa: 'evento', onde: 'Clínica Sorriso, Rua das Flores, 120', nota: 'A clínica ofereceu terça 10:00 ou quinta 09:30; terça de manhã está livre.' }),
];
// ------------------------------------------------------------------ agendas (só para eventos) e repetição
// Evento mora numa AGENDA (como as "Minhas agendas" do Google Agenda); tarefa mora numa LISTA de tarefas. São conjuntos separados.
export const CALENDARIOS = [
  { id: 'trabalho', nome: 'Trabalho', cor: 'var(--link)' }, { id: 'pessoal', nome: 'Pessoal', cor: 'var(--marca)' }, { id: 'casa', nome: 'Casa', cor: 'var(--atencao)' },
  { id: 'saude', nome: 'Saúde', cor: 'var(--sucesso)' }, { id: 'lazer', nome: 'Lazer', cor: 'var(--perigo)' },
];
if (!ponte.ligada) eventos.push(...eventosGerados(-21, 14)); // o volume (dados/_volume.js): dois anos de compromissos fora destas semanas (só sem a ponte)
const CAL_DO_DOMINIO = { trabalho: 'trabalho', pessoas: 'pessoal', casa: 'casa', saude: 'saude', lazer: 'lazer', financas: 'casa', estudos: 'pessoal' };
for (const x of eventos) x.cal ??= CAL_DO_DOMINIO[x.dominio] || 'pessoal';
export const calendario = (id) => CALENDARIOS.find((c) => c.id === id) || null;
export const corDoCal = (id) => corSegura(calendario(id)?.cor || 'var(--neutro)');
export function criarCalendario(nome, cor) {
  const n = String(nome || '').trim(); if (!n || CALENDARIOS.some((c) => c.nome.toLowerCase() === n.toLowerCase())) return null;
  let id = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agenda', k = 2;
  while (calendario(id)) id = id.replace(/-\d+$/, '') + '-' + k++;
  const c = { id, nome: n.charAt(0).toUpperCase() + n.slice(1), cor, tipo: 'local' }; CALENDARIOS.push(c); loja.avisar(); ganchos.criarAgenda?.(c); return c;
}
export function editarCalendario(id, { nome, cor } = {}) {
  const c = calendario(id); if (!c) return null;
  const n = String(nome ?? c.nome).trim();
  if (n.toLowerCase() !== c.nome.toLowerCase() && CALENDARIOS.some((x) => x.nome.toLowerCase() === n.toLowerCase())) return null;
  const antes = { nome: c.nome, cor: c.cor };
  if (n) c.nome = n.charAt(0).toUpperCase() + n.slice(1); if (cor) c.cor = cor; loja.avisar(); ganchos.editarAgenda?.(c, antes); return c;
}
const diaSem = (d) => ((d % 7) + 7) % 7; // 0 = segunda
/** Sem contar o limite de vezes: a regra de repetição cai no dia d? */
function naRegra(x, d) {
  const rp = x.rep, n = d - x.dia, c = Math.max(1, rp.cada || 1);
  if (n < 0) return false;
  if (rp.freq === 'dia') return n % c === 0;
  if (rp.freq === 'semana') { const dias = rp.dias?.length ? rp.dias : [diaSem(x.dia)]; return dias.includes(diaSem(d)) && Math.floor((d - (x.dia - diaSem(x.dia))) / 7) % c === 0; }
  const a = dataDe(x.dia), b = dataDe(d); if (a.getDate() !== b.getDate()) return false;
  const meses = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  return rp.freq === 'mes' ? meses % c === 0 : a.getMonth() === b.getMonth() && (b.getFullYear() - a.getFullYear()) % c === 0;
}
/** O evento acontece no dia d? rep = { freq: 'dia' | 'semana' | 'mes' | 'ano', cada, dias: [0..6] (seg = 0, só na semana), ate: dia | null, vezes: n | null } */
export function ocorreEm(x, d) {
  if (!x.rep) return x.dia === d;
  if (x.excecoes?.includes(d)) return false; // a ocorrência que saiu da série ("só este") ou foi excluída
  if (d < x.dia || d - x.dia > 3700 || (x.rep.ate !== null && x.rep.ate !== undefined && d > x.rep.ate) || !naRegra(x, d)) return false;
  if (!x.rep.vezes) return true;
  let n = 0; for (let t = x.dia; t <= d && n <= x.rep.vezes; t++) if (naRegra(x, t)) n++; // as exceções contam (como no Google)
  return n <= x.rep.vezes;
}
const DIAS_CHEIOS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
/** A repetição em palavras: "toda semana, na terça e na quinta, até 30 dez". */
export function repeticaoTxt(x) {
  const rp = x.rep; if (!rp) return '';
  const c = Math.max(1, rp.cada || 1), U = { dia: ['todo dia', 'dias'], semana: ['toda semana', 'semanas'], mes: ['todo mês', 'meses'], ano: ['todo ano', 'anos'] }[rp.freq];
  let t = c === 1 ? U[0] : `a cada ${c} ${U[1]}`;
  if (rp.freq === 'semana') { const dias = (rp.dias?.length ? rp.dias : [diaSem(x.dia)]).slice().sort((a, b) => a - b); t = dias.join() === '0,1,2,3,4' && c === 1 ? 'dias úteis' : `${t}, ${dias.map((k) => DIAS[k]).join(', ')}`; }
  if (rp.freq === 'mes') t += `, no dia ${dataDe(x.dia).getDate()}`;
  if (rp.vezes) t += `, ${rp.vezes} vezes`; else if (rp.ate !== null && rp.ate !== undefined) t += `, até ${dataDe(rp.ate).getDate()} ${MESES[dataDe(rp.ate).getMonth()]}`;
  return t;
}

export const conflitos = [
  { id: 'c1', quando: 'Hoje, 15:00', a: 'Workshop de produto (14:00–15:30)', b: 'Ligar para a Imobiliária Lar (15:00)',
    sugestao: 'Passar a ligação para 16:00, depois do workshop.', pedido: '/agendar mover "Ligar para a Imobiliária Lar" para hoje 16:00', aprova: 'Mover evento: Ligar para a Imobiliária Lar → hoje, 16:00' },
  { id: 'c2', quando: 'Sexta, 16:30', a: 'Reunião de pais (16:30–17:30)', b: 'Fechamento com o financeiro (17:00–18:00)',
    sugestao: 'Pedir ao Financeiro para começar às 17:30.', pedido: '/agendar propor 17:30 para "Fechamento com o financeiro"', aprova: 'Enviar e-mail ao Financeiro: propor 17:30' },
  { id: 'c3', quando: 'Domingo, 14:00', a: 'Almoço na casa da mãe (12:30–15:00)', b: 'Futebol com o Pedro (14:00–15:30)',
    sugestao: 'Encurtar o almoço na agenda para 13:45 e avisar o Pedro que você chega em cima da hora.', pedido: '/agendar encurtar "Almoço na casa da mãe" para 13:45', aprova: 'Mover evento: Almoço na casa da mãe → termina 13:45' },
];
for (const c of conflitos) c.dia = eventos.find((x) => x.conflito === c.id)?.dia; // o dia fica guardado: resolvido, o conflito sai dos eventos
const RESOLVE = { c1: ['e-imobiliaria', 16, 16.5], c2: ['e-fechamento', 17.5, 18.5], c3: ['e-mae', 12.5, 13.75] };

export const FOCO = {
  tarefa: 1, fonte: 'Resumo do dia · 07:00', exec: '1040',
  porque: [
    'O prazo é hoje às 15:00, e a call com a Atlas é às 11:00.',
    'Sua manhã está livre das 09:30 às 11:00: uma hora e meia sem interrupção.',
    'Você dormiu 5 h 40, então o treino das 19:00 ficou mais leve para sobrar energia à tarde.',
  ],
};

// ------------------------------------------------------------------ execuções que seguram algo da agenda
// Leva uma execução recém-criada direto para a etapa de aprovação (o trabalho anterior já estava feito na página).
/** Aplica a solução sugerida para um conflito (você aceitou no chat): o evento muda e o conflito some. Devolve o evento mudado. */
export function resolverConflito(id) {
  const c = conflitos.find((y) => y.id === id); if (!c || c.resolvido) return null;
  if (ganchos.resolverConflito) return ganchos.resolverConflito(c);
  const [eid, ini, fim] = RESOLVE[id], x = eventos.find((y) => y.id === eid); if (x) Object.assign(x, { ini, fim });
  c.resolvido = true; c.porChat = true; eventos.forEach((y) => { if (y.conflito === id) delete y.conflito; });
  loja.avisar(); return x;
}
export function pararNaAprovacao(r, texto, rascunho) {
  const k = r.etapas.findIndex((x) => x.aprova);
  if (k < 0) return r;
  r.etapas.slice(0, k).forEach((x) => { x.estado = 'feito'; x.t = x.dur; x.linhas = [...x.log]; });
  Object.assign(r.etapas[k], { aprova: texto, estado: 'aguardando', linhas: [...r.etapas[k].log] });
  r.estado = 'aguardando'; r.inicio = Date.now(); r.custo = 0.004; r.tokens = 2400;
  if (rascunho) r.rascunho = rascunho;
  loja.avisar();
  return r;
}
// null | 'andando' | 'aguardando' | 'feito' | 'recusado'
export function estadoExec(id) {
  const r = id && loja.exec(id);
  if (!r) return null;
  if (r.estado === 'aguardando') return 'aguardando';
  if (r.estado === 'feito') return 'feito';
  if (r.estado === 'cancelado' || r.estado === 'erro') return 'recusado';
  return 'andando';
}
// uma proposta do Claude (bloco de foco, dentista): null | 'montando' | 'aguarda' | 'criando' | 'criado' | 'recusado'
export function estadoProposta(ev) {
  if (ev.proposta) return 'aguarda'; // uma proposta de evento da triagem: espera o seu aceite
  if (ev.proposto && !(ev.exec && ev.etapa)) return 'aguarda'; // um evento que uma rotina gravou como proposta
  if (!ev.exec || !ev.etapa) return null;
  const r = loja.exec(ev.exec); if (!r) return 'aguarda';
  const fim = r.etapas.find((x) => x.id === ev.etapa), ap = r.etapas.find((x) => x.aprova);
  if (fim?.estado === 'feito') return 'criado';
  if (r.estado === 'cancelado' || ap?.estado === 'erro') return 'recusado';
  if (ap?.estado === 'fila') return 'montando';
  return ap?.estado === 'aguardando' ? 'aguarda' : 'criando';
}
// quando a execução de um conflito termina, a agenda muda de fato; quando a de "mostrar no Google" termina, o item ganha o selo
export function sincronizar() {
  if (ganchos.ligada) return; // com a ponte, os conflitos vêm dela (e "Aplicar" muda o evento direto)
  for (const c of conflitos) {
    if (c.resolvido || estadoExec(c.exec) !== 'feito') continue;
    const [id, ini, fim] = RESOLVE[c.id], alvo = eventos.find((x) => x.id === id); if (alvo) Object.assign(alvo, { ini, fim });
    c.resolvido = true;
    eventos.forEach((x) => { if (x.conflito === c.id) delete x.conflito; });
  }
}

// ------------------------------------------------------------------ o modelo único
// item = { id, tipo: 'tarefa' | 'habito' | 'compromisso', titulo, dominio, dia (índice | null), ini, fim (horas decimais | null),
//          repete, prazo, skill, origem: 'lifeos' | 'google', feito, ref (o objeto de origem), prop (estado da proposta) }
const daTarefa = (t) => ({ id: String(t.id), tipo: t.repete ? 'habito' : 'tarefa', titulo: t.txt, dominio: t.dominio || null, dia: diaDe(t.dia), ini: emH(t.inicio), fim: emH(t.fim),
  repete: t.repete || null, prazo: t.prazo || null, ate: t.ate ?? null, skill: t.skill || null, origem: 'lifeos', feito: !!t.feita, noGoogle: t.noGoogle || null, ref: t, deposito: 'tarefa' });
const doHabito = (h) => ({ id: h.id, tipo: h.repete ? 'habito' : 'tarefa', titulo: h.nome, dominio: h.dominio || null, dia: null, ini: emH(h.inicio), fim: emH(h.fim),
  repete: h.repete || null, prazo: null, skill: h.skill || null, origem: 'lifeos', feito: !!h.hoje, noGoogle: h.noGoogle || null, ref: h, deposito: 'habito' });
const doEvento = (x) => ({ id: x.id, tipo: x.foco ? 'tarefa' : 'compromisso', titulo: x.nome, dominio: x.dominio || null, dia: x.dia, ini: x.ini, fim: x.fim,
  repete: null, prazo: null, skill: null, origem: x.origem, feito: false, ref: x, deposito: 'evento', prop: estadoProposta(x), conflito: x.conflito || null, foco: !!x.foco, cal: x.cal || null, rep: x.rep || null });

export const tarefas = () => loja.tarefas.map(daTarefa).filter((i) => i.tipo === 'tarefa');
export const habitos = () => [...HABITOS.map(doHabito), ...loja.tarefas.map(daTarefa)].filter((i) => i.tipo === 'habito');
export const compromissos = () => eventos.map(doEvento);
export const itens = () => [...loja.tarefas.map(daTarefa), ...HABITOS.map(doHabito), ...eventos.map(doEvento)];
export function item(id) {
  const s = String(id);
  if (/^\d+$/.test(s)) { const t = loja.tarefas.find((x) => x.id === +s); return t ? daTarefa(t) : null; }
  const h = HABITOS.find((x) => x.id === s); if (h) return doHabito(h);
  const x = eventos.find((y) => y.id === s); return x ? doEvento(x) : null;
}
// tudo que cai num dia (d = índice, ou data ISO): compromissos, tarefas daquele dia e hábitos que repetem nele.
// Cada um vem com `ini`/`fim` (ou null: sem horário). Propostas recusadas ou ainda sendo montadas ficam de fora.
export function itensDoDia(d = HOJE) {
  if (typeof d === 'string') d = diaDe(d);
  const evs = eventos.filter((x) => ocorreEm(x, d)).map((x) => ({ ...doEvento(x), dia: d })).filter((x) => x.prop !== 'recusado' && x.prop !== 'montando');
  const tars = loja.tarefas.map(daTarefa).filter((i) => i.tipo === 'tarefa' && (i.dia === d || (d === HOJE && i.dia === null && i.ref.quando === 'agora' && !i.feito)));
  const habs = habitos().filter((i) => (i.deposito === 'habito' ? habitoNoDia(i.ref, d) : true)).map((i) => ({ ...i, dia: d, feito: d === HOJE ? i.feito : d < HOJE ? feitoNoDia(i.ref, d) : false }));
  return [...evs, ...tars, ...habs];
}
// o hábito foi feito num dia passado? (lê o histórico: a última posição é ontem)
function feitoNoDia(h, d) { const k = 33 - (HOJE - 1 - d); return h.hist && k >= 0 ? h.hist[k] === 1 : false; }
export const habitosDeHoje = () => habitos().filter((i) => (i.deposito === 'habito' ? habitoNoDia(i.ref, HOJE) && !i.ref.semanal : true));
// os que têm hora, com a coluna de cada um quando se sobrepõem (para desenhar lado a lado)
export function comHorario(d) {
  const evs = itensDoDia(d).filter((i) => i.ini !== null).map((i) => ({ ...i, fim: i.fim ?? i.ini + 0.5 })).sort((a, b) => a.ini - b.ini || b.fim - a.fim);
  let grupo = [], fimGrupo = -1;
  const fechar = () => { const n = Math.max(1, ...grupo.map((x) => x.col + 1)); grupo.forEach((x) => (x.cols = n)); grupo = []; };
  for (const x of evs) {
    if (x.ini >= fimGrupo) fechar();
    const usadas = grupo.filter((y) => y.fim > x.ini).map((y) => y.col);
    x.col = 0; while (usadas.includes(x.col)) x.col++;
    grupo.push(x); fimGrupo = Math.max(fimGrupo, x.fim);
  }
  fechar();
  return evs;
}
export const semHorario = (d) => itensDoDia(d).filter((i) => i.ini === null);

// ------------------------------------------------------------------ mudar um item (vale para os três depósitos)
// O calendário é o do Google, sincronizado: o que VOCÊ muda aqui (arrastar, esticar, editar) vale na hora e vai para lá.
// O que passa pelo seu ok é o que o CLAUDE propõe mudar.
// escopo (numa série): 'todos' (padrão: mover uma ocorrência move a série inteira), 'este' ou 'seguintes'
export function darHorario(id, d, ini, fim, de = null, escopo = 'todos') { // de: o dia da ocorrência que você arrastou (numa série)
  const i = item(id); if (!i) return false;
  const r = i.ref;
  if (i.deposito === 'evento') {
    const antes = copiaEv(r);
    let novo = null;
    if (r.rep && de !== null && escopo !== 'todos') novo = destacar(r, de, escopo, { dia: d, ini, fim });
    else if (r.rep && de !== null) { const k = d - de; r.dia += k; if (r.rep.dias?.length) r.rep.dias = r.rep.dias.map((w) => diaSem(w + k)); if (r.rep.ate !== null && r.rep.ate !== undefined) r.rep.ate += k; if (r.excecoes) r.excecoes = r.excecoes.map((x) => x + k); Object.assign(r, { ini, fim }); }
    else Object.assign(r, { dia: d, ini, fim });
    reverConflitos();
    ganchos.mudarEvento?.(r, antes, { tempo: true, de, escopo, novo, campos: { dia: d, ini, fim } });
  }
  else { r.inicio = hh(ini); r.fim = hh(fim); if (i.deposito === 'tarefa') r.dia = isoDe(d); }
  loja.avisar(); return true;
}
/** Um conflito some quando os dois compromissos deixam de se sobrepor (você moveu um deles). */
export function reverConflitos() {
  if (ganchos.reverConflitos) { ganchos.reverConflitos(); return; }
  for (const c of conflitos) {
    if (c.resolvido) continue;
    const [x, y] = eventos.filter((e2) => e2.conflito === c.id);
    if (x && y && x.dia === y.dia && x.ini < y.fim && y.ini < x.fim) continue;
    c.resolvido = true; c.manual = !c.exec || estadoExec(c.exec) !== 'feito';
    eventos.forEach((e2) => { if (e2.conflito === c.id) delete e2.conflito; });
  }
}
/** As pessoas de um compromisso: [{ nome }] (os antigos guardavam um texto só em `com`). */
export const pessoasDe = (x) => x.pessoas || (x.com ? x.com.split(/\s*,\s*/).filter(Boolean).map((nome) => ({ nome })) : []);
let seqEvento = 1;
const copiaEv = (x) => { try { return structuredClone({ ...x, anexos: (x.anexos || []).map(({ arquivo, ...a }) => a) }); } catch { return JSON.parse(JSON.stringify(x)); } };
/**
 * Uma ocorrência sai da série com a mudança ("só este": a série ganha a exceção; "este e os seguintes": a série termina
 * na véspera e a cópia é a série nova). Devolve o evento novo (a cópia), já no calendário.
 */
function destacar(x, de, escopo, campos) {
  const k = campos.dia - de;
  const novo = { ...copiaEv(x), id: 'e-novo-' + seqEvento++, ...campos };
  delete novo.conflito; delete novo.pendente; delete novo.acao;
  if (escopo === 'este') { x.excecoes = [...new Set([...(x.excecoes || []), de])]; delete novo.rep; delete novo.excecoes; novo.serieDe = x.id; }
  else {
    novo.dia = campos.dia; novo.rep = { ...x.rep, ...(x.rep.dias?.length ? { dias: x.rep.dias.map((w) => diaSem(w + k)) } : {}) };
    if (x.rep.ate !== null && x.rep.ate !== undefined) novo.rep.ate = x.rep.ate + k;
    novo.excecoes = (x.excecoes || []).filter((y) => y >= de).map((y) => y + k);
    x.rep = { ...x.rep, ate: de - 1 }; delete x.rep.vezes;
  }
  eventos.push(novo);
  return novo;
}
/** Compromisso novo, criado por você no calendário: nasce na agenda escolhida (no Google Agenda, quando ela é de lá). */
export function novoEvento({ nome, dia, ini, fim, cal = 'pessoal', dominio = null, onde = '', link = '', pessoas = [], desc = '', rep = null, anexos = [] }) {
  const x = { id: 'e-novo-' + seqEvento++, dia, ini, fim, nome, cal, dominio, origem: ganchos.origemDaAgenda?.(cal) ?? 'google', onde, link, pessoas, desc, anexos, ...(rep ? { rep } : {}), daqui: true };
  eventos.push(x); loja.avisar(); ganchos.criarEvento?.(x); return x.id;
}
/**
 * Muda campos de um compromisso (nome, dia, ini, fim, cal, dominio, onde, link, pessoas, desc, rep, anexos).
 * Numa série, `escopo` diz o alcance ('todos', 'este' ou 'seguintes') e `de` o dia da ocorrência aberta.
 */
export function editarEvento(id, campos, { escopo = 'todos', de = null } = {}) {
  const x = eventos.find((y) => y.id === id); if (!x) return false;
  const antes = copiaEv(x);
  let novo = null;
  if (x.rep && escopo !== 'todos' && de !== null) { const { rep, ...resto } = campos; novo = destacar(x, de, escopo, { ...resto, dia: campos.dia ?? de }); if (escopo === 'seguintes' && rep !== undefined) { if (rep) novo.rep = rep; else delete novo.rep; } }
  else { Object.assign(x, campos); if ('pessoas' in campos) delete x.com; if ('rep' in campos && !campos.rep) { delete x.rep; delete x.excecoes; } }
  reverConflitos(); loja.avisar();
  ganchos.mudarEvento?.(x, antes, { de, escopo, novo, campos });
  return true;
}
/** Tira o compromisso (numa série, `escopo` 'todos', 'este' ou 'seguintes' a partir do dia `de`). Devolve o que saiu. */
export function removerEvento(id, { escopo = 'todos', de = null } = {}) {
  const k = eventos.findIndex((y) => y.id === id); if (k < 0) return null;
  const x = eventos[k], antes = copiaEv(x);
  if (x.rep && de !== null && escopo === 'este') x.excecoes = [...new Set([...(x.excecoes || []), de])];
  else if (x.rep && de !== null && escopo === 'seguintes' && de > x.dia) { x.rep = { ...x.rep, ate: de - 1 }; delete x.rep.vezes; }
  else eventos.splice(k, 1);
  reverConflitos(); loja.avisar();
  ganchos.removerEvento?.(x, antes, { escopo: eventos.includes(x) ? escopo : 'todos', de });
  return x;
}
export const devolverEvento = (x) => { if (x && !eventos.includes(x)) { eventos.push(x); loja.avisar(); ganchos.devolverEvento?.(x); } };
/** Uma proposta do Claude vira um evento de verdade (o seu clique é o ok): a da triagem é aceita; a gravada no cofre perde o tracejado. */
export function aceitarProposta(id) {
  const x = eventos.find((y) => y.id === id); if (!x) return false;
  if (ganchos.aceitarProposta) return ganchos.aceitarProposta(x);
  delete x.proposta; x.proposto = false; loja.avisar(); return true;
}
export function tirarHorario(id) {
  const i = item(id); if (!i || i.origem === 'google' || i.deposito === 'evento') return false;
  delete i.ref.inicio; delete i.ref.fim; if (i.deposito === 'tarefa' && i.dia !== HOJE) delete i.ref.dia;
  loja.avisar(); return true;
}
export function marcar(id) {
  const i = item(id); if (!i) return;
  if (i.deposito === 'tarefa' && !i.repete) { if (!i.ref.feita) extra(i.ref.id).feitaEm = Date.now(); loja.marcarTarefa(i.ref.id); return; }
  if (i.deposito === 'tarefa') i.ref.feita = !i.ref.feita; else { marcarHabito(i.ref.id); return; }
  sincHabitos(); loja.avisar();
}
export function definir(id, campo, valor) { // domínio, repete, prazo, skill, dia, inicio, fim
  const i = item(id); if (!i || i.origem === 'google') return;
  const r = i.ref, v = valor === '' ? undefined : valor;
  if (i.deposito === 'evento') { if (campo === 'dominio') r.dominio = v || null; else if (campo === 'inicio') r.ini = emH(v) ?? r.ini; else if (campo === 'fim') r.fim = emH(v) ?? r.fim; else if (campo === 'dia') r.dia = diaDe(v) ?? r.dia; }
  else if (v === undefined) delete r[campo]; else r[campo] = v;
  if (campo === 'inicio' && v && !r.fim && i.deposito !== 'evento') r.fim = hh(emH(v) + (i.repete ? 0.5 : 1));
  if (campo === 'inicio' && v && i.deposito === 'tarefa' && !r.dia) r.dia = HOJE_ISO;
  if (campo === 'repete' && v && i.deposito === 'tarefa') { r.hist ||= Array(34).fill(0); r.seq ||= 0; }
  loja.avisar();
}
export function novaTarefa(txt, { dominio = null, dia = null } = {}) {
  const id = Math.max(0, ...loja.tarefas.map((t) => t.id)) + 1;
  const skill = (txt.match(/(^|\s)(\/[a-z-]+)/) || [])[2];
  loja.tarefas.push({ id, txt, quando: 'depois', feita: false, ...(skill ? { skill } : {}), ...(dominio ? { dominio } : {}), ...(dia !== null ? { dia: isoDe(dia) } : {}) });
  EXTRA[id] = { criada: Date.now(), por: 'você', linha: [] };
  loja.avisar();
  return id;
}
export function novoHabito(nome, { dominio = null, inicio = null, repete = 'dia' } = {}) {
  const id = 'h-' + nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) + '-' + (HABITOS.length + 1);
  const h = { id, nome, ic: 'sprout', meta: 'novo', dominio, repete, ...(inicio ? { inicio, fim: hh(emH(inicio) + 0.5) } : {}), seq: 0, hoje: false, hist: Array(34).fill(ganchos.ligada ? -1 : 0) };
  HABITOS.push(h);
  sincHabitos(); loja.avisar(); ganchos.criarHabito?.(h);
  return id;
}
// sequência de um hábito, contando hoje
export const sequencia = (i) => (i.ref.seq || 0) + (i.feito ? 1 : 0);
/** O hábito (objeto de HABITOS) no dia d: true (feito) · false (não feito) · null (não era dia, ou é futuro, ou antes do histórico). */
export function checkin(h, d) {
  if (d > HOJE) return null;
  if (d === HOJE) return habitoNoDia(h, d) ? !!h.hoje : null;
  const k = 33 - (HOJE - 1 - d); if (!h.hist || k < 0) return null;
  return h.hist[k] === -1 || !habitoNoDia(h, d) ? null : h.hist[k] === 1;
}
export const marcarHabito = (id) => { const h = HABITOS.find((x) => x.id === id); if (!h) return; h.hoje = !h.hoje; sincHabitos(); loja.avisar(); ganchos.marcarHabito?.(h); };
/** Números de um hábito: sequência atual (com hoje), a melhor, total de check-ins e a taxa de novembro. */
export function numerosDoHabito(h) {
  if (h.numeros) { // os da ponte (todo o registro), com o de hoje que você acabou de marcar
    const atual = (h.seq || 0) + (h.hoje ? 1 : 0), mudou = !!h.hoje !== !!h.hojeNaPonte;
    return { atual, melhor: Math.max(h.numeros.melhor || 0, atual), total: Math.max(0, (h.numeros.total || 0) + (mudou ? (h.hoje ? 1 : -1) : 0)), taxa: h.numeros.taxa ?? 0 };
  }
  const dias = [...(h.hist || []).filter((v) => v !== -1), ...(habitoNoDia(h, HOJE) ? [h.hoje ? 1 : 0] : [])];
  let melhor = 0, run = 0; for (const v of dias) { run = v === 1 ? run + 1 : 0; melhor = Math.max(melhor, run); }
  const nov = []; for (let d = -22; d <= HOJE; d++) { const c = checkin(h, d); if (c !== null) nov.push(c); }
  return { atual: (h.seq || 0) + (h.hoje ? 1 : 0), melhor: Math.max(melhor, (h.seq || 0) + (h.hoje ? 1 : 0)), total: dias.filter((v) => v === 1).length + 112, taxa: nov.length ? Math.round((nov.filter(Boolean).length / nov.length) * 100) : 0 };
}

// ------------------------------------------------------------------ foco (pomodoro): as sessões de hoje e o total
export const FOCO_LOG = [
  { tarefa: 'Ler · Como tomar notas inteligentes', ini: '07:20', min: 25, tipo: 'pomo' },
  { tarefa: 'Revisar proposta do cliente', ini: '09:30', min: 25, tipo: 'pomo' },
  { tarefa: 'Revisar proposta do cliente', ini: '10:00', min: 25, tipo: 'pomo' },
];
export const FOCO_TOTAL = { pomos: 148, minutos: 3890, sequencia: 6 };
/** Uma sessão de foco terminou: entra no registro de hoje. */
export function registrarFoco(tarefa, min, tipo = 'pomo', ref = null) { // ref: a tarefa (o caminho dela vai para o registro)
  const n = new Date(Date.now() - min * 60e3);
  const s = { tarefa, ini: `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`, min, tipo };
  FOCO_LOG.push(s);
  FOCO_TOTAL.pomos += tipo === 'pomo' ? 1 : 0; FOCO_TOTAL.minutos += min; loja.avisar();
  ganchos.registrarFoco?.(s, ref);
}

// ====================================================================================================== aprovações
// por fluxo: que tipo de ação fora do LifeOS a execução quer fazer, por qual conector e sob qual permissão
export const ACOES = {
  '/triagem-email': { tipo: 'enviar', acao: 'Enviar e-mail', verbo: 'enviar', conector: 'Gmail', ic: 'mail', cls: 'link', perm: 'Enviar: requer aprovação', memoria: ['email/enviados/2026-11.md'] },
  '/pagar-contas': { tipo: 'pagar', acao: 'Pagar', verbo: 'pagar', conector: 'Banco (API)', ic: 'wallet', cls: 'atencao', perm: 'Pagar: sempre requer aprovação', memoria: ['financas/2026-11.md'] },
  '/agendar': { tipo: 'agendar', acao: 'Criar evento', verbo: 'criar o evento', conector: 'Google Agenda', ic: 'calendar', cls: 'sucesso', perm: 'Criar eventos: requer aprovação', memoria: ['agenda/semana-49.md'] },
  '/planejar-semana': { tipo: 'agendar', acao: 'Criar eventos', verbo: 'criar os eventos', conector: 'Google Agenda', ic: 'calendar', cls: 'sucesso', perm: 'Criar eventos: requer aprovação', memoria: ['agenda/semana-48.md', 'agenda/blocos-foco.md'] },
  '/compras': { tipo: 'pagar', acao: 'Comprar', verbo: 'fechar o pedido', conector: 'Mercado (navegador)', ic: 'cart', cls: 'atencao', perm: 'Pagar: sempre requer aprovação', memoria: ['casa/compras-2026-11-26.md'] },
  padrao: { tipo: 'outro', acao: 'Agir fora do LifeOS', verbo: 'seguir', conector: 'conector', ic: 'shield', cls: '', perm: 'Requer aprovação', memoria: [] },
};
// para quem vai o e-mail e o assunto, quando a ação é enviar (por id da execução)
export const ENVELOPES = {
  1041: { para: 'imobiliaria@exemplo.com.br', assunto: 'Re: Contrato do apartamento' },
  1046: { para: 'secretaria@escolaaurora.example', assunto: 'Re: Reunião de pais, 27 de novembro' },
};
export const REGRAS = [
  ['Ler e-mail, agenda e extrato', 'livre', 'sucesso'],
  ['Escrever na memória', 'livre', 'sucesso'],
  ['Enviar e-mail ou mensagem', 'requer aprovação', 'feito'],
  ['Criar ou mudar eventos', 'requer aprovação', 'feito'],
  ['Pagar ou comprar', 'sempre requer', 'perigo'],
];
// o que mostrar como prévia quando a execução não trouxe um rascunho próprio (por id; senão, por fluxo)
const EMAIL_LAR = 'Olá, equipe da Imobiliária Lar!\n\nObrigado pelo envio do contrato e das instruções. Acabei de revisar o documento e está tudo certo. Vou assiná-lo ainda hoje e os envio até sexta-feira, conforme o prazo.\n\nQualquer outra informação que precisarem, é só me avisar.';
export const PREVIAS = {
  1046: 'Olá, secretaria da Escola Aurora!\n\nConfirmo a minha presença na reunião de pais de sexta-feira, 27 de novembro, às 16:30.\n\nObrigado pelo aviso.',
  1048: 'Agenda: Trabalho\nBloco 1: ter 17 nov, 09:00–11:00 · Relatório Q4\nBloco 2: qui 19 nov, 09:00–11:00 · Relatório Q4 (revisão)\nBloco 3: sex 20 nov, 14:00–15:30 · Post da semana\nConvidados: nenhum',
  '/triagem-email': EMAIL_LAR,
  '/planejar-semana': 'Agenda: Trabalho\nBloco 1: qui 26 nov, 09:30–11:00 · Proposta do cliente\nBloco 2: sex 27 nov, 14:00–16:00 · Post da semana\nBloco 3: seg 30 nov, 09:00–11:00 · Planejamento de dezembro\nConvidados: nenhum',
  '/compras': 'Mercado: Mercado Bom Dia (o mais barato dos 3)\nItens: 14, da lista em casa/compras.md\nTotal: R$ 187,40, com a entrega\nEntrega: amanhã, entre 9 h e 12 h\nPagamento: cartão de crédito ····4821',
  '/pagar-contas': 'Boleto: Condomínio Ed. Aurora\nValor: R$ 742,00 (igual a outubro)\nVencimento: 30/11/2026\nPagar em: 27/11, da conta corrente ····4821',
  '/agendar': 'Evento: Dentista (Dra. Helena)\nQuando: terça, 1 de dezembro, 10:00–11:00\nOnde: Clínica Sorriso, Rua das Flores, 120\nLembrete: 1 hora antes',
};

// ------------------------------------------------------------------ com a ponte, nada de exemplo
// Os compromissos, hábitos, conflitos, o foco e os detalhes de tarefa acima são do protótipo. Com a ponte, começam
// vazios: `clientes/agenda.js` enche com o que vem dela (os conflitos, de `GET /api/conflitos`), e o que ela ainda não
// mandou fica vazio, com o estado vazio da tela. As agendas (Trabalho, Pessoal…) também vêm da ponte.
if (ponte.ligada) {
  for (const arr of [eventos, HABITOS, conflitos, FOCO_LOG]) arr.length = 0;
  for (const k of Object.keys(EXTRA)) delete EXTRA[k];
  Object.assign(FOCO_TOTAL, { pomos: 0, minutos: 0, sequencia: 0 });
}
