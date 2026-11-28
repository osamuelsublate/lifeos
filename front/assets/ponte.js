// O cliente da ponte: o único jeito de o front falar com a ponte.
//
// - `api(metodo, caminho, corpo)` manda o token em `X-LifeOS-Token` e devolve o JSON; erro vira `ErroDaPonte`
//   com a mensagem pronta para o toast. O corpo pode ser um objeto (JSON), um `FormData` ou binário (`Blob`, como o
//   WAV da voz, vai cru com o `type` do Blob).
// - `em(canal, fn)` assina o SSE global (`muda`, `entrega`, `notif`, `execucao`, `aprovacao`), com uma única
//   conexão `EventSource` para o app inteiro, que reconecta sozinha.
// - `ligada` é falso quando a página foi aberta sem a ponte (um servidor de arquivos qualquer): o app então roda
//   com os dados que já tem, como o protótipo.

const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.content || '';
const TOKEN = meta('lifeos-token');

export class ErroDaPonte extends Error {
  constructor(codigo, mensagem, status = 0) { super(mensagem); this.codigo = codigo; this.status = status; }
}

export const ponte = {
  ligada: !!TOKEN,
  origem: meta('lifeos-ponte') || location.origin,

  async api(metodo, caminho, corpo) {
    if (!TOKEN) throw new ErroDaPonte('sem_ponte', 'A ponte do LifeOS não está ligada.');
    // corpo: objeto (vai em JSON), FormData, ou binário (Blob/ArrayBuffer/TypedArray, vai cru com o tipo do Blob)
    const binario = corpo instanceof Blob || corpo instanceof ArrayBuffer || ArrayBuffer.isView(corpo);
    const tipo = corpo === undefined || corpo instanceof FormData ? null
      : binario ? (corpo instanceof Blob && corpo.type) || 'application/octet-stream' : 'application/json';
    let r;
    try {
      r = await fetch(caminho, {
        method: metodo,
        headers: { 'X-LifeOS-Token': TOKEN, ...(tipo ? { 'Content-Type': tipo } : {}) },
        body: corpo === undefined ? undefined : corpo instanceof FormData || binario ? corpo : JSON.stringify(corpo),
      });
    } catch {
      avisarForaDoAr(true);
      throw new ErroDaPonte('fora_do_ar', 'A ponte do LifeOS não respondeu.');
    }
    avisarForaDoAr(false);
    if (r.status === 204) return null;
    const dado = await r.json().catch(() => null);
    if (!r.ok) throw new ErroDaPonte(dado?.erro?.codigo || 'erro', dado?.erro?.mensagem || `Erro ${r.status}.`, r.status);
    return dado;
  },
  get: (c) => ponte.api('GET', c),
  post: (c, corpo = {}) => ponte.api('POST', c, corpo),
  put: (c, corpo) => ponte.api('PUT', c, corpo),
  patch: (c, corpo) => ponte.api('PATCH', c, corpo),
  del: (c) => ponte.api('DELETE', c),

  /** Assina um canal do SSE global. Devolve a função que cancela. */
  em(canal, fn) {
    abrirSse();
    const h = (e) => { try { fn(JSON.parse(e.data)); } catch (err) { console.error('[ponte]', canal, err); } };
    fonte?.addEventListener(canal, h);
    return () => fonte?.removeEventListener(canal, h);
  },

  /** O SSE de uma execução (etapas, texto aos poucos, pergunta, aprovação, fim). */
  execucao(id, fn) {
    if (!TOKEN) return () => {};
    const es = new EventSource(`/api/execucoes/${encodeURIComponent(id)}/eventos?t=${encodeURIComponent(TOKEN)}`);
    es.onmessage = (e) => { try { fn(JSON.parse(e.data)); } catch (err) { console.error('[ponte] execução', err); } };
    return () => es.close();
  },

  /** Avisa quando a ponte cai ou volta (a casca mostra o estado "fora do ar"). */
  aoMudarConexao(fn) { ouvintesConexao.add(fn); return () => ouvintesConexao.delete(fn); },
  get foraDoAr() { return foraDoAr; },
};

let fonte = null;
function abrirSse() {
  if (fonte || !TOKEN) return;
  fonte = new EventSource(`/api/eventos?t=${encodeURIComponent(TOKEN)}`);
  fonte.onopen = () => avisarForaDoAr(false);
  fonte.onerror = () => { if (fonte.readyState !== EventSource.OPEN) avisarForaDoAr(true); };
}

let foraDoAr = false;
const ouvintesConexao = new Set();
function avisarForaDoAr(v) {
  if (v === foraDoAr) return;
  foraDoAr = v;
  ouvintesConexao.forEach((f) => { try { f(v); } catch { /* ok */ } });
}
