// O cliente de Entregas: o que a página precisa da ponte além do cache central da loja.
//
// A lista e o "lida" já vêm da loja (os recursos centrais `execucoes` e `entregas`, de `GET /api/estado` e do SSE):
// `loja.entregas()`, `loja.novas()`, `loja.lerEntrega(id)` (`POST /api/entregas/:id/lida`) e `loja.lerTodas()`
// (`POST /api/entregas/lidas`). Aqui fica o que é sob demanda:
//
// - `garantir(id)`: o endereço aberto é de uma entrega fora das 100 execuções recentes (ou de um pedido que acabou de
//   nascer e o SSE ainda não trouxe): busca a execução (`GET /api/execucoes/:id`, com a entrega resolvida).
// - `pedirAjuste(r, texto)`: "Não era bem isso?" (tipo B): `POST /api/entregas/:id/ajuste`, que roda a mesma skill de
//   novo, no mesmo modelo e com a mesma origem.
// - `markdown(txt, esc, escA)`: o texto da entrega, sanitizado: tudo é escapado antes; só então entram as marcas.
import { ponte } from '../ponte.js';
import { loja } from '../loja.js';
import { ARQUIVOS } from '../dados/memoria.js';

export const LIGADA = ponte.ligada;

const BUSCAS = new Map();
/**
 * Se a execução existe na ponte, sem pedir um endereço que pode dar 404 (o navegador anota o 404 no console): pela
 * entrega dela e, sem entrega, pela lista das recentes.
 */
export async function existeNaPonte(id) {
  try {
    if ((await ponte.get(`/api/entregas?execucao=${encodeURIComponent(id)}&limite=1`)).length) return true;
    return (await ponte.get('/api/execucoes?limite=200')).some((x) => String(x.id) === String(id));
  } catch { return false; }
}
/** A execução de uma entrega, buscada na ponte se não está no cache. Resolve com ela, ou `null`. */
export function garantir(id) {
  id = String(id);
  const r = loja.exec(id);
  if (r && !r.parcial) return Promise.resolve(r);
  if (!LIGADA || id.startsWith('novo-') || !/^[\w-]{1,40}$/.test(id)) return Promise.resolve(r || null);
  if (!BUSCAS.has(id)) {
    BUSCAS.set(id, existeNaPonte(id).then(async (sim) => { if (sim) await loja.atualizar(id); return loja.exec(id) || null; })
      .finally(() => setTimeout(() => BUSCAS.delete(id), 3000)));
  }
  return BUSCAS.get(id);
}

/** O título do pedido de ajuste: a skill da entrega (a loja a reconhece pela primeira palavra), ou o pedido. */
const baseDoAjuste = (r) => (r.fluxo?.startsWith('/') ? r.fluxo : r.titulo);

/**
 * Pede o ajuste. Com a ponte, devolve a execução nova (já no cache); sem ela, a da simulação.
 * Mantém a origem: o ajuste de uma entrega de rotina continua sendo de rotina (e para de novo em Aprovações).
 */
export async function pedirAjuste(r, texto) {
  if (LIGADA && r.entrega && !r.provisoria) {
    const x = await ponte.post(`/api/entregas/${encodeURIComponent(r.entrega.id || r.id)}/ajuste`, { texto });
    await loja.atualizar(x.id);
    return loja.exec(x.id) || { id: String(x.id) };
  }
  return loja.criar(`${baseDoAjuste(r)} ${texto}`, { modelo: r.modelo, gatilho: r.gatilho, ...(r.origem ? { origem: r.origem } : {}) });
}

/** A nota de um `[[link]]`: a da árvore da Memória; com a ponte, o caminho no cofre mesmo que a árvore ainda não o tenha. */
function acharNota(n) {
  const c = ARQUIVOS.find((a) => a.c === n || a.c === n + '.md' || a.c.endsWith('/' + n + '.md') || a.c.endsWith('/' + n))?.c;
  if (c) return c;
  if (!LIGADA || /(^|\/)\.\.(\/|$)/.test(n) || n.startsWith('/')) return null;
  return /\.[a-z0-9]+$/i.test(n) ? n : n + '.md';
}

/**
 * O Markdown simples da entrega (as marcas do leitor da Memória): `##`/`###`, tabelas, listas, `- [ ]`, `**`, `*`,
 * `` ` `` e `[[nota|apelido]]`. **Sem HTML cru**: cada linha é escapada antes de qualquer marca, e os links só
 * apontam para `#/memoria/…`.
 */
export function markdown(txt, esc, escA = esc) {
  const linha = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, n, ap) => {
      const bruto = n.trim().replace(/&lt;/g, '<').replace(/&amp;/g, '&'); // o nome já veio escapado; o caminho é escapado de novo no atributo
      const c = acharNota(bruto), rot = ap || n.split('/').pop().replace(/\.md$/, '');
      return c ? `<a href="#/memoria/${escA(c)}">${rot}</a>` : `<i>${rot}</i>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>');
  const ls = String(txt || '').split('\n'), out = [];
  let i = 0;
  while (i < ls.length) {
    const l = ls[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = /^(#{2,3})\s+(.*)/.exec(l))) { out.push(`<h${m[1].length}>${linha(m[2])}</h${m[1].length}>`); i++; continue; }
    if (/^#\s+/.test(l)) { out.push(`<h2>${linha(l.replace(/^#\s+/, ''))}</h2>`); i++; continue; }
    if (l.startsWith('|')) {
      const linhas = [];
      while (i < ls.length && ls[i].startsWith('|')) linhas.push(ls[i++]);
      const cels = (s) => s.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const corpo = linhas.filter((s, k) => !(k === 1 && /^[\s|:-]+$/.test(s))), cab = cels(corpo[0]);
      out.push(`<div class="mem-rolagem"><table>${cab.some(Boolean) ? `<thead><tr>${cab.map((c) => `<th>${linha(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${corpo.slice(1).map((s) => `<tr>${cels(s).map((c) => `<td>${linha(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^(- |\* |\d+\. )/.test(l)) {
      const ord = /^\d/.test(l), itens = [];
      while (i < ls.length && /^(- |\* |\d+\. )/.test(ls[i])) {
        const s = ls[i++].replace(/^(- |\* |\d+\. )/, ''), c = /^\[( |x)\]\s+(.*)/.exec(s);
        itens.push(c ? `<li class="chk"><input type="checkbox" aria-label="Marcar" ${c[1] === 'x' ? 'checked' : ''}><span>${linha(c[2])}</span></li>` : `<li>${linha(s)}</li>`);
      }
      out.push(`<${ord ? 'ol' : 'ul'}>${itens.join('')}</${ord ? 'ol' : 'ul'}>`);
      continue;
    }
    out.push(`<p>${linha(l)}</p>`); i++;
  }
  return out.join('');
}
