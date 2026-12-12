// O porte de `FLUXOS` do protótipo (semente/fonte/loja.js, dados/skills.js e dados/artefatos.js), sem mudar o texto.
// São as etapas (o pipeline) de cada skill ou rotina no MotorSimulado: `dur` em segundos simulados (um tique cada),
// `deps` desenha o grafo, `log` são as linhas dos registros, `aprova` para e espera o seu ok antes de agir fora do
// LifeOS, `falha` faz a etapa dar erro, e `revisar` (no fluxo) faz a etapa `aprova` parar até num pedido seu.
// O que é só da ponte (a ferramenta de cada etapa `aprova`, a pergunta do /spec-plan) fica em FERRAMENTAS e PERGUNTAS.

export interface EtapaDoFluxo {
  id: string;
  nome: string;
  dur: number;
  deps: string[];
  log: string[];
  aprova?: string;
  falha?: boolean;
}

export interface Fluxo {
  modelo: string;
  esforco: string;
  custo: number;
  revisar?: boolean;
  etapas: EtapaDoFluxo[];
}

const e = (id: string, nome: string, dur: number, deps: string[], log: string[], extra: Partial<EtapaDoFluxo> = {}): EtapaDoFluxo => ({
  id,
  nome,
  dur,
  deps,
  log,
  ...extra,
});

export const FLUXOS: Record<string, Fluxo> = {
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
// ---- semente/fonte/dados/skills.js (FLUXOS_NOVOS)
  '/revisar-habitos': { modelo: 'Sonnet', esforco: 'médio', custo: 0.04, etapas: [
    e('ctx', 'Ler contexto', 2, [], ['$ claude -p "/revisar-habitos" --model sonnet', 'habitos/CLAUDE.md · 6 hábitos ativos']),
    e('mes', 'Ler o mês', 3, ['ctx'], ['lendo habitos/2026-11.md', '26 dias · 118 marcações']),
    e('sono', 'Cruzar com o sono', 3, ['ctx'], ['lendo saude/sono.csv', 'média 6 h 40 · meta 7 h 30']),
    e('padroes', 'Achar padrões', 4, ['mes', 'sono'], ['leitura cai às quintas (reuniões até 19 h)', 'treino firme: 11 dias seguidos']),
    e('escreve', 'Escrever a revisão', 3, ['padroes'], ['+ habitos/revisao-semana-48.md', '2 ajustes sugeridos']),
  ] },
  '/rascunho': { modelo: 'Sonnet', esforco: 'médio', custo: 0.05, etapas: [
    e('ctx', 'Ler contexto', 2, [], ['$ claude -p "/rascunho post da semana" --model sonnet', 'escrita/CLAUDE.md · tom: direto, sem jargão']),
    e('notas', 'Juntar as notas', 3, ['ctx'], ['memória: 5 notas marcadas #post', 'diário: 2 trechos da semana']),
    e('estrutura', 'Montar a estrutura', 3, ['notas'], ['gancho · 3 pontos · fecho']),
    e('escreve', 'Escrever o rascunho', 5, ['estrutura'], ['+ escrita/rascunhos/2026-11-26-post.md', '612 palavras']),
  ] },
  '/treino': { modelo: 'Haiku', esforco: 'baixo', custo: 0.01, etapas: [
    e('ctx', 'Ler contexto', 2, [], ['$ claude -p "/treino" --model haiku', 'treino/CLAUDE.md · plano: força 3× + corrida 2×']),
    e('historico', 'Últimas cargas', 2, ['ctx'], ['lendo treino/registro.csv', 'agachamento 80 kg × 5 (subiu 2,5 kg)']),
    e('sono', 'Sono de ontem', 2, ['ctx'], ['5 h 50: reduzir volume em 20%']),
    e('escreve', 'Montar o treino de hoje', 3, ['historico', 'sono'], ['+ treino/2026-11-26.md', '5 exercícios · 48 min']),
  ] },
  'Vigia de preços': { modelo: 'Sonnet', esforco: 'médio', custo: 0.12, etapas: [
    e('ctx', 'Ler contexto', 2, [], ['cron 0 8,20 * * * → claude -p "/vigia-precos"', 'compras/desejos.md · 4 itens vigiados']),
    e('busca', 'Buscar preços', 6, ['ctx'], ['navegador (sessão isolada)', '4 itens × 3 lojas']),
    e('compara', 'Comparar com o histórico', 3, ['busca'], ['fone: R$ 1.249 (−6% em 30 dias)', 'nenhum item abaixo do alvo']),
    e('escreve', 'Salvar', 2, ['compara'], ['+ compras/precos.csv']),
  ] },
  '/criar-skill': { modelo: 'Opus', esforco: 'alto', custo: 0.22, etapas: [
    e('ctx', 'Ler contexto', 2, [], ['$ claude -p "/criar-skill …" --model opus --effort high', '.claude/skills/ · 12 skills existentes']),
    e('exemplos', 'Achar pedidos parecidos', 4, ['ctx'], ['atividade: 4 pedidos avulsos parecidos nos últimos 30 dias']),
    e('conectores', 'Checar conectores', 2, ['ctx'], ['conectores disponíveis conferidos', 'nenhuma permissão nova necessária']),
    e('escreve', 'Escrever o SKILL.md', 6, ['exemplos', 'conectores'], ['+ .claude/skills/nova-skill/SKILL.md', 'quando usar · passos · regras · exemplos']),
    e('teste', 'Rodada de teste', 5, ['escreve'], ['execução seca (sem agir fora do LifeOS)', 'passou em 3 de 3 exemplos']),
  ] },
  '/criar-rotina': { modelo: 'Sonnet', esforco: 'médio', custo: 0.06, etapas: [
    e('ctx', 'Ler contexto', 2, [], ['$ claude -p "/criar-rotina …" --model sonnet', 'rotinas/ · 8 rotinas existentes']),
    e('horario', 'Escolher o horário', 3, ['ctx'], ['sem conflito com as outras rotinas', 'cron proposto a partir da sua frase']),
    e('escreve', 'Escrever a definição', 4, ['horario'], ['+ rotinas/nova-rotina.yml', 'criada pausada: liga quando quiser']),
    e('agenda', 'Registrar no agendador', 2, ['escreve'], ['crontab atualizado', 'começa pausada: ligue quando quiser']),
  ] },
// ---- dados/artefatos.js da casca antiga
  '/publicar-artefato': { modelo: 'Sonnet', esforco: 'médio', custo: 0.02, revisar: true, etapas: [ // revisar: sair do LifeOS sempre passa pela revisão de privacidade, mesmo pedido por você
  { id: 'ctx', nome: 'Ler o artefato', dur: 2, deps: [], log: ['$ claude -p "/publicar-artefato" --model sonnet', 'artefatos/CLAUDE.md'] },
  { id: 'privacidade', nome: 'Revisão de privacidade', dur: 3, deps: ['ctx'], log: ['tira caminhos de notas, preços e nomes de terceiros', 'confere o que mais aparece na tela'] },
  { id: 'retrato', nome: 'Gerar o retrato', dur: 2, deps: ['privacidade'], log: ['congela os dados de hoje: o link não lê mais as notas'] },
  { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['retrato'], aprova: 'Publicar por link', log: ['parado: compartilhar sempre exige aprovação'] },
  { id: 'publica', nome: 'Publicar o link', dur: 2, deps: ['aprova'], log: ['link só de leitura criado', 'você pode revogar quando quiser'] },
] },
  // ---- só da ponte: um fluxo que pergunta (a entrevista do "Novo app", o /spec-plan), para o simulado exercitar as perguntas
  '/spec-plan': { modelo: 'Opus', esforco: 'alto', custo: 0.18, etapas: [
    e('ctx', 'Ler contexto', 2, [], ['$ claude -p "/spec-plan …" --model opus', '~/lifeos-apps/ · os apps que já existem']),
    e('pergunta', 'Aguardar você', 0, ['ctx'], ['uma pergunta antes de escrever a especificação']),
    e('monta', 'Escrever a especificação', 4, ['pergunta'], ['spec/ a partir das suas respostas']),
    e('escreve', 'Escrever o plano', 2, ['monta'], ['+ plan/indice.md']),
  ] },
};

// os apelidos de dados/skills.js
FLUXOS['Revisão de hábitos'] = FLUXOS['/revisar-habitos']!;
FLUXOS['/resumo-do-dia'] = FLUXOS['Resumo do dia']!;
FLUXOS['/vigia-passagens'] = FLUXOS['Vigia de passagens']!;
FLUXOS['Pagar contas'] = FLUXOS['/pagar-contas']!;

/** A ferramenta que cada etapa `aprova` chamaria no Claude de verdade: é ela que passa por `decidir()`. */
export const FERRAMENTAS: Record<string, string> = {
  '/planejar-semana': 'mcp__claude_ai_Google_Calendar__create_event',
  '/triagem-email': 'mcp__claude_ai_Gmail__send_message',
  '/pagar-contas': 'mcp__banco__pagar',
  '/agendar': 'mcp__claude_ai_Google_Calendar__create_event',
  '/compras': 'mcp__mercado__fechar_pedido',
  '/publicar-artefato': 'mcp__lifeos__publicar_artefato',
};
/** Sem ferramenta conhecida, a ação fora do LifeOS ainda pede aprovação (o padrão seguro de `colunaDe`). */
export const FERRAMENTA_PADRAO = 'mcp__lifeos__acao_externa';

/** O que o Claude preparou para cada ação (as prévias de dados/agenda.js: PREVIAS e ENVELOPES). */
export const RASCUNHOS: Record<string, Record<string, string>> = {
  '/triagem-email': {
    para: 'imobiliaria@exemplo.com.br',
    assunto: 'Re: Contrato do apartamento',
    texto: 'Olá, equipe da Imobiliária Lar!\n\nObrigado pelo envio do contrato e das instruções. Acabei de revisar o documento e está tudo certo. Vou assiná-lo ainda hoje e os envio até sexta-feira, conforme o prazo.\n\nQualquer outra informação que precisarem, é só me avisar.',
  },
  '/planejar-semana': { texto: 'Agenda: Trabalho\nBloco 1: qui 26 nov, 09:30–11:00 · Proposta do cliente\nBloco 2: sex 27 nov, 14:00–16:00 · Post da semana\nBloco 3: seg 30 nov, 09:00–11:00 · Planejamento de dezembro\nConvidados: nenhum' },
  '/compras': { texto: 'Mercado: Mercado Bom Dia (o mais barato dos 3)\nItens: 14, da lista em casa/compras.md\nTotal: R$ 187,40, com a entrega\nEntrega: amanhã, entre 9 h e 12 h\nPagamento: cartão de crédito ····4821' },
  '/pagar-contas': { texto: 'Boleto: Condomínio Ed. Aurora\nValor: R$ 742,00 (igual a outubro)\nVencimento: 30/11/2026\nPagar em: 27/11, da conta corrente ····4821' },
  '/agendar': { texto: 'Evento: Dentista (Dra. Helena)\nQuando: terça, 1 de dezembro, 10:00–11:00\nOnde: Clínica Sorriso, Rua das Flores, 120\nLembrete: 1 hora antes' },
};

/** As perguntas que o simulado faz numa etapa (no formato do AskUserQuestion do SDK). */
export const PERGUNTAS: Record<string, Record<string, unknown>> = {
  '/spec-plan': {
    questions: [
      {
        question: 'Para que você quer o app?',
        header: 'Para quê',
        multiSelect: false,
        options: [
          { label: 'Acompanhar algo', description: 'Um registro com gráfico (gastos, leituras, treinos)' },
          { label: 'Organizar uma coleção', description: 'Uma lista com fichas (livros, receitas, lugares)' },
          { label: 'Você decide', description: 'O Claude escolhe a partir das suas notas' },
        ],
      },
    ],
  },
};

/** O fluxo de um pedido, como `loja.criar`: a primeira palavra, o pedido inteiro, a rotina, ou o genérico. */
export function fluxoDoPedido(pedido: string, rotina?: string | null): { chave: string; fluxo: Fluxo } {
  const texto = pedido.trim();
  const primeira = texto.split(/\s+/)[0] ?? '';
  for (const chave of [primeira, texto, rotina ?? '']) {
    const f = chave ? FLUXOS[chave] : undefined;
    if (f) return { chave, fluxo: f };
  }
  return { chave: 'generico', fluxo: FLUXOS.generico! };
}
