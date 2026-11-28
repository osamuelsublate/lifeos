// Domínios: as áreas da vida. São uma lente do LifeOS inteiro: tarefa, hábito, compromisso, nota e entrega carregam um
// domínio, e a lente do cabeçalho filtra as páginas por ele. As cores vêm das variáveis do tema (classe .dom.<id>).
export const DOMINIOS = [
  { id: 'trabalho', nome: 'Trabalho', ic: 'laptop' },
  { id: 'saude', nome: 'Saúde', ic: 'heartpulse' },
  { id: 'casa', nome: 'Casa', ic: 'home' },
  { id: 'financas', nome: 'Finanças', ic: 'wallet' },
  { id: 'pessoas', nome: 'Pessoas', ic: 'users' },
  { id: 'estudos', nome: 'Estudos', ic: 'grad' },
  { id: 'lazer', nome: 'Lazer', ic: 'plane' },
];
export const dominio = (id) => DOMINIOS.find((d) => d.id === id) || null;
// ------------------------------------------------------------------ listas criadas por você (na Agenda): cada lista é um domínio
// e aparece em todo o LifeOS (lente, pílulas, mover tarefa). A cor sai desta paleta, que funciona nos dois temas.
export const CORES = [['azul', 'var(--link)'], ['verde', 'var(--sucesso)'], ['amarelo', 'var(--atencao)'], ['roxo', 'var(--feito)'], ['laranja', 'var(--marca)'],
  ['vermelho', 'var(--perigo)'], ['rosa', '#e87ba4'], ['água', '#1baf7a'], ['cinza', 'var(--fg-suave)']];
const COR_PADRAO = { trabalho: 'var(--link)', saude: 'var(--sucesso)', casa: 'var(--atencao)', financas: 'var(--feito)', pessoas: 'var(--marca)', estudos: 'var(--fg-suave)', lazer: 'var(--perigo)' };
for (const d of DOMINIOS) d.cor ||= COR_PADRAO[d.id] || 'var(--neutro)';
export const corDe = (id) => dominio(id)?.cor || 'var(--neutro)';
export const ARQUIVADOS = [];
/**
 * Com a ponte, `clientes/agenda.js` troca DOMINIOS pelas listas do cofre (`tarefas/<lista>/_lista.md`) e põe aqui as
 * funções que gravam: criar, editar e arquivar valem na hora e vão para a ponte (se ela recusar, voltam com o aviso).
 * Este módulo é lido pela loja, então não importa o cliente: o cliente é que se pendura aqui.
 */
export const ganchosDasListas = {};
/** A cor de uma lista no cofre ("azul", "var(--link)", "#e87ba4") como a variável do tema que a paleta usa. */
export function corDaPaleta(c) {
  const n = String(c || '').trim(); if (!n) return 'var(--neutro)';
  const k = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return CORES.find(([nome]) => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '') === k)?.[1] || n;
}
/** O nome da cor na paleta ("azul"), que é como o cofre guarda; uma cor fora da paleta vai como está. */
export const nomeDaCor = (c) => CORES.find(([, v]) => v === c)?.[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '') || c;
// a classe .dom.<id> (pílula) e .lente.<id> da lista nova ganham a cor escolhida
export function pintar() {
  let st = document.getElementById('cores-listas');
  if (!st) { st = document.createElement('style'); st.id = 'cores-listas'; document.head.append(st); }
  st.textContent = DOMINIOS.filter((x) => !COR_PADRAO[x.id] || x.cor !== COR_PADRAO[x.id]).map((x) => `.dom.${x.id}, .lente.${x.id} { --dc: ${x.cor}; }`).join('\n');
}
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lista';
/** Cria uma lista (um domínio novo). Devolve o domínio, ou null se o nome já existe. */
export function criarDominio(nome, cor = CORES[0][1]) {
  const n = String(nome || '').trim(); if (!n || DOMINIOS.some((d) => d.nome.toLowerCase() === n.toLowerCase())) return null;
  let id = slug(n), k = 2; while (dominio(id) || ARQUIVADOS.some((d) => d.id === id)) id = slug(n) + '-' + k++;
  const d = { id, nome: n.charAt(0).toUpperCase() + n.slice(1), ic: 'list', cor, sua: true };
  DOMINIOS.push(d); pintar(); ganchosDasListas.criar?.(d); return d;
}
export function editarDominio(id, { nome, cor } = {}) {
  const d = dominio(id); if (!d) return null;
  const n = String(nome ?? d.nome).trim();
  if (n && n.toLowerCase() !== d.nome.toLowerCase() && DOMINIOS.some((x) => x.nome.toLowerCase() === n.toLowerCase())) return null;
  const antes = { nome: d.nome, cor: d.cor };
  if (n) d.nome = n.charAt(0).toUpperCase() + n.slice(1); if (cor) d.cor = cor; pintar(); ganchosDasListas.editar?.(d, antes); return d;
}
/** Arquiva a lista: ela sai do LifeOS (lente, listas) e as tarefas dela voltam para a Caixa de entrada. Nada é apagado. */
export function arquivarDominio(id) {
  const k = DOMINIOS.findIndex((d) => d.id === id); if (k < 0) return null;
  const [d] = DOMINIOS.splice(k, 1); ARQUIVADOS.push(d); ganchosDasListas.arquivar?.(d, k); return d;
}
// a pílula de um domínio (clicável quando `lente` é verdadeiro: muda a lente do LifeOS)
export const pilulaDominio = (id, { lente = false } = {}) => { const d = dominio(id); return d ? `<span class="dom ${d.id}" ${lente ? `data-lente="${d.id}" role="button" title="Ver só ${d.nome}"` : ''}>${d.nome}</span>` : ''; };
// de onde vem o domínio do que não o declara: a skill/rotina que fez, ou a pasta da nota
export const DOMINIO_DO_FLUXO = {
  '/planejar-semana': 'trabalho', '/rascunho': 'trabalho', '/triagem-email': 'trabalho', 'Resumo do dia': 'trabalho',
  '/check-financas': 'financas', '/pagar-contas': 'financas', 'Vigia de preços': 'financas', '/compras': 'casa',
  '/agendar': 'saude', '/treino': 'saude', '/revisar-habitos': 'saude', '/diario': 'saude',
  'Vigia de passagens': 'lazer', '/triagem': 'estudos', '/perguntar-memoria': 'estudos', '/triar-entrada': 'estudos',
};
export const DOMINIO_DA_PASTA = {
  trabalho: 'trabalho', agenda: 'trabalho', email: 'trabalho', hoje: 'trabalho', financas: 'financas', casa: 'casa', treino: 'saude', habitos: 'saude',
  diario: 'saude', pessoas: 'pessoas', viagens: 'lazer', ideias: 'estudos', leituras: 'estudos',
};
