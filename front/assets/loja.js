// O estado do protótipo: dados fictícios + a simulação das execuções do Claude Code.
// No produto real isto é o servidor local (a ponte): lê os arquivos do LifeOS e dispara `claude -p`.
import { entregaDe } from './dados/entregas.js';
import { DOMINIO_DO_FLUXO } from './dados/dominios.js';
import { tarefasGeradas, execucoesGeradas } from './dados/_volume.js';
import { ponte } from './ponte.js';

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

// ------------------------------------------------------------------ execuções de exemplo
const execucoes = [];
{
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
for (const g of execucoesGeradas(450, ['/triagem-email', '/check-financas', '/diario', 'Resumo do dia', '/revisar-habitos', '/treino', 'Vigia de passagens', '/planejar-semana', '/compras', '/triagem', '/pagar-contas'])) {
  const f = FLUXOS[g.fluxo] || FLUXOS.generico; // a mesma forma das execuções de cima: etapas do fluxo, todas feitas (a primeira com erro, se deu erro)
  execucoes.push({ ...g, modelo: f.modelo, esforco: f.esforco, custoAlvo: f.custo, arquivos: [],
    etapas: f.etapas.map((e, k) => ({ ...e, estado: g.estado === 'erro' && k === 1 ? 'erro' : 'feito', t: e.dur, linhas: [...e.log] })) });
}

// ------------------------------------------------------------------ simulação: uma batida por segundo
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
setInterval(() => {
  let mudou = false;
  for (const r of [...execucoes].reverse()) {
    mudou = passo(r) || mudou;
    // execução que uma página pôs direto em "aguardando" ou "feito" também tem o seu resultado
    if (!r.entrega && ['aguardando', 'feito', 'erro'].includes(r.estado)) { publicar(r); mudou = true; }
  }
  if (mudou) avisar();
}, 1000);

// ------------------------------------------------------------------ notificações, tarefas, hábitos, skills, rotinas, uso
const notificacoes = [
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

const tarefas = [
  { id: 1, txt: 'Revisar proposta do cliente', quando: 'agora', feita: false },
  { id: 2, txt: 'Pagar boleto do condomínio', quando: 'depois', feita: false },
  { id: 3, txt: 'Ligar para o dentista', quando: 'depois', feita: false },
  { id: 4, txt: 'Escrever post da semana', quando: 'depois', feita: false, skill: '/rascunho' },
  { id: 5, txt: 'Comprar presente da Ana', quando: 'depois', feita: false, skill: '/compras' },
  { id: 6, txt: 'Responder e-mails', quando: 'depois', feita: true },
  { id: 7, txt: 'Organizar documentos da viagem', quando: 'depois', feita: true },
];
tarefas.push(...tarefasGeradas(1350, 1000, (d) => { const x = new Date(2026, 10, 23 + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })); // o volume (dados/_volume.js)

// 52 semanas × 7 dias, 0..1 (fração dos 6 hábitos feitos no dia); determinístico
const habitos = Array.from({ length: 52 }, (_, s) => Array.from({ length: 7 }, (_, d) => {
  const v = (Math.sin(s * 1.7 + d * 2.3) + Math.cos(s * 0.6 - d) + 2) / 4;
  const tendencia = 0.1 + s / 75;
  return s === 51 && d > 2 ? 0 : Math.max(0, Math.min(1, v * 0.95 + tendencia * 0.5 - 0.28 - (d > 4 ? 0.16 : 0)));
}));
const skills = [
  { nome: '/planejar-semana', desc: 'Monta a semana a partir da agenda, das tarefas e dos hábitos', modelo: 'Opus', esforco: 'alto', usos: 48 },
  { nome: '/triagem-email', desc: 'Classifica a caixa e escreve rascunhos de resposta', modelo: 'Haiku', esforco: 'baixo', usos: 212 },
  { nome: '/diario', desc: 'Resume o que você escreveu e acha padrões', modelo: 'Opus', esforco: 'alto', usos: 96 },
  { nome: '/revisar-habitos', desc: 'Revê as sequências e sugere ajustes', modelo: 'Sonnet', esforco: 'médio', usos: 31 },
  { nome: '/check-financas', desc: 'Categoriza gastos e fecha a semana', modelo: 'Sonnet', esforco: 'médio', usos: 27 },
  { nome: '/compras', desc: 'Monta a lista e compara preços', modelo: 'Haiku', esforco: 'baixo', usos: 19 },
];
const rotinas = [
  { nome: 'Resumo do dia', quando: '07:00 · todo dia', proxima: 'amanhã 07:00', tipo: 'ativa' },
  { nome: '/triagem-email', quando: '08:30 · dias úteis', proxima: 'amanhã 08:30', tipo: 'ativa' },
  { nome: 'Vigia de passagens', quando: 'a cada 6 h', proxima: 'hoje 18:00', tipo: 'passiva' },
  { nome: '/check-financas', quando: 'sex 18:00', proxima: 'sex 18:00', tipo: 'ativa' },
  { nome: '/diario', quando: '22:30 · todo dia', proxima: 'hoje 22:30', tipo: 'ativa' },
];
const uso = { semana: 62, gastoSemana: 6.8, teto: 15, mix: [['Haiku', 46, 'haiku'], ['Sonnet', 41, 'sonnet'], ['Opus', 13, 'opus']], cache: 37 };
// os limites do plano do Claude, como ele mostra: a sessão (janela de 5 h), a semana com todos os modelos e a semana do Opus
const plano = { nome: 'Max', sessao: { pct: 37, reinicia: Date.now() + (2 * 60 + 14) * 60e3 }, semana: { reinicia: 'seg, 08:00' }, opus: { pct: 22, reinicia: 'seg, 08:00' } };
Object.defineProperty(plano.semana, 'pct', { get: () => Math.round((uso.gastoSemana / uso.teto) * 100), enumerable: true });

export const loja = {
  execucoes, notificacoes, tarefas, habitos, skills, rotinas, uso, plano, FLUXOS,
  em(tipo, fn) { alvo.addEventListener(tipo, fn); return () => alvo.removeEventListener(tipo, fn); },
  avisar,
  exec(id) { return execucoes.find((r) => r.id === String(id)); },
  // entregas: os resultados, do mais novo para o mais antigo
  // a lente: o domínio que o LifeOS inteiro está mostrando (null = tudo)
  lente: (() => { try { localStorage.removeItem('lifeos-lente'); } catch { /* ok */ } return null; })(), // o filtro de domínio de uma tela (não fica salvo)
  verPor(id) { this.lente = id || null; avisar(); avisar('lente'); },
  naLente(dom) { return !this.lente || dom === this.lente; },
  dominioDe(r) { return r.dominio || DOMINIO_DO_FLUXO[r.fluxo] || null; },
  registrarEntrega(fluxo, fn) { ENTREGAS_DE_FORA[fluxo] = fn; },
  entregas() { return execucoes.filter((r) => r.entrega).sort((a, b) => b.entrega.quando - a.entrega.quando); },
  novas() { return execucoes.filter((r) => r.entrega && !r.entrega.lida); },
  lerEntrega(id) { const r = this.exec(id); if (r?.entrega && !r.entrega.lida) { r.entrega.lida = true; avisar(); } },
  lerTodas() { execucoes.forEach((r) => { if (r.entrega) r.entrega.lida = true; }); avisar(); },
  aguardando() { return execucoes.filter((r) => r.estado === 'aguardando'); },
  rodando() { return execucoes.filter((r) => r.estado === 'rodando' || r.estado === 'fila'); },
  criar(titulo, { modelo, gatilho = 'você' } = {}) {
    const chave = titulo.trim().split(/\s+/)[0];
    const r = montar(FLUXOS[chave] ? chave : FLUXOS[titulo] ? titulo : 'generico', { gatilho });
    r.titulo = titulo.length > 60 ? titulo.slice(0, 58) + '…' : titulo;
    if (modelo) r.modelo = modelo;
    if (r.fluxo === 'generico') r.fluxo = 'pedido avulso';
    execucoes.unshift(r); avisar();
    return r;
  },
  aprovar(id) {
    const r = this.exec(id); if (!r || r.estado !== 'aguardando') return;
    const e = r.etapas.find((x) => x.estado === 'aguardando'); e.estado = 'feito'; e.linhas.push('aprovado por você');
    r.decisao = { tipo: 'aprovado', quando: Date.now() }; r.estado = 'rodando'; avisar();
  },
  recusar(id) {
    const r = this.exec(id); if (!r || r.estado !== 'aguardando') return;
    const e = r.etapas.find((x) => x.estado === 'aguardando'); e.estado = 'erro'; e.linhas.push('recusado por você: nada foi enviado');
    r.decisao = { tipo: 'recusado', quando: Date.now() }; r.estado = 'cancelado'; r.fim = Date.now(); avisar();
  },
  cancelar(id) {
    const r = this.exec(id); if (!r || !['rodando', 'fila', 'aguardando'].includes(r.estado)) return;
    r.etapas.forEach((e) => { if (e.estado === 'rodando' || e.estado === 'aguardando') e.estado = 'erro'; });
    r.estado = 'cancelado'; r.fim = Date.now(); avisar();
  },
  reexecutar(id) {
    const v = this.exec(id); if (!v) return null;
    const r = montar(FLUXOS[v.fluxo] ? v.fluxo : 'generico', { gatilho: v.gatilho }); // rodar de novo mantém a origem: o que era de rotina para de novo em Aprovações
    r.titulo = v.titulo; r.fluxo = v.fluxo; r.modelo = v.modelo;
    r.etapas.forEach((e) => delete e.falha); // "reconectado": desta vez passa
    execucoes.unshift(r); avisar();
    return r;
  },
  marcarTarefa(id) { const t = tarefas.find((x) => x.id === id); if (t) { t.feita = !t.feita; avisar(); } },

  // ── a ponte ──────────────────────────────────────────────────────────────────────────────────────────────
  // Cada área liga os seus dados reais registrando um recurso (em `assets/clientes/<area>.js`):
  //   loja.recurso('tarefas', { carregar(fatia, estado) {…}, aplicar({ op, id, dado }) {…} })
  // `carregar` recebe a fatia de `GET /api/estado`; `aplicar` recebe cada mudança `muda` do SSE com esse recurso.
  // A loja continua sendo a fachada: as páginas seguem lendo o cache e ouvindo `muda`.
  recurso(nome, r) { RECURSOS.set(nome, r); },
  async carregar() {
    if (!ponte.ligada || !RECURSOS.size) return;
    const estado = await ponte.get('/api/estado');
    for (const [nome, r] of RECURSOS) { try { r.carregar?.(estado[nome], estado); } catch (err) { console.error('[loja] carregar', nome, err); } }
    if (!sseLigado) {
      sseLigado = true;
      ponte.em('muda', (m) => { const r = RECURSOS.get(m.recurso); if (!r?.aplicar) return; try { r.aplicar(m); } catch (err) { console.error('[loja] aplicar', m.recurso, err); } avisar('muda', m); });
      ponte.em('entrega', (d) => avisar('entrega', d));
      ponte.em('notif', (d) => avisar('notif', d));
    }
    avisar();
  },
};
const RECURSOS = new Map();
let sseLigado = false;
