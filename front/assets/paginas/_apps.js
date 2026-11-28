// O que as páginas de app compartilham: a lista dos apps e quais estão fixados no menu principal.
// Só o que é personalizado é app. Agenda, Diário e E-mail são partes nativas do LifeOS, com aba própria.
export const APPS = [
  { id: 'financas', nome: 'Finanças', ic: 'wallet', desc: 'Gastos categorizados e contas a pagar', skill: '/check-financas' },
  { id: 'treino', nome: 'Treino', ic: 'dumbbell', desc: 'O plano da semana e a evolução das cargas', skill: '/treino' },
];
// apps fixados no menu principal (entram antes da aba Apps); a escolha fica neste navegador
const CH_FIX = 'lifeos-apps-fixados';
export const fixados = () => { try { const v = JSON.parse(localStorage.getItem(CH_FIX) || '[]'); return Array.isArray(v) ? v.filter((id) => APPS.some((a) => a.id === id)) : []; } catch { return []; } };
export function fixar(id, sim) {
  const v = fixados().filter((x) => x !== id); if (sim) v.push(id);
  try { localStorage.setItem(CH_FIX, JSON.stringify(v)); } catch { /* sem armazenamento: vale só nesta visita */ }
  document.dispatchEvent(new CustomEvent('lifeos:apps-fixados'));
  return v;
}
