// Dados de Apps: só o que é personalizado. O que todo mundo tem (Agenda, Diário, E-mail, Memória) é nativo do LifeOS
// e não aparece aqui como app.
//
// Com a ponte, `INSTALADOS` é preenchido pelo cliente (`clientes/apps.js`) a partir dos manifestos: a pasta, as skills,
// o domínio e o que ficou combinado na entrevista de cada app (o widget do Início e a galáxia leem daqui). Sem a ponte,
// os apps são os de exemplo: Finanças e Treino do cofre de demonstração, com a tela já resolvida (`apps-exemplo.js`).
export { EXEMPLO } from './apps-exemplo.js';

// ------------------------------------------------------------------ o que já vem no LifeOS (para o índice explicar a diferença)
export const NATIVOS = [
  { rota: 'agenda', nome: 'Agenda', ic: 'calcheck', desc: 'Tarefas, hábitos e compromissos, com horário quando tiver' },
  { rota: 'diario', nome: 'Diário', ic: 'notebook', desc: 'A nota de cada dia e os padrões que aparecem' },
  { rota: 'email', nome: 'E-mail', ic: 'mail', desc: 'A caixa já triada, com rascunhos de resposta' },
  { rota: 'memoria', nome: 'Memória', ic: 'book', desc: 'As suas notas, ligadas entre si' },
];

// ------------------------------------------------------------------ os seus apps, por id: { pasta, skills, dominio, notas, entrevista }
export const INSTALADOS = {};
