// A loja: a fachada de dados que as páginas leem (síncrona) e ouvem (`muda`, `entrega`, `notif`, `lente`).
//
// - Com a ponte ligada (`ponte.ligada`): o cache é hidratado por `GET /api/estado` antes do primeiro desenho e mantido
//   fresco pelo SSE global. Os recursos centrais (execuções, entregas, aprovações, notificações, skills, rotinas) são
//   registrados aqui mesmo, no fim do arquivo; cada área registra os seus com `loja.recurso()` (e o dela vence).
//   As escritas (`criar`, `aprovar`, `recusar`, `cancelar`, `reexecutar`, `lerEntrega`, `lerTodas`) são otimistas:
//   a mudança aparece na hora e é desfeita, com o evento `erro` (a casca mostra o toast), se a ponte recusar.
// - Sem a ponte (a página aberta por outro servidor): os dados de exemplo e a simulação de uma batida por segundo,
//   como no protótipo. Os testes antigos dependem disso.
import { entregaDe } from './dados/entregas.js';
import { DOMINIO_DO_FLUXO } from './dados/dominios.js';
import { tarefasGeradas, execucoesGeradas } from './dados/_volume.js';
import { ponte } from './ponte.js';

const LIGADA = ponte.ligada;
const ENTREGAS_DE_FORA = {}; // fluxo → (run) => entrega, registrado pelas páginas que têm skills próprias
const alvo = new EventTarget();
const avisar = (tipo = 'muda', detalhe) => alvo.dispatchEvent(new CustomEvent(tipo, { detail: detalhe }));
const AGORA = Date.now();
const min = (m) => AGORA - m * 60e3;

// ------------------------------------------------------------------ fluxos: as etapas (o pipeline) de cada skill/rotina
// dur em segundos (simulados); aprova = para e espera o seu ok antes de agir fora do LifeOS
const FLUXOS = {
  '/planejar-semana': { modelo: 'Opus', esforco: 'alto', custo: 0.31, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 3, deps: [], log: ['$ claude -p "/planejar-semana" --model opus --effort high', 'CLAUDE.md (raiz) + trabalho/CLAUDE.md', 'memória: 14 notas da semana 47'] },
    { id: 'agenda', nome: 'Google Agenda', dur: 4, deps: ['ctx'], log: ['conector: Google Agenda (oficial)', 'mcp__gcal__list_events 24–30 nov', '11 eventos, 3 conflitos'] },
    { id: 'tarefas', nome: 'Tarefas abertas', dur: 2, deps: ['ctx'], log: ['lendo hoje/tarefas.md', '9 tarefas, 4 abertas'] },
    { id: 'habitos', nome: 'Hábitos', dur: 2, deps: ['ctx'], log: ['lendo habitos/2026-11.md', 'sono abaixo da meta em 2 dias'] },
    { id: 'plano', nome: 'Montar o plano', dur: 6, deps: ['agenda', 'tarefas', 'habitos'], log: ['3 blocos de foco propostos', 'menos volume na quinta (dormiu pouco)'] },
    { id: 'escreve', nome: 'Escrever arquivos', dur: 3, deps: ['plano'], log: ['+ agenda/semana-48.md', '+ agenda/blocos-foco.md'] },
    { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['escreve'], aprova: 'Criar 3 eventos na agenda', log: ['parado: criar eventos exige aprovação'] },
    { id: 'eventos', nome: 'Criar eventos', dur: 3, deps: ['aprova'], log: ['mcp__gcal__create_event ×3', 'qui 09:00 · sex 14:00 · seg 09:00'] },
  ] },
  '/triagem-email': { modelo: 'Haiku', esforco: 'baixo', custo: 0.01, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['$ claude -p "/triagem-email" --model haiku', 'email/CLAUDE.md · tom: /tom pessoal'] },
    { id: 'caixa', nome: 'Ler a caixa', dur: 4, deps: ['ctx'], log: ['conector: Gmail (oficial)', 'mcp__gmail__search newer_than:1d', '23 e-mails'] },
    { id: 'classifica', nome: 'Classificar', dur: 4, deps: ['caixa'], log: ['precisa de você: 3 · pessoal: 6 · trabalho: 9', 'finanças: 2 · newsletters: 3 (ignoradas)'] },
    { id: 'rascunhos', nome: 'Escrever rascunhos', dur: 5, deps: ['classifica'], log: ['rascunho: Imobiliária Lar', 'rascunho: Escola Aurora'] },
    { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['rascunhos'], aprova: 'Enviar e-mail: Contrato do apartamento', log: ['parado: Enviar exige aprovação (permissão do conector)'] },
    { id: 'envia', nome: 'Enviar', dur: 2, deps: ['aprova'], log: ['mcp__gmail__send → imobiliaria@exemplo.com.br'] },
  ] },
  'Resumo do dia': { modelo: 'Sonnet', esforco: 'médio', custo: 0.03, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['cron 0 7 * * * → claude -p "/resumo-do-dia"'] },
    { id: 'agenda', nome: 'Agenda de hoje', dur: 3, deps: ['ctx'], log: ['4 compromissos'] },
    { id: 'tempo', nome: 'Previsão do tempo', dur: 2, deps: ['ctx'], log: ['API: 24° · chuva à tarde'] },
    { id: 'resumo', nome: 'Escrever o resumo', dur: 4, deps: ['agenda', 'tempo'], log: ['+ diario/2026-11-26-resumo.md'] },
    { id: 'publica', nome: 'Publicar no LifeOS', dur: 2, deps: ['resumo'], log: ['entrega publicada: Seu resumo de quinta', 'aviso no sino e no Início'] },
  ] },
  '/check-financas': { modelo: 'Sonnet', esforco: 'médio', custo: 0.02, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['financas/CLAUDE.md'] },
    { id: 'banco', nome: 'Extrato do banco', dur: 3, deps: ['ctx'], falha: true, log: ['conector: Banco (API)', 'erro 401: token expirado', 'reconecte em Configurações → Conectores'] },
    { id: 'categoriza', nome: 'Categorizar', dur: 4, deps: ['banco'], log: [] },
    { id: 'fecha', nome: 'Fechamento', dur: 3, deps: ['categoriza'], log: [] },
  ] },
  '/pagar-contas': { modelo: 'Sonnet', esforco: 'médio', custo: 0.02, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['$ claude -p "/pagar-contas" --model sonnet', 'financas/CLAUDE.md · contas fixas do mês'] },
    { id: 'boletos', nome: 'Achar boletos', dur: 3, deps: ['ctx'], log: ['conector: Gmail (oficial)', '2 boletos com vencimento até 30/11'] },
    { id: 'confere', nome: 'Conferir valores', dur: 3, deps: ['boletos'], log: ['condomínio: R$ 742,00 (igual a outubro)', 'internet: já paga em 18/11'] },
    { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['confere'], aprova: 'Pagar boleto do condomínio · R$ 742,00', log: ['parado: Pagar exige aprovação (sempre)'] },
    { id: 'paga', nome: 'Pagar', dur: 3, deps: ['aprova'], log: ['conector: Banco (API)', 'pagamento agendado para 27/11', '+ financas/2026-11.md'] },
  ] },
  '/agendar': { modelo: 'Haiku', esforco: 'baixo', custo: 0.01, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['$ claude -p "/agendar dentista" --model haiku', 'agenda/CLAUDE.md · manhãs livres: ter e qui'] },
    { id: 'livres', nome: 'Horários livres', dur: 3, deps: ['ctx'], log: ['mcp__gcal__freebusy 30 nov – 4 dez', 'ter 10:00 e qui 09:30 livres'] },
    { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['livres'], aprova: 'Criar evento: Dentista · ter 1 dez, 10:00', log: ['parado: criar eventos exige aprovação'] },
    { id: 'evento', nome: 'Criar evento', dur: 2, deps: ['aprova'], log: ['mcp__gcal__create_event', 'ter 1 dez 10:00 · lembrete 1 h antes'] },
  ] },
  '/compras': { modelo: 'Haiku', esforco: 'baixo', custo: 0.02, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['$ claude -p "/compras" --model haiku', 'casa/compras.md · 14 itens'] },
    { id: 'precos', nome: 'Comparar preços', dur: 5, deps: ['ctx'], log: ['3 mercados consultados', 'mais barato: Mercado Bom Dia (R$ 187,40)'] },
    { id: 'carrinho', nome: 'Montar o carrinho', dur: 3, deps: ['precos'], log: ['14 itens no carrinho', '+ casa/compras-2026-11-26.md'] },
    { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['carrinho'], aprova: 'Fechar pedido de R$ 187,40 no mercado', log: ['parado: Pagar exige aprovação (sempre)'] },
    { id: 'pedido', nome: 'Fechar o pedido', dur: 3, deps: ['aprova'], log: ['pedido confirmado · entrega amanhã 9–12 h'] },
  ] },
  '/diario': { modelo: 'Opus', esforco: 'alto', custo: 0.09, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['cron 30 22 * * * → claude -p "/diario"', 'diario/CLAUDE.md + últimas 7 entradas'] },
    { id: 'perguntas', nome: 'Ler o que você escreveu', dur: 4, deps: ['ctx'], log: ['a nota de hoje e o humor marcado'] },
    { id: 'padroes', nome: 'Achar padrões', dur: 5, deps: ['perguntas'], log: ['padrão: dias com treino → humor melhor (6 de 7)'] },
    { id: 'escreve', nome: 'Escrever a entrada', dur: 3, deps: ['padroes'], log: ['+ diario/2026-11-25.md'] },
  ] },
  'Vigia de passagens': { modelo: 'Sonnet', esforco: 'médio', custo: 0.31, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['cron 0 */6 * * * → claude -p "/vigia-passagens"', 'viagens/lisboa-2027.md · teto R$ 3.600'] },
    { id: 'busca', nome: 'Buscar voos', dur: 6, deps: ['ctx'], log: ['navegador (sessão isolada)', 'GRU → LIS · 12–26 mar', '18 opções'] },
    { id: 'compara', nome: 'Comparar com o histórico', dur: 3, deps: ['busca'], log: ['menor preço em 30 dias: R$ 3.480 (−9%)'] },
    { id: 'escreve', nome: 'Salvar e avisar', dur: 2, deps: ['compara'], log: ['+ viagens/precos.csv', 'notificação enviada'] },
  ] },
  generico: { modelo: 'Sonnet', esforco: 'médio', custo: 0.04, etapas: [
    { id: 'ctx', nome: 'Ler contexto', dur: 2, deps: [], log: ['CLAUDE.md + memória recente'] },
    { id: 'plano', nome: 'Planejar', dur: 3, deps: ['ctx'], log: ['roteador: Sonnet · esforço médio'] },
    { id: 'executa', nome: 'Executar', dur: 5, deps: ['plano'], log: ['trabalhando…'] },
    { id: 'salva', nome: 'Salvar na memória', dur: 2, deps: ['executa'], log: ['+ nota no Second Brain'] },
  ] },
};

let seq = 1036;
function montar(fluxo, extra = {}) {
  const f = FLUXOS[fluxo] || FLUXOS.generico;
  return { id: String(++seq), titulo: fluxo, fluxo, gatilho: 'você', modelo: f.modelo, esforco: f.esforco, estado: 'fila', inicio: Date.now(), fim: null,
    custo: 0, custoAlvo: f.custo, tokens: 0, arquivos: [],
    etapas: f.etapas.map((e) => ({ ...e, estado: 'fila', t: 0, linhas: [] })), ...extra };
}
function concluir(run, ate = null) { // marca etapas como feitas (dados de exemplo)
  for (const e of run.etapas) {
    if (ate && e.id === ate) break;
    e.estado = 'feito'; e.t = e.dur; e.linhas = [...e.log];
  }
  return run;
}

// ------------------------------------------------------------------ execuções de exemplo (só sem a ponte)
const execucoes = [];
if (!LIGADA) {
  let r = concluir(montar('/check-financas', { gatilho: 'rotina', inicio: min(260), fim: min(259), estado: 'erro', custo: 0.004, tokens: 3100 }), 'banco');
  Object.assign(r.etapas[1], { estado: 'erro', t: 3, linhas: [...r.etapas[1].log] });
  execucoes.unshift(r);
  r = concluir(montar('/diario', { gatilho: 'rotina', inicio: min(600), fim: min(599), estado: 'feito', custo: 0.09, tokens: 21800, modelo: 'Opus', esforco: 'alto' })); execucoes.unshift(r);
  r = concluir(montar('Vigia de passagens', { gatilho: 'rotina', inicio: min(215), fim: min(213), estado: 'feito', custo: 0.31, tokens: 61200, nota: 'achou: R$ 3.480' })); execucoes.unshift(r);
  r = concluir(montar('Resumo do dia', { gatilho: 'rotina', inicio: min(95), fim: min(94), estado: 'feito', custo: 0.03, tokens: 9400 })); execucoes.unshift(r);
  r = concluir(montar('/triagem-email', { gatilho: 'rotina', inicio: min(34), estado: 'aguardando', custo: 0.008, tokens: 6900 }), 'aprova');
  r.etapas[4].estado = 'aguardando'; r.etapas[4].linhas = [...r.etapas[4].log];
  r.rascunho = 'Olá, equipe da Imobiliária Lar!\n\nObrigado pelo envio do contrato e das instruções. Acabei de revisar o documento e está tudo certo. Vou assiná-lo ainda hoje e os envio até sexta-feira, conforme o prazo.\n\nQualquer outra informação que precisarem, é só me avisar.';
  execucoes.unshift(r);
  r = concluir(montar('/planejar-semana', { gatilho: 'rotina', inicio: min(1), estado: 'rodando', custo: 0.07, tokens: 18200 }), 'tarefas'); // a rotina de planejar a semana: os blocos que ela propõe esperam o seu ok
  r.etapas[1].estado = 'feito'; r.etapas[1].t = 4; r.etapas[1].linhas = [...r.etapas[1].log];
  r.etapas[2].estado = 'rodando'; r.etapas[3].estado = 'rodando';
  r.arquivos = [];
  execucoes.unshift(r);
  execucoes.unshift(montar('/compras', { gatilho: 'tarefa', modelo: 'Haiku', esforco: 'baixo' }));
  // mais pendências e um histórico de decisões (para Aprovações)
  r = concluir(montar('/pagar-contas', { gatilho: 'rotina', inicio: min(52), estado: 'aguardando', custo: 0.012, tokens: 5200 }), 'aprova');
  r.etapas[3].estado = 'aguardando'; r.etapas[3].linhas = [...r.etapas[3].log];
  r.rascunho = 'Boleto: Condomínio Ed. Aurora\nValor: R$ 742,00 (igual a outubro)\nVencimento: 30/11/2026\nPagar em: 27/11, da conta corrente ····4821';
  execucoes.push(r);
  r = concluir(montar('/agendar', { gatilho: 'tarefa', inicio: min(140), estado: 'aguardando', custo: 0.004, tokens: 2100 }), 'aprova');
  r.titulo = '/agendar dentista'; r.etapas[2].estado = 'aguardando'; r.etapas[2].linhas = [...r.etapas[2].log];
  r.rascunho = 'Evento: Dentista (Dra. Helena)\nQuando: terça, 1 de dezembro, 10:00–11:00\nOnde: Clínica Sorriso, Rua das Flores, 120\nLembrete: 1 hora antes';
  execucoes.push(r);
  r = concluir(montar('/triagem-email', { gatilho: 'rotina', inicio: min(1470), fim: min(1466), estado: 'feito', custo: 0.011, tokens: 7400 }));
  r.etapas[4].linhas.push('aprovado por você'); r.decisao = { tipo: 'aprovado', quando: min(1467), editado: true }; r.etapas[4].aprova = 'Enviar e-mail: Reunião de pais (Escola Aurora)';
  execucoes.push(r);
  r = concluir(montar('/compras', { gatilho: 'você', inicio: min(2890), fim: min(2885), estado: 'cancelado', custo: 0.014, tokens: 6100 }), 'aprova');
  r.etapas[3].estado = 'erro'; r.etapas[3].linhas = [...r.etapas[3].log, 'recusado por você: nada foi enviado']; r.decisao = { tipo: 'recusado', quando: min(2885) };
  execucoes.push(r);
  r = concluir(montar('/planejar-semana', { gatilho: 'você', inicio: min(10100), fim: min(10094), estado: 'feito', custo: 0.29, tokens: 58800 }));
  r.etapas[6].linhas.push('aprovado por você'); r.decisao = { tipo: 'aprovado', quando: min(10095) }; r.arquivos = ['agenda/semana-47.md', 'agenda/blocos-foco.md'];
  execucoes.push(r);
  execucoes.sort((a, b) => b.inicio - a.inicio);
  // cada execução que já tem o que mostrar ganha a sua entrega (as mais antigas já foram lidas)
  for (const x of execucoes) {
    if (['feito', 'erro', 'aguardando'].includes(x.estado) || x.decisao) publicar(x, { quando: x.fim || x.inicio + 60e3, lida: AGORA - x.inicio > 300 * 60e3 });
  }
}
// o volume (dados/_volume.js): o histórico de meses de execuções, já com a entrega lida (ids abaixo de 1000: não colidem com as de cima)
if (!LIGADA) for (const g of execucoesGeradas(450, ['/triagem-email', '/check-financas', '/diario', 'Resumo do dia', '/revisar-habitos', '/treino', 'Vigia de passagens', '/planejar-semana', '/compras', '/triagem', '/pagar-contas'])) {
  const f = FLUXOS[g.fluxo] || FLUXOS.generico; // a mesma forma das execuções de cima: etapas do fluxo, todas feitas (a primeira com erro, se deu erro)
  execucoes.push({ ...g, modelo: f.modelo, esforco: f.esforco, custoAlvo: f.custo, arquivos: [],
    etapas: f.etapas.map((e, k) => ({ ...e, estado: g.estado === 'erro' && k === 1 ? 'erro' : 'feito', t: e.dur, linhas: [...e.log] })) });
}

// ------------------------------------------------------------------ simulação: uma batida por segundo (só sem a ponte)
function passo(run) {
  if (run.estado === 'fila') {
    if (execucoes.filter((r) => r.estado === 'rodando').length >= 2) return false;
    run.estado = 'rodando'; run.inicio = Date.now();
  }
  if (run.estado !== 'rodando') return false;
  const feito = (id) => run.etapas.find((e) => e.id === id).estado === 'feito';
  for (const e of run.etapas) {
    if (e.estado === 'fila' && e.deps.every(feito)) {
      // Aprovações é só para o que uma ROTINA (ou uma tarefa delegada) parou para você revisar. Num pedido que VOCÊ acabou de fazer,
      // o pedido já é o ok: a etapa passa direto. A exceção é o fluxo marcado com `revisar` (publicar para fora do LifeOS).
      if (e.aprova && run.gatilho === 'você' && !(run.revisar || FLUXOS[run.fluxo]?.revisar)) { e.estado = 'feito'; e.t = e.dur; e.linhas = [...e.log, 'o seu pedido já é o ok: seguiu sem passar por Aprovações']; continue; }
      if (e.aprova) { e.estado = 'aguardando'; e.linhas = [...e.log]; run.estado = 'aguardando'; const en = publicar(run); notificar(`<b>${en.titulo}</b><br>Falta o seu ok: ${e.aprova}`, `aprovacoes/${run.id}`); return true; }
      e.estado = 'rodando';
    }
    if (e.estado === 'rodando') {
      e.t += 1;
      const n = Math.min(e.log.length, Math.ceil((e.t / Math.max(e.dur, 1)) * e.log.length));
      e.linhas = e.log.slice(0, n);
      if (e.t >= e.dur) {
        if (e.falha) { e.estado = 'erro'; run.estado = 'erro'; run.fim = Date.now(); run.entrega = null; const en = publicar(run); notificar(`<b>${en.titulo}</b><br>${en.resumo}`, `entregas/${run.id}`); return true; }
        e.estado = 'feito';
        if (e.id === 'escreve') run.arquivos = e.log.filter((l) => l.startsWith('+ ')).map((l) => l.slice(2));
      }
    }
  }
  const total = run.etapas.reduce((s, e) => s + e.dur, 0) || 1;
  const andou = run.etapas.reduce((s, e) => s + Math.min(e.t, e.dur), 0);
  run.custo = +(run.custoAlvo * andou / total).toFixed(3);
  run.tokens = Math.round(andou / total * run.custoAlvo * 200000);
  if (run.etapas.every((e) => e.estado === 'feito')) {
    run.estado = 'feito'; run.fim = Date.now();
    const ja = run.entrega, en = publicar(run), ok = run.etapas.find((e) => e.aprova);
    // o aviso fala do resultado (ou do que foi feito depois do seu ok), nunca de "a skill rodou"
    notificar(ja && ok ? `<b>Feito: ${ok.aprova}</b><br>${en.titulo}` : `<b>${en.titulo}</b><br>${en.resumo}`, `entregas/${run.id}`);
  }
  return true;
}
if (!LIGADA) setInterval(() => {
  let mudou = false;
  for (const r of [...execucoes].reverse()) {
    mudou = passo(r) || mudou;
    // execução que uma página pôs direto em "aguardando" ou "feito" também tem o seu resultado
    if (!r.entrega && ['aguardando', 'feito', 'erro'].includes(r.estado)) { publicar(r); mudou = true; }
  }
  if (mudou) avisar();
}, 1000);

// ------------------------------------------------------------------ notificações, tarefas, hábitos, skills, rotinas, uso
// Os exemplos daqui (e os de dados/*.js) são só do protótipo, sem a ponte. Com ela, tudo começa vazio e a hidratação
// (`GET /api/estado`) enche: uma lista vazia da ponte continua vazia, e o que a ponte não manda nunca cai num exemplo.
const notificacoes = LIGADA ? [] : [
  { txt: '<b>SP–Lisboa caiu para R$ 3.480</b><br>Menor preço em 30 dias, abaixo do seu teto', quando: min(213), lida: false, rota: 'entregas/1039' },
  { txt: '<b>Seu resumo de quinta, 26 de novembro</b><br>4 compromissos e prazo da proposta às 15:00', quando: min(94), lida: false, rota: 'entregas/1040' },
  { txt: 'Teto da <b>Vigia de preços</b> a 80%', quando: min(48), lida: false, rota: 'insights' },
  { txt: 'Sugestão: <b>rotear /resumo para o Haiku</b>', quando: min(120), lida: true, rota: 'insights' },
];
function publicar(run, { quando = Date.now(), lida = false } = {}) {
  if (!run.entrega) { run.entrega = { ...((run.estado !== 'erro' && ENTREGAS_DE_FORA[run.fluxo]?.(run)) || entregaDe(run)), quando, lida }; avisar('entrega', run); }
  return run.entrega;
}
function notificar(txt, rota) { notificacoes.unshift({ txt, quando: Date.now(), lida: false, rota }); avisar('notif'); }

const tarefas = LIGADA ? [] : [
  { id: 1, txt: 'Revisar proposta do cliente', quando: 'agora', feita: false },
  { id: 2, txt: 'Pagar boleto do condomínio', quando: 'depois', feita: false },
  { id: 3, txt: 'Ligar para o dentista', quando: 'depois', feita: false },
  { id: 4, txt: 'Escrever post da semana', quando: 'depois', feita: false, skill: '/rascunho' },
  { id: 5, txt: 'Comprar presente da Ana', quando: 'depois', feita: false, skill: '/compras' },
  { id: 6, txt: 'Responder e-mails', quando: 'depois', feita: true },
  { id: 7, txt: 'Organizar documentos da viagem', quando: 'depois', feita: true },
];
if (!LIGADA) tarefas.push(...tarefasGeradas(1350, 1000, (d) => { const x = new Date(2026, 10, 23 + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })); // o volume (dados/_volume.js)

// 52 semanas × 7 dias, 0..1 (fração dos 6 hábitos feitos no dia); determinístico
const habitos = LIGADA ? Array.from({ length: 52 }, () => Array(7).fill(0)) : Array.from({ length: 52 }, (_, s) => Array.from({ length: 7 }, (_, d) => {
  const v = (Math.sin(s * 1.7 + d * 2.3) + Math.cos(s * 0.6 - d) + 2) / 4;
  const tendencia = 0.1 + s / 75;
  return s === 51 && d > 2 ? 0 : Math.max(0, Math.min(1, v * 0.95 + tendencia * 0.5 - 0.28 - (d > 4 ? 0.16 : 0)));
}));
const skills = LIGADA ? [] : [
  { nome: '/planejar-semana', desc: 'Monta a semana a partir da agenda, das tarefas e dos hábitos', modelo: 'Opus', esforco: 'alto', usos: 48 },
  { nome: '/triagem-email', desc: 'Classifica a caixa e escreve rascunhos de resposta', modelo: 'Haiku', esforco: 'baixo', usos: 212 },
  { nome: '/diario', desc: 'Resume o que você escreveu e acha padrões', modelo: 'Opus', esforco: 'alto', usos: 96 },
  { nome: '/revisar-habitos', desc: 'Revê as sequências e sugere ajustes', modelo: 'Sonnet', esforco: 'médio', usos: 31 },
  { nome: '/check-financas', desc: 'Categoriza gastos e fecha a semana', modelo: 'Sonnet', esforco: 'médio', usos: 27 },
  { nome: '/compras', desc: 'Monta a lista e compara preços', modelo: 'Haiku', esforco: 'baixo', usos: 19 },
];
const rotinas = LIGADA ? [] : [
  { nome: 'Resumo do dia', quando: '07:00 · todo dia', proxima: 'amanhã 07:00', tipo: 'ativa' },
  { nome: '/triagem-email', quando: '08:30 · dias úteis', proxima: 'amanhã 08:30', tipo: 'ativa' },
  { nome: 'Vigia de passagens', quando: 'a cada 6 h', proxima: 'hoje 18:00', tipo: 'passiva' },
  { nome: '/check-financas', quando: 'sex 18:00', proxima: 'sex 18:00', tipo: 'ativa' },
  { nome: '/diario', quando: '22:30 · todo dia', proxima: 'hoje 22:30', tipo: 'ativa' },
];
const uso = LIGADA ? { semana: 0, gastoSemana: 0, teto: 0, pctDoTeto: 0, mix: [], cache: null, execucoesSemana: 0 } : { semana: 62, gastoSemana: 6.8, teto: 15, mix: [['Haiku', 46, 'haiku'], ['Sonnet', 41, 'sonnet'], ['Opus', 13, 'opus']], cache: 37 };
// os limites do plano do Claude, como ele mostra: a sessão (janela de 5 h), a semana com todos os modelos e a semana do Opus
const janelaVazia = () => ({ pct: null, reinicia: null, status: null });
const plano = LIGADA ? { nome: '', sessao: janelaVazia(), semana: janelaVazia(), opus: janelaVazia() } : { nome: 'Max', sessao: { pct: 37, reinicia: Date.now() + (2 * 60 + 14) * 60e3 }, semana: { reinicia: 'seg, 08:00' }, opus: { pct: 22, reinicia: 'seg, 08:00' } };
if (!LIGADA) Object.defineProperty(plano.semana, 'pct', { get: () => Math.round((uso.gastoSemana / uso.teto) * 100), enumerable: true });

// ------------------------------------------------------------------ a ponte: o cache, a forma e as escritas otimistas
const aprovacoes = []; // `GET /api/estado` → aprovacoes: as pendentes e as últimas resolvidas (a forma da ponte)
const APELIDOS = new Map(); // id provisório ("novo-1") → id da ponte
const PROVISORIAS = new Set(); // execuções criadas aqui que a ponte ainda não confirmou
const PEDIDO = new WeakMap(); // provisória → o título do pedido (para reconhecer a execução quando o SSE chega antes)
// o título que uma página deu à execução logo depois de criar ("Enviar: Contrato…") continua na tela depois que a
// ponte confirma; a ponte guarda o título do pedido
const TITULO_DA_TELA = new WeakMap();
let seqProvisoria = 0;
let DESVIO_DO_RELOGIO = 0;
/** O "hoje" dos dados de exemplo (só sem a ponte; com ela, a data do sistema no fuso da ponte). */
const HOJE_DO_PROTOTIPO = '2026-11-26';
const MODELOS_DA_PONTE = ['haiku', 'sonnet', 'opus', 'fable'];
const ORIGEM_DO_GATILHO = { 'você': 'voce', voce: 'voce', 'sugestão': 'sugestao', sugestao: 'sugestao', rotina: 'rotina', tarefa: 'tarefa' };
const GATILHO_DA_ORIGEM = { voce: 'você', sugestao: 'sugestão', rotina: 'rotina', tarefa: 'tarefa' };

/** "Sonnet 5.5", "Opus", "haiku" → o alias que a ponte aceita. */
const aliasDoModelo = (m) => { const a = String(m || '').trim().split(/\s+/)[0].toLowerCase(); return MODELOS_DA_PONTE.includes(a) ? a : 'sonnet'; };
const tituloDoPedido = (t) => { const s = String(t).trim().replace(/\s+/g, ' '); return s.length > 60 ? s.slice(0, 58) + '…' : s; };
const copia = (o) => { try { return structuredClone(o); } catch { return JSON.parse(JSON.stringify(o)); } };
function restaurar(obj, antes) { for (const k of Object.keys(obj)) if (!(k in antes)) delete obj[k]; Object.assign(obj, antes); }
/** Troca o conteúdo de um array sem trocar o array: as páginas guardam a referência (`loja.execucoes`). */
function trocar(arr, novos) { arr.length = 0; for (const x of novos) arr.push(x); }
const porNumero = (a, b) => (b.provisoria ? 1 : 0) - (a.provisoria ? 1 : 0) || (Number(b.id) || 0) - (Number(a.id) || 0);

/** A execução da ponte na forma que as páginas leem (as etapas têm `log` além de `linhas`; sem entrega, sem o campo). */
function normalizar(x) {
  x.id = String(x.id);
  x.arquivos = Array.isArray(x.arquivos) ? x.arquivos : [];
  x.etapas = Array.isArray(x.etapas) ? x.etapas : [];
  for (const e of x.etapas) { e.deps = e.deps || []; e.linhas = e.linhas || []; if (!e.log) e.log = e.linhas; e.dur = e.dur ?? 0; e.t = e.t ?? 0; }
  x.custo = x.custo ?? 0; x.tokens = x.tokens ?? 0;
  if (x.custoAlvo === undefined) x.custoAlvo = x.custo;
  if (!x.entrega) delete x.entrega;
  return x;
}
/** A entrega dentro da execução (`r.entrega`), a partir de uma entrega da API. */
const daLoja = (e) => ({ id: e.id, tipo: e.tipo, titulo: e.titulo, resumo: e.resumo, md: e.md, onde: e.onde || [], quando: e.quando, lida: !!e.lida, caminho: e.caminho, artefato: e.artefato ?? null, dominio: e.dominio ?? null });

/** Troca o id provisório pelo da ponte no endereço aberto (`#/entregas/novo-1` → `#/entregas/1051`). */
function corrigirEndereco(de, para) {
  const partes = location.hash.split('/');
  const k = partes.findIndex((p) => decodeURIComponent(p.split('?')[0]) === de);
  if (k < 1) return;
  partes[k] = partes[k].replace(de, para);
  location.replace(partes.join('/'));
}

function adotar(r, n) {
  const antigo = r.id;
  if (PEDIDO.has(r) && r.titulo !== PEDIDO.get(r)) TITULO_DA_TELA.set(r, r.titulo);
  PROVISORIAS.delete(r); APELIDOS.set(antigo, n.id); delete r.provisoria;
  const entrega = n.entrega; Object.assign(r, n); if (!entrega) delete r.entrega;
  if (TITULO_DA_TELA.has(r)) r.titulo = TITULO_DA_TELA.get(r);
  corrigirEndereco(antigo, r.id);
  return r;
}

/** Põe no cache a execução que veio da ponte (SSE, resposta de uma escrita). Devolve o objeto do cache. */
function upsertExec(dado) {
  const n = normalizar(copia(dado));
  let r = execucoes.find((x) => x.id === n.id);
  if (!r) { // o SSE chegou antes da resposta do POST: é a provisória com o mesmo pedido
    const p = [...PROVISORIAS].find((x) => PEDIDO.get(x) === n.titulo && x.gatilho === n.gatilho);
    if (p) return adotar(p, n);
  }
  if (r) { const entrega = n.entrega; Object.assign(r, n); if (!entrega) delete r.entrega; if (TITULO_DA_TELA.has(r)) r.titulo = TITULO_DA_TELA.get(r); return r; }
  const k = execucoes.findIndex((x) => !x.provisoria && (Number(x.id) || 0) < (Number(n.id) || 0));
  if (k < 0) execucoes.push(n); else execucoes.splice(k, 0, n);
  return n;
}

/** A resposta do POST: a provisória vira a execução da ponte (se o SSE ainda não fez isso). */
function confirmar(r, dado) {
  if (!r.provisoria) return r;
  const n = normalizar(copia(dado));
  const k = execucoes.findIndex((x) => x !== r && x.id === n.id);
  const ja = k >= 0 ? execucoes.splice(k, 1)[0] : null; // o SSE criou outra entrada: os dados dela são mais novos
  adotar(r, n);
  if (ja) { const entrega = ja.entrega; Object.assign(r, ja); if (!entrega) delete r.entrega; if (TITULO_DA_TELA.has(r)) r.titulo = TITULO_DA_TELA.get(r); }
  return r;
}

function falhou(mensagem, e) { avisar('erro', { mensagem: `${mensagem}: ${e?.message || 'a ponte recusou.'}`, erro: e }); }

/**
 * A escrita otimista: `mudar()` aplica na hora (e avisa), `chamada()` vai à ponte; se ela recusar, voltam só os campos
 * dos `alvos` que `mudar()` tocou e que ninguém mudou depois (o SSE que chegou no meio fica: "já decidida em outra
 * aba" não pode virar uma pendência fantasma), sai o evento `erro` (a casca mostra o toast) e `depois()` lê de novo da
 * ponte o que ela tem. Devolve a resposta, ou `null` na falha.
 */
async function otimista(alvos, mudar, chamada, mensagem, depois) {
  const antes = alvos.map((o) => copia(o));
  mudar();
  const feito = alvos.map((o) => copia(o));
  avisar();
  try { return await chamada(); } catch (e) {
    alvos.forEach((o, k) => desfazerTocados(o, antes[k], feito[k]));
    avisar(); falhou(mensagem, e);
    try { depois?.(); } catch (err) { console.warn('[loja] reler depois da recusa', err); }
    return null;
  }
}
/** Volta ao `antes` cada campo que mudou de `antes` para `feito` e que continua como `feito`. */
function desfazerTocados(o, antes, feito) {
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of new Set([...Object.keys(antes), ...Object.keys(feito)])) {
    if (igual(antes[k], feito[k]) || !igual(o[k], feito[k])) continue;
    if (k in antes) o[k] = antes[k]; else delete o[k];
  }
}

/** Busca de novo uma execução (depois de uma decisão, o estado certo é o da ponte). */
async function atualizar(id) {
  try { upsertExec(await ponte.get(`/api/execucoes/${encodeURIComponent(id)}`)); agendarMuda({ recurso: 'execucoes', id, op: 'mudou' }); } catch { /* o SSE corrige */ }
}

function provisoria(titulo, { fluxo, modelo, origem, extra = {} }) {
  const primeira = String(titulo).trim().split(/\s+/)[0];
  const alias = aliasDoModelo(modelo);
  // as etapas do fluxo conhecido, na fila, até a ponte mandar as dela (uma página pode mexer nelas logo depois de criar)
  const molde = FLUXOS[primeira] || FLUXOS[titulo];
  const etapas = molde ? molde.etapas.map((e) => ({ ...e, deps: [...e.deps], log: [...e.log], estado: 'fila', t: 0, linhas: [] })) : [];
  const r = { id: `novo-${++seqProvisoria}`, titulo: tituloDoPedido(titulo), fluxo: fluxo || (primeira.startsWith('/') ? primeira : 'pedido avulso'), gatilho: GATILHO_DA_ORIGEM[origem], origem,
    modelo: alias[0].toUpperCase() + alias.slice(1), esforco: null, estado: 'fila', inicio: Date.now(), fim: null, custo: 0, custoAlvo: 0, tokens: 0, arquivos: [], etapas, provisoria: true, ...extra };
  PEDIDO.set(r, r.titulo); PROVISORIAS.add(r);
  execucoes.unshift(r); avisar();
  return r;
}
function comPronto(r, promessa) {
  const pronto = promessa.then((dado) => { confirmar(r, dado); avisar(); return r; }, (e) => {
    const k = execucoes.indexOf(r); if (k >= 0) execucoes.splice(k, 1);
    PROVISORIAS.delete(r); avisar(); falhou('O pedido não chegou ao Claude', e); return null;
  });
  Object.defineProperty(r, 'pronto', { value: pronto, enumerable: false, configurable: true, writable: true });
  return r;
}

/** `loja.criar` com a ponte: `POST /api/execucoes`. Devolve na hora a execução provisória; `r.pronto` resolve com a da ponte. */
function criarNaPonte(titulo, { modelo, gatilho = 'você', origem, tela, contexto = [], anexos = [], sessao = null, esforco, chat = false, depoisDe = null } = {}) {
  const org = origem || ORIGEM_DO_GATILHO[gatilho] || 'voce';
  const r = provisoria(titulo, { modelo, origem: org });
  const corpo = { pedido: String(titulo), modelo: aliasDoModelo(modelo), origem: org, contexto, anexos, ...(tela ? { tela } : {}), ...(sessao ? { sessao } : {}), ...(esforco ? { esforco } : {}), ...(chat ? { chat: true } : {}), ...(depoisDe ? { depoisDe: String(depoisDe) } : {}) };
  return comPronto(r, ponte.post('/api/execucoes', corpo));
}

/** A decisão numa execução parada: a etapa "Aguardar você" e a aprovação pendente mudam na hora. */
function decidirLocal(r, aprovado) {
  const e = [...r.etapas].reverse().find((x) => x.estado === 'aguardando');
  if (e) { e.estado = aprovado ? 'feito' : 'erro'; e.linhas.push(aprovado ? 'aprovado por você' : 'recusado por você: nada foi enviado'); }
  r.decisao = { tipo: aprovado ? 'aprovado' : 'recusado', quando: Date.now() };
  r.aprovacao = null;
  if (r.estado === 'aguardando') { r.estado = aprovado ? 'rodando' : 'cancelado'; if (!aprovado) r.fim = Date.now(); }
  const ap = aprovacoes.find((a) => a.execucao === r.id && a.estado === 'pendente');
  if (ap) { ap.estado = aprovado ? 'aprovada' : 'recusada'; ap.decidida = Date.now(); }
}

// ------------------------------------------------------------------ a fachada
export const loja = {
  execucoes, notificacoes, tarefas, habitos, skills, rotinas, uso, plano, FLUXOS, aprovacoes,
  /** O `GET /api/estado` mais recente (motor, fuso, preferências…), ou `null` sem a ponte. */
  estadoDaPonte: null,
  /** `simulado` | `claude` com a ponte; `null` sem ela (o protótipo). */
  get motor() { return this.estadoDaPonte?.motor ?? null; },
  em(tipo, fn) { alvo.addEventListener(tipo, fn); return () => alvo.removeEventListener(tipo, fn); },
  avisar,
  exec(id) { const k = APELIDOS.get(String(id)) || String(id); return execucoes.find((r) => r.id === k); },
  /** A data de hoje (`AAAA-MM-DD`): a do sistema, no fuso da ponte; sem a ponte, a dos dados de exemplo. */
  /** O instante de agora pelo relógio da ponte (ms); sem a ponte, o do navegador. */
  agora() { return Date.now() + (LIGADA ? DESVIO_DO_RELOGIO : 0); },
  hoje(deslocamentoEmDias = 0) {
    const quando = new Date(this.agora() + deslocamentoEmDias * 864e5);
    if (!LIGADA) { const d = new Date(`${HOJE_DO_PROTOTIPO}T12:00:00`); d.setDate(d.getDate() + deslocamentoEmDias); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: this.estadoDaPonte?.fuso || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(quando); }
    catch { return `${quando.getFullYear()}-${String(quando.getMonth() + 1).padStart(2, '0')}-${String(quando.getDate()).padStart(2, '0')}`; }
  },
  // entregas: os resultados, do mais novo para o mais antigo
  // a lente: o domínio que o LifeOS inteiro está mostrando (null = tudo)
  lente: (() => { try { localStorage.removeItem('lifeos-lente'); } catch { /* ok */ } return null; })(), // o filtro de domínio de uma tela (não fica salvo)
  verPor(id) { this.lente = id || null; avisar(); avisar('lente'); },
  naLente(dom) { return !this.lente || dom === this.lente; },
  dominioDe(r) { return r.dominio || DOMINIO_DO_FLUXO[r.fluxo] || null; },
  registrarEntrega(fluxo, fn) { ENTREGAS_DE_FORA[fluxo] = fn; },
  entregas() { return execucoes.filter((r) => r.entrega).sort((a, b) => b.entrega.quando - a.entrega.quando); },
  novas() { return execucoes.filter((r) => r.entrega && !r.entrega.lida); },
  lerEntrega(id) {
    const r = this.exec(id); if (!r?.entrega || r.entrega.lida) return;
    if (!LIGADA) { r.entrega.lida = true; avisar(); return; }
    const en = r.entrega;
    otimista([en], () => { en.lida = true; }, () => ponte.post(`/api/entregas/${encodeURIComponent(en.id || r.id)}/lida`), 'Não deu para marcar como lida', () => atualizar(r.id));
  },
  lerTodas() {
    if (!LIGADA) { execucoes.forEach((r) => { if (r.entrega) r.entrega.lida = true; }); avisar(); return; }
    const alvos = execucoes.filter((r) => r.entrega && !r.entrega.lida).map((r) => r.entrega);
    if (!alvos.length) return;
    otimista(alvos, () => alvos.forEach((en) => { en.lida = true; }), () => ponte.post('/api/entregas/lidas', {}), 'Não deu para marcar tudo como lido', () => recarregar('entregas'));
  },
  /** Abrir o sino marca todas as notificações como lidas. */
  lerNotificacoes() {
    const alvos = notificacoes.filter((n) => !n.lida);
    if (!alvos.length) return;
    if (!LIGADA) { alvos.forEach((n) => { n.lida = true; }); avisar(); return; }
    otimista(alvos, () => alvos.forEach((n) => { n.lida = true; }), () => ponte.post('/api/notificacoes/lidas', {}), 'Não deu para marcar os avisos como lidos', () => recarregar('notificacoes'));
  },
  // o que espera o seu ok em Aprovações. Com a ponte, só o que tem aprovação pendente (`r.aprovacao`): uma pergunta do
  // chat também deixa a execução "aguardando", mas é respondida no chat; e a interrompida (a ponte reiniciou) cuja
  // aprovação segue pendente também conta
  aguardando() {
    if (!LIGADA) return execucoes.filter((r) => r.estado === 'aguardando');
    return execucoes.filter((r) => r.aprovacao && (r.estado === 'aguardando' || r.estado === 'interrompida'));
  },
  rodando() { return execucoes.filter((r) => r.estado === 'rodando' || r.estado === 'fila'); },
  /**
   * Cria uma execução. Sem a ponte, entra na simulação. Com ela, é `POST /api/execucoes`: a execução provisória
   * (id `novo-<n>`) aparece na hora e vira a da ponte quando ela responde (`r.pronto`); se a ponte recusar, some.
   * Opções da ponte: `origem`, `tela` (o chip de contexto), `contexto` (caminhos abertos), `anexos`, `sessao`, `esforco`.
   */
  criar(titulo, opcoes = {}) {
    // antes da primeira hidratação, quem cria é um módulo semeando exemplos ao carregar: fica local (e some na hidratação)
    if (LIGADA && hidratada) return criarNaPonte(titulo, opcoes);
    const { modelo, gatilho = 'você' } = opcoes;
    const chave = titulo.trim().split(/\s+/)[0];
    const r = montar(FLUXOS[chave] ? chave : FLUXOS[titulo] ? titulo : 'generico', { gatilho });
    r.titulo = titulo.length > 60 ? titulo.slice(0, 58) + '…' : titulo;
    if (modelo) r.modelo = modelo;
    if (r.fluxo === 'generico') r.fluxo = 'pedido avulso';
    execucoes.unshift(r); avisar();
    return r;
  },
  /** Aprova o que espera o seu ok. Com a ponte: `POST /api/aprovacoes/:id` (`opcoes`: `entradaEditada`, `nota`). */
  aprovar(id, opcoes = {}) {
    const r = this.exec(id); if (!r) return;
    if (!LIGADA || r.provisoria) {
      if (r.estado !== 'aguardando') return;
      const e = r.etapas.find((x) => x.estado === 'aguardando'); e.estado = 'feito'; e.linhas.push('aprovado por você');
      r.decisao = { tipo: 'aprovado', quando: Date.now() }; r.estado = 'rodando'; avisar();
      return;
    }
    if (!this.aguardando().includes(r)) return;
    const ap = aprovacoes.find((a) => a.execucao === r.id && a.estado === 'pendente');
    otimista([r, ...(ap ? [ap] : [])], () => decidirLocal(r, true),
      () => ponte.post(`/api/aprovacoes/${encodeURIComponent(r.id)}`, { decisao: 'aprovar', ...opcoes }).then((x) => { atualizar(r.id); return x; }), 'A aprovação não foi registrada', () => { atualizar(r.id); recarregar('aprovacoes'); });
  },
  recusar(id, opcoes = {}) {
    const r = this.exec(id); if (!r) return;
    if (!LIGADA || r.provisoria) {
      if (r.estado !== 'aguardando') return;
      const e = r.etapas.find((x) => x.estado === 'aguardando'); e.estado = 'erro'; e.linhas.push('recusado por você: nada foi enviado');
      r.decisao = { tipo: 'recusado', quando: Date.now() }; r.estado = 'cancelado'; r.fim = Date.now(); avisar();
      return;
    }
    if (!this.aguardando().includes(r)) return;
    const ap = aprovacoes.find((a) => a.execucao === r.id && a.estado === 'pendente');
    otimista([r, ...(ap ? [ap] : [])], () => decidirLocal(r, false),
      () => ponte.post(`/api/aprovacoes/${encodeURIComponent(r.id)}`, { decisao: 'recusar', ...opcoes }).then((x) => { atualizar(r.id); return x; }), 'A recusa não foi registrada', () => { atualizar(r.id); recarregar('aprovacoes'); });
  },
  cancelar(id) {
    const r = this.exec(id); if (!r || !['rodando', 'fila', 'aguardando'].includes(r.estado)) return;
    const mudar = () => { r.etapas.forEach((e) => { if (e.estado === 'rodando' || e.estado === 'aguardando') e.estado = 'erro'; }); r.estado = 'cancelado'; r.fim = Date.now(); };
    if (!LIGADA) { mudar(); avisar(); return; }
    if (r.provisoria) { r.pronto?.then((x) => x && this.cancelar(x.id)); mudar(); avisar(); return; }
    otimista([r], mudar, () => ponte.post(`/api/execucoes/${encodeURIComponent(r.id)}/cancelar`).then((x) => { upsertExec(x); return x; }), 'Não deu para cancelar', () => atualizar(r.id));
  },
  /** Roda de novo (mesmo pedido, mesma origem). Com a ponte: `POST /api/execucoes/:id/reexecutar` (`opcoes`: `decisao`, `entradaEditada`, `nota`). */
  reexecutar(id, opcoes) {
    const v = this.exec(id); if (!v) return null;
    if (LIGADA) {
      const r = provisoria(v.titulo, { fluxo: v.fluxo, modelo: v.modelo, origem: v.origem || ORIGEM_DO_GATILHO[v.gatilho] || 'voce' });
      return comPronto(r, ponte.post(`/api/execucoes/${encodeURIComponent(v.id)}/reexecutar`, opcoes || {}));
    }
    const r = montar(FLUXOS[v.fluxo] ? v.fluxo : 'generico', { gatilho: v.gatilho }); // rodar de novo mantém a origem: o que era de rotina para de novo em Aprovações
    r.titulo = v.titulo; r.fluxo = v.fluxo; r.modelo = v.modelo;
    r.etapas.forEach((e) => delete e.falha); // "reconectado": desta vez passa
    execucoes.unshift(r); avisar();
    return r;
  },
  /** Resolve quando o cache já veio da ponte (o chat espera isto antes do primeiro pedido). */
  hidratada() { return LIGADA ? HIDRATADA : Promise.resolve(); },
  /** Busca de novo uma execução na ponte e atualiza o cache. */
  atualizar(id) { return LIGADA ? atualizar(id) : Promise.resolve(); },
  marcarTarefa(id) { const t = tarefas.find((x) => x.id === id); if (t) { t.feita = !t.feita; avisar(); } },

  // ── a ponte ──────────────────────────────────────────────────────────────────────────────────────────────
  // Cada área liga os seus dados reais registrando um recurso (em `assets/clientes/<area>.js`):
  //   loja.recurso('tarefas', { carregar(fatia, estado) {…}, aplicar({ op, id, dado }) {…} })
  // `carregar` recebe a fatia de `GET /api/estado`; `aplicar` recebe cada mudança `muda` do SSE com esse recurso.
  // A loja continua sendo a fachada: as páginas seguem lendo o cache e ouvindo `muda`. Um recurso registrado por uma
  // área substitui o central de mesmo nome (os centrais são registrados aqui, antes das páginas carregarem).
  recurso(nome, r) { RECURSOS.set(nome, r); },
  async carregar() {
    if (!ponte.ligada || !RECURSOS.size) return;
    // a primeira vez usa o pedido que saiu junto com a carga deste módulo (em paralelo com a carga das páginas)
    const previa = PREVIA; PREVIA = null;
    let estado = previa ? await previa : null;
    if (!estado || estado instanceof Error) estado = await ponte.get('/api/estado');
    loja.estadoDaPonte = estado;
    // o relógio da ponte manda: a diferença entre o `agora` dela e o do navegador vale para `loja.agora()` e `hoje()`
    if (typeof estado?.agora === 'number') DESVIO_DO_RELOGIO = estado.agora - Date.now();
    hidratada = true; marcarHidratada();
    for (const [nome, r] of RECURSOS) { try { r.carregar?.(estado[nome], estado); } catch (err) { console.error('[loja] carregar', nome, err); } }
    if (!sseLigado) {
      sseLigado = true;
      ponte.em('muda', (m) => {
        if (m?.recurso === 'preferencias' && m.dado && loja.estadoDaPonte) loja.estadoDaPonte.preferencias = m.dado;
        const r = RECURSOS.get(m.recurso); if (!r?.aplicar) return;
        try { r.aplicar(m); } catch (err) { console.error('[loja] aplicar', m.recurso, err); }
        if (r.lote) agendarMuda(m); else avisar('muda', m);
      });
      ponte.em('entrega', (d) => {
        if (!d?.id) return;
        let r = loja.exec(d.id);
        if (d.etapas) r = upsertExec(d);
        else if (r && d.entrega) r.entrega = daLoja(d.entrega);
        if (r?.entrega) avisar('entrega', r);
      });
      ponte.em('notif', (d) => {
        if (d && d.id !== undefined && !notificacoes.some((n) => n.id === d.id)) notificacoes.unshift(d);
        avisar('notif', d);
      });
    }
    avisar();
  },
};
const RECURSOS = new Map();
let sseLigado = false;
let PREVIA = LIGADA ? ponte.get('/api/estado').catch((e) => e) : null;
let hidratada = false;
let marcarHidratada;
const HIDRATADA = new Promise((ok) => { marcarHidratada = ok; });

// muitas mudanças seguidas (um tique do motor manda várias) viram um `muda` por recurso a cada 120 ms
const LOTE = new Map();
let loteAgendado = false;
function agendarMuda(m) {
  LOTE.set(m.recurso, m);
  if (loteAgendado) return;
  loteAgendado = true;
  setTimeout(() => { loteAgendado = false; const ms = [...LOTE.values()]; LOTE.clear(); ms.forEach((x) => avisar('muda', x)); }, 120);
}

// ------------------------------------------------------------------ os recursos centrais (só com a ponte)
/** Junta as entregas da ponte às execuções; a entrega de uma execução que não veio na lista ganha uma execução mínima. */
/**
 * Costura as entregas da ponte nas execuções. `preencher`: só põe a entrega onde falta (a lista das execuções já traz a
 * entrega de cada uma, mais nova que a do `GET /api/estado`: o "lida" dela não pode voltar atrás).
 */
function costurarEntregas(lista, { preencher = false } = {}) {
  const principal = new Map();
  for (const e of lista) { const k = String(e.execucao); if (!principal.has(k) || e.id === k) principal.set(k, e); }
  let novas = false;
  for (const [k, e] of principal) {
    const r = execucoes.find((x) => x.id === k);
    if (r) { if (!r.entrega) r.entrega = daLoja(e); else if (r.entrega.id === e.id && !preencher) r.entrega.lida = !!e.lida; continue; }
    execucoes.push(normalizar({ id: k, titulo: e.titulo, fluxo: e.fluxo || 'pedido avulso', gatilho: e.gatilho || 'você', modelo: '', estado: e.tipo === 'problema' ? 'erro' : 'feito',
      inicio: e.quando, fim: e.quando, decisao: e.decisao || null, entrega: daLoja(e), parcial: true }));
    novas = true;
  }
  if (novas) execucoes.sort(porNumero);
}
/** A skill da lista da ponte (`GET /api/skills`) tem quase tudo o que as páginas leem; o histórico de aprendizados só vem na página dela. */
const daSkill = (x) => ({ aprendizados: [], ...x });
function upsertPor(arr, chave, dado) {
  const k = arr.findIndex((x) => x[chave] === dado[chave]);
  if (k >= 0) Object.assign(arr[k], dado); else arr.unshift(dado);
}
const RECARGA = {
  execucoes: async () => ponte.get('/api/execucoes?limite=100'),
  entregas: async () => ponte.get('/api/entregas?limite=200'),
  aprovacoes: async () => [...await ponte.get('/api/aprovacoes?estado=pendente'), ...await ponte.get('/api/aprovacoes?estado=resolvidas&limite=50')],
  notificacoes: async () => ponte.get('/api/notificacoes?limite=50'),
  skills: async () => (await ponte.get('/api/skills')).skills,
  rotinas: async () => (await ponte.get('/api/rotinas')).rotinas,
};
async function recarregar(nome) {
  try { CENTRAIS[nome].carregar(await RECARGA[nome]()); agendarMuda({ recurso: nome, op: 'recarregar' }); } catch (err) { console.warn('[loja] recarregar', nome, err); }
}
const CENTRAIS = {
  execucoes: {
    lote: true,
    carregar(lista) {
      if (!Array.isArray(lista)) return;
      const ficam = execucoes.filter((x) => x.provisoria);
      trocar(execucoes, [...ficam, ...lista.map((x) => normalizar(copia(x)))]);
      const ent = loja.estadoDaPonte?.entregas; if (Array.isArray(ent)) costurarEntregas(ent, { preencher: true });
    },
    aplicar({ op, id, dado }) {
      if (op === 'recarregar') return void recarregar('execucoes');
      if (op === 'removeu') { const k = execucoes.findIndex((x) => x.id === String(id)); if (k >= 0) execucoes.splice(k, 1); return; }
      if (dado) upsertExec(dado);
    },
  },
  entregas: {
    lote: true,
    carregar(lista) {
      if (!Array.isArray(lista)) return;
      // a lista guardada é a que costura as entregas das execuções fora das recentes quando elas são lidas de novo
      if (loja.estadoDaPonte) loja.estadoDaPonte.entregas = lista;
      costurarEntregas(lista);
    },
    aplicar({ op, dado }) {
      if (op === 'recarregar') return void recarregar('entregas');
      if (!dado?.execucao) return;
      const guardadas = loja.estadoDaPonte?.entregas;
      if (Array.isArray(guardadas)) { const k = guardadas.findIndex((x) => x.id === dado.id); if (k >= 0) guardadas[k] = { ...guardadas[k], ...dado }; else guardadas.unshift(dado); }
      const r = execucoes.find((x) => x.id === String(dado.execucao));
      if (!r) { if (op === 'criou') atualizar(dado.execucao); return; }
      if (r.entrega?.id === dado.id) Object.assign(r.entrega, daLoja(dado));
      else if (!r.entrega && dado.id === r.id) r.entrega = daLoja(dado);
    },
  },
  aprovacoes: {
    lote: true,
    carregar(lista) { if (Array.isArray(lista)) trocar(aprovacoes, lista); },
    aplicar({ op, dado }) { if (op === 'recarregar') return void recarregar('aprovacoes'); if (dado?.id) upsertPor(aprovacoes, 'id', dado); },
  },
  notificacoes: {
    lote: true,
    carregar(lista) { if (Array.isArray(lista)) trocar(notificacoes, lista); },
    aplicar({ op, dado }) {
      if (op === 'recarregar') return void recarregar('notificacoes');
      if (dado && dado.id !== undefined) upsertPor(notificacoes, 'id', dado);
    },
  },
  skills: {
    lote: true,
    carregar(lista) { if (Array.isArray(lista)) trocar(skills, lista.map(daSkill)); },
    aplicar({ op, dado }) { if (op === 'recarregar') return void recarregar('skills'); if (dado?.nome) upsertPor(skills, 'nome', daSkill(dado)); },
  },
  rotinas: {
    lote: true,
    carregar(lista) { if (Array.isArray(lista)) trocar(rotinas, lista); },
    aplicar({ op, id, dado }) {
      if (op === 'recarregar') return void recarregar('rotinas');
      if (op === 'removeu') { const k = rotinas.findIndex((x) => x.id === id); if (k >= 0) rotinas.splice(k, 1); return; }
      if (dado?.id) upsertPor(rotinas, 'id', dado);
    },
  },
  uso: { lote: true, carregar(f) { if (f && typeof f === 'object' && !Array.isArray(f)) Object.assign(uso, f); }, aplicar({ dado }) { if (dado && typeof dado === 'object') Object.assign(uso, dado); } },
};
if (LIGADA) for (const [nome, r] of Object.entries(CENTRAIS)) RECURSOS.set(nome, r);
