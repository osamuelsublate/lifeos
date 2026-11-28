// Dados de exemplo da Memória (o Second Brain): a árvore de arquivos, o conteúdo das notas, as PROPRIEDADES de cada nota
// (o frontmatter, como no Obsidian), as ligações entre elas e o histórico de alterações.
// No produto real isto é uma pasta no seu computador (~/lifeos) com git: cada execução do Claude vira um commit.
import { notasGeradas } from './_volume.js';
import { entradas as DIARIO, HOJE as HOJE_DIARIO, horasTxt } from './diario.js';
import { DOMINIO_DA_PASTA } from './dominios.js';

const AGORA = Date.now();
const min = (m) => AGORA - m * 60e3;
const H = 60, D = 1440;

// ------------------------------------------------------------------ conteúdo escrito à mão (o resto sai de moldes)
const TXT = {
  'CLAUDE.md': `# LifeOS

Este é o meu sistema de vida. Você (Claude Code) opera tudo o que está nesta pasta; eu acompanho pelo painel.

## Como trabalhar aqui

- Cada pasta é uma **área** e tem o seu próprio \`CLAUDE.md\` com as regras dela. Leia-o antes de mexer na área.
- Escreva sempre em português, direto, sem enfeite.
- Guarde o que aprender: uma decisão minha vira uma linha no \`CLAUDE.md\` da área.
- **Nunca aja fora do LifeOS sem a minha aprovação**: enviar e-mail, criar evento, pagar, comprar.

## Áreas

| Pasta | O que guarda | Quem mais mexe |
| --- | --- | --- |
| [[hoje/tarefas.md]] | as tarefas do dia e o foco | você e eu |
| [[agenda/semana-48.md]] | o plano da semana e os blocos de foco | /planejar-semana |
| [[email/CLAUDE.md]] | triagem e rascunhos | /triagem-email |
| [[diario/padroes.md]] | entradas diárias e padrões | /diario |
| [[financas/2026-11.md]] | gastos, contas fixas e metas | /check-financas |
| [[habitos/2026-11.md]] | os 6 hábitos e as sequências | /revisar-habitos |
| [[treino/plano-semana-48.md]] | plano e cargas | /treino |
| [[viagens/lisboa-2027.md]] | Lisboa em março de 2027 | Vigia de passagens |

## Modelos

- Triagem e listas: Haiku. Resumos: Sonnet. Planejamento e diário: Opus, esforço alto.
- Uma execução não passa de 3% do limite semanal do plano. Se a semana passar de 80%, pare e me avise.

## Pessoas

- [[pessoas/ana.md]] · [[pessoas/dra-helena.md]]
`,
  'hoje/CLAUDE.md': `# Hoje

A lista do dia fica em [[hoje/tarefas.md]]. No máximo **7 tarefas** abertas; o que passar disso vai para a semana.

- Uma tarefa por linha, começando por verbo.
- Se a tarefa tem skill (\`/rascunho\`, \`/compras\`), anote no fim da linha.
- O foco do dia ([[hoje/foco.md]]) é uma frase só.
`,
  'hoje/tarefas.md': `# Tarefas · quinta, 26 nov

## Agora
- [ ] Revisar proposta do cliente → [[trabalho/proposta-cliente.md]]

## Depois
- [ ] Pagar boleto do condomínio (R$ 742,00, vence 30/11)
- [ ] Ligar para o dentista
- [ ] Escrever post da semana \`/rascunho\`
- [ ] Comprar presente da Ana \`/compras\`

## Feitas
- [x] Responder e-mails
- [x] Organizar documentos da viagem → [[viagens/documentos.md]]
`,
  'hoje/foco.md': `# Foco de hoje

**Fechar a proposta do cliente antes do almoço.**

O resto cabe à tarde. Dormi pouco: nada de reunião depois das 17 h.
`,
  'agenda/CLAUDE.md': `# Agenda

- Manhãs são para foco: **nada de reunião antes das 10 h**, salvo terça.
- Manhãs livres para consultas: terça e quinta.
- Blocos de foco têm 90 min e ficam em [[agenda/blocos-foco.md]].
- Criar, mover ou apagar evento no Google Agenda **exige aprovação**.
- Se dormi menos de 6 h (ver [[habitos/2026-11.md]]), reduza o volume do dia seguinte.
`,
  'agenda/semana-48.md': `# Semana 48 · 23 a 29 nov

Esboço meu, só com o que é fixo. O \`/planejar-semana\` completa com os blocos de foco.

## Compromissos fixos
- seg 10:00 · Kickoff do projeto → [[trabalho/reunioes/2026-11-24-kickoff.md]]
- qua 19:00 · Treino B
- qui 14:00 · Revisão da proposta com o cliente
- sex 18:00 · Fechamento de finanças
- sáb 11:00 · Almoço com a Ana

## Pendências
- [ ] Encaixar 3 blocos de foco
- [ ] Marcar dentista
`,
  'agenda/blocos-foco.md': `# Blocos de foco

Regras: 90 min, celular longe, uma coisa só.

| Dia | Hora | Para quê | Estado |
| --- | --- | --- | --- |
| qui 26 | 09:00 | Proposta do cliente | proposto |
| sex 27 | 14:00 | Post da semana | proposto |
| seg 30 | 09:00 | Planejamento de dezembro | proposto |

Semana 47: 3 de 3 cumpridos. O de sexta à tarde rende menos: prefira manhãs.
`,
  'email/CLAUDE.md': `# E-mail

- Tom das respostas: [[email/tom-pessoal.md]].
- Classifique em: **precisa de mim**, pessoal, trabalho, finanças, newsletters (estas, ignore).
- Rascunhe, **nunca envie sem aprovação**.
- Boletos e faturas: anote em [[financas/contas-fixas.md]].
- Escola Aurora e Imobiliária Lar sempre contam como "precisa de mim".
`,
  'email/tom-pessoal.md': `# Tom pessoal

- Cumprimento curto ("Olá, …!"), sem "Prezados".
- Frases diretas, no máximo 5 linhas.
- Agradeça uma vez só.
- Feche com disponibilidade ("é só me avisar"), sem "Atenciosamente".

Aprendido em 12 nov: não usar "Espero que esteja bem".
`,
  'email/rascunhos/imobiliaria-lar.md': `# Rascunho · Contrato do apartamento

**Para:** imobiliaria@exemplo.com.br
**Estado:** aguardando aprovação (execução #1041)

Olá, equipe da Imobiliária Lar!

Obrigado pelo envio do contrato e das instruções. Acabei de revisar o documento e está tudo certo. Vou assiná-lo ainda hoje e os envio até sexta-feira, conforme o prazo.

Qualquer outra informação que precisarem, é só me avisar.
`,
  'diario/CLAUDE.md': `# Diário

Uma nota por dia, e só uma: \`diario/AAAA-MM-DD.md\`. Ela é o diário e é o ponto de encontro do dia.

- **Reflexão:** o diário tem uma pergunta só, aberta (\"como tem sido o seu dia até agora?\"). Não dirija a escrita; às 22:30, faça o resumo do que eu escrevi sem reescrever o que eu disse.
- **O dia:** mantenha em dia o que chegou: capturas, entregas e o que foi feito. Esta parte é sua.
- **Anotações:** é o meu espaço livre. Não mexa; na triagem, pode propor virar ideia.
- Humor, sono e treino são propriedades da nota, e não texto.
- Padrões que se repetirem 3 vezes vão para [[diario/padroes.md]] e, se eu aceitar, viram ideia em \`ideias/\`.
- Nunca cite o diário em e-mails ou mensagens.
`,
  'diario/padroes.md': `# Padrões

O que o \`/diario\` encontrou ao reler as entradas.

- **Dias com treino → humor melhor** (6 de 7 nas últimas duas semanas). Ver [[treino/plano-semana-48.md]].
- **Sono abaixo de 6 h → menos foco à tarde** (4 de 5). Ver [[habitos/2026-11.md]].
- **E-mail antes das 10 h → manhã perdida** (3 de 3). Regra criada em [[agenda/CLAUDE.md]].
- Sextas rendem menos depois das 15 h.
`,
  'financas/CLAUDE.md': `# Finanças

- Categorias: moradia, mercado, transporte, saúde, lazer, assinaturas, viagem.
- Toda sexta, 18:00: fechar a semana em \`financas/AAAA-MM.md\`.
- Contas fixas em [[financas/contas-fixas.md]]. **Pagar sempre exige aprovação.**
- Meta do ano: guardar para Lisboa ([[financas/metas.md]]).
`,
  'financas/2026-11.md': `# Novembro de 2026

| Categoria | Gasto | Meta | |
| --- | --- | --- | --- |
| Moradia | R$ 2.942,00 | R$ 3.000,00 | ok |
| Mercado | R$ 1.186,40 | R$ 1.200,00 | no limite |
| Transporte | R$ 412,90 | R$ 500,00 | ok |
| Saúde | R$ 380,00 | R$ 400,00 | ok |
| Lazer | R$ 568,00 | R$ 500,00 | acima |
| Assinaturas | R$ 214,70 | R$ 220,00 | ok |

## Semana 47
- Lazer estourou por causa do show (R$ 320,00).
- Internet paga em 18/11.

## Pendente
- [ ] Condomínio · R$ 742,00 · vence 30/11 (aguardando aprovação, execução #1044)
- [ ] Fechamento da semana 48: o extrato do banco falhou (token expirado, execução #1037)
`,
  'financas/contas-fixas.md': `# Contas fixas

| Conta | Valor | Vence | Como pago |
| --- | --- | --- | --- |
| Aluguel | R$ 2.200,00 | dia 5 | débito automático |
| Condomínio Ed. Aurora | R$ 742,00 | dia 30 | boleto (aprovação) |
| Internet | R$ 119,90 | dia 18 | boleto (aprovação) |
| Energia | ~R$ 180,00 | dia 12 | débito automático |
| Academia | R$ 129,00 | dia 10 | cartão |
`,
  'financas/metas.md': `# Metas

- **Lisboa 2027:** R$ 14.000 até fevereiro. Guardado: R$ 9.350 (67%). Ver [[viagens/lisboa-2027.md]].
- Reserva: 6 meses de custo fixo. Hoje: 4,2 meses.
- Lazer: voltar para R$ 500 por mês em dezembro.
`,
  'habitos/CLAUDE.md': `# Hábitos

Os seis: **sono 7 h**, **treino**, **leitura 20 min**, **água 2 L**, **meditar 10 min**, **sem tela depois das 23 h**.

- Marco no painel; você registra em \`habitos/AAAA-MM.md\`.
- Domingo: \`/revisar-habitos\` revê as sequências em [[habitos/sequencias.md]].
- Não me cobre: só mostre o padrão.
`,
  'habitos/2026-11.md': `# Hábitos · novembro de 2026

| Dia | Sono | Treino | Leitura | Água | Meditar | Sem tela |
| --- | --- | --- | --- | --- | --- | --- |
| seg 23 | 7 h 20 | sim | sim | sim | não | sim |
| ter 24 | 5 h 40 | não | sim | sim | não | não |
| qua 25 | 6 h 10 | sim | não | sim | sim | sim |
| qui 26 | 5 h 50 | | | | | |

Sono abaixo da meta em 2 dias desta semana. Ver [[diario/padroes.md]].
`,
  'habitos/sequencias.md': `# Sequências

| Hábito | Atual | Recorde |
| --- | --- | --- |
| Água 2 L | 19 dias | 31 dias |
| Leitura 20 min | 4 dias | 22 dias |
| Treino (3 por semana) | 6 semanas | 6 semanas |
| Meditar | 1 dia | 9 dias |
| Sono 7 h | 0 dias | 12 dias |
`,
  'treino/CLAUDE.md': `# Treino

- 3 treinos por semana: A (seg), B (qua), C (sex). Corrida leve no domingo, se der.
- Aumente a carga só depois de 2 treinos fechando todas as séries.
- Dormi menos de 6 h: mantenha a carga, tire uma série.
- Cargas em [[treino/cargas.csv]].
`,
  'treino/plano-semana-48.md': `# Treino · semana 48

## A · seg 23 (feito)
- Agachamento 4×8 · 70 kg
- Supino 4×8 · 52,5 kg
- Remada 3×10 · 45 kg

## B · qua 25 (feito)
- Levantamento terra 3×5 · 90 kg
- Desenvolvimento 4×8 · 32,5 kg
- Barra fixa 3×máx (7, 6, 5)

## C · sex 27
- Agachamento frontal 3×8 · 50 kg
- Supino inclinado 3×10 · 20 kg cada
- Remada unilateral 3×10 · 22 kg

Dormiu pouco na quinta: uma série a menos em tudo na sexta.
`,
  'treino/cargas.csv': `data,exercicio,series,reps,carga_kg
2026-11-09,Agachamento,4,8,65
2026-11-09,Supino,4,8,50
2026-11-11,Levantamento terra,3,5,85
2026-11-16,Agachamento,4,8,67.5
2026-11-16,Supino,4,8,52.5
2026-11-18,Levantamento terra,3,5,87.5
2026-11-23,Agachamento,4,8,70
2026-11-23,Supino,4,8,52.5
2026-11-25,Levantamento terra,3,5,90
2026-11-25,Desenvolvimento,4,8,32.5`,
  'viagens/lisboa-2027.md': `# Lisboa · 12 a 26 de março de 2027

- **Voo:** GRU → LIS, teto de **R$ 3.600**. A Vigia de passagens olha a cada 6 h e grava em [[viagens/precos.csv]].
- **Menor preço em 30 dias:** R$ 3.480 (26 nov, −9%).
- **Hospedagem:** Alfama ou Graça, até € 90 a diária.
- **Documentos:** [[viagens/documentos.md]].
- **Dinheiro:** [[financas/metas.md]].

## Roteiro (rascunho)
- 12–18: Lisboa (Alfama, Belém, LX Factory)
- 19–21: Sintra e Cascais
- 22–26: Porto, de trem

Vai comigo: [[pessoas/ana.md]].
`,
  'viagens/precos.csv': `data,hora,companhia,escalas,preco_brl
2026-11-23,06:00,TAP,0,3820
2026-11-23,18:00,TAP,0,3790
2026-11-24,06:00,LATAM,1,3710
2026-11-24,18:00,TAP,0,3690
2026-11-25,06:00,TAP,0,3650
2026-11-25,18:00,Iberia,1,3590
2026-11-26,00:00,TAP,0,3540
2026-11-26,06:00,TAP,0,3480`,
  'viagens/documentos.md': `# Documentos da viagem

- [x] Passaporte (vale até 2031)
- [x] Seguro viagem cotado (3 opções)
- [ ] Comprar a passagem (quando ficar abaixo de R$ 3.600 por 2 buscas seguidas)
- [ ] Reservar hospedagem
`,
  'casa/compras.md': `# Lista de compras

14 itens. O \`/compras\` compara 3 mercados e monta o carrinho.

- [ ] Café (500 g)
- [ ] Leite (6)
- [ ] Ovos (30)
- [ ] Arroz integral
- [ ] Frango (2 kg)
- [ ] Banana, maçã, limão
- [ ] Azeite
- [ ] Papel toalha
- [ ] Detergente
- [ ] Presente da Ana (até R$ 200) → [[pessoas/ana.md]]
`,
  'trabalho/CLAUDE.md': `# Trabalho

- Propostas: uma página, três opções de escopo, preço no fim.
- Atas de reunião em \`trabalho/reunioes/\`, com decisões e próximos passos no topo.
- Post da semana sai às sextas; rascunho em [[trabalho/post-da-semana.md]].
- Nada daqui sai por e-mail sem eu ler.
`,
  'trabalho/proposta-cliente.md': `# Proposta · redesenho do painel

**Estado:** primeira versão pronta, revisão hoje às 14:00.

## Opções
| Opção | Escopo | Prazo | Valor |
| --- | --- | --- | --- |
| Essencial | 6 telas, 1 rodada | 3 semanas | R$ 18.000 |
| Completa | 14 telas, 2 rodadas, protótipo | 6 semanas | R$ 34.000 |
| Contínua | Completa + 3 meses de evolução | 6 semanas + 3 meses | R$ 52.000 |

## A revisar
- [ ] Trocar "entregáveis" por "o que você recebe"
- [ ] Conferir o prazo da opção Completa com a agenda de dezembro
- [x] Incluir o que foi decidido no kickoff → [[trabalho/reunioes/2026-11-24-kickoff.md]]
`,
  'trabalho/reunioes/2026-11-24-kickoff.md': `# Kickoff · 24 nov

## Decisões
- Começamos pelo painel principal, não pelo cadastro.
- Uma revisão por semana, às quintas, 14:00.

## Próximos passos
- [x] Enviar a proposta com 3 opções → [[trabalho/proposta-cliente.md]]
- [ ] Receber os acessos ao ambiente de testes
`,
  'pessoas/ana.md': `# Ana

- Aniversário: **3 de dezembro**. Presente até R$ 200 (gosta de cerâmica e de livros de fotografia).
- Vai comigo para [[viagens/lisboa-2027.md]].
- Almoço no sábado, 11:00 → [[agenda/semana-48.md]].
`,
  'pessoas/dra-helena.md': `# Dra. Helena (dentista)

- Clínica Sorriso, Rua das Flores, 120.
- Última consulta: maio de 2026. Retorno a cada 6 meses.
- Horários que funcionam: terça ou quinta de manhã → [[agenda/CLAUDE.md]].
`,
};
// o que o /planejar-semana escreve quando a execução #1042 chega em "Escrever arquivos"
const SEMANA_48_PLANO = `# Semana 48 · 23 a 29 nov

Plano montado pelo \`/planejar-semana\` (execução #1042) a partir da agenda, das tarefas e dos hábitos.

## Blocos de foco propostos
- qui 09:00 · Proposta do cliente → [[trabalho/proposta-cliente.md]]
- sex 14:00 · Post da semana
- seg 09:00 · Planejamento de dezembro

Os três eventos só entram no Google Agenda **depois da sua aprovação**. Detalhes em [[agenda/blocos-foco.md]].

## Compromissos
- seg 10:00 · Kickoff do projeto → [[trabalho/reunioes/2026-11-24-kickoff.md]]
- qua 19:00 · Treino B
- qui 14:00 · Revisão da proposta com o cliente
- sex 18:00 · Fechamento de finanças
- sáb 11:00 · Almoço com a Ana

## Ajustes
- **Quinta com menos volume:** você dormiu 5 h 50 ([[habitos/2026-11.md]]).
- 3 conflitos resolvidos: o treino de quarta passou das 18:00 para as 19:00.
- [ ] Marcar dentista (terça 10:00 está livre)
`;

// ------------------------------------------------------------------ a árvore (caminho → última alteração de reserva)
// [caminho, minutos atrás, autor ('c' = Claude, 'v' = você), via, mensagem]
const ARVORE = [
  ['CLAUDE.md', 9 * D, 'v', '', 'aviso em 80% do limite semanal'],
  ['hoje/CLAUDE.md', 20 * D, 'v', '', 'no máximo 7 tarefas abertas'],
  ['hoje/tarefas.md', 2 * H, 'v', '', 'marquei "Responder e-mails"'],
  ['hoje/foco.md', 5 * H, 'v', '', 'foco de quinta'],
  ['agenda/CLAUDE.md', 3 * D, 'c', '/diario', 'regra: nada de e-mail antes das 10 h'],
  ['agenda/semana-48.md', 5 * H, 'v', '', 'esboço da semana 48: compromissos fixos'],
  ['agenda/semana-47.md', 7 * D, 'c', '/planejar-semana', 'plano da semana 47'],
  ['agenda/semana-46.md', 14 * D, 'c', '/planejar-semana', 'plano da semana 46'],
  ['agenda/blocos-foco.md', 7 * D, 'c', '/planejar-semana', 'blocos de foco da semana 47'],
  ['agenda/aniversarios.md', 40 * D, 'v', '', 'aniversário da Ana'],
  ['email/CLAUDE.md', 12 * D, 'v', '', 'Escola Aurora sempre "precisa de mim"'],
  ['email/tom-pessoal.md', 14 * D, 'c', '/triagem-email', 'aprendido: sem "Espero que esteja bem"'],
  ['email/triagem-2026-11-26.md', 34, 'c', '/triagem-email', 'triagem de hoje: 23 e-mails, 3 precisam de você'],
  ['email/triagem-2026-11-25.md', D + 30, 'c', '/triagem-email', 'triagem de ontem: 19 e-mails'],
  ['email/rascunhos/imobiliaria-lar.md', 34, 'c', '/triagem-email', 'rascunho: contrato do apartamento'],
  ['email/rascunhos/escola-aurora.md', 34, 'c', '/triagem-email', 'rascunho: reunião de pais'],
  ['diario/CLAUDE.md', 2 * D, 'v', '', 'uma nota por dia: reflexão, o dia e anotações'],
  ['diario/padroes.md', 10 * H, 'c', '/diario', 'padrão: dias com treino → humor melhor'],
  ['financas/CLAUDE.md', 25 * D, 'v', '', 'pagar sempre exige aprovação'],
  ['financas/2026-11.md', 6 * D, 'c', '/check-financas', 'fechamento da semana 47'],
  ['financas/2026-10.md', 27 * D, 'c', '/check-financas', 'fechamento de outubro'],
  ['financas/contas-fixas.md', 8 * D, 'c', '/triagem-email', 'internet paga em 18/11'],
  ['financas/metas.md', 6 * D, 'c', '/check-financas', 'Lisboa: 67% guardado'],
  ['habitos/CLAUDE.md', 45 * D, 'v', '', 'os seis hábitos'],
  ['habitos/2026-11.md', 3 * H, 'v', '', 'sono de quinta: 5 h 50'],
  ['habitos/2026-10.md', 26 * D, 'c', '/revisar-habitos', 'fechamento de outubro'],
  ['habitos/sequencias.md', 4 * D, 'c', '/revisar-habitos', 'treino: 6 semanas seguidas (recorde)'],
  ['treino/CLAUDE.md', 33 * D, 'v', '', 'regra de aumento de carga'],
  ['treino/plano-semana-48.md', 4 * D, 'c', '/treino', 'plano da semana 48'],
  ['treino/plano-semana-47.md', 11 * D, 'c', '/treino', 'plano da semana 47'],
  ['treino/cargas.csv', D + 2 * H, 'v', '', 'treino B: terra 90 kg'],
  ['viagens/lisboa-2027.md', 213, 'c', 'Vigia de passagens', 'menor preço em 30 dias: R$ 3.480'],
  ['viagens/precos.csv', 213, 'c', 'Vigia de passagens', '+1 busca: TAP direto, R$ 3.480'],
  ['viagens/documentos.md', 4 * H, 'v', '', 'seguro viagem cotado'],
  ['casa/compras.md', 6 * H, 'v', '', 'presente da Ana na lista'],
  ['casa/compras-2026-11-24.md', 2 * D + 10, 'c', '/compras', 'carrinho de R$ 187,40 (recusado)'],
  ['casa/manutencao.md', 18 * D, 'v', '', 'trocar o filtro em janeiro'],
  ['casa/contatos.md', 60 * D, 'v', '', 'encanador e eletricista'],
  ['trabalho/CLAUDE.md', 22 * D, 'v', '', 'propostas em uma página'],
  ['trabalho/proposta-cliente.md', D + 3 * H, 'v', '', 'primeira versão com 3 opções'],
  ['trabalho/post-da-semana.md', 6 * D, 'c', '/rascunho', 'rascunho do post de 20 nov'],
  ['trabalho/reunioes/2026-11-24-kickoff.md', 2 * D + 2 * H, 'c', '/ata', 'ata do kickoff'],
  ['trabalho/reunioes/2026-11-19-planejamento.md', 7 * D + 3 * H, 'c', '/ata', 'ata do planejamento'],
  ['trabalho/reunioes/2026-11-12-retro.md', 14 * D + 3 * H, 'c', '/ata', 'ata da retrospectiva'],
  ['pessoas/ana.md', 6 * H, 'v', '', 'presente: cerâmica ou fotografia'],
  ['pessoas/dra-helena.md', 190 * D, 'v', '', 'retorno a cada 6 meses'],
];

// ------------------------------------------------------------------ as gavetas: Notas (a sua estrutura, livre) e Registros (o dado das telas)
// Artefatos, a do meio, vem de dados/artefatos.js. Toda pasta que não é registro nem artefato é sua: mora em Notas, com subpastas à vontade.
// O Zettelkasten continua dentro de Notas: a caixa de entrada (entrada/) e o estágio de cada ideia (rabisco → leitura → permanente).
export const GAVETAS = [
  ['notas', 'Notas', 'a sua estrutura: pastas e subpastas do seu jeito, e as ideias que amadurecem', ['entrada', 'ideias', 'leituras', 'pessoas', 'casa', 'trabalho', 'viagens']],
  ['registros', 'Registros', 'o dado das telas: uma nota por dia, por gasto, por treino', ['diario', 'hoje', 'agenda', 'email', 'financas', 'habitos', 'treino', 'entregas']],
];
export const gavetaDe = (pasta) => (COFRE.ligado && COFRE.gavetaDaPasta.get(pasta)) || GAVETAS.find((g) => g[0] !== 'notas' && g[3].includes(pasta))?.[0] || 'notas';

// ------------------------------------------------------------------ o cofre de verdade (com a ponte)
// `clientes/memoria.js` enche isto com o que a ponte manda (a árvore do índice, os corpos sob demanda, as ligações, o
// grafo, o git log, a lixeira, a caixa de entrada e as propostas). Sem a ponte, `ligado` fica falso e tudo abaixo segue
// com os dados de exemplo, como no protótipo.
export const COFRE = {
  ligado: false,
  /** Sobe a cada mudança no cache (quem guarda contas derivadas confere por aqui). */
  versao: 0,
  gavetaDaPasta: new Map(),
  /** caminho → { entradas: [{ c, titulo, linhas }], saidas: [{ alvo, para, quebrada, origem, linha }] } */
  ligacoes: new Map(),
  /** caminho → [{ c, linha (HTML com <mark>), nome }] (menções não ligadas, pela busca da ponte) */
  mencoes: new Map(),
  grafo: new Map(), // '1' | '0' (com ou sem as ligações de pasta) → { nos, elos }
  historico: new Map(), // caminho ('' = o cofre) → [commit]
  diffs: new Map(), // hash → [{ c, d: [linhas], mais, menos }]
  lixeira: [],
  entrada: null, // GET /api/entrada: { esperando, triadas }
  propostas: [], // GET /api/triagem
  paraRever: [], // GET /api/para-rever: as notas cujo frontmatter não passa no schema do tipo
  raiz: '~/lifeos',
};
let mapaVer = -1, mapaN = -1, MAPA = new Map();
const mapa = () => { if (mapaVer !== COFRE.versao || mapaN !== ARQUIVOS.length) { MAPA = new Map(ARQUIVOS.map((a) => [a.c, a])); mapaVer = COFRE.versao; mapaN = ARQUIVOS.length; } return MAPA; };
const RE_LINK_PROP = /^\s*!?\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]\s*$/;
/** O frontmatter como as propriedades da tela (o mesmo que `propriedadesDe` do índice da ponte). */
export function propsDeFm(fm) {
  const out = [];
  for (const [k, v] of Object.entries(fm || {})) {
    if (k.startsWith('__')) continue;
    if (Array.isArray(v)) out.push({ k, t: 'lista', v });
    else if (typeof v === 'boolean') out.push({ k, t: 'caixa', v });
    else if (typeof v === 'number') out.push({ k, t: 'numero', v });
    else if (typeof v === 'string') { const l = RE_LINK_PROP.exec(v); out.push(l ? { k, t: 'link', v: l[1].trim() } : /^\d{4}-\d{2}-\d{2}$/.test(v) ? { k, t: 'data', v } : { k, t: 'texto', v }); }
    else if (v && typeof v === 'object') out.push({ k, t: 'objeto', v });
    else out.push({ k, t: 'texto', v: v ?? '' });
  }
  return out;
}
const mesmoValor = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** As propriedades de volta para o frontmatter, guardando o valor cru de quem não mudou (a ordem é a das propriedades). */
export function fmDeProps(props, antigo = {}) {
  const fm = {};
  for (const p of props) {
    const era = antigo[p.k], deEra = era === undefined ? null : propsDeFm({ [p.k]: era })[0];
    if (deEra && deEra.t === p.t && mesmoValor(deEra.v, p.v)) { fm[p.k] = era; continue; }
    fm[p.k] = p.t === 'lista' ? [...(p.v || [])] : p.t === 'link' && !p.href ? (p.v ? `[[${p.v}]]` : '') : p.t === 'caixa' ? !!p.v : p.t === 'numero' ? (p.v === '' ? null : Number(p.v)) : p.v;
  }
  return fm;
}
export const ESTAGIOS = { rabisco: ['Rabisco', 'anotado na hora, ainda cru'], leitura: ['Leitura', 'o que tirei de um livro, artigo ou vídeo'], permanente: ['Permanente', 'a ideia lapidada, com as minhas palavras'] };
export const HOJE = '2026-11-26';
const META = {}; // caminho → [tipo, tags, propriedades do assunto] das notas desta seção
const idc = (nome) => `ideias/${nome}.md`;
const wl = (...cs) => cs.map((c) => `[[${c}]]`).join(' · ');

// [título (uma afirmação), minutos atrás, autor, via, o texto, tags, o que sustenta, com o que liga, nasceu de, estágio]
const IDEIAS = [
  ['Dias com treino melhoram meu humor', 10 * H, 'v', '', 'Nos dias em que treino, eu descrevo o dia com palavras melhores, mesmo quando o trabalho foi pesado. O que conta é ter feito, e não o treino ter sido bom.', ['humor', 'treino'],
    ['diario/padroes.md', 'diario/2026-11-25.md'], ['Sono curto pede treino leve, não folga', 'Sequência longa vale mais que dia perfeito'], 'diario/padroes.md'],
  ['Reunião antes das 10 h custa o dia', 3 * D, 'v', '', 'Quando a primeira coisa do dia é uma reunião, eu só volto a pensar direito depois do almoço. As duas horas mais limpas que eu tenho são as primeiras, e elas não voltam.', ['foco', 'agenda'],
    ['agenda/CLAUDE.md', 'agenda/blocos-foco.md'], ['E-mail de manhã rouba a melhor hora', 'Bloco de foco só funciona com o celular longe'], 'agenda/blocos-foco.md'],
  ['Bloco de foco só funciona com o celular longe', 5 * D, 'v', '', 'Com o celular na mesa eu olho para ele a cada dez minutos, mesmo virado para baixo. Em outro cômodo, o bloco de duas horas rende como quatro.', ['foco', 'habitos'],
    ['habitos/2026-11.md', 'agenda/blocos-foco.md'], ['Reunião antes das 10 h custa o dia'], 'leituras/Trabalho focado.md'],
  ['Sono curto pede treino leve, não folga', 2 * D, 'c', '/triagem', 'Depois de uma noite ruim, cortar o treino inteiro me deixa pior. O que funciona é manter a sessão e tirar volume: uma série a menos, a mesma carga.', ['sono', 'treino'],
    ['treino/plano-semana-48.md', 'habitos/2026-11.md'], ['Dias com treino melhoram meu humor', 'Escrever à noite esvazia a cabeça para dormir'], 'leituras/Por que nós dormimos.md'],
  ['E-mail de manhã rouba a melhor hora', 3 * D, 'v', '', 'Abrir a caixa antes das 10 h me põe para reagir ao que os outros querem. Quando eu começo pelo que é meu, o e-mail das 11 h leva metade do tempo.', ['foco', 'email'],
    ['agenda/CLAUDE.md', 'email/CLAUDE.md'], ['Reunião antes das 10 h custa o dia', 'Delegar a triagem vale mais que delegar a resposta'], 'agenda/CLAUDE.md'],
  ['Planejar a semana no domingo tira peso da segunda', 8 * D, 'v', '', 'Segunda de manhã sem plano eu gasto uma hora só decidindo por onde começar. Com o plano pronto no domingo à noite, eu sento e faço.', ['agenda', 'planejamento'],
    ['agenda/semana-48.md', 'agenda/semana-47.md'], ['Reunião antes das 10 h custa o dia'], 'agenda/semana-47.md'],
  ['Proposta boa cabe em uma página', 22 * D, 'v', '', 'Quando a proposta passa de uma página, é porque eu ainda não decidi o que estou propondo. Cortar até caber me obriga a escolher.', ['trabalho', 'escrita'],
    ['trabalho/CLAUDE.md', 'trabalho/proposta-cliente.md'], ['Três opções decidem mais rápido que uma'], 'trabalho/CLAUDE.md'],
  ['Três opções decidem mais rápido que uma', D + 3 * H, 'v', '', 'Com uma opção só, o cliente discute se quer ou não. Com três, ele discute qual. A do meio quase sempre ganha, então é nela que eu ponho o que eu faria.', ['trabalho', 'decisao'],
    ['trabalho/proposta-cliente.md', 'trabalho/reunioes/2026-11-24-kickoff.md'], ['Proposta boa cabe em uma página'], 'trabalho/proposta-cliente.md'],
  ['Gasto pequeno e repetido pesa mais que o grande', 6 * D, 'c', '/triagem', 'O show de R$ 320 eu lembro e compenso. O café de R$ 14 por dia eu não vejo, e no fim do mês ele é maior que o show.', ['financas'],
    ['financas/2026-11.md', 'financas/2026-10.md'], ['Meta com data e valor anda; meta vaga não'], 'financas/2026-11.md'],
  ['Meta com data e valor anda; meta vaga não', 6 * D, 'v', '', '"Guardar para viajar" ficou parado um ano. "R$ 14.000 até fevereiro para Lisboa" anda todo mês, porque dá para ver quanto falta.', ['financas', 'metas'],
    ['financas/metas.md', 'viagens/lisboa-2027.md'], ['Gasto pequeno e repetido pesa mais que o grande', 'Sequência longa vale mais que dia perfeito'], 'financas/metas.md'],
  ['Hábito novo precisa de gancho em um antigo', 62 * D, 'v', '', 'Meditar "quando der" nunca aconteceu. Meditar logo depois do café acontece quase todo dia, porque o café já acontece sozinho.', ['habitos'],
    ['habitos/sequencias.md', 'habitos/CLAUDE.md'], ['Sequência longa vale mais que dia perfeito', 'Bloco de foco só funciona com o celular longe'], 'leituras/Hábitos atômicos.md'],
  ['Sequência longa vale mais que dia perfeito', 365 * D, 'v', '', 'Um dia com os seis hábitos seguido de três dias sem nenhum vale menos que dez dias com quatro. O que eu quero proteger é a sequência, e não a nota do dia.', ['habitos'],
    ['habitos/sequencias.md', 'habitos/2026-10.md'], ['Hábito novo precisa de gancho em um antigo', 'Dias com treino melhoram meu humor'], 'habitos/sequencias.md'],
  ['Escrever à noite esvazia a cabeça para dormir', 12 * D, 'v', '', 'Quando eu respondo as três perguntas do diário, eu paro de repassar o dia na cama. Nos dias em que pulo, demoro mais para dormir.', ['sono', 'diario'],
    ['diario/CLAUDE.md', 'diario/padroes.md'], ['Sono curto pede treino leve, não folga'], 'diario/padroes.md'],
  ['Delegar a triagem vale mais que delegar a resposta', 6 * D, 'v', '', 'O que me cansava no e-mail era decidir o que merecia resposta, e não escrever. Com a triagem feita, responder três mensagens leva dez minutos.', ['email', 'trabalho'],
    ['trabalho/post-da-semana.md', 'email/CLAUDE.md'], ['E-mail de manhã rouba a melhor hora'], 'trabalho/post-da-semana.md'],
  ['Presente bom vem do que a pessoa disse sem pedir', 6 * H, 'v', '', 'Os presentes que mais acertaram saíram de uma frase solta meses antes. Por isso eu anoto o que as pessoas comentam, na nota de cada uma.', ['pessoas'],
    ['pessoas/ana.md', 'agenda/aniversarios.md'], [], 'pessoas/ana.md'],
  // dois rabiscos que repetem ideias já escritas: a triagem propõe juntar
  ['Responder e-mail cedo estraga a manhã', D + 2 * H, 'v', '', 'Respondi e-mail antes do café e a manhã inteira virou reação.', ['email'], [], [], '', 'rabisco'],
  ['Meta precisa de número', 4 * D, 'v', '', 'Sem número a meta não anda. Ver a de Lisboa.', ['metas'], [], [], '', 'rabisco'],
];
for (const [nome, q, autor, via, txt, tags, sustenta, liga, de, est = 'permanente'] of IDEIAS) {
  const c = idc(nome);
  TXT[c] = `# ${nome}\n\n${txt}\n${sustenta.length ? `\n**O que sustenta:** ${wl(...sustenta)}\n` : ''}${liga.length ? `\n**Liga com:** ${wl(...liga.map(idc))}\n` : ''}`;
  ARVORE.push([c, q, autor, via, est === 'rabisco' ? 'rabisco' : via ? 'nota permanente proposta na triagem e aceita' : 'ideia lapidada']);
  META[c] = ['ideia', ['ideia', ...tags], [['estagio', 'texto', est], ...(de ? [['nasceu_de', 'link', de]] : [])]];
}
// notas de entrada: índices de um assunto, que só apontam para as outras
const INDICES = [
  ['Índice de energia e foco', 2 * D, 'Por onde entrar no que eu sei sobre render bem durante o dia.', ['foco', 'sono'],
    [['Manhãs', ['Reunião antes das 10 h custa o dia', 'E-mail de manhã rouba a melhor hora', 'Bloco de foco só funciona com o celular longe']], ['Corpo', ['Dias com treino melhoram meu humor', 'Sono curto pede treino leve, não folga', 'Escrever à noite esvazia a cabeça para dormir']]]],
  ['Índice de trabalho e decisões', 6 * D, 'O que eu aprendi sobre propor, decidir e delegar.', ['trabalho'],
    [['Propor', ['Proposta boa cabe em uma página', 'Três opções decidem mais rápido que uma']], ['Organizar', ['Planejar a semana no domingo tira peso da segunda', 'Delegar a triagem vale mais que delegar a resposta']]]],
  ['Índice de dinheiro e hábitos', 6 * D, 'O que faz uma meta ou um hábito andar de verdade.', ['financas', 'habitos'],
    [['Dinheiro', ['Gasto pequeno e repetido pesa mais que o grande', 'Meta com data e valor anda; meta vaga não']], ['Hábitos', ['Hábito novo precisa de gancho em um antigo', 'Sequência longa vale mais que dia perfeito']]]],
];
for (const [nome, q, txt, tags, grupos] of INDICES) {
  const c = idc(nome);
  TXT[c] = `# ${nome}\n\n${txt} Esta nota não tem ideia própria: ela só aponta para as outras.\n\n${grupos.map(([g, ns]) => `## ${g}\n${ns.map((n) => `- [[${idc(n)}]]`).join('\n')}`).join('\n\n')}\n`;
  ARVORE.push([c, q, 'c', '/triagem', 'nota de entrada atualizada']);
  META[c] = ['indice', ['indice', ...tags], [['estagio', 'texto', 'permanente'], ['notas', 'numero', grupos.reduce((s, g) => s + g[1].length, 0)]]];
}
// notas de leitura: o que tirei de um livro, artigo ou vídeo, com as minhas palavras
const LEITURAS = [
  ['Trabalho focado', 40 * D, 'Cal Newport', 'livro', '2026-10-12', 4, ['foco'], [['Trabalho que exige cabeça precisa de blocos longos e sem interrupção.', 'Bloco de foco só funciona com o celular longe'], ['A manhã é o melhor bloco que eu tenho; não vale gastar com reunião.', 'Reunião antes das 10 h custa o dia'], ['E-mail é trabalho raso: tem hora marcada, e não a primeira.', 'E-mail de manhã rouba a melhor hora']]],
  ['Hábitos atômicos', 70 * D, 'James Clear', 'livro', '2026-09-14', 5, ['habitos'], [['Empilhar o hábito novo em cima de um que já acontece.', 'Hábito novo precisa de gancho em um antigo'], ['Nunca falhar dois dias seguidos importa mais que o dia perfeito.', 'Sequência longa vale mais que dia perfeito']]],
  ['Por que nós dormimos', 15 * D, 'Matthew Walker', 'livro', '2026-11-10', 4, ['sono'], [['Noite curta derruba humor e força no dia seguinte; o corpo pede menos carga, e não zero.', 'Sono curto pede treino leve, não folga'], ['Descarregar a cabeça antes de deitar encurta o tempo para dormir.', 'Escrever à noite esvazia a cabeça para dormir']]],
  ['Como tomar notas inteligentes', 9 * D, 'Sönke Ahrens', 'livro', '', 0, ['notas'], [['Uma ideia por nota, escrita com as minhas palavras.', ''], ['A nota vale pelas ligações, e não pela pasta.', ''], ['Rabisco é para ser processado e jogado fora.', '']]],
];
for (const [nome, q, autor, fonte, fim, nota, tags, pontos] of LEITURAS) {
  const c = `leituras/${nome}.md`;
  TXT[c] = `# ${nome}\n\n${autor} · ${fonte}${fim ? '' : ' · ainda lendo'}\n\n## O que eu tirei\n${pontos.map(([p, i]) => `- ${p}${i ? ` → [[${idc(i)}]]` : ''}`).join('\n')}\n${fim ? '' : '\n> [!note] Ainda sem notas permanentes\n> Quando terminar, a triagem propõe as ideias que saem daqui.\n'}`;
  ARVORE.push([c, q, 'v', '', fim ? 'nota de leitura fechada' : 'anotações do capítulo 3']);
  META[c] = ['leitura', ['leitura', ...tags], [['estagio', 'texto', 'leitura'], ['autor', 'texto', autor], ['fonte', 'texto', fonte], ...(fim ? [['terminei', 'data', fim], ['nota', 'numero', nota]] : [['lendo', 'caixa', true]])]];
}
// a caixa de entrada: o que foi capturado sem pensar onde vai, com a sugestão de destino do Claude
// destino: tarefa · registro (uma linha num registro: gasto, treino) · ideia (rabisco em ideias/) · juntar (a uma nota que já existe) · descartar
export const CAPTURAS = [
  { nome: 'Ligar para o encanador', q: 4 * H + 20, formato: 'texto', origem: 'celular', txt: 'Ligar para o encanador sobre o vazamento da pia', destino: 'tarefa', porque: 'Começa com um verbo e depende de você. O contato do Seu Jorge está em casa/contatos.', alvo: 'casa/contatos.md' },
  { nome: 'Almoço com a Ana', q: 95, formato: 'texto', origem: 'app', txt: 'Almoço com a Ana na Cantina da Praça: R$ 86', destino: 'registro', porque: 'Tem valor e lugar: é um gasto de Restaurantes em novembro.', alvo: 'financas/2026-11.md', linha: '- 26/11 · Cantina da Praça (almoço com a Ana) · Restaurantes · R$ 86,00' },
  { nome: 'E-mail antes do café', q: 15 * H, formato: 'áudio', origem: 'celular', dur: '0:24', txt: 'Percebi que quando eu respondo e-mail antes do café a manhã inteira vira reação. Hoje só abri a caixa às onze e rendeu muito mais.', destino: 'juntar', porque: 'É a mesma ideia de uma nota permanente sua, com um exemplo novo (hoje, 11 h).', alvo: idc('E-mail de manhã rouba a melhor hora') },
  { nome: 'Artigo sobre sono e memória', q: 19 * H, formato: 'link', origem: 'navegador', txt: 'https://exemplo.org/sono-e-memoria', extra: 'Artigo: como o sono consolida o que você estudou no dia', destino: 'ideia', porque: 'É leitura sobre sono: vira rabisco em ideias/, ligado a "Por que nós dormimos".', alvo: 'leituras/Por que nós dormimos.md' },
  { nome: 'Nota da farmácia', q: 2 * D + 3 * H, formato: 'foto', origem: 'celular', txt: 'Foto de uma nota fiscal: Drogaria Central, 24/11, R$ 42,90 (protetor solar e vitamina D).', destino: 'registro', porque: 'É um comprovante de gasto: Saúde, em novembro.', alvo: 'financas/2026-11.md', linha: '- 24/11 · Drogaria Central · Saúde · R$ 42,90' },
  { nome: 'Revisão semanal andando', q: 2 * D + 6 * H, formato: 'texto', origem: 'app', txt: 'Ideia: fazer a revisão da semana andando, sem tela, só com o áudio ligado', destino: 'ideia', porque: 'É uma ideia sua, ainda crua: vira rabisco em ideias/ para lapidar depois.', alvo: idc('Planejar a semana no domingo tira peso da segunda') },
  { nome: 'Ana quer aprender cerâmica', q: 3 * D + 2 * H, formato: 'texto', origem: 'celular', txt: 'A Ana comentou que quer aprender cerâmica', destino: 'juntar', porque: 'É sobre a Ana e ajuda no presente do dia 3: entra na nota dela.', alvo: 'pessoas/ana.md' },
  { nome: 'Treino de domingo', q: 4 * D + 5 * H, formato: 'áudio', origem: 'celular', dur: '0:11', txt: 'Treino de hoje: terra noventa e dois e meio, três de cinco, senti leve.', destino: 'registro', porque: 'É uma carga de treino: entra como linha em treino/cargas.', alvo: 'treino/cargas.csv', linha: '2026-11-22,levantamento terra,3,5,92.5' },
  { nome: 'Senha do wifi', q: 3 * D + 9 * H, formato: 'texto', origem: 'celular', txt: 'senha do wifi da visita??', destino: 'descartar', porque: 'Lembrete solto de 3 dias atrás, sem contexto. Parece já resolvido.', alvo: '' },
];
for (const k of CAPTURAS) {
  k.c = `entrada/${k.nome}.md`;
  TXT[k.c] = `# ${k.nome}\n\n${k.formato === 'link' ? `${k.extra}\n\n${k.txt}` : k.txt}\n`;
  ARVORE.push([k.c, k.q, 'v', '', `captura (${k.formato})`]);
  META[k.c] = ['captura', ['captura'], [['estagio', 'texto', 'rabisco'], ['formato', 'texto', k.formato + (k.dur ? ` (${k.dur}, transcrito)` : k.formato === 'foto' ? ' (descrita)' : '')], ['origem', 'texto', k.origem], ['triada', 'caixa', false]]];
}
// o diário: UMA nota por dia (`diario/AAAA-MM-DD.md`), que é a entrada do diário e o ponto de encontro do dia ao mesmo tempo:
// Reflexão (perguntas e respostas) · O dia (capturas, entregas, o que foi feito) · Anotações. O texto é montado ao vivo em
// dados/cofre.js; aqui ficam o lugar na árvore e as propriedades (humor, sono e treino são propriedades, e não texto).
const DSEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diasAtras = (d) => Math.round((new Date(HOJE_DIARIO + 'T12:00:00Z') - new Date(d + 'T12:00:00Z')) / 864e5);
const tagTema = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-');
{ // hoje: a reflexão ainda está aberta (o /diario fecha o dia às 22:30)
  const c = `diario/${HOJE_DIARIO}.md`;
  TXT[c] = `# ${HOJE_DIARIO}\n`;
  ARVORE.push([c, 30, 'c', 'Nota do dia', 'o dia até agora: capturas e entregas']);
  META[c] = ['diario', ['diario'], [['data', 'data', HOJE_DIARIO], ['humor', 'numero', 3], ['sono', 'texto', '5 h 50'], ['treinou', 'caixa', false], ['respondido', 'caixa', false], ['capturas', 'numero', 0], ['entregas', 'numero', 0], ['padroes', 'link', 'diario/padroes.md']]];
}
for (const e of DIARIO) {
  const c = `diario/${e.data}.md`, k = diasAtras(e.data);
  TXT[c] = `# ${e.data}\n`;
  ARVORE.push([c, (k - 1) * D + 10 * H, 'c', '/diario', `${DSEM[new Date(e.data + 'T12:00:00Z').getUTCDay()]}: ${e.titulo.toLowerCase()}`]);
  META[c] = ['diario', ['diario', ...e.temas.map(tagTema)], [['data', 'data', e.data], ['humor', 'numero', e.humor], ['sono', 'texto', horasTxt(e.sono)], ['treinou', 'caixa', e.treinou], ['respondido', 'caixa', true], ['capturas', 'numero', 0], ['entregas', 'numero', 0], ['padroes', 'link', 'diario/padroes.md']]];
}
TXT['ideias/CLAUDE.md'] = `# Ideias (Zettelkasten)

Aqui não há subpastas. Cada nota é **uma ideia**, o título é uma afirmação e a nota vale pelo que ela liga.

- Rabisco entra pela caixa de entrada. Você (Claude) **propõe**: lapidar, ligar, juntar. Eu aceito, ajusto ou descarto.
- Nota permanente: curta, na primeira pessoa, com **o que sustenta** (os registros) e **com o que liga** (outras ideias).
- Nunca reescreva uma nota permanente minha sem me mostrar antes: mande para a triagem.
- Notas de entrada (\`tipo: indice\`) só apontam para as outras. Atualize quando uma ideia nova couber no assunto.
- Leituras ficam em \`leituras/\`; as ideias que saem delas vêm para cá, com \`nasceu_de\`.
`;
ARVORE.push(['ideias/CLAUDE.md', 20 * D, 'v', '', 'regras do Zettelkasten']);
// duas notas de referência que ninguém cita: a triagem as mostra como "soltas"
TXT['casa/garantias.md'] = `# Garantias\n\n| O quê | Até | Onde está a nota |\n| --- | --- | --- |\n| Geladeira | março de 2028 | e-mail da loja |\n| Máquina de lavar | agosto de 2027 | gaveta do escritório |\n| Filtro de água | janeiro de 2027 | caixa do filtro |\n`;
ARVORE.push(['casa/garantias.md', 75 * D, 'v', '', 'garantia da geladeira']);
META['casa/garantias.md'] = ['lista', ['casa', 'garantias'], [['proxima_a_vencer', 'data', '2027-01-15']]];
TXT['trabalho/ideias-de-post.md'] = `# Ideias de post\n\n- O que muda quando a triagem do e-mail não é mais minha\n- Três opções: por que a do meio ganha\n- Planejar a semana no domingo, em 20 minutos\n- O que eu parei de medir\n`;
ARVORE.push(['trabalho/ideias-de-post.md', 33 * D, 'v', '', 'mais duas ideias']);
META['trabalho/ideias-de-post.md'] = ['lista', ['trabalho', 'post'], [['ideias', 'numero', 4]]];

// ------------------------------------------------------------------ moldes para o que não foi escrito à mão
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
function molde(c) {
  const nome = c.split('/').pop().replace(/\.(md|csv)$/, '');
  const d = /(\d{4})-(\d{2})-(\d{2})/.exec(nome);
  const dia = d ? `${DIAS[new Date(+d[1], +d[2] - 1, +d[3]).getDay()]}, ${+d[3]} nov` : '';
  if (c.startsWith('email/triagem')) return `# Triagem · ${dia}\n\n| Grupo | E-mails |\n| --- | --- |\n| Precisa de você | 3 |\n| Pessoal | 6 |\n| Trabalho | 9 |\n| Finanças | 2 |\n| Newsletters (ignoradas) | 3 |\n\n## Precisa de você\n- Imobiliária Lar · contrato do apartamento → [[email/rascunhos/imobiliaria-lar.md]]\n- Escola Aurora · reunião de pais → [[email/rascunhos/escola-aurora.md]]\n- Cliente · horário da revisão de quinta\n\nRegras em [[email/CLAUDE.md]].\n`;
  if (c === 'email/rascunhos/escola-aurora.md') return `# Rascunho · Reunião de pais\n\n**Para:** secretaria@escolaaurora.exemplo\n**Estado:** enviado ontem (execução #1046, aprovado com edição)\n\nOlá!\n\nConfirmo a presença na reunião de pais de quinta, 3 de dezembro, às 19 h.\n\nObrigado pelo aviso.\n`;
  if (c.startsWith('agenda/semana-')) return `# Semana ${nome.split('-')[1]}\n\nPlano montado pelo \`/planejar-semana\`.\n\n## Blocos de foco\n- ter 09:00 · Proposta (cumprido)\n- qui 09:00 · Post da semana (cumprido)\n- sex 14:00 · Finanças (cumprido)\n\n## Resultado\n3 de 3 blocos cumpridos. Detalhes em [[agenda/blocos-foco.md]].\n`;
  if (c === 'agenda/aniversarios.md') return `# Aniversários\n\n| Quem | Quando |\n| --- | --- |\n| Ana | 3 de dezembro |\n| Mãe | 14 de janeiro |\n| Rafa | 22 de fevereiro |\n\nPresente da Ana: ver [[pessoas/ana.md]].\n`;
  if (c.startsWith('financas/2026-')) return `# Outubro de 2026\n\n| Categoria | Gasto | Meta |\n| --- | --- | --- |\n| Moradia | R$ 2.942,00 | R$ 3.000,00 |\n| Mercado | R$ 1.104,80 | R$ 1.200,00 |\n| Transporte | R$ 468,30 | R$ 500,00 |\n| Lazer | R$ 472,00 | R$ 500,00 |\n\nMês dentro da meta. Guardado para Lisboa: R$ 1.400 ([[financas/metas.md]]).\n`;
  if (c.startsWith('habitos/2026-')) return `# Hábitos · outubro de 2026\n\nMédia do mês: 4,1 de 6 hábitos por dia. Melhor semana: 12 a 18 (5,2).\n\nSequências em [[habitos/sequencias.md]].\n`;
  if (c.startsWith('treino/plano-')) return `# Treino · semana ${nome.split('-').pop()}\n\n- A · seg · Agachamento 4×8 · 67,5 kg (feito)\n- B · qua · Levantamento terra 3×5 · 87,5 kg (feito)\n- C · sex · Agachamento frontal 3×8 · 47,5 kg (feito)\n\nTodas as séries fechadas: carga sobe na semana seguinte. Ver [[treino/cargas.csv]].\n`;
  if (c.startsWith('casa/compras-')) return `# Carrinho · ${dia}\n\nMercado Bom Dia · **R$ 187,40** · 14 itens. Lista em [[casa/compras.md]].\n\nRecusado por você: nada foi comprado.\n`;
  if (c === 'casa/manutencao.md') return `# Manutenção da casa\n\n- [ ] Trocar o filtro de água (janeiro)\n- [ ] Revisar o ar-condicionado (antes do verão)\n- [x] Dedetização (setembro)\n\nContatos em [[casa/contatos.md]].\n`;
  if (c === 'casa/contatos.md') return `# Contatos da casa\n\n| Serviço | Quem |\n| --- | --- |\n| Encanador | Seu Jorge |\n| Eletricista | Marcos |\n| Portaria | Ed. Aurora, ramal 9 |\n`;
  if (c === 'trabalho/post-da-semana.md') return `# Post da semana (rascunho)\n\n**Tema:** o que aprendi deixando um agente cuidar da minha caixa de entrada por um mês.\n\n1. A triagem economiza mais tempo do que a resposta.\n2. Aprovar é mais rápido do que escrever.\n3. O tom só ficou bom depois de 3 correções minhas.\n\nRegras em [[trabalho/CLAUDE.md]].\n`;
  if (c.startsWith('trabalho/reunioes/')) return `# Reunião · ${dia}\n\n## Decisões\n- Prioridade da quinzena: fechar a proposta.\n\n## Próximos passos\n- [x] Rascunhar as 3 opções de escopo → [[trabalho/proposta-cliente.md]]\n- [ ] Revisar prazos de dezembro\n`;
  return `# ${nome}\n\nNota do LifeOS.\n`;
}

// ------------------------------------------------------------------ histórico (commits), do mais novo para o mais velho
// arquivos: [caminho, linhas do diff ('+', '-' ou ' ' na frente)]
export const COMMITS = [
  { h: 'a41f9c2', q: 34, autor: 'c', via: '/triagem-email', exec: '1041', msg: 'triagem de hoje: 23 e-mails, 3 precisam de você', arqs: [
    ['email/triagem-2026-11-26.md', ['+# Triagem · quinta, 26 nov', '+', '+| Precisa de você | 3 |', '+| Pessoal | 6 |', '+| Trabalho | 9 |']],
    ['email/rascunhos/imobiliaria-lar.md', ['+# Rascunho · Contrato do apartamento', '+**Estado:** aguardando aprovação (execução #1041)', '+', '+Olá, equipe da Imobiliária Lar!']],
  ] },
  { h: '7be02d1', q: 94, autor: 'c', via: 'Resumo do dia', exec: '1040', msg: 'resumo de quinta publicado em Entregas', arqs: [
    ['diario/2026-11-26.md', [' ## O dia', ' ### Entregas que chegaram', '+- Seu resumo de quinta, 26 de novembro (4 compromissos, prazo da proposta às 15:00 e chuva à tarde)']],
  ] },
  { h: '3c9d8e7', q: 2 * H, autor: 'v', via: '', msg: 'marquei "Responder e-mails"', arqs: [
    ['hoje/tarefas.md', [' ## Feitas', '-- [ ] Responder e-mails', '+- [x] Responder e-mails', ' - [x] Organizar documentos da viagem']],
  ] },
  { h: 'e15a770', q: 3 * H, autor: 'v', via: '', msg: 'sono de quinta: 5 h 50', arqs: [
    ['habitos/2026-11.md', [' | qua 25 | 6 h 10 | sim | não | sim | sim | sim |', '+| qui 26 | 5 h 50 | | | | | |']],
  ] },
  { h: '9d2b4f0', q: 213, autor: 'c', via: 'Vigia de passagens', exec: '1039', msg: 'menor preço em 30 dias: R$ 3.480', arqs: [
    ['viagens/precos.csv', [' 2026-11-26,00:00,TAP,0,3540', '+2026-11-26,06:00,TAP,0,3480']],
    ['viagens/lisboa-2027.md', ['-- **Menor preço em 30 dias:** R$ 3.540 (26 nov).', '+- **Menor preço em 30 dias:** R$ 3.480 (26 nov, −9%).']],
  ] },
  { h: '5f7c1aa', q: 4 * H, autor: 'v', via: '', msg: 'seguro viagem cotado', arqs: [
    ['viagens/documentos.md', ['-- [ ] Seguro viagem', '+- [x] Seguro viagem cotado (3 opções)']],
  ] },
  { h: 'c80e3b5', q: 5 * H, autor: 'v', via: '', msg: 'esboço da semana 48 e foco de quinta', arqs: [
    ['agenda/semana-48.md', ['+# Semana 48 · 23 a 29 nov', '+', '+## Compromissos fixos', '+- seg 10:00 · Kickoff do projeto', '+- qui 14:00 · Revisão da proposta com o cliente']],
    ['hoje/foco.md', ['-**Preparar a revisão de quinta.**', '+**Fechar a proposta do cliente antes do almoço.**']],
  ] },
  { h: '1b6e9d3', q: 6 * H, autor: 'v', via: '', msg: 'presente da Ana na lista', arqs: [
    ['casa/compras.md', [' - [ ] Detergente', '+- [ ] Presente da Ana (até R$ 200)']],
    ['pessoas/ana.md', ['+- Aniversário: **3 de dezembro**. Presente até R$ 200 (gosta de cerâmica e de livros de fotografia).']],
  ] },
  { h: '84a2c6e', q: 10 * H, autor: 'c', via: '/diario', exec: '1038', msg: 'entrada de quarta e padrão: dias com treino → humor melhor', arqs: [
    ['diario/2026-11-25.md', ['+## Reflexão', '+**Você fechou a proposta do cliente hoje, depois de três dias adiando. O que destravou?**', '+Parar de tentar deixar perfeita. Mandei a versão de ontem com dois ajustes e pronto.', '+', '+## Resumo do Claude', '+Dia produtivo com pouco sono (5 h 40).']],
    ['diario/padroes.md', ['-- **Dias com treino → humor melhor** (5 de 6).', '+- **Dias com treino → humor melhor** (6 de 7 nas últimas duas semanas).']],
  ] },
  { h: 'd3f5b81', q: D + 30, autor: 'c', via: '/triagem-email', exec: '1046', msg: 'triagem de ontem e rascunho para a Escola Aurora (enviado com a sua edição)', arqs: [
    ['email/triagem-2026-11-25.md', ['+# Triagem · quarta, 25 nov', '+| Precisa de você | 2 |']],
    ['email/rascunhos/escola-aurora.md', ['-Confirmo presença na reunião.', '+Confirmo a presença na reunião de pais de quinta, 3 de dezembro, às 19 h.']],
  ] },
  { h: '2ac94e6', q: D + 2 * H, autor: 'v', via: '', msg: 'treino B: terra 90 kg', arqs: [
    ['treino/cargas.csv', [' 2026-11-23,Supino,4,8,52.5', '+2026-11-25,Levantamento terra,3,5,90', '+2026-11-25,Desenvolvimento,4,8,32.5']],
  ] },
  { h: '6e0d7f4', q: D + 3 * H, autor: 'v', via: '', msg: 'proposta: primeira versão com 3 opções', arqs: [
    ['trabalho/proposta-cliente.md', ['+| Essencial | 6 telas, 1 rodada | 3 semanas | R$ 18.000 |', '+| Completa | 14 telas, 2 rodadas, protótipo | 6 semanas | R$ 34.000 |', '+| Contínua | Completa + 3 meses de evolução | 6 semanas + 3 meses | R$ 52.000 |']],
  ] },
  { h: 'b7193ad', q: D + 10 * H, autor: 'c', via: '/diario', msg: 'entrada de terça', arqs: [
    ['diario/2026-11-24.md', ['+## Reflexão', '+**A corrida leve de hoje saiu mais lenta que a da semana passada. Como estava o corpo?**', '+Pesado. Dormi tarde vendo série e acordei no automático.']],
  ] },
  { h: 'f02c8b9', q: 2 * D + 10, autor: 'c', via: '/compras', exec: '1047', msg: 'carrinho de R$ 187,40 (recusado por você)', arqs: [
    ['casa/compras-2026-11-24.md', ['+# Carrinho · terça, 24 nov', '+Mercado Bom Dia · **R$ 187,40** · 14 itens.', '+Recusado por você: nada foi comprado.']],
  ] },
  { h: '4d8a1c7', q: 2 * D + 2 * H, autor: 'c', via: '/ata', msg: 'ata do kickoff', arqs: [
    ['trabalho/reunioes/2026-11-24-kickoff.md', ['+# Kickoff · 24 nov', '+## Decisões', '+- Começamos pelo painel principal, não pelo cadastro.', '+- Uma revisão por semana, às quintas, 14:00.']],
  ] },
  { h: '90b6e2f', q: 3 * D, autor: 'c', via: '/diario', msg: 'regra nova na agenda: nada de e-mail antes das 10 h', arqs: [
    ['agenda/CLAUDE.md', [' - Manhãs são para foco: **nada de reunião antes das 10 h**, salvo terça.', '+- E-mail só depois das 10 h (padrão do diário: 3 de 3 manhãs perdidas).']],
    ['diario/padroes.md', ['+- **E-mail antes das 10 h → manhã perdida** (3 de 3). Regra criada em agenda/CLAUDE.md.']],
  ] },
  { h: 'aa51d08', q: 4 * D, autor: 'c', via: '/revisar-habitos', msg: 'sequências: treino bateu o recorde (6 semanas)', arqs: [
    ['habitos/sequencias.md', ['-| Treino (3 por semana) | 5 semanas | 5 semanas |', '+| Treino (3 por semana) | 6 semanas | 6 semanas |']],
    ['treino/plano-semana-48.md', ['+# Treino · semana 48', '+## A · seg 23', '+- Agachamento 4×8 · 70 kg']],
  ] },
  { h: '37c0f5e', q: 6 * D, autor: 'c', via: '/check-financas', msg: 'fechamento da semana 47: lazer acima da meta', arqs: [
    ['financas/2026-11.md', ['-| Lazer | R$ 248,00 | R$ 500,00 | ok |', '+| Lazer | R$ 568,00 | R$ 500,00 | acima |', '+- Lazer estourou por causa do show (R$ 320,00).']],
    ['financas/metas.md', ['-- **Lisboa 2027:** R$ 14.000 até fevereiro. Guardado: R$ 8.900 (64%).', '+- **Lisboa 2027:** R$ 14.000 até fevereiro. Guardado: R$ 9.350 (67%).']],
  ] },
  { h: 'e9a47b2', q: 7 * D, autor: 'c', via: '/planejar-semana', exec: '1048', msg: 'plano da semana 47 e blocos de foco', arqs: [
    ['agenda/semana-47.md', ['+# Semana 47', '+## Blocos de foco', '+- ter 09:00 · Proposta', '+- qui 09:00 · Post da semana', '+- sex 14:00 · Finanças']],
    ['agenda/blocos-foco.md', ['+Semana 47: 3 de 3 cumpridos. O de sexta à tarde rende menos: prefira manhãs.']],
  ] },
  { h: '0c3e6d9', q: 9 * D, autor: 'v', via: '', msg: 'aviso em 80% do limite semanal', arqs: [
    ['CLAUDE.md', ['-- Teto de 3% por execução e aviso em 90% da semana.', '+- Uma execução não passa de 3% do limite semanal do plano. Se a semana passar de 80%, pare e me avise.']],
  ] },
  // o Zettelkasten e a caixa de entrada também têm história
  { h: '5d1c8a4', q: 95, autor: 'v', via: '', msg: 'capturei: Almoço com a Ana', arqs: [['entrada/Almoço com a Ana.md', ['+Almoço com a Ana na Cantina da Praça: R$ 86']]] },
  { h: '2a7f3e9', q: 6 * H, autor: 'v', via: '', msg: 'ideia lapidada: presente bom vem do que a pessoa disse sem pedir', arqs: [['ideias/Presente bom vem do que a pessoa disse sem pedir.md', ['+# Presente bom vem do que a pessoa disse sem pedir', '+Os presentes que mais acertaram saíram de uma frase solta meses antes.']]] },
  { h: '8c40b17', q: 10 * H, autor: 'v', via: '', msg: 'ideia lapidada: dias com treino melhoram meu humor', arqs: [['ideias/Dias com treino melhoram meu humor.md', ['+# Dias com treino melhoram meu humor', '+**O que sustenta:** [[diario/padroes.md]] · [[diario/2026-11-25.md]]']]] },
  { h: 'e31a6f0', q: 15 * H, autor: 'v', via: '', msg: 'capturei por áudio: e-mail antes do café', arqs: [['entrada/E-mail antes do café.md', ['+Percebi que quando eu respondo e-mail antes do café a manhã inteira vira reação.']]] },
  { h: '6b92d5c', q: 2 * D, autor: 'c', via: '/triagem', msg: 'nota permanente aceita na triagem: sono curto pede treino leve', arqs: [
    ['ideias/Sono curto pede treino leve, não folga.md', ['+# Sono curto pede treino leve, não folga', '+Depois de uma noite ruim, cortar o treino inteiro me deixa pior.', '+**Liga com:** [[ideias/Dias com treino melhoram meu humor.md]]']],
    ['ideias/Índice de energia e foco.md', [' ## Corpo', '+- [[ideias/Sono curto pede treino leve, não folga.md]]']]] },
].map((c) => ({ ...c, quando: min(c.q), arqs: c.arqs.map(([c2, d]) => ({ c: c2, d, mais: d.filter((l) => l[0] === '+').length, menos: d.filter((l) => l[0] === '-').length })) })).sort((a, b) => b.quando - a.quando);

// ------------------------------------------------------------------ marcações a mais em algumas notas (#tags, callouts, incorporação)
const EXTRA = {
  'pessoas/ana.md': '\n#presente #aniversario\n',
  'financas/CLAUDE.md': '\n> [!warning] Pagar sempre exige aprovação\n> Nenhum pagamento sai sem o seu ok, nem os de valor igual ao do mês passado.\n',
  'viagens/lisboa-2027.md': '\n> [!tip] Bom momento para comprar\n> O preço está R$ 120 abaixo do teto. Quedas assim duraram, em média, 2 dias.\n\n#lisboa #viagem2027\n',
  'hoje/tarefas.md': '\n## Foco do dia\n![[hoje/foco.md]]\n',
  'diario/padroes.md': '\n> [!note] Como isto é escrito\n> O /diario relê as últimas 14 entradas toda noite e só registra um padrão quando ele aparece em pelo menos 3 dias.\n\n#padroes #sono #treino\n',
  'trabalho/proposta-cliente.md': '\nPróximo passo: [[trabalho/contrato-cliente.md]], quando o cliente escolher a opção.\n\n#proposta #cliente\n',
  'agenda/CLAUDE.md': '\n> [!note] De onde veio a regra das 10 h\n> O /diario achou o padrão "e-mail antes das 10 h → manhã perdida" e escreveu a regra aqui.\n',
};

// ------------------------------------------------------------------ propriedades (o frontmatter de cada nota)
// tipos: texto · lista (pílulas) · numero · caixa (de marcar) · data · link (para uma nota, ou para um lugar do app quando tem href)
export const TIPOS_PROP = { texto: 'Texto', lista: 'Lista', numero: 'Número', caixa: 'Caixa de marcar', data: 'Data', link: 'Link para nota' };
// o app que mostra as notas de cada pasta e a skill (ou rotina) que escreve nelas
// (Agenda, Diário, E-mail e Entregas são partes nativas do LifeOS; Finanças e Treino são apps)
export const APP_DA_PASTA = { hoje: ['Agenda', 'agenda/tarefas'], agenda: ['Agenda', 'agenda/semana'], email: ['E-mail', 'email'], diario: ['Diário', 'diario'],
  financas: ['Finanças', 'apps/financas'], habitos: ['Agenda', 'agenda/habitos'], treino: ['Treino', 'apps/treino'], entregas: ['Entregas', 'entregas'] };
export const ehNativa = (rota) => !!rota && !rota.startsWith('apps/');
const SKILL_DA_PASTA = { agenda: '/planejar-semana', email: '/triagem-email', diario: '/diario', financas: '/check-financas', habitos: '/revisar-habitos', treino: '/treino', viagens: 'Vigia de passagens', casa: '/compras' };
const ROTA_DE = { '/planejar-semana': 'skills/planejar-semana', '/triagem-email': 'skills/triagem-email', '/diario': 'skills/diario', '/check-financas': 'skills/check-financas',
  '/revisar-habitos': 'skills/revisar-habitos', '/treino': 'skills/treino', '/compras': 'skills/compras', '/rascunho': 'skills/rascunho', 'Vigia de passagens': 'rotinas/vigia-de-passagens', 'Resumo do dia': 'rotinas/resumo-do-dia',
  '/triagem': 'skills/triagem', '/triar-entrada': 'skills/triar-entrada', '/perguntar-memoria': 'skills/perguntar-memoria', '/pagar-contas': 'skills/pagar-contas', '/agendar': 'skills/agendar' };
export const registrarRota = (nome, rota) => { ROTA_DE[nome] = rota; };
export const rotaDaSkill = (s) => ROTA_DE[s] || null;
export const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const P = (k, t, v, href) => ({ k, t, v, ...(href ? { href } : {}) });

// [tipo, tags, propriedades do assunto]
function assunto(c, txt) {
  if (META[c]) { const [tp, tg, ps] = META[c]; return [tp, tg, ps.map(([k, t2, v]) => P(k, t2, v))]; }
  const nome = c.split('/').pop(), d = /(\d{4}-\d{2}-\d{2})/.exec(nome)?.[1], sem = /semana-(\d+)/.exec(nome)?.[1];
  if (nome === 'CLAUDE.md') return ['regras', ['regras'], [P('escopo', 'texto', c.includes('/') ? c.split('/')[0] + '/' : 'todo o LifeOS'), P('lido_por', 'texto', 'Claude Code, antes de trabalhar aqui')]];
  if (c === 'diario/padroes.md') return ['padroes', ['diario', 'padroes'], [P('padroes_achados', 'numero', 3), P('entradas_lidas', 'numero', 14)]];
  if (sem && c.startsWith('agenda/')) return ['plano', ['agenda', 'semana'], [P('semana', 'numero', +sem), P('status', 'texto', sem === '48' ? 'rascunho' : 'cumprido'), P('blocos_de_foco', 'numero', 3), P('prazo', 'data', sem === '48' ? '2026-11-29' : sem === '47' ? '2026-11-22' : '2026-11-15')]];
  if (c === 'agenda/blocos-foco.md') return ['lista', ['agenda', 'foco'], [P('duracao_min', 'numero', 90), P('semana', 'link', 'agenda/semana-48.md')]];
  if (c === 'agenda/aniversarios.md') return ['lista', ['agenda', 'pessoas'], [P('proximo', 'data', '2026-12-03'), P('de_quem', 'link', 'pessoas/ana.md')]];
  if (c.startsWith('email/triagem')) return ['triagem', ['email'], [P('data', 'data', d), P('emails', 'numero', d === '2026-11-26' ? 23 : 19), P('precisam_de_voce', 'numero', d === '2026-11-26' ? 3 : 2)]];
  if (c.startsWith('email/rascunhos/')) { const lar = c.includes('imobiliaria');
    return ['rascunho', ['email', 'rascunho'], [P('para', 'texto', lar ? 'Imobiliária Lar' : 'Escola Aurora'), P('status', 'texto', lar ? 'aguardando aprovação' : 'enviado'), P('enviado', 'caixa', !lar)]]; }
  if (c === 'email/tom-pessoal.md') return ['referencia', ['email', 'tom'], [P('usado_por', 'lista', ['/triagem-email', '/rascunho'])]];
  if (/^financas\/2026-\d\d\.md$/.test(c)) { const nov = c.includes('-11');
    return ['fechamento', ['financas'], [P('mes', 'texto', nov ? '2026-11' : '2026-10'), P('gasto', 'numero', nov ? 5704 : 6130), P('orcamento', 'numero', 9200), P('fechado', 'caixa', !nov)]]; }
  if (c === 'financas/contas-fixas.md') return ['lista', ['financas', 'contas'], [P('proximo_vencimento', 'data', '2026-11-30'), P('a_pagar', 'numero', 742)]];
  if (c === 'financas/metas.md') return ['metas', ['financas', 'lisboa'], [P('meta', 'numero', 14000), P('guardado', 'numero', 9350), P('viagem', 'link', 'viagens/lisboa-2027.md')]];
  if (/^habitos\/2026-\d\d\.md$/.test(c)) return ['habitos', ['habitos'], [P('mes', 'texto', c.includes('-11') ? '2026-11' : '2026-10'), P('media_por_dia', 'numero', c.includes('-11') ? 4.3 : 4.1), P('fechado', 'caixa', !c.includes('-11'))]];
  if (c === 'habitos/sequencias.md') return ['lista', ['habitos', 'sequencias'], [P('maior_sequencia', 'texto', 'Água, 27 dias')]];
  if (c.startsWith('treino/plano-')) return ['plano de treino', ['treino'], [P('semana', 'numero', +sem), P('sessoes', 'numero', 3), P('feitas', 'numero', sem === '48' ? 2 : 3), P('concluido', 'caixa', sem !== '48')]];
  if (c === 'viagens/lisboa-2027.md') return ['viagem', ['viagem', 'lisboa'], [P('destino', 'texto', 'Lisboa'), P('ida', 'data', '2027-03-12'), P('volta', 'data', '2027-03-26'), P('teto', 'numero', 3600), P('menor_preco', 'numero', 3480), P('com', 'link', 'pessoas/ana.md'), P('aliases', 'lista', ['Lisboa'])]];
  if (c === 'viagens/documentos.md') return ['lista', ['viagem', 'documentos'], [P('viagem', 'link', 'viagens/lisboa-2027.md'), P('pronto', 'caixa', false)]];
  if (c === 'hoje/tarefas.md') return ['tarefas', ['hoje'], [P('data', 'data', '2026-11-26'), P('status', 'texto', 'em andamento'), P('limite_abertas', 'numero', 7)]];
  if (c === 'hoje/foco.md') return ['foco', ['hoje', 'foco'], [P('data', 'data', '2026-11-26'), P('sobre', 'link', 'trabalho/proposta-cliente.md')]];
  if (c === 'casa/compras.md') return ['lista', ['casa', 'compras'], [P('status', 'texto', 'aberta'), P('itens', 'numero', 14)]];
  if (c.startsWith('casa/compras-')) return ['carrinho', ['casa', 'compras'], [P('data', 'data', d), P('total', 'numero', 187.4), P('status', 'texto', 'recusado por você')]];
  if (c === 'casa/manutencao.md') return ['lista', ['casa'], [P('proxima', 'data', '2027-01-15')]];
  if (c === 'casa/contatos.md') return ['lista', ['casa', 'pessoas'], []];
  if (c === 'trabalho/proposta-cliente.md') return ['proposta', ['trabalho', 'proposta'], [P('cliente', 'texto', 'Atlas Engenharia'), P('status', 'texto', 'primeira versão'), P('prazo', 'data', '2026-11-26'), P('opcoes', 'numero', 3)]];
  if (c === 'trabalho/post-da-semana.md') return ['rascunho', ['trabalho', 'post'], [P('status', 'texto', 'rascunho'), P('publicar_em', 'data', '2026-11-27')]];
  if (c.startsWith('trabalho/reunioes/')) return ['ata', ['trabalho', 'reuniao'], [P('data', 'data', d), P('participantes', 'lista', ['você', 'Rafael', 'Marina']), P('proposta', 'link', 'trabalho/proposta-cliente.md')]];
  if (c === 'pessoas/ana.md') return ['pessoa', ['pessoa', 'familia'], [P('relacao', 'texto', 'família'), P('aniversario', 'data', '2026-12-03'), P('presente_ate', 'numero', 200), P('aliases', 'lista', ['Ana'])]];
  if (c === 'pessoas/dra-helena.md') return ['pessoa', ['pessoa', 'saude'], [P('relacao', 'texto', 'dentista'), P('ultima_consulta', 'data', '2026-05-12'), P('retorno', 'data', '2026-12-01'), P('aliases', 'lista', ['Dra. Helena', 'dentista'])]];
  return ['nota', [c.includes('/') ? c.split('/')[0] : 'lifeos'], []];
}
function propsDe(c, txt, quando, via) {
  if (!c.endsWith('.md')) return [];
  const [tipo, tags, meus] = assunto(c, txt), pasta = c.includes('/') ? c.split('/')[0] : '';
  const app = APP_DA_PASTA[pasta], sk = tipo === 'diario' ? '/diario' : via || (tipo === 'regras' ? '' : SKILL_DA_PASTA[pasta]);
  const dia = tipo === 'diario' ? /(\d{4}-\d{2}-\d{2})/.exec(c)?.[1] : null, dom = DOMINIO_DA_PASTA[pasta];
  // a nota do dia abre na aba Diário, no próprio dia
  const onde = dia ? [app[0], dia === HOJE_DIARIO ? 'diario' : 'diario/' + dia] : app;
  return [P('tipo', 'texto', tipo), P('tags', 'lista', tags), ...meus, ...(dom ? [P('dominio', 'texto', dom)] : []),
    ...(onde && tipo !== 'regras' ? [P('app', 'link', onde[0], onde[1])] : []), ...(sk ? [P('skill', 'link', sk, ROTA_DE[sk])] : []),
    P('criada', 'data', dia || iso(quando - (tipo === 'regras' ? 60 : tipo === 'captura' ? 0 : 2) * 864e5)), P('atualizada', 'data', iso(quando))];
}

// o frontmatter como texto (o que aparece no modo Edição) e de volta
const emYaml = (p) => (p.t === 'lista' ? `[${p.v.join(', ')}]` : p.t === 'link' && !p.href ? `"[[${p.v}]]"` : p.t === 'caixa' ? String(!!p.v) : String(p.v ?? ''));
export const yaml = (props) => (props.length ? `---\n${props.map((p) => `${p.k}: ${emYaml(p)}`).join('\n')}\n---\n` : '');
export function lerFonte(fonte, antigas = []) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(fonte);
  if (!m) return { props: fonte.startsWith('---') ? antigas : [], txt: fonte };
  const props = [];
  for (const l of m[1].split('\n')) {
    const k = /^([\wà-úÀ-Ú-]+):\s*(.*)$/.exec(l); if (!k) continue;
    const nome = k[1], bruto = k[2].trim(), era = antigas.find((x) => x.k === nome);
    let t, v;
    if (/^\[.*\]$/.test(bruto) && !/^\[\[/.test(bruto)) { t = 'lista'; v = bruto.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean); }
    else if (/^"?\[\[(.+?)\]\]"?$/.test(bruto)) { t = 'link'; v = /\[\[(.+?)\]\]/.exec(bruto)[1]; }
    else if (/^(true|false)$/.test(bruto)) { t = 'caixa'; v = bruto === 'true'; }
    else if (/^-?\d+([.,]\d+)?$/.test(bruto) && era?.t !== 'texto') { t = 'numero'; v = +bruto.replace(',', '.'); }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(bruto)) { t = 'data'; v = bruto; }
    else { t = era?.t === 'link' && era.href ? 'link' : 'texto'; v = bruto; }
    props.push({ k: nome, t, v, ...(era?.href && era.v === v ? { href: era.href } : {}) });
  }
  return { props, txt: fonte.slice(m[0].length) };
}

// ------------------------------------------------------------------ arquivos prontos para a página
const ultimoCommit = (c) => COMMITS.find((k) => k.arqs.some((a) => a.c === c));
for (const n of notasGeradas()) { // o volume: anos de notas e registros (dados/_volume.js)
  if (TXT[n.c] !== undefined || META[n.c]) continue;
  TXT[n.c] = n.txt; META[n.c] = n.meta; ARVORE.push([n.c, n.q, n.autor, n.via, n.msg]);
}
export const ARQUIVOS = ARVORE.map(([c, q, autor, via, msg]) => {
  const bruto = (TXT[c] ?? molde(c)) + (EXTRA[c] || '');
  const k = ultimoCommit(c), quando = k ? k.quando : min(q);
  const props = propsDe(c, bruto, quando, (k ? k.via : via) || '');
  const txt = bruto;
  return { c, txt, linhas: txt.trimEnd().split('\n').length, bytes: new Blob([txt]).size, props,
    quando, autor: k ? k.autor : autor, via: k ? k.via : via, exec: k?.exec, msg: k ? k.msg : msg };
});
export const arquivo = (c) => (COFRE.ligado ? mapa().get(c) : ARQUIVOS.find((a) => a.c === c));

// o conteúdo "vivo": a semana 48 muda quando a execução #1042 escreve os arquivos
const VIVOS = []; // [teste(caminho), (nota, loja) => texto]: notas cujo texto é gerado na hora (a nota do dia)
export const registrarVivo = (teste, fn) => { VIVOS.push([teste, fn]); };
export function conteudo(a, loja) {
  if (a.daPonte) return a.txt ?? ''; // a nota de verdade: o corpo chega sob demanda (clientes/memoria.js)
  if (a.c === 'agenda/semana-48.md' && !a.editada && loja?.exec('1042')?.arquivos.includes(a.c)) return SEMANA_48_PLANO;
  if (!a.editada) for (const [teste, fn] of VIVOS) if (teste(a.c)) return fn(a, loja);
  return a.txt;
}
// commits que nascem das execuções ao vivo (quando a etapa "Escrever arquivos" termina)
export function commitsVivos(loja) {
  if (COFRE.ligado) return []; // com a ponte, o histórico é o git do cofre
  const ja = new Set(COMMITS.map((k) => k.exec).filter(Boolean));
  return loja.execucoes.filter((r) => r.arquivos?.length && !ja.has(r.id)).map((r) => ({
    h: (parseInt(r.id, 10) * 7919).toString(16).slice(-7).padStart(7, '0'), quando: r.fim || r.inicio, autor: 'c', via: r.fluxo, exec: r.id, vivo: true,
    msg: r.fluxo === '/planejar-semana' ? 'plano da semana 48 e blocos de foco' : `arquivos escritos por ${r.fluxo}`,
    arqs: r.arquivos.map((c) => {
      const d = c === 'agenda/semana-48.md'
        ? ['-Esboço meu, só com o que é fixo.', '+Plano montado pelo /planejar-semana (execução #' + r.id + ').', '+## Blocos de foco propostos', '+- qui 09:00 · Proposta do cliente', '+- sex 14:00 · Post da semana', '+- seg 09:00 · Planejamento de dezembro', '+- **Quinta com menos volume:** você dormiu 5 h 50.']
        : ['+| qui 26 | 09:00 | Proposta do cliente | proposto |', '+| sex 27 | 14:00 | Post da semana | proposto |', '+| seg 30 | 09:00 | Planejamento de dezembro | proposto |'];
      return { c, d, mais: d.filter((l) => l[0] === '+').length, menos: d.filter((l) => l[0] === '-').length };
    }),
  }));
}

// ------------------------------------------------------------------ o que cada pasta é (ícone e descrição)
export const PASTAS = {
  hoje: ['calcheck', 'Tarefas e foco do dia'], agenda: ['calendar', 'Semanas e blocos de foco'], email: ['mail', 'Triagens e rascunhos'],
  diario: ['notebook', 'Uma nota por dia: reflexão, o dia e anotações'], financas: ['wallet', 'Gastos, contas e metas'], habitos: ['flame', 'Os seis hábitos'],
  treino: ['dumbbell', 'Planos e cargas'], viagens: ['plane', 'Lisboa 2027'], casa: ['home', 'Compras e manutenção'],
  trabalho: ['laptop', 'Proposta, post e atas'], pessoas: ['users', 'Quem importa e o que lembrar'],
  entregas: ['box', 'O que o Claude deixou pronto, uma nota por entrega'],
  entrada: ['inbox', 'Caixa de entrada: capturas ainda sem destino'], leituras: ['grad', 'Notas de leitura: livros, artigos e vídeos'], ideias: ['sprout', 'Zettelkasten: uma ideia por nota'],
};

// ------------------------------------------------------------------ grafo: nós = notas, elos = [[ligações]] + CLAUDE.md de cada pasta
const RE_LIGA = /!?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
// para onde a nota aponta: [[ligações]] no texto e nas propriedades do tipo link
export function saidas(a, loja) {
  if (a?.daPonte) { // a ponte resolve as ligações (o índice); sem elas ainda, o que der para ler do corpo carregado
    const l = COFRE.ligacoes.get(a.c);
    if (l) return [...new Set(l.saidas.map((s) => s.para || s.alvo))].filter((c) => c !== a.c);
  }
  const out = new Set();
  for (const m of conteudo(a, loja).matchAll(RE_LIGA)) out.add(m[1].trim());
  for (const p of a.props || []) if (p.t === 'link' && !p.href && p.v) out.add(p.v);
  out.delete(a.c);
  return [...out];
}
// quem aponta para a nota, com a linha onde a ligação aparece
export function entradas(c, loja) {
  if (COFRE.ligado) return (COFRE.ligacoes.get(c)?.entradas || []).map((x) => ({ a: arquivo(x.c) || { c: x.c, props: [] }, linhas: x.linhas }));
  const out = [];
  for (const a of ARQUIVOS) {
    if (a.c === c) continue;
    const linhas = conteudo(a, loja).split('\n').filter((l) => l.includes(`[[${c}]]`) || l.includes(`[[${c}|`));
    const prop = (a.props || []).filter((p) => p.t === 'link' && !p.href && p.v === c).map((p) => `${p.k}: [[${c}]]`);
    if (linhas.length || prop.length) out.push({ a, linhas: [...prop, ...linhas].slice(0, 3) });
  }
  return out;
}
// menções não ligadas: o nome (ou um alias) da nota aparece no texto de outra, sem [[ ]]
export function mencoes(c, loja) {
  if (COFRE.ligado) return (COFRE.mencoes.get(c) || []).map((m) => ({ a: arquivo(m.c) || { c: m.c, props: [] }, linha: m.linha, nome: m.nome, html: true }));
  const a = arquivo(c); if (!a) return [];
  const nomes = (a.props.find((p) => p.k === 'aliases')?.v || []).filter((s) => s.length > 2);
  if (!nomes.length) return [];
  const ja = new Set(entradas(c, loja).map((x) => x.a.c)), out = [];
  for (const b of ARQUIVOS) {
    if (b.c === c || ja.has(b.c) || !b.c.endsWith('.md')) continue;
    for (const l of conteudo(b, loja).split('\n')) {
      const n = nomes.find((s) => new RegExp(`(^|[^\\wà-ú\\[])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\wà-ú\\]]|$)`).test(l));
      if (n) { out.push({ a: b, linha: l, nome: n }); break; }
    }
  }
  return out;
}
// todas as tags: as da propriedade `tags` e as #tags escritas no texto
const RE_TAG = /(^|[\s(])#([a-zà-ú][\wà-ú-]*)/gi;
export function tagsDe(a, loja) {
  if (a?.daPonte) return a.tags || []; // o índice já junta a propriedade tags e as #tags do texto
  const out = new Set(a.props?.find((p) => p.k === 'tags')?.v || []);
  if (a.c.endsWith('.md')) for (const l of conteudo(a, loja).split('\n')) for (const m of l.matchAll(RE_TAG)) out.add(m[2].toLowerCase());
  return [...out];
}

// ------------------------------------------------------------------ o que você muda pelo app (fica em memória e entra no histórico)
export const FAVORITOS = new Set(['CLAUDE.md', 'hoje/tarefas.md', 'agenda/semana-48.md', 'viagens/lisboa-2027.md']);
// diff de linhas enxuto: o miolo que mudou, com uma linha de contexto de cada lado
export function diffLinhas(antes, depois) {
  const a = antes.split('\n'), b = depois.split('\n');
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let fa = a.length, fb = b.length; while (fa > i && fb > i && a[fa - 1] === b[fb - 1]) { fa--; fb--; }
  return [...(i ? [' ' + a[i - 1]] : []), ...a.slice(i, fa).map((l) => '-' + l), ...b.slice(i, fb).map((l) => '+' + l), ...(fa < a.length ? [' ' + a[fa]] : [])];
}
export function registrar(c, msg, d) {
  if (COFRE.ligado) { // o commit é da ponte (o git agrupa as suas mudanças); aqui só a marca de "alterada por você agora"
    const a = arquivo(c); if (a) Object.assign(a, { quando: Date.now(), autor: 'v', via: '', exec: undefined, msg });
    return { h: '', quando: Date.now(), autor: 'v', via: '', msg, seu: true, arqs: [{ c, d, mais: 0, menos: 0 }] };
  }
  const k = { h: Math.floor(Math.random() * 0xfffffff).toString(16).padStart(7, '0'), quando: Date.now(), autor: 'v', via: '', msg, seu: true,
    arqs: [{ c, d, mais: d.filter((l) => l[0] === '+').length, menos: d.filter((l) => l[0] === '-').length }] };
  COMMITS.unshift(k);
  const a = arquivo(c);
  if (a) {
    Object.assign(a, { quando: k.quando, autor: 'v', via: '', exec: undefined, msg, linhas: a.txt.trimEnd().split('\n').length, bytes: new Blob([a.txt]).size });
    const at = a.props.find((p) => p.k === 'atualizada'); if (at) at.v = iso(k.quando);
  }
  return k;
}
export function criarNota(c, txt, extras = []) {
  if (arquivo(c)) return arquivo(c);
  const pasta = c.includes('/') ? c.split('/')[0] : '', agora = Date.now();
  if (pasta && !PASTAS[pasta]) PASTAS[pasta] = ['pasta', 'Pasta nova'];
  const a = { c, txt, linhas: txt.split('\n').length, bytes: new Blob([txt]).size, quando: agora, autor: 'v', via: '', msg: 'nota criada',
    props: c.endsWith('.md') ? [P('tipo', 'texto', c.endsWith('CLAUDE.md') ? 'regras' : 'nota'), P('tags', 'lista', pasta ? [pasta] : []), ...extras, P('criada', 'data', iso(agora)), P('atualizada', 'data', iso(agora))] : [], editada: true };
  ARQUIVOS.push(a);
  registrar(c, `nota criada: ${c.split('/').pop()}`, txt.split('\n').filter(Boolean).slice(0, 6).map((l) => '+' + l));
  return a;
}

// ------------------------------------------------------------------ grafo: nós = notas, elos = [[ligações]] (+ o CLAUDE.md de cada pasta, se `estrutura`)
export function grafoDados({ estrutura = true, loja = null } = {}) {
  if (COFRE.ligado) return COFRE.grafo.get(estrutura ? '1' : '0') || { nos: [], elos: [], carregando: true };
  const nos = ARQUIVOS.map((a) => ({ id: a.c, nome: a.c, grupo: a.c.includes('/') ? a.c.split('/')[0] : 'raiz', peso: 1, estagio: a.props?.find((p) => p.k === 'estagio')?.v || '' }));
  const tem = new Set(nos.map((n) => n.id));
  const elos = [], visto = new Set();
  const liga = (a, b) => { if (a === b || !tem.has(a) || !tem.has(b)) return; const k = a < b ? a + '|' + b : b + '|' + a; if (visto.has(k)) return; visto.add(k); elos.push([a, b]); };
  for (const a of ARQUIVOS) {
    for (const d of saidas(a, loja)) liga(a.c, d);
    if (a.c === 'agenda/semana-48.md') for (const m of SEMANA_48_PLANO.matchAll(RE_LIGA)) liga(a.c, m[1]);
    if (!estrutura) continue;
    const pasta = a.c.includes('/') ? a.c.split('/')[0] : null;
    if (pasta) liga(a.c, tem.has(pasta + '/CLAUDE.md') ? pasta + '/CLAUDE.md' : 'CLAUDE.md');
    if (a.c.endsWith('/CLAUDE.md')) liga(a.c, 'CLAUDE.md');
  }
  const grau = {};
  elos.forEach(([a, b]) => { grau[a] = (grau[a] || 0) + 1; grau[b] = (grau[b] || 0) + 1; });
  nos.forEach((n) => { n.peso = grau[n.id] || 1; n.grau = grau[n.id] || 0; });
  return { nos, elos };
}
