// Dados de exemplo de Skills e Rotinas: o que a loja não tem (SKILL.md, aprendizados, permissões, horários, tetos).
// Ao carregar, enriquece `loja.skills`, `loja.rotinas` e `loja.FLUXOS` uma vez só (os objetos são os mesmos da loja).
import { skillsGeradas, rotinasGeradas } from './_volume.js';
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';

const e = (id, nome, dur, deps, log, extra = {}) => ({ id, nome, dur, deps, log, ...extra });

// ------------------------------------------------------------------ fluxos que a loja ainda não tinha
const FLUXOS_NOVOS = {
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
  'Revisão de hábitos': null, // usa o fluxo de /revisar-habitos (apelido resolvido abaixo)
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
    e('escreve', 'Escrever a definição', 4, ['horario'], ['+ rotinas/nova-rotina.yml', 'teto de uso: 7% do limite semanal por mês']),
    e('agenda', 'Registrar no agendador', 2, ['escreve'], ['crontab atualizado', 'começa pausada: ligue quando quiser']),
  ] },
};

// ------------------------------------------------------------------ skills: o que entra além de nome/desc/modelo/esforço/usos
const P = (con, acao, regra) => ({ con, acao, regra }); // regra: livre | aprova | nunca
const A = (data, txt, origem, hash, menos, mais) => ({ data, txt, origem, hash, menos, mais });

const SKILLS_EXTRA = {
  '/planejar-semana': {
    conectores: ['Google Agenda'], le: ['agenda/', 'hoje/tarefas.md', 'habitos/2026-11.md'], escreve: ['agenda/semana-NN.md', 'agenda/blocos-foco.md'],
    custoMedio: 0.29, teto: 1.2, criada: '3 ago 2026', rotinas: [],
    quando: 'No domingo à noite ou na segunda cedo, ou sempre que a semana mudar muito. Também quando você disser "organiza minha semana".',
    regras: ['Nunca marcar nada antes das 10 h sem perguntar.', 'No máximo 3 blocos de foco por semana, de 2 h cada.', 'Dia seguinte a uma noite com menos de 6 h de sono: metade do volume.', 'Criar eventos na agenda sempre pede aprovação.'],
    exemplos: ['/planejar-semana', '/planejar-semana sem reuniões na sexta', 'organiza minha semana, viajo na quinta'],
    perms: [P('Google Agenda', 'Ler eventos', 'livre'), P('Google Agenda', 'Criar e mover eventos', 'aprova'), P('Memória', 'Escrever em agenda/', 'livre')],
    aprendizados: [
      A('24 nov 2026', 'Aprendeu que você prefere reuniões depois das 10 h', 'execução #1029 · você moveu 2 eventos', 'a3f9c1e',
        ['- Encaixar reuniões nos horários livres.'], ['- Encaixar reuniões nos horários livres **a partir das 10 h**.', '- Antes das 10 h só bloco de foco ou treino.']),
      A('17 nov 2026', 'Passou a reduzir o volume depois de noites mal dormidas', 'você pediu no diário de 16 nov', '7be02d4',
        [], ['- Dia seguinte a uma noite com menos de 6 h de sono: metade do volume.']),
      A('2 nov 2026', 'Limitou os blocos de foco a 3 por semana', 'execução #988 · você recusou o 4º bloco', 'c41d7aa',
        ['- Propor blocos de foco em toda manhã livre.'], ['- No máximo 3 blocos de foco por semana, de 2 h cada.']),
    ],
  },
  '/triagem-email': {
    conectores: ['Gmail'], le: ['email/CLAUDE.md', 'email/tom-pessoal.md'], escreve: ['email/triagem-AAAA-MM-DD.md'],
    custoMedio: 0.011, teto: 0.1, criada: '21 jul 2026', rotinas: ['triagem-email'],
    quando: 'Toda manhã útil (a rotina cuida disso) ou quando a caixa encher. Também quando você disser "o que tem de importante no e-mail?".',
    regras: ['Newsletters nunca viram "precisa de você".', 'Rascunhos no seu tom pessoal: curto, cordial, sem "prezado".', 'Enviar sempre pede aprovação, um e-mail por vez.', 'Nada de apagar: no máximo arquivar.'],
    exemplos: ['/triagem-email', '/triagem-email só trabalho', 'tem algo urgente no e-mail?'],
    perms: [P('Gmail', 'Ler e buscar', 'livre'), P('Gmail', 'Criar rascunho', 'livre'), P('Gmail', 'Enviar', 'aprova'), P('Gmail', 'Apagar', 'nunca')],
    aprendizados: [
      A('25 nov 2026', 'Aprendeu a tratar e-mails da Escola Aurora como "precisa de você"', 'execução #1046 · você editou o rascunho', 'e19a44b',
        [], ['- Remetentes da escola (@escolaaurora) entram sempre em **precisa de você**.']),
      A('12 nov 2026', 'Parou de escrever "prezado" nos rascunhos', 'você editou 3 rascunhos seguidos', '5d2c9f0',
        ['- Tom: formal e completo.'], ['- Tom: curto, cordial, sem "prezado". Ver email/tom-pessoal.md.']),
      A('30 out 2026', 'Newsletters passaram a ser ignoradas na contagem', 'você pediu em um pedido avulso', '91bb3e7',
        [], ['- Newsletters nunca viram "precisa de você".']),
    ],
  },
  '/diario': {
    conectores: [], le: ['diario/', 'hoje/tarefas.md', 'habitos/2026-11.md'], escreve: ['diario/AAAA-MM-DD.md', 'diario/padroes.md'],
    custoMedio: 0.09, teto: 0.4, criada: '10 jul 2026', rotinas: ['diario'],
    quando: 'Toda noite, às 22:30 (a rotina dispara). Também quando você quiser registrar algo no meio do dia.',
    regras: ['Uma pergunta aberta por dia. Nenhuma genérica: todas saem do seu dia.', 'Padrão só entra em padroes.md depois de aparecer 3 vezes.', 'O diário nunca sai do computador: nenhum conector.'],
    exemplos: ['/diario', '/diario hoje foi puxado', 'o que eu escrevi sobre sono este mês?'],
    perms: [P('Memória', 'Ler e escrever em diario/', 'livre'), P('Conectores', 'Qualquer um', 'nunca')],
    aprendizados: [
      A('27 nov 2026', 'Trocou as três perguntas por uma pergunta aberta', 'você pediu um diário com menos coisa, que dê vontade de escrever', '5d1e9a0',
        ['- Uma pergunta aberta por dia.'], ['- Uma pergunta só, aberta: "como tem sido o seu dia até agora?". Não dirigir a escrita.']),
      A('22 nov 2026', 'Achou o padrão "dia com treino → humor melhor"', '6 das últimas 7 entradas', 'b7740c2',
        [], ['- Em dia sem treino, perguntar como foi a energia à tarde.']),
      A('8 nov 2026', 'Reduziu de 5 para 3 perguntas por noite', 'você pulou as duas últimas em 4 noites', '2ac61d9',
        ['- Fazer 5 perguntas sobre o dia.'], ['- Uma pergunta aberta por dia.']),
    ],
  },
  '/revisar-habitos': {
    conectores: [], le: ['habitos/2026-11.md', 'saude/sono.csv'], escreve: ['habitos/revisao-semana-NN.md'],
    custoMedio: 0.04, teto: 0.2, criada: '2 set 2026', rotinas: ['revisao-de-habitos'],
    quando: 'No domingo à noite (a rotina dispara) ou quando uma sequência quebrar e você quiser entender por quê.',
    regras: ['Sugerir no máximo 2 ajustes por revisão.', 'Nunca remover um hábito: propor pausa.', 'Cruzar sempre com o sono da semana.'],
    exemplos: ['/revisar-habitos', 'por que eu parei de ler às quintas?'],
    perms: [P('Memória', 'Ler habitos/ e saude/', 'livre'), P('Memória', 'Escrever em habitos/', 'livre')],
    aprendizados: [
      A('15 nov 2026', 'Passou a cruzar os hábitos com o sono', 'você perguntou duas vezes sobre cansaço', '4f0e8b1', [], ['- Cruzar sempre com o sono da semana.']),
    ],
  },
  '/check-financas': {
    conectores: ['Banco'], le: ['financas/CLAUDE.md', 'financas/categorias.md'], escreve: ['financas/2026-11.md', 'financas/fechamento-semana-NN.md'],
    custoMedio: 0.021, teto: 0.15, criada: '18 ago 2026', rotinas: ['check-financas'],
    quando: 'Toda sexta às 18:00 (a rotina dispara) ou quando você quiser saber "como estou este mês?".',
    regras: ['Só leitura no banco: esta skill nunca paga nada.', 'Gasto sem categoria clara fica como "a conferir", não chuta.', 'Avisar quando uma categoria passar de 80% do orçamento.'],
    exemplos: ['/check-financas', '/check-financas novembro', 'quanto gastei com mercado este mês?'],
    perms: [P('Banco', 'Ler extrato', 'livre'), P('Banco', 'Pagar ou transferir', 'nunca'), P('Memória', 'Escrever em financas/', 'livre')],
    aprendizados: [
      A('20 nov 2026', 'Criou a categoria "Viagem Lisboa"', 'você recategorizou 4 lançamentos', 'd90a2c7', [], ['- Passagens, hotel e câmbio de 2027 → categoria **Viagem Lisboa**.']),
      A('6 nov 2026', 'Deixou de chutar categorias', 'você corrigiu "farmácia" marcada como mercado', '63e1f58',
        ['- Categorizar todos os lançamentos.'], ['- Gasto sem categoria clara fica como "a conferir", não chuta.']),
    ],
  },
  '/compras': {
    conectores: ['Navegador'], le: ['casa/compras.md'], escreve: ['casa/compras-AAAA-MM-DD.md'],
    custoMedio: 0.018, teto: 0.15, criada: '9 set 2026', rotinas: [],
    quando: 'Quando a lista de compras passar de 10 itens ou você disser "faz as compras".',
    regras: ['Comparar pelo menos 3 mercados.', 'Marca só importa onde a lista disser.', 'Fechar o pedido sempre pede aprovação.'],
    exemplos: ['/compras', '/compras só hortifrúti', 'compra um presente para a Ana até R$ 150'],
    perms: [P('Navegador', 'Pesquisar preços (sessão isolada)', 'livre'), P('Navegador', 'Fechar pedido / pagar', 'aprova')],
    aprendizados: [
      A('24 nov 2026', 'Parou de trocar o café por marca mais barata', 'você recusou o pedido #1047', '0c7d5e3', [], ['- Café: sempre a marca da lista, mesmo mais caro.']),
    ],
  },
};

const SKILLS_NOVAS = [
  { nome: '/resumo-do-dia', desc: 'Junta agenda, tempo e tarefas num resumo curto e publica em Entregas', modelo: 'Sonnet', esforco: 'médio', usos: 301, fluxo: 'Resumo do dia',
    conectores: ['Google Agenda'], le: ['agenda/', 'hoje/tarefas.md'], escreve: ['entregas/ (o resumo)', 'diario/AAAA-MM-DD.md (o dia)'], custoMedio: 0.03, teto: 0.1, criada: '2 jul 2026', rotinas: ['resumo-do-dia'],
    quando: 'Todo dia às 07:00 (a rotina dispara). Raramente à mão.',
    regras: ['No máximo 8 linhas.', 'Começar pelo que tem hora marcada.', 'Publicar no LifeOS (Entregas, Início e Hoje), nunca em outro aplicativo.'],
    exemplos: ['/resumo-do-dia', 'como está meu dia?'],
    perms: [P('Google Agenda', 'Ler eventos', 'livre'), P('Memória', 'Publicar a entrega no LifeOS', 'livre')],
    aprendizados: [A('19 nov 2026', 'Passou a incluir a previsão de chuva', 'você perguntou 3 manhãs seguidas', '8a13fd2', [], ['- Se houver chance de chuva acima de 50%, dizer em que horário.'])] },
  { nome: '/vigia-passagens', desc: 'Busca voos para as viagens planejadas e avisa quando o preço cai', modelo: 'Sonnet', esforco: 'médio', usos: 124, fluxo: 'Vigia de passagens',
    conectores: ['Navegador'], le: ['viagens/lisboa-2027.md'], escreve: ['viagens/precos.csv'], custoMedio: 0.31, teto: 0.5, criada: '14 out 2026', rotinas: ['vigia-de-passagens'],
    quando: 'A cada 6 horas (a rotina dispara), enquanto houver viagem sem passagem comprada.',
    regras: ['Só vigia e avisa: nunca compra.', 'Avisar só quando cair abaixo do teto da viagem.', 'Ignorar voos com mais de 1 conexão.'],
    exemplos: ['/vigia-passagens', 'quanto está SP–Lisboa em março?'],
    perms: [P('Navegador', 'Pesquisar voos (sessão isolada)', 'livre'), P('Navegador', 'Comprar', 'nunca')],
    aprendizados: [A('10 nov 2026', 'Passou a ignorar voos com mais de 1 conexão', 'você descartou 2 avisos', 'f52b0a9', [], ['- Ignorar voos com mais de 1 conexão.'])] },
  { nome: '/pagar-contas', desc: 'Acha os boletos do mês, confere os valores e prepara o pagamento', modelo: 'Sonnet', esforco: 'médio', usos: 14,
    conectores: ['Gmail', 'Banco'], le: ['financas/CLAUDE.md', 'financas/contas-fixas.md'], escreve: ['financas/2026-11.md'], custoMedio: 0.02, teto: 0.15, criada: '1 out 2026', rotinas: ['pagar-contas'],
    quando: 'Toda segunda às 09:00 (a rotina dispara) ou quando chegar um boleto novo.',
    regras: ['Pagar sempre pede aprovação, um boleto por vez.', 'Valor diferente do mês anterior em mais de 10%: avisar antes.', 'Nunca pagar boleto de remetente desconhecido.'],
    exemplos: ['/pagar-contas', 'tem boleto vencendo esta semana?'],
    perms: [P('Gmail', 'Buscar boletos', 'livre'), P('Banco', 'Ler extrato', 'livre'), P('Banco', 'Pagar', 'aprova')],
    aprendizados: [A('3 nov 2026', 'Passou a comparar o valor com o mês anterior', 'a conta de luz veio 40% acima', '1e6c4b8', [], ['- Valor diferente do mês anterior em mais de 10%: avisar antes.'])] },
  { nome: '/agendar', desc: 'Acha um horário livre e prepara o evento na agenda', modelo: 'Haiku', esforco: 'baixo', usos: 37,
    conectores: ['Google Agenda'], le: ['agenda/CLAUDE.md'], escreve: [], custoMedio: 0.006, teto: 0.05, criada: '25 ago 2026', rotinas: [],
    quando: 'Quando você disser "marca…" ou uma tarefa tiver cara de compromisso (dentista, reunião, revisão do carro).',
    regras: ['Preferir manhãs de terça e quinta.', 'Sempre com lembrete de 1 hora.', 'Criar o evento pede aprovação.'],
    exemplos: ['/agendar dentista', '/agendar almoço com a Ana semana que vem'],
    perms: [P('Google Agenda', 'Ver horários livres', 'livre'), P('Google Agenda', 'Criar evento', 'aprova')],
    aprendizados: [A('5 nov 2026', 'Aprendeu que suas manhãs livres são terça e quinta', 'você escolheu esses dias 5 vezes', '77d0e1c', [], ['- Preferir manhãs de terça e quinta.'])] },
  { nome: '/rascunho', desc: 'Escreve o primeiro rascunho de um texto a partir das suas notas', modelo: 'Sonnet', esforco: 'médio', usos: 22,
    conectores: [], le: ['escrita/CLAUDE.md', 'diario/'], escreve: ['escrita/rascunhos/'], custoMedio: 0.05, teto: 0.3, criada: '12 set 2026', rotinas: [],
    quando: 'Quando uma tarefa for "escrever…" (post, proposta, mensagem difícil) e você quiser começar de algo.',
    regras: ['Rascunho é rascunho: nunca publica nem envia.', 'Usar as suas notas antes de inventar.', 'No seu tom: direto, sem jargão.'],
    exemplos: ['/rascunho post da semana', '/rascunho resposta para a proposta do cliente'],
    perms: [P('Memória', 'Ler notas e diário', 'livre'), P('Memória', 'Escrever em escrita/rascunhos/', 'livre')],
    aprendizados: [A('18 nov 2026', 'Passou a abrir com um caso concreto', 'você reescreveu a abertura de 3 posts', '3b9e7f4', ['- Abrir com a tese do texto.'], ['- Abrir com um caso concreto; a tese vem no segundo parágrafo.'])] },
  { nome: '/treino', desc: 'Monta o treino do dia a partir do plano, das cargas e do sono', modelo: 'Haiku', esforco: 'baixo', usos: 41,
    conectores: [], le: ['treino/CLAUDE.md', 'treino/registro.csv', 'saude/sono.csv'], escreve: ['treino/AAAA-MM-DD.md'], custoMedio: 0.008, teto: 0.05, criada: '30 set 2026', rotinas: [],
    quando: 'Antes de treinar, ou quando você disser "qual o treino de hoje?".',
    regras: ['Dormiu menos de 6 h: reduzir o volume em 20%.', 'Subir carga só depois de 2 treinos completos na mesma.', 'Dor relatada no diário: trocar o exercício, não insistir.'],
    exemplos: ['/treino', '/treino só 30 minutos hoje'],
    perms: [P('Memória', 'Ler treino/ e saude/', 'livre'), P('Memória', 'Escrever em treino/', 'livre')],
    aprendizados: [A('21 nov 2026', 'Passou a reduzir o volume depois de noites curtas', 'você cortou séries em 3 treinos', 'ad41c06', [], ['- Dormiu menos de 6 h: reduzir o volume em 20%.'])] },
  { nome: '/triar-entrada', desc: 'Lê a caixa de entrada e sugere o destino de cada captura: tarefa, registro, rabisco ou descarte', modelo: 'Haiku', esforco: 'baixo', usos: 58,
    conectores: [], le: ['entrada/', 'CLAUDE.md'], escreve: ['entrada/'], custoMedio: 0.01, teto: 0.05, criada: '3 nov 2026', rotinas: [],
    quando: 'Quando a caixa de entrada passar de 5 itens, ou quando você clicar em "Triar tudo".',
    regras: ['Só sugere: quem decide o destino é você.', 'Na dúvida entre tarefa e ideia, perguntar.', 'Nunca apagar uma captura: descartar só com o seu ok.'],
    exemplos: ['/triar-entrada', 'organiza o que eu anotei hoje'],
    perms: [P('Memória', 'Ler as capturas', 'livre'), P('Memória', 'Mover ou transformar uma captura', 'aprova')],
    aprendizados: [A('18 nov 2026', 'Frases que começam com verbo viram tarefa', 'você mudou o destino 4 vezes', '2c91ab7', [], ['- Captura que começa com verbo no infinitivo: sugerir tarefa.'])] },
  { nome: '/triagem', desc: 'Cuida das notas de ideias: propõe ligações, notas permanentes a partir dos rabiscos e duplicatas para juntar', modelo: 'Sonnet', esforco: 'médio', usos: 11,
    conectores: [], le: ['ideias/', 'entrada/', 'diario/'], escreve: ['ideias/'], custoMedio: 0.14, teto: 0.5, criada: '8 nov 2026', rotinas: ['triagem-das-notas'],
    quando: 'Todo domingo às 18:00 (a rotina dispara) ou quando você pedir na Memória.',
    regras: ['Uma ideia por nota, com título que é uma afirmação.', 'Toda ligação sugerida vem com a frase que a justifica.', 'Tudo é proposta: nada entra no cofre sem o seu ok.', 'Escrever com as suas palavras, não com as do livro.'],
    exemplos: ['/triagem', 'liga minhas notas sobre sono'],
    perms: [P('Memória', 'Ler todas as notas', 'livre'), P('Memória', 'Criar, ligar ou juntar notas', 'aprova'), P('Memória', 'Apagar nota', 'nunca')],
    aprendizados: [A('22 nov 2026', 'Parou de propor ligação só por palavra em comum', 'você recusou 5 de 8', 'b7e02d4', [], ['- Só sugerir ligação quando uma nota explica, contradiz ou exemplifica a outra.'])] },
  { nome: '/perguntar-memoria', desc: 'Responde a uma pergunta só com o que está nas suas notas, citando cada uma', modelo: 'Sonnet', esforco: 'médio', usos: 37,
    conectores: [], le: ['todas as notas'], escreve: ['ideias/ (se você salvar a resposta)'], custoMedio: 0.03, teto: 0.2, criada: '8 nov 2026', rotinas: [],
    quando: 'Quando você perguntar algo sobre a sua própria vida, em Memória → Perguntar.',
    regras: ['Só afirmar o que uma nota sustenta, e citar a nota.', 'Se as notas não respondem, dizer isso.', 'Não completar com conhecimento geral sem avisar.'],
    exemplos: ['/perguntar-memoria o que eu já concluí sobre dormir cedo?', 'o que a Ana gosta?'],
    perms: [P('Memória', 'Ler todas as notas', 'livre'), P('Memória', 'Salvar a resposta como nota', 'aprova')],
    aprendizados: [] },
];

// usos por semana (12 semanas), determinístico a partir do total
const semanas = (usos, k) => Array.from({ length: 12 }, (_, i) => Math.max(0, Math.round((usos / 14) * (0.55 + 0.5 * Math.abs(Math.sin(i * 1.3 + k * 2.1)) + i / 30))));

// ------------------------------------------------------------------ rotinas: horário (ag), custo, histórico, permissões
// ag: { freq: 'dia' | 'uteis' | 'semana' | 'mes' | 'horas' | 'manual', hora: 'HH:MM', dia: 0..6 (seg = 0; no mês, 1..31), dias, cada: N horas }
const ROTINAS_EXTRA = {
  'Resumo do dia': { id: 'resumo-do-dia', skill: '/resumo-do-dia', modelo: 'Sonnet', ag: { freq: 'dia', hora: '07:00' }, custoMes: 0.78, teto: 1.5,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'feito'], desc: 'Agenda, tempo e tarefas do dia em Entregas antes de você acordar.',
    livre: ['Ler a agenda e as tarefas', 'Consultar a previsão do tempo', 'Publicar o resumo em Entregas'], aprova: [], avisa: 'Entregas' },
  '/triagem-email': { id: 'triagem-email', skill: '/triagem-email', modelo: 'Haiku', ag: { freq: 'uteis', hora: '08:30' }, custoMes: 0.2, teto: 1,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'aguardando'], desc: 'Classifica a caixa de entrada e deixa os rascunhos prontos para você aprovar.',
    livre: ['Ler e classificar os e-mails', 'Escrever rascunhos'], aprova: ['Enviar qualquer e-mail'], avisa: 'Só no LifeOS' },
  'Vigia de passagens': { id: 'vigia-de-passagens', skill: '/vigia-passagens', modelo: 'Sonnet', ag: { freq: 'horas', cada: 6 }, custoMes: 14.2, teto: 20,
    hist: ['feito', 'feito', 'feito', 'cancelado', 'feito', 'feito', 'feito'], desc: 'Procura voos SP–Lisboa (12 a 26 de março) e avisa quando cai abaixo de R$ 3.600.',
    livre: ['Pesquisar voos no navegador (sessão isolada)', 'Salvar os preços em viagens/precos.csv', 'Notificar você'], aprova: [], nunca: ['Comprar passagem'], avisa: 'Entregas' },
  '/check-financas': { id: 'check-financas', skill: '/check-financas', modelo: 'Sonnet', ag: { freq: 'semana', hora: '18:00', dia: 4 }, custoMes: 0.07, teto: 0.5,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'erro'], desc: 'Categoriza os gastos da semana e escreve o fechamento.',
    livre: ['Ler o extrato', 'Escrever em financas/'], aprova: [], nunca: ['Pagar ou transferir'], avisa: 'Só no LifeOS' },
  '/diario': { id: 'diario', skill: '/diario', modelo: 'Opus', ag: { freq: 'dia', hora: '22:30' }, custoMes: 2.31, teto: 4,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'feito'], desc: 'Lê o que você escreveu no dia, resume sem reescrever e procura padrões nas últimas entradas.',
    livre: ['Ler e escrever em diario/'], aprova: [], nunca: ['Usar qualquer conector'], avisa: 'Notificação às 22:30' },
};
const ROTINAS_NOVAS = [
  { nome: 'Pagar contas', quando: 'seg 09:00', proxima: 'seg 09:00', tipo: 'ativa', id: 'pagar-contas', skill: '/pagar-contas', modelo: 'Sonnet', ag: { freq: 'semana', hora: '09:00', dia: 0 }, custoMes: 0.08, teto: 0.5,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'aguardando'], desc: 'Acha os boletos da semana, confere os valores e deixa o pagamento pronto para você aprovar.',
    livre: ['Buscar boletos no e-mail', 'Conferir com o mês anterior'], aprova: ['Pagar qualquer boleto'], avisa: 'Só no LifeOS' },
  { nome: 'Vigia de preços', quando: 'a cada 12 h', proxima: 'hoje 20:00', tipo: 'passiva', id: 'vigia-de-precos', skill: null, fluxo: 'Vigia de preços', modelo: 'Sonnet', ag: { freq: 'horas', cada: 12, inicio: 8 }, custoMes: 4.02, teto: 5,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'feito'], desc: 'Acompanha 4 itens da lista de desejos e avisa quando algum chega ao preço alvo.',
    livre: ['Pesquisar preços no navegador (sessão isolada)', 'Salvar em compras/precos.csv', 'Notificar você'], aprova: [], nunca: ['Comprar'], avisa: 'Notificação' },
  { nome: 'Revisão de hábitos', quando: 'dom 20:00', proxima: 'dom 20:00', tipo: 'ativa', id: 'revisao-de-habitos', skill: '/revisar-habitos', modelo: 'Sonnet', ag: { freq: 'semana', hora: '20:00', dia: 6 }, custoMes: 0.16, teto: 0.5,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'feito'], desc: 'Revê as sequências da semana, cruza com o sono e sugere até 2 ajustes.',
    livre: ['Ler habitos/ e saude/', 'Escrever a revisão'], aprova: [], avisa: 'Só no LifeOS' },
  { nome: 'Triagem das notas', quando: 'dom 18:00', proxima: 'dom 18:00', tipo: 'ativa', id: 'triagem-das-notas', skill: '/triagem', modelo: 'Sonnet', ag: { freq: 'semana', hora: '18:00', dia: 6 }, custoMes: 0.62, teto: 2,
    hist: ['feito', 'feito', 'feito', 'feito', 'feito', 'feito', 'feito'], desc: 'Passa pelos rabiscos da semana e propõe ligações, notas permanentes e duplicatas para juntar. Você aprova na Memória.',
    livre: ['Ler todas as notas', 'Escrever as propostas'], aprova: ['Criar, ligar ou juntar notas (uma a uma, na Triagem)'], nunca: ['Apagar uma nota'], avisa: 'Entregas' },
];

// ------------------------------------------------------------------ o que as duas páginas usam
export const CONECTOR_IC = { 'Google Agenda': 'calendar', Gmail: 'mail', Banco: 'wallet', Telegram: 'send', Navegador: 'globe', 'Memória': 'book', Conectores: 'link' };
export const REGRAS = { livre: ['Livre', 'sucesso', 'faz sem perguntar'], aprova: ['Pede aprovação', 'feito', 'para e espera o seu ok'], nunca: ['Nunca', 'perigo', 'bloqueado nesta skill'] };
export const skillDe = (slug) => loja.skills.find((s) => s.slug === slug);
export const rotinaDe = (id) => loja.rotinas.find((r) => r.id === id);
// execuções da loja que pertencem a uma skill ou rotina (o fluxo pode ter o nome da rotina)
export const execsDe = (...fluxos) => loja.execucoes.filter((r) => fluxos.includes(r.fluxo));
export const etapasDe = (fluxo) => (loja.FLUXOS[fluxo] || loja.FLUXOS.generico).etapas;

// horário → cron, frase e ocorrências na semana
const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const DIAS_LONGOS = ['toda segunda', 'toda terça', 'toda quarta', 'toda quinta', 'toda sexta', 'todo sábado', 'todo domingo'];
export { DIAS };
const diasDaSemana = (ag) => (Array.isArray(ag.dias) && ag.dias.length ? ag.dias : [ag.dia ?? 0]);
const diasDoMes = (ag) => (Array.isArray(ag.dias) && ag.dias.length ? ag.dias : [ag.dia ?? 1]);
export function cron(ag) {
  if (ag.freq === 'manual') return '';
  if (ag.freq === 'horas') return ag.inicio ? `0 ${Array.from({ length: 24 / ag.cada }, (_, i) => ag.inicio + i * ag.cada).join(',')} * * *` : `0 */${ag.cada} * * *`;
  const [h, m] = (ag.hora || '09:00').split(':').map(Number);
  if (ag.freq === 'mes') return `${m} ${h} ${diasDoMes(ag).join(',')} * *`;
  return `${m} ${h} * * ${ag.freq === 'dia' ? '*' : ag.freq === 'uteis' ? '1-5' : diasDaSemana(ag).map((d) => (d + 1) % 7).join(',')}`;
}
export function frase(ag) {
  if (ag.freq === 'manual') return 'só quando você pedir';
  if (ag.freq === 'horas') return `a cada ${ag.cada} h`;
  if (ag.freq === 'mes') return `todo dia ${diasDoMes(ag).join(', ')} do mês às ${ag.hora}`;
  if (ag.freq === 'semana' && diasDaSemana(ag).length > 1) return `${diasDaSemana(ag).map((d) => DIAS[d]).join(', ')} às ${ag.hora}`;
  return `${ag.freq === 'dia' ? 'todo dia' : ag.freq === 'uteis' ? 'dias úteis' : DIAS_LONGOS[diasDaSemana(ag)[0]]} às ${ag.hora}`;
}
// [{ dia: 0..6, hora: 'HH:MM' }] na semana
export function ocorrencias(ag) {
  if (!ag || ag.freq === 'manual') return [];
  let dias = ag.freq === 'uteis' ? [0, 1, 2, 3, 4] : ag.freq === 'semana' ? diasDaSemana(ag) : [0, 1, 2, 3, 4, 5, 6];
  if (ag.freq === 'mes') { // os dias desta semana cujo dia do mês é um dos da rotina
    const seg = new Date(); seg.setDate(seg.getDate() - hojeIdx());
    dias = dias.filter((d) => { const x = new Date(seg); x.setDate(seg.getDate() + d); return diasDoMes(ag).includes(x.getDate()); });
  }
  const horas = ag.freq === 'horas' ? Array.from({ length: 24 / ag.cada }, (_, i) => String((ag.inicio || 0) + i * ag.cada).padStart(2, '0') + ':00') : [ag.hora];
  return dias.flatMap((dia) => horas.map((hora) => ({ dia, hora })));
}
export const hojeIdx = () => (new Date().getDay() + 6) % 7; // seg = 0
export function proxima(ag) {
  if (!ag || ag.freq === 'manual') return 'só quando você pedir';
  if (ag.freq === 'mes') { // até 62 dias à frente
    const agora = new Date(), [h, m] = ag.hora.split(':').map(Number);
    for (let d = 0; d < 62; d++) {
      const x = new Date(agora); x.setDate(agora.getDate() + d); x.setHours(h, m, 0, 0);
      if (x > agora && diasDoMes(ag).includes(x.getDate())) return `${d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `${x.getDate()}/${x.getMonth() + 1}`} ${ag.hora}`;
    }
    return '—';
  }
  if (!ocorrencias(ag).length) return '—';
  const agora = new Date(), hoje = hojeIdx(), min = agora.getHours() * 60 + agora.getMinutes();
  const oc = ocorrencias(ag).map((o) => { const [h, m] = o.hora.split(':').map(Number); let d = o.dia - hoje; if (d < 0 || (d === 0 && h * 60 + m <= min)) d += 7; return { ...o, d, t: d * 1440 + h * 60 + m }; })
    .sort((a, b) => a.t - b.t)[0];
  return `${oc.d === 0 ? 'hoje' : oc.d === 1 ? 'amanhã' : DIAS[oc.dia]} ${oc.hora}`;
}
// as últimas n vezes em que o horário caiu (datas reais, da mais recente para a mais antiga)
export function passadas(ag, n) {
  if (!ag || ag.freq === 'manual' || ag.freq === 'mes') return [];
  const agora = Date.now(), hoje = hojeIdx(), base = new Date(); base.setHours(0, 0, 0, 0);
  const oc = ocorrencias(ag), saida = [];
  for (let sem = 0; sem < 12 && saida.length < n * 2; sem++) for (const o of oc) {
    const [h, m] = o.hora.split(':').map(Number);
    const t = base.getTime() + ((o.dia - hoje) - sem * 7) * 864e5 + (h * 60 + m) * 60e3;
    if (t < agora) saida.push(t);
  }
  return saida.sort((a, b) => b - a).slice(0, n);
}
// execuções antigas fictícias (fora da loja), para os históricos não ficarem curtos
export function antigas(semente, n, { cadaHoras = 24, custo = 0.03, estados } = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: 1030 - semente * 7 - i * 3, quando: Date.now() - (i + 1) * cadaHoras * 3600e3 - semente * 7 * 60e3,
    estado: estados?.[i] || 'feito', dur: 9 + ((semente * 5 + i * 7) % 14), custo: +(custo * (0.85 + ((i * 37 + semente * 11) % 30) / 100)).toFixed(3),
  }));
}

// ------------------------------------------------------------------ semear (uma vez)
const faltando = (o, padrao) => { for (const k in padrao) o[k] ??= padrao[k]; };
if (!loja.__skillsSemeadas) {
  loja.__skillsSemeadas = true;
  semear();
}
// com a ponte, as skills e as rotinas vêm do cofre (`.claude/skills/`, `.lifeos/rotinas/`): os exemplos ficam de fora
// (os FLUXOS ficam: são só o molde das etapas de um pedido antes de a ponte mandar as dela)
function semear() {
  for (const [k, f] of Object.entries(FLUXOS_NOVOS)) if (f) loja.FLUXOS[k] ??= f;
  loja.FLUXOS['Revisão de hábitos'] ??= loja.FLUXOS['/revisar-habitos'];
  loja.FLUXOS['/resumo-do-dia'] ??= loja.FLUXOS['Resumo do dia'];
  loja.FLUXOS['/vigia-passagens'] ??= loja.FLUXOS['Vigia de passagens'];
  loja.FLUXOS['Pagar contas'] ??= loja.FLUXOS['/pagar-contas'];
  if (ponte.ligada) return;
  for (const s of SKILLS_NOVAS) if (!loja.skills.some((x) => x.nome === s.nome)) loja.skills.push(s);
  const geradas = skillsGeradas(720, loja.skills.map((x) => x.nome)); loja.skills.push(...geradas); // o volume (dados/_volume.js)
  loja.skills.forEach((s, k) => {
    Object.assign(s, SKILLS_EXTRA[s.nome] || {});
    faltando(s, { conectores: [], le: [], escreve: [], regras: [], exemplos: [s.nome], perms: [], aprendizados: [], rotinas: [], custoMedio: 0.03, teto: 0.2, criada: '2026', quando: s.desc + '.' });
    s.fluxo ??= s.nome;
    s.slug = s.nome.replace(/^\//, '');
    s.semanas ??= semanas(s.usos, k);
  });
  for (const r of ROTINAS_NOVAS) if (!loja.rotinas.some((x) => x.nome === r.nome)) loja.rotinas.push(r);
  loja.rotinas.push(...rotinasGeradas(431, geradas));
  for (const r of loja.rotinas) {
    Object.assign(r, ROTINAS_EXTRA[r.nome] || {});
    faltando(r, { ligada: true, hist: [], livre: [], aprova: [], nunca: [], custoMes: 0, teto: 1, modelo: 'Sonnet', avisa: 'Só no LifeOS', desc: '' });
    r.id ??= r.nome.toLowerCase().replace(/^\//, '').replace(/\s+/g, '-');
    r.fluxo ??= loja.FLUXOS[r.nome] ? r.nome : r.skill;
    r.ag ??= { freq: 'dia', hora: '09:00' };
    r.proxima = proxima(r.ag);
  }
}
