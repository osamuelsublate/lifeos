// Configurações com a ponte (prompt §8.11): cada seção lê GET /api/config/<seção> e grava com PUT, de forma otimista
// (a tela muda na hora; se a ponte recusar, volta e mostra o motivo). A fatia `config` do GET /api/estado traz o que vale
// logo ao abrir: o movimento das cenas 3D e o modelo padrão do chat.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';

const CACHE = new Map();

function aplicarAparencia(a) {
  if (!a || typeof a !== 'object') return;
  if (a.movimento === false) document.documentElement.dataset.movimento = 'parado';
  else delete document.documentElement.dataset.movimento;
}

if (ponte.ligada) {
  loja.recurso('config', {
    lote: true,
    carregar(fatia) { if (fatia) { CACHE.set('_estado', fatia); aplicarAparencia(fatia.aparencia); } },
    aplicar({ id, dado }) {
      if (!id) return;
      CACHE.delete(id);
      if (id === 'aparencia') aplicarAparencia(dado);
    },
  });
}

export const ligada = () => ponte.ligada;
/** Lê uma seção (`geral`, `aparencia`, `notificacoes`, `permissoes`, `modelos`, `tetos`). */
export async function ler(secao, { fresco = false } = {}) {
  if (!fresco && CACHE.has(secao)) return CACHE.get(secao);
  const v = await ponte.get(`/api/config/${secao}`);
  CACHE.set(secao, v);
  return v;
}
/** Grava campos de uma seção; devolve a seção como a ponte guardou. */
export async function gravar(secao, campos) {
  const v = await ponte.put(`/api/config/${secao}`, campos);
  CACHE.set(secao, v);
  return v;
}
export const esquecer = (secao) => CACHE.delete(secao);
export const servidor = () => ponte.get('/api/servidor?claude=0');
export const motor = () => ponte.get('/api/motor');
export const trocarMotor = (m) => ponte.post('/api/servidor/motor', { motor: m });
export const reindexar = () => ponte.post('/api/servidor/reindexar', {});
export const perigo = (corpo) => ponte.post('/api/servidor/perigo', corpo);
export const conectores = () => ponte.get('/api/conectores');
export const ligarConector = (id, ligado) => ponte.post(`/api/conectores/${encodeURIComponent(id)}/ligar`, { ligado });
export const relerConectores = () => ponte.post('/api/motor/conectores', {});
export const notificacaoDeTeste = () => ponte.post('/api/notificacoes/teste', {});
export const aplicarMovimento = aplicarAparencia;
