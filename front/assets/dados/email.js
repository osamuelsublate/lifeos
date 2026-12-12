// Dados de exemplo do E-mail (aba nativa): a caixa já triada pelo Claude. Coerentes com a loja: a triagem de hoje leu
// 23 e-mails (3 precisam de você · 6 pessoais · 9 trabalho · 2 finanças · 3 newsletters) e deixou rascunhos para a
// Imobiliária Lar (#1041, envio esperando o seu ok) e a Escola Aurora. Cada e-mail carrega o domínio da vida a que pertence.
//
// Com a ponte, estes exemplos somem: `clientes/email.js` enche o mesmo array `emails` com a caixa de verdade (o espelho
// do Gmail, ou a caixa de demonstração do cofre enquanto o Gmail não estiver conectado). Sem a ponte, ficam como no
// protótipo.
import { emailsGerados } from './_volume.js';
import { ligarCaixa, LIGADA } from '../clientes/email.js';

// ------------------------------------------------------------------ grupos da triagem
export const GRUPOS = [
  { id: 'precisa', nome: 'Precisa de você', ic: 'flag', cls: 'marca', regra: 'pede uma resposta ou decisão sua com prazo' },
  { id: 'pessoal', nome: 'Pessoal', ic: 'heart', cls: 'feito', regra: 'família, amigos e a sua vida fora do trabalho' },
  { id: 'trabalho', nome: 'Trabalho', ic: 'laptop', cls: 'link', regra: 'remetentes do domínio da empresa e clientes' },
  { id: 'financas', nome: 'Finanças', ic: 'wallet', cls: 'sucesso', regra: 'boletos, faturas e comprovantes' },
  { id: 'news', nome: 'Newsletters', ic: 'file', cls: '', regra: 'envio em massa com link de descadastro' },
];

const m = (id, de, end, assunto, trecho, grupo, hora, extra = {}) => ({ id, de, end, assunto, trecho, grupo, hora, dia: 'hoje', lido: false, feito: false, arquivado: false, ...extra });

export const emails = [
  // ---- precisa de você (3)
  m('imobiliaria-lar', 'Imobiliária Lar', 'contratos@imobiliarialar.exemplo.com.br', 'Contrato do apartamento', 'Segue o contrato de renovação para assinatura. Pedimos o retorno até sexta-feira, 27/11.', 'precisa', '08:04', {
    exec: '1041', anexos: ['contrato-renovacao-2027.pdf', 'instrucoes-assinatura.pdf'],
    corpo: ['Olá, tudo bem?', 'Segue em anexo o contrato de renovação do apartamento 62 do Ed. Aurora para o período de janeiro a dezembro de 2027, com o reajuste de 4,1% que combinamos por telefone.', 'Pedimos que revise e nos devolva o documento assinado até sexta-feira, 27/11. A assinatura pode ser digital: as instruções estão no segundo anexo.', 'Qualquer dúvida, estamos à disposição.', 'Atenciosamente,\nEquipe de Contratos — Imobiliária Lar'],
    resumo: 'Pedem o contrato de renovação assinado até sexta (27/11); o reajuste de 4,1% confere com o combinado.',
    rascunho: 'Olá, equipe da Imobiliária Lar!\n\nObrigado pelo envio do contrato e das instruções. Acabei de revisar o documento e está tudo certo. Vou assiná-lo ainda hoje e os envio até sexta-feira, conforme o prazo.\n\nQualquer outra informação que precisarem, é só me avisar.',
    curto: 'Olá! Contrato revisado, está tudo certo. Assino hoje e devolvo até sexta-feira.\n\nObrigado!',
    formal: 'Prezados,\n\nAcuso o recebimento do contrato de renovação e das instruções de assinatura. O documento foi revisado e está de acordo com o que combinamos. Farei a assinatura digital ainda hoje e o devolverei até sexta-feira, 27/11, conforme solicitado.\n\nPermaneço à disposição.\n\nAtenciosamente,',
    liga: [{ txt: 'Entrega: sua caixa triada de hoje', rota: 'entregas/1041' }, { txt: 'Compromisso: ligar para a Imobiliária, hoje 15:00', rota: 'agenda/semana' }] }),
  m('escola-aurora', 'Escola Aurora', 'secretaria@escolaaurora.exemplo.com.br', 'Confirmação de presença: reunião de pais', 'Confirme até quinta-feira a sua presença na reunião de pais de sexta, 27/11, às 16h30.', 'precisa', '07:48', {
    corpo: ['Prezadas famílias,', 'A reunião de pais do 3º ano será nesta sexta-feira, 27/11, às 16h30, na sala 12. Vamos falar do fechamento do semestre e da feira de ciências de dezembro.', 'Pedimos que confirmem a presença respondendo a este e-mail até quinta-feira, para organizarmos a sala.', 'Um abraço,\nSecretaria — Escola Aurora'],
    resumo: 'Querem a confirmação de presença até hoje; a reunião é sexta 16h30 e bate com o Fechamento com o financeiro (17h).',
    rascunho: 'Olá, pessoal da secretaria!\n\nConfirmo a minha presença na reunião de pais do 3º ano nesta sexta-feira, 27/11, às 16h30.\n\nPrecisarei sair por volta das 17h20 por causa de outro compromisso — se a pauta da feira de ciências puder vir primeiro, agradeço.\n\nUm abraço!',
    curto: 'Olá! Confirmo a presença na reunião de sexta, 27/11, às 16h30. Obrigado!',
    formal: 'Prezada Secretaria,\n\nConfirmo a minha presença na reunião de pais do 3º ano, nesta sexta-feira, 27/11, às 16h30. Informo que precisarei me ausentar por volta das 17h20.\n\nAtenciosamente,',
    liga: [{ txt: 'Conflito na agenda: sexta 16h30 × 17h00', rota: 'agenda/semana' }] }),
  m('marina-proposta', 'Marina Costa', 'marina.costa@cliente.exemplo.com', 'Proposta revisada: conseguimos fechar até sexta?', 'Mandei a versão 3 com o escopo reduzido. O prazo de entrega passou para 15/01 — tudo bem para vocês?', 'precisa', '07:12', {
    anexos: ['proposta-v3.pdf'],
    corpo: ['Oi!', 'Mandei em anexo a versão 3 da proposta, já com o escopo reduzido que conversamos na segunda. Com isso o valor cai 12%, mas o prazo de entrega passa de 18/12 para 15/01.', 'Consegue me dizer até sexta se o novo prazo funciona? Preciso levar para a diretoria na segunda.', 'Falamos hoje às 11h de qualquer forma.', 'Abraço,\nMarina'],
    resumo: 'Pede uma decisão até sexta: aceitar o prazo de 15/01 (valor 12% menor) ou negociar. Há uma call com ela hoje às 11h.',
    semRascunho: 'O Claude não escreveu a resposta: ela depende de uma decisão sua sobre o prazo.',
    decisoes: [
      { txt: 'Rascunhar aceitando 15/01', rascunho: 'Oi, Marina!\n\nLi a versão 3 e o escopo reduzido faz sentido. O prazo de 15/01 funciona para nós — pode levar para a diretoria.\n\nFalamos às 11h para alinhar os próximos passos.\n\nAbraço!' },
      { txt: 'Rascunhar pedindo 08/01', rascunho: 'Oi, Marina!\n\nLi a versão 3 e o escopo reduzido faz sentido. Sobre o prazo: 15/01 fica apertado com o nosso fechamento de janeiro. Conseguimos trabalhar com 08/01 se a primeira entrega for parcial?\n\nFalamos às 11h e fechamos isso.\n\nAbraço!' }],
    liga: [{ txt: 'Tarefa: revisar proposta do cliente', rota: 'agenda/tarefas' }, { txt: 'Call com Marina Costa, hoje 11:00', rota: 'agenda' }] }),

  // ---- pessoal (6)
  m('ana-aniversario', 'Ana Ribeiro', 'ana.ribeiro@exemplo.com', 'Sábado lá em casa!', 'Confirmado: sábado a partir das 13h. Se puder trazer uma sobremesa, eu agradeço :)', 'pessoal', '08:15', {
    corpo: ['Oii!', 'Confirmado o aniversário: sábado, dia 28, a partir das 13h, aqui em casa. Vai ser um almoço simples, uns 15 amigos.', 'Se puder trazer uma sobremesa, eu agradeço :)', 'Beijo,\nAna'],
    resumo: 'Aniversário da Ana no sábado às 13h; ela pede uma sobremesa. Já está na agenda.',
    liga: [{ txt: 'Tarefa: comprar presente da Ana', rota: 'agenda/tarefas' }, { txt: 'Sábado 13:00 na agenda', rota: 'agenda/semana' }] }),
  m('mae-fotos', 'Mãe', 'helena.m@exemplo.com', 'Fotos do almoço de domingo', 'Filho, seguem as fotos. Domingo que vem tem almoço de novo, às 12h30. Você vem?', 'pessoal', '07:30', {
    anexos: ['almoco-01.jpg', 'almoco-02.jpg', 'almoco-03.jpg'],
    resumo: 'Fotos do almoço e convite para domingo 12h30 — bate com o futebol do Pedro (14h).',
    liga: [{ txt: 'Conflito na agenda: domingo 12h30 × 14h00', rota: 'agenda/semana' }] }),
  m('pedro-futebol', 'Pedro Almeida', 'pedro.almeida@exemplo.com', 'Futebol domingo, fechou?', 'Quadra reservada das 14h às 15h30. Já somos 9, falta um. Tá dentro?', 'pessoal', 'ontem 22:10', { dia: 'ontem',
    resumo: 'Futebol domingo 14h–15h30; falta um jogador e ele quer a sua confirmação.' }),
  m('condominio-assembleia', 'Condomínio Ed. Aurora', 'sindico@edaurora.exemplo.com.br', 'Convocação: assembleia de 3/12', 'Assembleia ordinária na quinta, 3/12, às 19h30, no salão. Pauta: orçamento 2027 e obra da fachada.', 'pessoal', 'ontem 18:02', { dia: 'ontem', lido: true, anexos: ['edital-assembleia.pdf'],
    resumo: 'Assembleia em 3/12 às 19h30; a obra da fachada pode elevar o condomínio em cerca de 8%.' }),
  m('clinica-sorriso', 'Clínica Sorriso', 'agenda@clinicasorriso.exemplo.com.br', 'Horários disponíveis com a Dra. Helena', 'Temos terça, 1/12, às 10h e quinta, 3/12, às 9h30. Qual prefere?', 'pessoal', 'ontem 16:40', { dia: 'ontem', lido: true,
    resumo: 'Oferecem terça 1/12 às 10h ou quinta 3/12 às 9h30. O Claude já preparou o evento de terça e espera o seu ok.',
    liga: [{ txt: 'Entrega: horário achado para o dentista', rota: 'entregas/1045' }, { txt: 'Tarefa: ligar para o dentista', rota: 'agenda/tarefas' }] }),
  m('luisa-lisboa', 'Luísa Prado', 'luisa.prado@exemplo.com', 'Roteiro de Lisboa (rascunho)', 'Montei um primeiro roteiro: 5 dias em Lisboa, 2 em Sintra, 4 no Porto. Vê o que acha.', 'pessoal', 'ontem 14:20', { dia: 'ontem', lido: true, anexos: ['roteiro-lisboa-v1.pdf'],
    resumo: 'Primeiro roteiro da viagem de março: Lisboa (5), Sintra (2), Porto (4). Ela espera a sua opinião, sem prazo.' }),

  // ---- trabalho (9)
  m('rafael-ata', 'Rafael Nunes', 'rafael.nunes@empresa.exemplo.com', 'Ata da reunião semanal (23/11)', 'Segue a ata. Suas ações: revisar o relatório Q4 e enviar a proposta da Marina.', 'trabalho', '08:20', {
    resumo: 'Duas ações suas na ata: revisar o relatório Q4 (feito na terça) e responder a proposta da Marina.' }),
  m('juliana-ferias', 'Juliana (RH)', 'rh@empresa.exemplo.com', 'Férias coletivas: 21/12 a 03/01', 'Confirmamos o recesso de fim de ano. Quem precisar de dias extras deve pedir até 4/12.', 'trabalho', '08:02', {
    resumo: 'Recesso de 21/12 a 03/01; pedidos de dias extras até 4/12.' }),
  m('bruno-q4', 'Bruno Teixeira', 'bruno.teixeira@empresa.exemplo.com', 'Relatório Q4: comentários incorporados', 'Incorporei os seus comentários de terça. Falta só o gráfico de receita por canal.', 'trabalho', '07:55', {
    resumo: 'Seus comentários entraram no relatório; falta um gráfico, que é dele.' }),
  m('produto-pauta', 'Equipe Produto', 'produto@empresa.exemplo.com', 'Workshop de hoje: pauta e sala', 'Hoje, 14h–15h30, sala Ipê. Pauta: priorização do 1º trimestre. Tragam os 3 itens de cada time.', 'trabalho', '07:40', {
    resumo: 'Workshop hoje 14h–15h30 na sala Ipê; leve 3 itens de prioridade.' }),
  m('carla-orcamento', 'Carla Mendes', 'carla.mendes@empresa.exemplo.com', 'Orçamento do fornecedor de vídeo', 'Chegaram dois orçamentos: R$ 18,4 mil e R$ 22 mil. Mando a comparação até amanhã.', 'trabalho', '07:21', {
    resumo: 'Dois orçamentos (R$ 18,4 mil e R$ 22 mil); ela manda a comparação amanhã. Nada a fazer agora.' }),
  m('convite-fechamento', 'Financeiro', 'financeiro@empresa.exemplo.com', 'Convite: Fechamento com o financeiro, sex 17:00', 'Fechamento de novembro: sexta, 27/11, 17h–18h, por vídeo. Aceitar?', 'trabalho', 'ontem 17:45', { dia: 'ontem', lido: true,
    resumo: 'Convite para sexta 17h; sobrepõe 30 minutos da reunião de pais (16h30–17h30).',
    liga: [{ txt: 'Conflito na agenda: sexta 16h30 × 17h00', rota: 'agenda/semana' }] }),
  m('thiago-planilha', 'Thiago Lopes', 'thiago.lopes@empresa.exemplo.com', 'Dúvida na planilha de metas', 'A aba "Canais" está somando outubro duas vezes? O total não bate com o painel.', 'trabalho', 'ontem 16:12', { dia: 'ontem',
    resumo: 'Suspeita de soma duplicada de outubro na aba "Canais". Pede uma checagem sua, sem prazo.' }),
  m('reembolso', 'Financeiro', 'financeiro@empresa.exemplo.com', 'Reembolso aprovado: R$ 312,80', 'O seu reembolso de despesas de outubro foi aprovado e entra na folha de 30/11.', 'trabalho', 'ontem 11:30', { dia: 'ontem', lido: true,
    resumo: 'Reembolso de R$ 312,80 aprovado; cai em 30/11.' }),
  m('ti-senha', 'Suporte de TI', 'ti@empresa.exemplo.com', 'Sua senha expira em 5 dias', 'Troque a senha da rede até 1/12 para não perder o acesso.', 'trabalho', 'ontem 09:00', { dia: 'ontem',
    resumo: 'Trocar a senha da rede até 1/12.' }),

  // ---- finanças (2)
  m('banco-fatura', 'Banco', 'faturas@banco.exemplo.com.br', 'Sua fatura de novembro fechou: R$ 2.318,40', 'Vencimento em 05/12. Pagamento mínimo: R$ 347,76. Veja o detalhamento no aplicativo.', 'financas', '06:10', { anexos: ['fatura-2026-11.pdf'],
    resumo: 'Fatura de R$ 2.318,40, vence em 05/12; 9% acima de outubro (viagem e presente).',
    liga: [{ txt: 'Abrir as notas de Finanças', rota: 'memoria/financas' }] }),
  m('condominio-boleto', 'Condomínio Ed. Aurora', 'boletos@edaurora.exemplo.com.br', 'Boleto de novembro: R$ 742,00', 'Segue o boleto da taxa condominial de novembro, com vencimento em 30/11.', 'financas', 'ontem 10:05', { dia: 'ontem', lido: true, anexos: ['boleto-2026-11.pdf'],
    resumo: 'Boleto de R$ 742,00 (igual a outubro), vence em 30/11. O pagamento já está preparado e espera o seu ok.',
    liga: [{ txt: 'Entrega: boleto do condomínio conferido', rota: 'entregas/1044' }] }),

  // ---- newsletters (3)
  m('news-dados', 'Semana em Dados', 'oi@semanaemdados.exemplo.com', '#142: o gráfico que mente sem mentir', 'Eixos cortados, escalas duplas e outras formas de enganar com números verdadeiros.', 'news', '06:00', { lido: true,
    resumo: 'Três pontos: eixos cortados exageram diferenças; escala dupla sugere correlação; sempre mostrar o zero em barras.' }),
  m('news-cafe', 'Café com Código', 'news@cafecomcodigo.exemplo.com', 'Agentes que rodam sozinhos: o que dá certo', 'Rotinas curtas, aprovação antes de agir fora e registros legíveis. O resto é detalhe.', 'news', 'ontem 07:00', { dia: 'ontem', lido: true,
    resumo: 'Defende rotinas curtas, aprovação antes de ações externas e registros legíveis.' }),
  m('news-viajar', 'Viajar Leve', 'ofertas@viajarleve.exemplo.com', 'Lisboa a partir de R$ 3.390 em março', 'Promoção relâmpago: ida e volta saindo de São Paulo, com uma conexão.', 'news', 'ontem 06:30', { dia: 'ontem', lido: true,
    resumo: 'Oferta SP–Lisboa por R$ 3.390 com conexão; a Vigia de passagens achou R$ 3.480 direto.' }),

  // ---- feitos antes de hoje
  m('escola-reuniao-ontem', 'Escola Aurora', 'secretaria@escolaaurora.exemplo.com.br', 'Reunião de pais: pauta', 'Obrigada pelo retorno! Anotamos a sua sugestão de pauta.', 'pessoal', 'ter 15:10', { dia: 'antes', lido: true, feito: true,
    resumo: 'Respondido na quarta, com o seu ok.', liga: [{ txt: 'Entrega: caixa de ontem triada', rota: 'entregas/1046' }] }),
  m('livraria-pedido', 'Livraria Travessa do Sol', 'pedidos@travessadosol.exemplo.com.br', 'Seu pedido saiu para entrega', 'Pedido 48213 a caminho. Previsão: sexta-feira, 27/11.', 'pessoal', 'ter 11:02', { dia: 'antes', lido: true, feito: true,
    resumo: 'Pedido de livros chega na sexta.' }),
  m('pedro-obrigado', 'Pedro Almeida', 'pedro.almeida@exemplo.com', 'Re: churrasqueira emprestada', 'Valeu! Devolvo no domingo, no futebol.', 'pessoal', 'seg 20:31', { dia: 'antes', lido: true, feito: true,
    resumo: 'Só um agradecimento; nada a fazer.' }),
];

// ------------------------------------------------------------------ domínio de cada e-mail (a lente do LifeOS filtra por ele)
const DOMINIO_DO_GRUPO = { trabalho: 'trabalho', financas: 'financas', news: 'estudos', pessoal: 'pessoas', precisa: 'trabalho' };
const DOMINIO = {
  'imobiliaria-lar': 'casa', 'escola-aurora': 'pessoas', 'marina-proposta': 'trabalho', 'ana-aniversario': 'pessoas', 'mae-fotos': 'pessoas',
  'pedro-futebol': 'lazer', 'condominio-assembleia': 'casa', 'clinica-sorriso': 'saude', 'luisa-lisboa': 'lazer', 'news-viajar': 'lazer',
  'escola-reuniao-ontem': 'pessoas', 'livraria-pedido': 'estudos', 'pedro-obrigado': 'pessoas',
};
for (const x of emails) x.dominio = DOMINIO[x.id] || DOMINIO_DO_GRUPO[x.grupo] || null;

// ------------------------------------------------------------------ o que as páginas e a casca perguntam
if (!LIGADA) emails.push(...emailsGerados(1300)); // o volume (dados/_volume.js): dois anos de e-mails já resolvidos
ligarCaixa(emails);
export const naCaixa = (x) => !x.feito && !x.arquivado;
export const grupoDe = (id) => GRUPOS.find((g) => g.id === id) || GRUPOS[0];
// quantos e-mails esperam uma resposta ou decisão sua agora (o contador da aba E-mail)
export const precisamDeVoce = () => emails.filter((x) => x.grupo === 'precisa' && naCaixa(x)).length;
