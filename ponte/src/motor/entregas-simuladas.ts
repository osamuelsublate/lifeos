// O porte de `entregaDe()` (semente/fonte/dados/entregas.js) e de `DOMINIO_DO_FLUXO` (dados/dominios.js), com o texto
// igual ao do protótipo: é o que o MotorSimulado publica como entrega de cada fluxo.

import { rotaDoArtefato, slugDoArtefato } from "../artefatos/slug.ts";

/**
 * Os artefatos do protótipo que as entregas embutem, pelo título: o slug da pasta (`artefatos/<slug>/`) sai da mesma
 * função que o gerador do cofre de demonstração usa (o protótipo os chamava por um id antigo, "preco-passagem").
 */
const PRECO_DA_PASSAGEM = "Preço da passagem GRU → LIS";

/** O pedaço da execução que `entregaDe` lê. */
export interface RunSimulada {
  titulo: string;
  fluxo: string;
  estado: string;
  inicio: number;
  decisao?: unknown;
  etapas: Array<{ nome: string; estado: string }>;
}

export interface EntregaSimulada {
  tipo: string;
  titulo: string;
  resumo: string;
  md: string;
  onde: Array<[string, string]>;
  artefato?: string;
}

// As entregas: o RESULTADO de cada skill ou rotina, em texto, morando dentro do LifeOS (a fonte da verdade).
export const TIPOS_ENTREGA: Record<string, [string, string]> = {
  plano: ['Planos', 'calgrid'], resumo: ['Resumos', 'doc'], achado: ['Achados', 'target'], relatorio: ['Relatórios', 'bars'],
  rascunho: ['Rascunhos', 'pencil'], resposta: ['Respostas', 'sparkle'], criado: ['Coisas novas', 'box'], problema: ['Problemas', 'xc'],
};
const antiga = (r: RunSimulada) => Date.now() - r.inicio > 3 * 864e5; // execução de dias atrás (o histórico de exemplo)

const E: Record<string, (r: RunSimulada) => EntregaSimulada> = {
  '/planejar-semana': (r) => antiga(r) ? {
    tipo: 'plano', titulo: 'Plano da semana 47', resumo: '3 blocos de foco criados na agenda, 1 conflito resolvido',
    md: `## Em uma frase\nSemana cheia no trabalho (entrega do relatório Q4), então protegi as manhãs de terça e quinta.\n\n## Blocos de foco\n| Dia | Hora | Para quê |\n|---|---|---|\n| ter 17 | 09:00–11:00 | Relatório Q4 |\n| qui 19 | 09:00–11:00 | Relatório Q4 (revisão) |\n| sex 20 | 14:00–15:30 | Post da semana |\n\n## O que mudou na agenda\n- Movi o 1:1 com o Rafael de terça 09:30 para terça 14:00.\n\n## Como foi\nOs 3 blocos aconteceram. O de sexta terminou 20 min antes.`,
    onde: [['Abrir na Agenda', 'agenda/semana'], ['agenda/semana-47.md', 'memoria/agenda']],
  } : {
    tipo: 'plano', titulo: 'Seu plano da semana 48 está pronto', resumo: '3 blocos de foco, quinta mais leve e 3 conflitos com sugestão',
    md: `## Em uma frase\nA prioridade da semana é a **proposta do cliente** (prazo: quinta, 15:00). Você dormiu pouco na terça e na quarta, então a quinta ficou mais leve.\n\n## Blocos de foco propostos\n| Dia | Hora | Para quê |\n|---|---|---|\n| qui 26 | 09:00–11:00 | Proposta do cliente |\n| sex 27 | 14:00–16:00 | Post da semana |\n| seg 30 | 09:00–11:00 | Planejamento de dezembro |\n\nEles ainda **não estão na sua agenda**: criar eventos passa pelo seu ok.\n\n## Conflitos que achei\n- **Hoje, 15:00**: Workshop de produto × ligar para a Imobiliária Lar. Sugestão: ligar às 16:00.\n- **Sexta, 16:30**: Reunião de pais × fechamento com o financeiro. Sugestão: pedir ao financeiro para começar às 17:30.\n- **Domingo, 14:00**: almoço na casa da mãe × futebol com o Pedro. Sugestão: avisar o Pedro que você chega em cima da hora.\n\n## Ajustes pelos seus hábitos\n- Treino de quinta com volume reduzido (sono abaixo da meta em 2 dias).\n- Nada marcado antes das 10 h na sexta.\n\n## Ficou de fora\n- [ ] Renovar o seguro do carro (vence em 5 dez): entra no plano da semana 49.`,
    onde: [['Abrir na Agenda', 'agenda/semana'], ['agenda/semana-48.md', 'memoria/agenda/semana-48.md']],
  },
  '/triagem-email': (r) => antiga(r) || r.decisao ? {
    tipo: 'resumo', titulo: 'Caixa de ontem triada: 2 precisavam de você', resumo: 'A resposta à Escola Aurora foi enviada depois do seu ok',
    md: `## Precisavam de você\n- **Escola Aurora**: reunião de pais na sexta, 16:30. Você confirmou presença (enviado com o seu ok, com uma edição sua).\n- **Carla (orçamento)**: pediu o orçamento revisado. Virou tarefa.\n\n## O resto\n19 e-mails classificados e 4 newsletters ignoradas. Nada urgente ficou sem resposta.`,
    onde: [['Abrir o E-mail', 'email']],
  } : {
    tipo: 'resumo', titulo: 'Sua caixa está triada: 3 e-mails precisam de você', resumo: '23 e-mails lidos, 2 rascunhos de resposta prontos',
    md: `## Precisam de você\n- **Imobiliária Lar**: mandaram o contrato do apartamento; assinatura até sexta. *Rascunho de resposta pronto.*\n- **Escola Aurora**: reunião de pais na sexta, 16:30. *Rascunho pronto.*\n- **Marina Costa**: quer a proposta até quinta, 15:00. Sem rascunho: depende de você.\n\n## O resto da caixa\n| Grupo | Quantos | O que fiz |\n|---|---|---|\n| Pessoal | 6 | só classifiquei |\n| Trabalho | 9 | 2 viraram tarefa |\n| Finanças | 2 | boleto do condomínio separado para pagar |\n| Newsletters | 3 | ignoradas |\n\nNenhum e-mail foi enviado: enviar passa pelo seu ok.`,
    onde: [['Abrir o E-mail', 'email']],
  },
  'Resumo do dia': () => ({
    tipo: 'resumo', titulo: 'Seu resumo de quinta, 26 de novembro', resumo: '4 compromissos, prazo da proposta às 15:00 e chuva à tarde',
    md: `## Hoje\n| Hora | O quê |\n|---|---|\n| 09:00 | Daily do time |\n| 11:00 | Call com a Atlas Engenharia |\n| 13:00 | Almoço com a Ana |\n| 19:00 | Treino: Força C (reduzido) |\n\n## O que importa\n- **Prazo às 15:00**: enviar a proposta do cliente.\n- Assinar o contrato do apartamento (a imobiliária espera até sexta).\n- O boleto do condomínio vence dia 30.\n\n## Tempo\n24°, chuva depois das 16 h. Leve guarda-chuva para o treino.\n\n## De ontem\nVocê dormiu 5 h 40. Por isso o treino de hoje está mais curto.`,
    onde: [['Abrir a Agenda', 'agenda'], ['A nota de hoje', 'memoria/diario/2026-11-26.md']],
  }),
  '/check-financas': () => ({
    tipo: 'relatorio', titulo: 'Fechamento da semana 48: dentro do orçamento', resumo: 'R$ 1.214 na semana; Restaurantes foi o que mais caiu',
    md: `## A semana em números\n| Categoria | Gasto | Contra a média |\n|---|---|---|\n| Mercado | R$ 412 | igual |\n| Restaurantes | R$ 186 | −31% |\n| Transporte | R$ 143 | +8% |\n| Lazer | R$ 220 | +12% |\n| Outros | R$ 253 | igual |\n\n**Total: R$ 1.214.** No mês você está em 62% do orçamento, com 83% do mês passado.\n\n## Para decidir\n- 4 lançamentos ficaram sem categoria: sugeri uma para cada em Finanças.\n- A reserva de Lisboa recebeu R$ 600 e chegou a 58% da meta.`,
    onde: [['Abrir Finanças', 'apps/financas'], ['financas/2026-11.md', 'memoria/financas/2026-11.md']],
  }),
  '/pagar-contas': () => ({
    tipo: 'achado', titulo: 'Boleto do condomínio conferido: R$ 742,00', resumo: 'Igual a outubro, vence dia 30; a internet já estava paga',
    md: `## O que encontrei\n| Conta | Valor | Vence | Situação |\n|---|---|---|---|\n| Condomínio Ed. Aurora | R$ 742,00 | 30/11 | pronto para pagar |\n| Internet | R$ 119,90 | 20/11 | paga em 18/11 |\n\nO valor do condomínio é igual ao de outubro, sem taxa extra.\n\n## O que eu faria\nPagar em 27/11, da conta corrente ····4821. **Pagar sempre passa pelo seu ok.**`,
    onde: [['Abrir Finanças', 'apps/financas']],
  }),
  '/agendar': () => ({
    tipo: 'achado', titulo: 'Achei horário para o dentista: terça, 1 dez, 10:00', resumo: 'Dra. Helena, Clínica Sorriso; quinta 09:30 fica de reserva',
    md: `## A proposta\n**Terça, 1 de dezembro, 10:00–11:00**, com a Dra. Helena (Clínica Sorriso, Rua das Flores, 120).\n\n## Por que este horário\n- Suas manhãs livres na semana são terça e quinta.\n- Na terça você não tem nada antes do almoço.\n- Reserva: quinta, 3 dez, 09:30.\n\nO evento só entra na agenda depois do seu ok.`,
    onde: [['Abrir na Agenda', 'agenda/semana']],
  }),
  '/compras': () => ({
    tipo: 'achado', titulo: 'Carrinho pronto: 14 itens por R$ 187,40', resumo: 'Mercado Bom Dia saiu R$ 23 mais barato que o segundo',
    md: `## Onde comprar\n| Mercado | Total | Entrega |\n|---|---|---|\n| **Mercado Bom Dia** | **R$ 187,40** | amanhã, 9–12 h |\n| Super Praça | R$ 210,15 | hoje, 18–21 h |\n| Empório Central | R$ 224,90 | amanhã, 14–18 h |\n\n## O carrinho\n- [ ] Arroz, feijão, macarrão, molho de tomate\n- [ ] Frango (1 kg), ovos (20), queijo\n- [ ] Banana, maçã, tomate, alface\n- [ ] Café, leite, pão integral\n\nTroquei o café pela marca de sempre, que estava em promoção. Fechar o pedido passa pelo seu ok.`,
    onde: [['casa/compras.md', 'memoria/casa']],
  }),
  '/diario': () => ({
    tipo: 'resumo', titulo: 'Sua entrada de ontem e um padrão novo', resumo: 'Dias com treino têm humor melhor: 6 de 7 nas últimas duas semanas',
    md: `## O dia em três linhas\nDia puxado, com a proposta ocupando a cabeça. O treino de superiores foi o melhor momento. Você foi dormir tarde de novo.\n\n## O padrão\nNos **dias com treino**, você descreveu o dia com palavras melhores em **6 de 7** vezes. Nos dias sem treino, em 2 de 7.\n\n## Para amanhã\nVocê disse que quer fechar a proposta antes do almoço. Deixei isso como foco do dia.`,
    onde: [['Abrir no Diário', 'diario/2026-11-25'], ['diario/2026-11-25.md', 'memoria/diario']],
  }),
  'Vigia de passagens': () => ({
    tipo: 'achado', titulo: 'SP–Lisboa caiu para R$ 3.480', resumo: 'Menor preço em 30 dias (−9%) e abaixo do seu teto de R$ 3.600',
    md: `## O voo\n| | |\n|---|---|\n| Trecho | GRU → LIS, ida e volta |\n| Datas | 12 a 26 de março de 2027 |\n| Preço | **R$ 3.480** (era R$ 3.820 na semana passada) |\n| Escalas | 1, em Madri (2 h 10) |\n\n## Vale a pena?\nÉ o menor preço dos últimos 30 dias e está R$ 120 abaixo do teto que você definiu. Em 6 das últimas 28 buscas o preço mudou; quedas assim duraram, em média, 2 dias.\n\nEu **não compro passagem**. Se quiser, abro a página do voo para você.`,
    artefato: slugDoArtefato(PRECO_DA_PASSAGEM), onde: [['O gráfico do preço', rotaDoArtefato(PRECO_DA_PASSAGEM)], ['viagens/lisboa-2027.md', 'memoria/viagens/lisboa-2027.md']],
  }),
  'Vigia de preços': () => ({
    tipo: 'achado', titulo: 'O fone que você quer baixou 12%', resumo: 'R$ 1.319 na loja oficial; o menor preço em 60 dias',
    md: `## O que mudou\nO fone da sua lista caiu de R$ 1.499 para **R$ 1.319** na loja oficial. É o menor preço em 60 dias.\n\n## Os outros itens\nSem mudança relevante nos outros 4 itens que eu acompanho.`,
    onde: [['casa/desejos.md', 'memoria/casa']],
  }),
  '/revisar-habitos': () => ({
    tipo: 'relatorio', titulo: 'Seus hábitos na semana 48', resumo: 'Água e Meditar firmes; Dormir às 23 h quebrou a sequência',
    md: `## Como foi\n| Hábito | Dias | Sequência |\n|---|---|---|\n| Água | 7 de 7 | 27 dias |\n| Meditar | 6 de 7 | 19 dias |\n| Ler | 5 de 7 | 9 dias |\n| Sem celular | 5 de 7 | 5 dias |\n| Treinar | 3 de 4 | 3 dias |\n| Dormir às 23 h | 2 de 7 | 0 dias |\n\n## Sugestão\nTrocar "Dormir às 23 h" por "Na cama às 23:30" por duas semanas. Meta que quebra todo dia deixa de ajudar.`,
    onde: [['Abrir os hábitos', 'agenda/habitos'], ['habitos/2026-11.md', 'memoria/habitos/2026-11.md']],
  }),
  '/rascunho': () => ({
    tipo: 'rascunho', titulo: 'Rascunho do post da semana pronto', resumo: '420 palavras, no seu tom; falta o título',
    md: `## Três opções de título\n- O que aprendi planejando a semana com um assistente\n- Menos reuniões, mais blocos\n- A quinta-feira leve\n\n## O texto\nToda segunda eu abria a agenda e já me sentia atrasado. Há dois meses mudei uma coisa só: antes de aceitar qualquer reunião, eu reservo três blocos de duas horas para o que importa…\n\n*(continua em trabalho/post-semana-48.md)*`,
    onde: [['trabalho/post-semana-48.md', 'memoria/trabalho']],
  }),
  '/treino': () => ({
    tipo: 'plano', titulo: 'Plano de treino ajustado', resumo: 'Volume de hoje reduzido; cargas iguais',
    md: `## O que mudou\n- **Hoje (Força C)**: uma série a menos no agachamento e no terra. Cargas iguais.\n- **Sábado**: corrida longa mantida em 10 km.\n\n## Por quê\nVocê dormiu 5 h 40 na quarta e 6 h 05 na terça. A meta é 7 h 30.`,
    onde: [['Abrir o Treino', 'apps/treino']],
  }),
};
const CRIADO: Record<string, [string, string]> = { '/criar-skill': ['Skill nova pronta', 'skills'], '/criar-rotina': ['Rotina nova pronta', 'rotinas'], '/criar-app': ['App novo pronto', 'apps'] };

// pedido livre, sem skill: uma resposta de exemplo coerente com o que foi pedido
function avulso(r: RunSimulada): EntregaSimulada {
  const p = r.titulo, q = p.toLowerCase();
  if (/e-?mail|caixa/.test(q)) return { ...E['/triagem-email']!(r), tipo: 'resposta', titulo: 'Resumo dos seus e-mails de hoje' };
  if (/semana|agenda|planej/.test(q)) return { ...E['/planejar-semana']!(r), tipo: 'resposta', titulo: 'Sua semana, como você pediu' };
  if (/gast|finan|dinheiro|conta/.test(q)) return { ...E['/check-financas']!(r), tipo: 'resposta', titulo: 'Seus gastos, como você pediu' };
  return { tipo: 'resposta', titulo: `Pronto: ${p}`, resumo: 'Resposta escrita e guardada na memória',
    md: `## O que você pediu\n${p}\n\n## Resposta\nLi as regras da área, as notas recentes e o que os conectores liberados mostram, e escrevi a resposta abaixo.\n\n- Este é um **protótipo**: aqui entra o texto que o Claude escreveria para este pedido.\n- O resultado fica guardado nesta página e numa nota da memória, para você achar depois.\n- Se a resposta pedir uma ação fora do LifeOS (enviar, pagar, marcar), ela para e espera o seu ok.`,
    onde: [['Ver na Memória', 'memoria']] };
}

// o problema também é um resultado: o que não saiu, por quê e o que fazer
function problema(r: RunSimulada): EntregaSimulada {
  const e = r.etapas.find((x) => x.estado === 'erro');
  if (r.fluxo === '/check-financas') return { tipo: 'problema', titulo: 'O fechamento financeiro não saiu', resumo: 'O Banco desconectou: o token expirou',
    md: `## O que aconteceu\nNão consegui ler o extrato: a conexão com o **Banco** expirou. Sem o extrato não dá para fechar a semana, então não escrevi nada pela metade.\n\n## O que fazer\n1. Reconecte o Banco em Configurações.\n2. Rode o fechamento de novo (botão ao lado). Leva menos de um minuto.\n\nOs números de Finanças vão até 25 de novembro.`,
    onde: [['Reconectar o Banco', 'config/conectores'], ['Abrir Finanças', 'apps/financas']] };
  return { tipo: 'problema', titulo: `Não consegui terminar: ${r.titulo}`, resumo: `Parou em “${e?.nome || 'uma etapa'}”`,
    md: `## O que aconteceu\nO trabalho parou em **${e?.nome || 'uma etapa'}**. Nada foi feito fora do LifeOS.\n\n## O que fazer\nTente de novo. Se repetir, os registros da execução mostram o motivo.`, onde: [] };
}

export function entregaDe(r: RunSimulada): EntregaSimulada {
  if (r.estado === 'erro') return problema(r);
  const f = E[r.fluxo];
  if (f) return f(r);
  const c = CRIADO[r.fluxo];
  if (c) return { tipo: 'criado', titulo: c[0], resumo: r.titulo.replace(/^\/\S+\s*/, '') || 'pronta para usar',
    md: `## O que eu criei\n${r.titulo.replace(/^\/\S+\s*/, '') || 'O que você descreveu.'}\n\nJá está na lista e pode ser usado. Abra para ajustar o que quiser.`, onde: [['Abrir', c[1]]] };
  return avulso(r);
}

export const DOMINIO_DO_FLUXO: Record<string, string> = {
  '/planejar-semana': 'trabalho', '/rascunho': 'trabalho', '/triagem-email': 'trabalho', 'Resumo do dia': 'trabalho',
  '/check-financas': 'financas', '/pagar-contas': 'financas', 'Vigia de preços': 'financas', '/compras': 'casa',
  '/agendar': 'saude', '/treino': 'saude', '/revisar-habitos': 'saude', '/diario': 'saude',
  'Vigia de passagens': 'lazer', '/triagem': 'estudos', '/perguntar-memoria': 'estudos', '/triar-entrada': 'estudos',
};
