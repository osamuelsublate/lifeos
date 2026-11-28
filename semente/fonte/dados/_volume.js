// Volume de exemplo: um LifeOS com uns dois anos de uso. O que está escrito à mão nos outros arquivos de dados/ é a parte
// "viva" (as últimas semanas, com histórias que batem entre as telas); isto aqui multiplica o cofre por umas 50 vezes
// com notas, registros, artefatos, skills e rotinas gerados. Tudo sai de uma semente fixa: a cada carga, os mesmos dados.
// Não importa nada dos outros módulos (eles é que chamam): só devolve listas simples.
export const FATOR = 50;
const HOJE = Date.UTC(2026, 10, 26, 12);
const DIA = 864e5;

export function sorte(semente) {
  let a = semente >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const um = (r, l) => l[Math.floor(r() * l.length)];
const varios = (r, l, n) => { const c = [...l], o = []; while (o.length < n && c.length) o.push(c.splice(Math.floor(r() * c.length), 1)[0]); return o; };
const entre = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const isoAtras = (d) => new Date(HOJE - d * DIA).toISOString().slice(0, 10);
const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const brl = (v) => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// ------------------------------------------------------------------ vocabulário
const NOMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabriela', 'Heitor', 'Isabela', 'João', 'Karina', 'Lucas', 'Marina', 'Nuno', 'Olívia', 'Paulo', 'Quésia', 'Rafael', 'Sofia', 'Tiago', 'Úrsula', 'Vítor', 'Wagner', 'Yara', 'Zeca', 'Helena', 'Caio', 'Lívia', 'Mateus', 'Bianca'];
const SOBRENOMES = ['Almeida', 'Barros', 'Cardoso', 'Dias', 'Esteves', 'Ferraz', 'Gomes', 'Honda', 'Ibarra', 'Jardim', 'Klein', 'Lopes', 'Moura', 'Nunes', 'Oliveira', 'Prado', 'Queiroz', 'Ramos', 'Souza', 'Teixeira', 'Uchôa', 'Vieira', 'Xavier', 'Zanetti'];
const TEMAS = ['sono', 'treino', 'foco', 'trabalho', 'dinheiro', 'leitura', 'escrita', 'família', 'viagem', 'casa', 'saúde', 'hábitos'];
const SUJEITOS = ['Planejar a semana no domingo', 'Dormir antes da meia-noite', 'Treinar de manhã', 'Escrever antes de abrir o e-mail', 'Reunião sem pauta', 'Lista curta de tarefas', 'Caminhar depois do almoço', 'Ler vinte páginas por dia',
  'Guardar antes de gastar', 'Dizer não cedo', 'Bloco de foco de 90 minutos', 'Revisar o mês no dia primeiro', 'Cozinhar no domingo', 'Deixar o celular fora do quarto', 'Anotar a ideia na hora', 'Pedir ajuda antes de travar',
  'Fechar o dia com três linhas', 'Trabalhar com a porta fechada', 'Comprar com lista', 'Responder em lote', 'Começar pelo mais difícil', 'Viajar na baixa temporada', 'Rever a nota uma semana depois', 'Marcar o médico no começo do ano',
  'Decidir a roupa na véspera', 'Agendar o descanso', 'Fazer a versão ruim primeiro', 'Ligar em vez de escrever', 'Arrumar a mesa no fim do dia', 'Tomar água antes do café', 'Delegar a triagem', 'Testar por duas semanas',
  'Medir antes de mudar', 'Ensinar para aprender', 'Cortar uma reunião por semana', 'Ter um dia sem tela', 'Escolher um só projeto paralelo', 'Pagar as contas no mesmo dia', 'Repetir o café da manhã', 'Guardar o comprovante na hora'];
const PREDICADOS = ['rende mais do que parece', 'só funciona com horário fixo', 'fica fácil depois da terceira semana', 'custa menos do que adiar', 'depende mais do ambiente que da vontade', 'vale mais que uma hora extra de trabalho',
  'tira peso da segunda-feira', 'muda o resto do dia', 'pede um gatilho claro', 'não sobrevive a uma semana ruim sem plano B', 'funciona melhor em dupla', 'é mais sobre começar do que sobre terminar',
  'precisa caber em dez minutos', 'melhora o sono na mesma noite', 'economiza decisão', 'só pega quando é visível', 'deixa o trabalho mais leve', 'evita o arrependimento do fim do mês',
  'reduz a ansiedade de domingo', 'aparece primeiro no humor', 'é hábito, não talento', 'falha quando vira obrigação', 'dá retorno em um mês', 'protege a manhã', 'é o que separa semana boa de semana corrida'];
const FRASES = ['Percebi isso de novo nesta semana.', 'Quando faço, o dia seguinte começa melhor.', 'Quando pulo, só noto dois dias depois.', 'O difícil não é fazer, é lembrar de fazer.', 'Vale testar por mais um mês antes de concluir.',
  'Bate com o que li e com o que o diário mostra.', 'A exceção foi a semana da entrega, e ela explica o resto.', 'Funciona melhor quando alguém mais sabe do combinado.', 'O custo é pequeno e aparece logo; o ganho demora e é maior.',
  'Não é regra para todo mundo, mas para mim tem sido.', 'O gatilho que funciona é deixar pronto na véspera.', 'Anotar o resultado ajuda a não discutir comigo mesmo depois.'];
const LIVROS_A = ['A arte de', 'O hábito de', 'Como', 'Por que', 'O poder de', 'Pequeno manual para', 'Notas sobre', 'O custo de', 'A lógica de', 'Em defesa de', 'Tudo sobre', 'O fim de'];
const LIVROS_B = ['dormir bem', 'trabalhar menos', 'decidir devagar', 'escrever todo dia', 'guardar dinheiro', 'treinar depois dos trinta', 'ler mais', 'aprender qualquer coisa', 'descansar de verdade', 'dizer não', 'começar de novo',
  'organizar a casa', 'criar filhos curiosos', 'viajar leve', 'envelhecer forte', 'pensar com clareza', 'cozinhar simples', 'ouvir melhor', 'liderar sem cargo', 'errar rápido', 'cuidar do tempo', 'andar a pé'];
const PROJETOS = ['Atlas', 'Boreal', 'Cais', 'Delta', 'Estaleiro', 'Farol', 'Gávea', 'Horizonte', 'Ítaca', 'Jangada', 'Kairós', 'Litoral', 'Mirante', 'Nascente', 'Órbita', 'Prisma', 'Quilha', 'Raiz', 'Serra', 'Trilha'];
const DOCS_PROJETO = ['escopo', 'cronograma', 'riscos', 'orçamento', 'decisões', 'retrospectiva'];
const PAUTAS = ['kickoff', 'alinhamento', 'revisão de escopo', 'prazos', 'retrospectiva', 'planejamento', 'orçamento', 'entrega', 'feedback', 'priorização', 'contratação', 'fechamento'];
const DESTINOS = ['Lisboa', 'Porto', 'Buenos Aires', 'Santiago', 'Montevidéu', 'Florianópolis', 'Salvador', 'Recife', 'Paraty', 'Gramado', 'Bonito', 'Jericoacoara', 'Chapada Diamantina', 'Ouro Preto', 'Foz do Iguaçu', 'Fernando de Noronha',
  'Madri', 'Barcelona', 'Roma', 'Paris', 'Londres', 'Berlim', 'Amsterdã', 'Praga', 'Tóquio', 'Kyoto', 'Nova York', 'Cidade do México', 'Lima', 'Cusco', 'Bogotá', 'Cartagena', 'Atacama', 'Ushuaia', 'Bariloche', 'Mendoza',
  'Lençóis Maranhenses', 'Alter do Chão', 'Ilhabela', 'Petrópolis', 'Tiradentes', 'Pirenópolis', 'Maragogi', 'São Miguel dos Milagres', 'Capitólio', 'Ilha Grande', 'Morro de São Paulo', 'Arraial do Cabo', 'Campos do Jordão', 'Monte Verde'];
const DOCS_VIAGEM = ['roteiro', 'orçamento', 'hospedagem', 'passagens', 'checklist', 'o que valeu'];
const COMPRAS = ['Mercado Bom Dia', 'Feira de sábado', 'Farmácia Central', 'Empório da Vila', 'Hortifruti do bairro', 'Atacado Sol'];
const CONSERTOS = ['torneira da cozinha', 'chuveiro', 'fechadura da porta', 'ar-condicionado', 'máquina de lavar', 'persiana da sala', 'infiltração no banheiro', 'tomada do quarto', 'geladeira', 'interfone', 'porta do armário', 'ralo da área'];
const CONTAS = ['luz', 'água', 'internet', 'condomínio', 'gás', 'aluguel', 'celular', 'streaming'];
const CATEG = [['mercado', 60, 420], ['restaurante', 35, 260], ['transporte', 12, 90], ['farmácia', 20, 180], ['lazer', 30, 400], ['casa', 40, 600], ['assinaturas', 15, 90], ['presentes', 50, 350], ['saúde', 80, 500], ['livros', 30, 160]];
const LOJAS = ['Mercado Bom Dia', 'Cantina da Praça', 'Posto Avenida', 'Farmácia Central', 'Cine Aurora', 'Livraria do Centro', 'Padaria Estrela', 'Empório da Vila', 'App de corrida', 'Clínica Sorriso', 'Loja de ferragens', 'Feira de sábado'];
const TREINOS = [['Força A', ['Agachamento', 'Supino', 'Remada curvada']], ['Força B', ['Levantamento terra', 'Desenvolvimento', 'Barra fixa']], ['Força C', ['Agachamento frontal', 'Supino inclinado', 'Remada baixa']], ['Corrida', ['5 km leve', '8 km ritmo', 'Tiros de 400 m']], ['Mobilidade', ['Quadril', 'Ombros', 'Coluna torácica']]];
const DIARIO_T1 = ['Dia cheio', 'Manhã boa', 'Tarde arrastada', 'Semana pesando', 'Cabeça leve', 'Dia de entrega', 'Domingo lento', 'Dia curto', 'Reuniões demais', 'Foco de manhã', 'Dia em casa', 'Volta do feriado', 'Corpo cansado', 'Dia de resolver pendências', 'Tudo no lugar'];
const DIARIO_T2 = ['e sono curto', 'com treino cedo', 'e pouca tela', 'com almoço em família', 'e uma decisão adiada', 'com uma boa conversa', 'e a lista zerada', 'sem treino', 'e cabeça no trabalho', 'com caminhada no fim', 'e conta inesperada', 'com leitura à noite', 'e paciência curta', 'com um bom jantar', 'e plano para amanhã'];
const DIARIO_P = ['O que mais pesou hoje?', 'O que deu certo sem esforço?', 'O que você empurrou para amanhã?', 'Como foi o treino?', 'Como você dormiu, e o que isso mudou no dia?', 'Com quem você falou hoje?', 'O que você faria diferente?', 'O que merece ser lembrado?', 'Onde foi parar o seu tempo?', 'O que te deu energia?'];
const DIARIO_R = ['Mais do que eu esperava. Só notei no fim da tarde.', 'Fiz primeiro o que estava adiando e o resto andou.', 'Nada grave: faltou só começar mais cedo.', 'Entrou, mesmo com pouco tempo. Trinta minutos já mudam o humor.', 'Dormi pouco e senti na concentração depois do almoço.',
  'Uma conversa curta resolveu o que três mensagens não resolveram.', 'Ficou para amanhã, e tudo bem: hoje não cabia.', 'Passei tempo demais em reunião e de menos no que importava.', 'Caminhar no fim do dia ajudou a desligar.', 'Almoço sem pressa, pela primeira vez na semana.',
  'Gastei mais do que queria, mas foi escolha, não descuido.', 'Li antes de dormir e peguei no sono mais rápido.', 'Me irritei por pouco. Sinal de cansaço, não do problema em si.', 'Terminei o que tinha prometido e isso deixou a noite livre.', 'Pedi ajuda mais cedo do que costumo, e funcionou.'];
const VERBOS = ['revisar', 'resumir', 'organizar', 'conferir', 'planejar', 'preparar', 'acompanhar', 'comparar', 'arquivar', 'lembrar', 'cobrar', 'montar', 'atualizar', 'checar', 'registrar'];
const OBJETOS = [['contas', 'as contas do mês'], ['leituras', 'a fila de leitura'], ['viagem', 'os detalhes da próxima viagem'], ['reunioes', 'as atas das reuniões'], ['metas', 'as metas do trimestre'], ['sono', 'o registro de sono'], ['treinos', 'os treinos da semana'],
  ['compras', 'a lista de compras'], ['assinaturas', 'as assinaturas que renovam'], ['boletos', 'os boletos em aberto'], ['aniversarios', 'os aniversários do mês'], ['documentos', 'os documentos que vencem'], ['passagens', 'os preços de passagem'],
  ['newsletter', 'as newsletters guardadas'], ['fotos', 'as fotos do mês'], ['receitas', 'as receitas salvas'], ['manutencao', 'a manutenção da casa'], ['impostos', 'os comprovantes para o imposto'], ['investimentos', 'a carteira de investimentos'],
  ['estudos', 'o plano de estudos'], ['projetos', 'o andamento dos projetos'], ['clientes', 'os retornos de clientes'], ['propostas', 'as propostas em aberto'], ['contratos', 'os contratos que renovam'], ['notas', 'as notas soltas'],
  ['diario', 'as entradas do diário'], ['habitos', 'as sequências dos hábitos'], ['agenda', 'os compromissos da semana'], ['emails', 'os e-mails sem resposta'], ['tarefas', 'as tarefas paradas'], ['presentes', 'as ideias de presente'],
  ['saude', 'os exames e consultas'], ['carro', 'a revisão do carro'], ['escola', 'os avisos da escola'], ['condominio', 'os avisos do condomínio'], ['garantias', 'as garantias que vencem'], ['plantas', 'a rega das plantas'],
  ['podcasts', 'os episódios guardados'], ['cursos', 'os cursos em andamento'], ['links', 'os links salvos'], ['orcamento', 'o orçamento do mês'], ['faturas', 'as faturas do cartão'], ['reservas', 'as reservas feitas'],
  ['pets', 'os cuidados com o bicho'], ['roupas', 'o que precisa de conserto'], ['filmes', 'a lista de filmes'], ['pendencias', 'as pendências com terceiros'], ['backups', 'os backups'], ['senhas', 'as senhas que expiram'], ['doacoes', 'as doações do ano']];
const MODELOS = ['Haiku', 'Haiku', 'Haiku', 'Sonnet', 'Sonnet', 'Opus'];
const FREQS = [['todo dia', { freq: 'dia', hora: '08:00' }], ['dias úteis', { freq: 'uteis', hora: '09:00' }], ['toda segunda', { freq: 'semana', hora: '09:00', dia: 0 }], ['toda sexta', { freq: 'semana', hora: '17:00', dia: 4 }],
  ['todo domingo', { freq: 'semana', hora: '18:00', dia: 6 }], ['a cada 6 h', { freq: 'horas', cada: 6, inicio: 8 }], ['a cada 12 h', { freq: 'horas', cada: 12, inicio: 8 }]];

// ------------------------------------------------------------------ diário: linhas no formato de dados/diario.js
/** [data, humor, sono, treinou, título, [[pergunta, resposta]], resumo, temas, ligações] para os dias antes de `antes` (ISO). */
export function diarioGerado(antes, quantos = 700) {
  const r = sorte(101), d0 = Math.round((HOJE - Date.parse(antes + 'T12:00:00Z')) / DIA), out = [];
  for (let k = 1; out.length < quantos; k++) {
    if (r() < 0.14) continue; // dia sem entrada
    const humor = um(r, [2, 3, 3, 3, 4, 4, 4, 4, 5, 1]), sono = 5 + Math.round(r() * 12) / 4, treinou = r() < 0.45;
    const ps = varios(r, DIARIO_P, 2);
    out.push([isoAtras(d0 + k), humor, sono, treinou, `${um(r, DIARIO_T1)} ${um(r, DIARIO_T2)}`, ps.map((p) => [p, um(r, DIARIO_R)]),
      `${humor >= 4 ? 'Dia bom' : humor === 3 ? 'Dia neutro' : 'Dia difícil'}, com ${sono < 6 ? 'pouco sono' : 'sono em dia'}${treinou ? ' e treino feito' : ''}.`, varios(r, TEMAS, entre(r, 1, 2)), []]);
  }
  return out;
}

// ------------------------------------------------------------------ notas e registros
/** [{ c, q (minutos atrás), autor ('v' | 'c'), via, msg, txt, meta: [tipo, tags, [[chave, tipo, valor]]] }] */
export function notasGeradas() {
  const r = sorte(202), out = [], usados = new Set();
  const D = 1440;
  const nota = (c, dias, autor, via, msg, txt, meta) => { if (usados.has(c)) return false; usados.add(c); out.push({ c, q: Math.round(dias * D + r() * 600), autor, via, msg, txt, meta }); return true; };
  const pessoa = () => `${um(r, NOMES)} ${um(r, SOBRENOMES)}`;

  // --- Notas (a sua parte): ideias, leituras, pessoas, trabalho, casa, viagens
  const ideias = [];
  while (ideias.length < 900) {
    const titulo = `${um(r, SUJEITOS)} ${um(r, PREDICADOS)}`, tema = um(r, TEMAS), c = `ideias/${slug(tema)}/${titulo}.md`, est = r() < 0.3 ? 'rabisco' : 'permanente';
    const liga = ideias.length ? varios(r, ideias.slice(-60), entre(r, 0, 2)) : [];
    if (nota(c, entre(r, 20, 780), est === 'rabisco' || r() < 0.6 ? 'v' : 'c', est === 'rabisco' ? '' : r() < 0.3 ? '/triagem' : '', est === 'rabisco' ? 'rabisco' : 'ideia lapidada',
      `# ${titulo}\n\n${um(r, FRASES)} ${um(r, FRASES)}\n${liga.length ? `\n**Liga com:** ${liga.map((x) => `[[${x}]]`).join(' · ')}\n` : ''}`, ['ideia', ['ideia', slug(tema)], [['estagio', 'texto', est]]])) ideias.push(c);
  }
  const livros = [];
  for (let n = 0; n < 260;) {
    const titulo = `${um(r, LIVROS_A)} ${um(r, LIVROS_B)}`, autor = pessoa(), fim = r() < 0.8, c = `leituras/${fim ? 'lidos' : 'lendo'}/${titulo}.md`, dias = entre(r, 15, 760);
    if (!nota(c, dias, 'v', '', fim ? 'nota de leitura fechada' : 'anotações em andamento',
      `# ${titulo}\n\n${autor} · livro${fim ? '' : ' · ainda lendo'}\n\n## O que eu tirei\n${varios(r, ideias, 3).map((i) => `- ${um(r, FRASES)} → [[${i}]]`).join('\n')}\n`,
      ['leitura', ['leitura', slug(um(r, TEMAS))], [['estagio', 'texto', 'leitura'], ['autor', 'texto', autor], ['fonte', 'texto', 'livro'], ...(fim ? [['terminei', 'data', isoAtras(dias)], ['nota', 'numero', entre(r, 2, 5)]] : [['lendo', 'caixa', true]])]])) continue;
    livros.push(c); n++;
  }
  const gente = [];
  for (let n = 0; n < 240;) {
    const nome = pessoa(), grupo = um(r, ['trabalho', 'família', 'amigos', 'serviços']), c = `pessoas/${slug(grupo)}/${slug(nome)}.md`;
    if (!nota(c, entre(r, 10, 700), 'v', '', 'o que lembrar',
      `# ${nome}\n\n- **De onde:** ${grupo}\n- **Última conversa:** ${um(r, ['um café rápido', 'uma ligação', 'mensagem de aniversário', 'uma reunião', 'um almoço'])}, ${isoAtras(entre(r, 3, 200))}\n- **Lembrar:** ${um(r, ['gosta de café coado', 'está de mudança', 'tem dois filhos pequenos', 'prefere ligação a mensagem', 'voltou a estudar', 'corre aos domingos', 'não come carne', 'trocou de emprego este ano'])}.\n`,
      ['pessoa', ['pessoa', slug(grupo)], [['grupo', 'texto', grupo], ['ultimo_contato', 'data', isoAtras(entre(r, 3, 200))]]])) continue;
    gente.push(c); n++;
  }
  for (let n = 0; n < 260;) {
    const dias = entre(r, 8, 760), projeto = um(r, PROJETOS), pauta = um(r, PAUTAS), data = isoAtras(dias), quem = varios(r, gente, 2);
    if (nota(`trabalho/reunioes/${data.slice(0, 4)}/${data}-${slug(projeto)}-${slug(pauta)}.md`, dias, r() < 0.5 ? 'v' : 'c', '', `ata: ${pauta} do ${projeto}`,
      `# Reunião · ${projeto} · ${pauta}\n\n**Quem:** ${quem.map((x) => `[[${x}]]`).join(', ')}\n\n## Decisões\n- ${um(r, FRASES)}\n\n## Próximos passos\n- [${r() < 0.6 ? 'x' : ' '}] Atualizar [[trabalho/projetos/${slug(projeto)}/${um(r, DOCS_PROJETO)}.md]]\n`,
      ['ata', ['trabalho', 'reuniao', slug(projeto)], [['data', 'data', data], ['projeto', 'texto', projeto], ['pessoas', 'numero', 2 + entre(r, 0, 5)]]])) n++;
  }
  for (const projeto of PROJETOS) for (const doc of DOCS_PROJETO)
    nota(`trabalho/projetos/${slug(projeto)}/${doc}.md`, entre(r, 15, 700), r() < 0.6 ? 'v' : 'c', '', `${doc} do ${projeto}`, `# ${projeto} · ${doc}\n\n${um(r, FRASES)} ${um(r, FRASES)}\n\n- Estado: ${um(r, ['em andamento', 'fechado', 'em revisão', 'parado'])}\n`,
      ['projeto', ['trabalho', 'projeto', slug(projeto)], [['projeto', 'texto', projeto], ['status', 'texto', um(r, ['em andamento', 'fechado', 'em revisão', 'parado'])]]]);
  for (let n = 0; n < 100;) {
    const cliente = `${um(r, SOBRENOMES)} ${um(r, ['Engenharia', 'Arquitetura', 'Consultoria', 'Editora', 'Logística', 'Tecnologia', 'Alimentos', 'Educação'])}`;
    if (nota(`trabalho/clientes/${slug(cliente)}.md`, entre(r, 20, 760), 'v', '', 'ficha do cliente', `# ${cliente}\n\n- **Contato:** [[${um(r, gente)}]]\n- **Projeto:** ${um(r, PROJETOS)}\n- **Desde:** ${isoAtras(entre(r, 200, 900)).slice(0, 4)}\n`,
      ['cliente', ['trabalho', 'cliente'], [['status', 'texto', um(r, ['ativo', 'em proposta', 'encerrado'])]]])) n++;
  }
  for (let n = 0; n < 100;) {
    const dias = entre(r, 5, 760), data = isoAtras(dias), onde = um(r, COMPRAS), total = entre(r, 60, 480) + entre(r, 0, 99) / 100;
    if (nota(`casa/compras/${data.slice(0, 4)}/compras-${data}.md`, dias, 'c', '/compras', `carrinho de ${data}`, `# Compras · ${data}\n\n${onde} · **${brl(total)}** · ${entre(r, 6, 28)} itens.\n`, ['compras', ['casa', 'compras'], [['data', 'data', data], ['total', 'numero', total], ['loja', 'texto', onde]]])) n++;
  }
  for (let n = 0; n < 60;) {
    const dias = entre(r, 10, 760), o = um(r, CONSERTOS), data = isoAtras(dias);
    if (nota(`casa/consertos/${data}-${slug(o)}.md`, dias, 'v', '', `conserto: ${o}`, `# Conserto · ${o}\n\n- **Quando:** ${data}\n- **Quem fez:** ${um(r, ['Seu Jorge', 'Marcos', 'eu mesmo', 'a assistência'])}\n- **Custo:** ${brl(entre(r, 40, 900))}\n`, ['conserto', ['casa', 'manutencao'], [['data', 'data', data], ['resolvido', 'caixa', r() < 0.85]]])) n++;
  }
  for (let n = 0; n < 60;) {
    const meses = entre(r, 1, 24), conta = um(r, CONTAS), mes = isoAtras(meses * 30).slice(0, 7), valor = entre(r, 60, 2900);
    if (nota(`casa/contas/${mes}-${slug(conta)}.md`, meses * 30, 'c', '/pagar-contas', `${conta} de ${mes}`, `# ${cap(conta)} · ${mes}\n\nValor: **${brl(valor)}**. Pago com o seu ok.\n`, ['conta', ['casa', 'contas'], [['mes', 'texto', mes], ['valor', 'numero', valor], ['pago', 'caixa', true]]])) n++;
  }
  for (const destino of DESTINOS) for (const doc of DOCS_VIAGEM) {
    if (destino === 'Lisboa' && doc === 'roteiro') continue;
    nota(`viagens/${slug(destino)}/${doc}.md`, entre(r, 20, 780), doc === 'passagens' ? 'c' : 'v', doc === 'passagens' ? 'Vigia de passagens' : '', `${doc}: ${destino}`,
      `# ${destino} · ${doc}\n\n${um(r, FRASES)}\n\n- ${um(r, ['Ir na baixa temporada', 'Reservar com dois meses', 'Levar pouca mala', 'Deixar um dia livre', 'Comprar o seguro antes'])}.\n`,
      ['viagem', ['viagem', slug(destino)], [['destino', 'texto', destino], ['feita', 'caixa', r() < 0.4]]]);
  }

  // --- Registros (o dado dos apps): e-mail, finanças, treino, hábitos, agenda, entregas (o diário vem de diarioGerado)
  for (let k = 2; k < 482; k++) {
    const data = isoAtras(k), n = entre(r, 9, 34), pre = entre(r, 0, 4);
    nota(`email/triagens/${data.slice(0, 7)}/triagem-${data}.md`, k, 'c', '/triagem-email', `triagem de ${data}: ${n} e-mails`, `# Triagem · ${data}\n\n| Grupo | E-mails |\n| --- | --- |\n| Precisa de você | ${pre} |\n| Pessoal | ${entre(r, 1, 8)} |\n| Trabalho | ${entre(r, 3, 14)} |\n| Newsletters (ignoradas) | ${entre(r, 0, 6)} |\n`,
      ['triagem', ['email'], [['data', 'data', data], ['emails', 'numero', n], ['precisam_de_voce', 'numero', pre]]]);
  }
  for (let n = 0; n < 160;) {
    const dias = entre(r, 3, 480), data = isoAtras(dias), para = pessoa();
    if (nota(`email/rascunhos/${data.slice(0, 4)}/${data}-${slug(para)}.md`, dias, 'c', '/rascunho', `rascunho para ${para}`, `# Rascunho · ${para}\n\n**Estado:** enviado com o seu ok.\n\nOi, ${para.split(' ')[0]}! ${um(r, FRASES)}\n`, ['rascunho', ['email', 'rascunho'], [['para', 'texto', para], ['status', 'texto', 'enviado'], ['enviado', 'caixa', true]]])) n++;
  }
  for (let n = 0; n < 500;) {
    const dias = entre(r, 2, 700), data = isoAtras(dias), [cat, a, b] = um(r, CATEG), valor = entre(r, a, b) + entre(r, 0, 99) / 100, loja = um(r, LOJAS);
    if (nota(`financas/gastos/${data.slice(0, 7)}/${data.slice(8)}-${slug(loja)}-${n}.md`, dias, 'c', '/check-financas', `${cat}: ${brl(valor)}`, `# ${loja} · ${brl(valor)}\n\n- **Dia:** ${data}\n- **Categoria:** ${cat}\n`, ['gasto', ['financas', slug(cat)], [['data', 'data', data], ['valor', 'numero', valor], ['categoria', 'texto', cat], ['loja', 'texto', loja]]])) n++;
  }
  for (let m = 2; m < 24; m++) {
    const mes = isoAtras(m * 30.4 + 10).slice(0, 7), gasto = entre(r, 5100, 7400);
    nota(`financas/${mes}.md`, m * 30 - 3, 'c', '/check-financas', `fechamento de ${mes}`, `# Fechamento · ${mes}\n\nGasto do mês: **${brl(gasto)}** de ${brl(9200)}.\n`, ['fechamento', ['financas'], [['mes', 'texto', mes], ['gasto', 'numero', gasto], ['orcamento', 'numero', 9200], ['fechado', 'caixa', true]]]);
    nota(`habitos/${mes}.md`, m * 30 - 2, 'c', '/revisar-habitos', `fechamento de ${mes}`, `# Hábitos · ${mes}\n\nMédia do mês: ${(3 + r() * 2).toFixed(1).replace('.', ',')} de 6 hábitos por dia.\n`, ['fechamento', ['habitos'], [['mes', 'texto', mes], ['media', 'numero', +(3 + r() * 2).toFixed(1)]]]);
  }
  for (let n = 0; n < 300;) {
    const dias = entre(r, 2, 700), data = isoAtras(dias), [nome, exs] = um(r, TREINOS), carga = entre(r, 8, 36) * 2.5;
    if (nota(`treino/sessoes/${data.slice(0, 4)}/${data}-${slug(nome)}.md`, dias, 'c', '/treino', `${nome}: feito`, `# ${nome} · ${data}\n\n${exs.map((e) => `- ${e}`).join('\n')}\n\nCarga principal: ${String(carga).replace('.', ',')} kg.\n`, ['treino', ['treino', slug(nome)], [['data', 'data', data], ['treino', 'texto', nome], ['carga_kg', 'numero', carga], ['feito', 'caixa', true]]])) n++;
  }
  for (let s = 3; s < 103; s++) {
    const data = isoAtras(s * 7), ano = data.slice(0, 4), sem = String(((48 - s) % 52 + 52) % 52 || 52).padStart(2, '0');
    nota(`agenda/semanas/${ano}/semana-${ano}-${sem}-${s}.md`, s * 7, 'c', '/planejar-semana', `plano da semana ${sem} de ${ano}`, `# Semana ${sem} · ${ano}\n\nPlano montado pelo \`/planejar-semana\`.\n\n## Blocos de foco\n- ter 09:00 · ${um(r, PROJETOS)}\n- qui 09:00 · ${um(r, PROJETOS)}\n`,
      ['plano', ['agenda', 'semana'], [['semana', 'numero', +sem], ['status', 'texto', 'cumprido'], ['blocos_de_foco', 'numero', entre(r, 2, 4)]]]);
  }
  for (let n = 0; n < 300;) {
    const dias = entre(r, 2, 600), data = isoAtras(dias), [o, longo] = um(r, OBJETOS), v = um(r, VERBOS);
    if (nota(`entregas/${data.slice(0, 7)}/${data}-${v}-${o}-${n}.md`, dias, 'c', `/${v}-${o}`, `entrega: ${v} ${longo}`, `# ${cap(v)} ${longo}\n\nPronto em ${data}. ${um(r, FRASES)}\n`, ['entrega', ['entrega'], [['data', 'data', data], ['skill', 'texto', `/${v}-${o}`], ['lida', 'caixa', true]]])) n++;
  }
  return out;
}

// ------------------------------------------------------------------ skills, rotinas e artefatos
/** Skills além das escritas à mão: { nome: '/verbo-objeto', desc, modelo, esforco, usos, criada, gerada: true } */
export function skillsGeradas(quantas, jaTem = []) {
  const r = sorte(303), tem = new Set(jaTem), out = [];
  for (const [o, longo] of OBJETOS) for (const v of VERBOS) {
    const nome = `/${v}-${o}`; if (tem.has(nome) || out.length >= quantas) continue;
    const modelo = um(r, MODELOS);
    out.push({ nome, desc: `${cap(v)} ${longo} e deixa o resultado em Entregas`, modelo, esforco: modelo === 'Opus' ? 'alto' : modelo === 'Sonnet' ? 'médio' : 'baixo', usos: r() < 0.5 ? entre(r, 0, 6) : entre(r, 6, 140),
      criada: `${entre(r, 1, 28)} ${um(r, ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out'])} ${um(r, [2025, 2026])}`, custoMedio: +(0.005 + r() * 0.03).toFixed(3), gerada: true });
  }
  return out;
}
/** Rotinas além das escritas à mão; a maioria fica pausada (uma rotina ligada custa todo mês). */
export function rotinasGeradas(quantas, skills) {
  const r = sorte(404), out = [];
  for (let k = 0; out.length < quantas && k < skills.length * 3; k++) {
    const s = skills[(k * 7) % skills.length], [quando, ag] = um(r, FREQS), nome = `${cap(s.nome.slice(1).replace(/-/g, ' '))} · ${quando}`;
    if (out.some((x) => x.nome === nome)) continue;
    const ligada = r() < 0.25;
    out.push({ nome, quando, proxima: quando, tipo: ag.freq === 'horas' ? 'passiva' : 'ativa', id: slug(nome), skill: s.nome, modelo: s.modelo, ag: { ...ag }, ligada, custoMes: ligada ? +(0.004 + r() * 0.02).toFixed(3) : 0, teto: 0.05,
      hist: ligada ? Array.from({ length: 7 }, () => (r() < 0.93 ? 'feito' : 'erro')) : [], desc: `${s.desc}, ${quando}.`, gerada: true });
  }
  return out;
}
/** Artefatos além dos escritos à mão, cada um feito de uma ou mais notas (`notas` = caminhos disponíveis). */
export function artefatosGerados(quantos, notas) {
  const r = sorte(505), out = [], titulos = new Set();
  const FORMAS = [['pagina', 'em uma página'], ['grafico', 'em gráfico'], ['linha', 'em linha do tempo'], ['calculadora', 'em calculadora'], ['pagina', 'lado a lado']];
  const base = notas.filter((c) => /^(viagens|trabalho\/projetos|trabalho\/clientes|leituras|casa|financas\/\d{4})/.test(c));
  while (out.length < quantos && base.length) {
    const fonte = um(r, base), [tipo, forma] = um(r, FORMAS), partes = fonte.replace(/\.md$/, '').split('/');
    const titulo = `${cap(partes[partes.length - 2].replace(/-/g, ' '))}: ${partes[partes.length - 1].replace(/-/g, ' ')} ${forma}`;
    if (titulos.has(titulo)) continue; titulos.add(titulo);
    const dias = entre(r, 12, 700), dom = fonte.startsWith('viagens') ? 'lazer' : fonte.startsWith('trabalho') ? 'trabalho' : fonte.startsWith('casa') ? 'casa' : fonte.startsWith('financas') ? 'financas' : 'estudos';
    out.push({ id: 'g-' + (out.length + 1), titulo, tipo, dominio: dom, feito: r() < 0.6 ? 'pedido seu' : um(r, ['/check-financas', '/planejar-semana', '/diario']), modo: r() < 0.5 ? 'vivo' : 'retrato', dias,
      descricao: `A nota ${partes[partes.length - 1].replace(/-/g, ' ')} de ${partes[partes.length - 2].replace(/-/g, ' ')}, ${forma}.`, fontes: [fonte, ...varios(r, base, entre(r, 0, 2)).filter((x) => x !== fonte)], versoes: entre(r, 1, 3) });
  }
  return out;
}

// ------------------------------------------------------------------ tarefas, eventos, e-mails e o histórico de execuções
const TAREFAS_V = ['Responder', 'Enviar', 'Conferir', 'Pagar', 'Marcar', 'Comprar', 'Ligar para', 'Agendar', 'Revisar', 'Organizar', 'Devolver', 'Renovar', 'Separar', 'Imprimir', 'Levar'];
const TAREFAS_O = ['o orçamento', 'o contrato', 'a fatura do cartão', 'o dentista', 'o presente da Ana', 'a revisão do carro', 'os documentos da viagem', 'a planilha de metas', 'o seguro', 'a matrícula', 'o livro da biblioteca', 'a conta de luz',
  'a passagem', 'o relatório', 'a proposta', 'o RG', 'o pediatra', 'a reunião de pais', 'o encanador', 'a assinatura do streaming', 'as fotos do mês', 'o imposto de renda', 'a garantia da TV', 'o terno', 'a sobremesa'];
const LISTAS = ['trabalho', 'saude', 'casa', 'financas', 'pessoas', 'estudos', 'lazer', null];
/** Tarefas antigas (quase todas feitas) e algumas abertas para frente. `id0` = o primeiro id livre; `isoDoDia(d)` converte o índice do dia. */
export function tarefasGeradas(quantas, id0, isoDoDia) {
  const r = sorte(606), out = [];
  for (let k = 0; k < quantas; k++) {
    const aberta = r() < 0.05, d = aberta ? (r() < 0.4 ? null : entre(r, 5, 90)) : -entre(r, 2, 600);
    out.push({ id: id0 + k, txt: `${um(r, TAREFAS_V)} ${um(r, TAREFAS_O)}`, quando: 'depois', feita: !aberta, ...(d !== null ? { dia: isoDoDia(d) } : {}), ...(um(r, LISTAS) ? { dominio: um(r, LISTAS) } : {}),
      ...(r() < 0.25 ? { prioridade: entre(r, 1, 3) } : {}), gerada: true });
  }
  return out;
}
const EVENTOS_T = [['Reunião com o time', 'trabalho', 1], ['1:1', 'trabalho', 0.5], ['Call com cliente', 'trabalho', 0.75], ['Revisão de projeto', 'trabalho', 1.5], ['Planejamento', 'trabalho', 1], ['Almoço com', 'pessoal', 1.25],
  ['Jantar com', 'pessoal', 2], ['Consulta', 'saude', 1], ['Academia', 'saude', 1], ['Corrida no parque', 'saude', 1], ['Cinema', 'lazer', 2.5], ['Show', 'lazer', 3], ['Conserto em casa', 'casa', 1], ['Reunião do condomínio', 'casa', 1.5], ['Aniversário', 'pessoal', 3]];
const LUGARES = ['Sala Ipê', 'Sala Jatobá', 'Google Meet', 'Zoom', 'Cantina da Praça', 'Clínica Sorriso', 'Parque Villa-Lobos', 'Cine Aurora', 'Casa da mãe', 'Restaurante Lilia', 'Salão do Ed. Aurora', 'Vídeo'];
/** Compromissos do Google em dois anos, fora das semanas escritas à mão (de `livre0` a `livre1`). Dias são índices relativos a 23 nov 2026. */
export function eventosGerados(livre0, livre1) {
  const r = sorte(707), out = [];
  for (let d = -560; d <= 120; d++) {
    if (d >= livre0 && d <= livre1) continue;
    const fds = ((d % 7) + 7) % 7 >= 5, n = fds ? entre(r, 0, 2) : entre(r, 1, 4);
    const horas = [];
    for (let k = 0; k < n; k++) {
      const [t, cal, dur] = um(r, EVENTOS_T.filter((e) => (fds ? e[1] !== 'trabalho' : true))), ini = fds ? entre(r, 10, 19) : entre(r, 8, 18) + (r() < 0.5 ? 0.5 : 0);
      if (horas.some((h) => ini < h[1] && h[0] < ini + dur)) continue; horas.push([ini, ini + dur]);
      const com = /com$|^1:1|^Aniversário/.test(t) ? `${um(r, NOMES)} ${um(r, SOBRENOMES)}` : '';
      out.push({ id: `e-g${out.length + 1}`, dia: d, ini, fim: Math.min(23, ini + dur), nome: com && !/^Aniversário/.test(t) ? `${t} ${com.split(' ')[0]}` : /^Aniversário/.test(t) ? `Aniversário de ${com.split(' ')[0]}` : t,
        cal, dominio: cal === 'pessoal' ? 'pessoas' : cal, origem: 'google', onde: um(r, LUGARES), ...(com ? { com } : {}), gerado: true });
    }
  }
  return out;
}
const ASSUNTOS = [['trabalho', ['Atualização do projeto', 'Pauta da reunião', 'Re: prazos de dezembro', 'Relatório da semana', 'Convite: revisão', 'Feedback da proposta', 'Dúvida rápida']],
  ['pessoal', ['Fotos do fim de semana', 'Almoço de domingo?', 'Re: aniversário', 'Indicação de livro', 'Viagem de março', 'Saudades!']],
  ['financas', ['Sua fatura chegou', 'Comprovante de pagamento', 'Boleto disponível', 'Extrato do mês', 'Reembolso aprovado']],
  ['news', ['Newsletter da semana', 'Novidades de novembro', 'Os 10 links da semana', 'Seu resumo mensal', 'Promoção de fim de ano']]];
/** E-mails antigos, já lidos e resolvidos (`feito`: ficam fora da caixa de entrada, que continua só com os escritos à mão; aparecem em Todos e na busca). */
export function emailsGerados(quantos) {
  const r = sorte(808), out = [], MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  for (let k = 0; k < quantos; k++) {
    const [grupo, assuntos] = um(r, ASSUNTOS), quem = grupo === 'news' ? um(r, ['Meio & Mensagem', 'Café com Dados', 'O Resumo', 'Boletim da Livraria']) : grupo === 'financas' ? um(r, ['Banco Azul', 'Cartão Prata', 'Financeiro', 'Seguradora Norte']) : `${um(r, NOMES)} ${um(r, SOBRENOMES)}`;
    const dias = entre(r, 3, 600), dt = new Date(HOJE - dias * DIA);
    out.push({ id: 'g-' + k, de: quem, end: `${slug(quem).replace(/-/g, '.')}@exemplo.com`, assunto: um(r, assuntos), trecho: um(r, FRASES), grupo, hora: `${dt.getUTCDate()} ${MES[dt.getUTCMonth()]}${dias > 330 ? ' ' + dt.getUTCFullYear() : ''}`,
      dia: 'antes', lido: true, feito: true, arquivado: r() < 0.5, resumo: grupo === 'news' ? 'Newsletter: lida pela triagem, nada a fazer.' : 'Resolvido.', gerado: true, quando: HOJE - dias * DIA });
  }
  return out.sort((a, b) => b.quando - a.quando);
}
/** O histórico de execuções: as rotinas e os pedidos dos últimos meses, todos feitos e com a entrega lida. */
export function execucoesGeradas(quantas, fluxos) {
  const r = sorte(909), out = [];
  for (let k = 0; k < quantas; k++) {
    const fluxo = um(r, fluxos), dias = entre(r, 4, 400), inicio = Date.now() - dias * DIA - entre(r, 0, 86000) * 1000, ok = r() < 0.96, custo = +(0.003 + r() * 0.05).toFixed(3);
    out.push({ id: String(100 + k), fluxo, titulo: fluxo, gatilho: r() < 0.7 ? 'rotina' : 'você', inicio, fim: inicio + entre(r, 20, 400) * 1000, estado: ok ? 'feito' : 'erro', custo, tokens: Math.round(custo * 240000), gerada: true,
      entrega: { tipo: ok ? um(r, ['resumo', 'resumo', 'achado', 'relatorio']) : 'problema', titulo: ok ? `${cap(fluxo.replace(/^\//, '').replace(/-/g, ' '))}: ${um(r, ['pronto', 'feito', 'em dia', 'atualizado'])}` : `Não deu: ${fluxo}`,
        resumo: ok ? um(r, FRASES) : 'O conector não respondeu; tentou de novo na rodada seguinte.', md: `## O que foi feito\n${um(r, FRASES)}\n`, quando: inicio + 60e3, lida: true, onde: [] } });
  }
  return out.sort((a, b) => b.inicio - a.inicio);
}
