// Dados de exemplo de Apps: só o que é personalizado. O que todo mundo tem (Agenda, Diário, E-mail, Memória) é nativo
// do LifeOS e não aparece aqui como app.

// ------------------------------------------------------------------ o que já vem no LifeOS (para o índice explicar a diferença)
export const NATIVOS = [
  { rota: 'agenda', nome: 'Agenda', ic: 'calcheck', desc: 'Tarefas, hábitos e compromissos, com horário quando tiver' },
  { rota: 'diario', nome: 'Diário', ic: 'notebook', desc: 'A nota de cada dia e os padrões que aparecem' },
  { rota: 'email', nome: 'E-mail', ic: 'mail', desc: 'A caixa já triada, com rascunhos de resposta' },
  { rota: 'memoria', nome: 'Memória', ic: 'book', desc: 'As suas notas, ligadas entre si' },
];

// ------------------------------------------------------------------ os seus apps (os números batem com Finanças e Treino)
export const INSTALADOS = {
  financas: { criado: '2 nov', pasta: 'financas/', usoSemana: 5, vivo: 'R$ 5.704 em novembro', sub: '62% do orçamento do mês', skills: ['/check-financas', '/pagar-contas'], dominio: 'financas' },
  treino: { criado: '9 nov', pasta: 'treino/', usoSemana: 4, vivo: 'Hoje, 19:00: Força C', sub: '3 de 6 sessões na semana', skills: ['/treino'], dominio: 'saude' },
};

// ------------------------------------------------------------------ sugeridos pelo Claude, a partir do que ele viu nas notas
export const SUGERIDOS = [
  { id: 'leituras', nome: 'Leituras', ic: 'book', desc: 'Fila de leitura, notas por livro e o que ler em seguida', porque: 'Você citou 4 livros no diário em novembro e já tem 4 notas em leituras/',
    pedido: 'Leituras: a fila de livros, notas por livro e o que ler em seguida' },
  { id: 'viagens', nome: 'Viagens', ic: 'plane', desc: 'Roteiro, documentos, reservas e o preço das passagens num lugar só', porque: 'A Vigia de passagens já acompanha SP–Lisboa para março',
    pedido: 'Viagens: roteiro de Lisboa (12–26 mar), documentos, reservas e preço das passagens' },
  { id: 'casa', nome: 'Casa', ic: 'home', desc: 'Contas fixas, manutenção, compras do mês e o contrato do apartamento', porque: '6 e-mails de condomínio e imobiliária neste mês',
    pedido: 'Casa: contas fixas, manutenção, compras do mês e o contrato do apartamento' },
  { id: 'estudio', nome: 'Estúdio', ic: 'image', desc: 'Criação de imagens e vídeos: uma galeria das suas criações, com variações lado a lado', porque: 'Você perguntou se dava para criar imagens e vídeos pelo LifeOS',
    extra: 'Skills /gerar-imagem e /gerar-video. O Claude escreve o prompt e chama o gerador; como gerar custa por peça, cada pedido passa pela sua aprovação.',
    pedido: 'Estúdio: criar imagens e vídeos a partir de um pedido, com galeria, variações lado a lado e as skills /gerar-imagem e /gerar-video (gerar custa: sempre pedir aprovação)' },
];
