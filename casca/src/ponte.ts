// O cliente da ponte da casca nova: a mesma lógica de ponte.js, da casca antiga em TypeScript.
//
// - `api(metodo, caminho, corpo)` manda o token em `X-LifeOS-Token` e devolve o JSON; erro vira `ErroDaPonte` com a
//   mensagem pronta para o aviso. O corpo pode ser um objeto (JSON), um `FormData` ou binário (vai cru, com o tipo).
// - `em(canal, fn)` assina o SSE global (`muda`, `entrega`, `notif`…), com uma única conexão para a casca inteira.
// - `execucao(id, fn)` assina o SSE de uma execução (o passo a passo do chat).
// - O token vem da `<meta name="lifeos-token">` que a ponte injeta no index.html de /nova/ (como no de /).

const meta = (n: string) => document.querySelector<HTMLMetaElement>(`meta[name="${n}"]`)?.content || "";
const TOKEN = meta("lifeos-token");

export class ErroDaPonte extends Error {
  codigo: string;
  status: number;
  constructor(codigo: string, mensagem: string, status = 0) {
    super(mensagem);
    this.codigo = codigo;
    this.status = status;
  }
}

type Corpo = unknown;
type Ouvinte = (fora: boolean) => void;

let fonte: EventSource | null = null;
let foraDoAr = false;
const ouvintesConexao = new Set<Ouvinte>();

function avisarForaDoAr(v: boolean) {
  if (v === foraDoAr) return;
  foraDoAr = v;
  ouvintesConexao.forEach((f) => {
    try {
      f(v);
    } catch {
      /* ok */
    }
  });
}

function abrirSse() {
  if (fonte || !TOKEN) return;
  fonte = new EventSource(`/api/eventos?t=${encodeURIComponent(TOKEN)}`);
  fonte.onopen = () => avisarForaDoAr(false);
  fonte.onerror = () => {
    if (fonte && fonte.readyState !== EventSource.OPEN) avisarForaDoAr(true);
  };
}

async function api<T = any>(metodo: string, caminho: string, corpo?: Corpo): Promise<T> {
  if (!TOKEN) throw new ErroDaPonte("sem_ponte", "A ponte do LifeOS não está ligada.");
  const binario = corpo instanceof Blob || corpo instanceof ArrayBuffer || ArrayBuffer.isView(corpo);
  const tipo =
    corpo === undefined || corpo instanceof FormData
      ? null
      : binario
        ? (corpo instanceof Blob && corpo.type) || "application/octet-stream"
        : "application/json";
  let r: Response;
  try {
    r = await fetch(caminho, {
      method: metodo,
      headers: { "X-LifeOS-Token": TOKEN, ...(tipo ? { "Content-Type": tipo } : {}) },
      body: corpo === undefined ? undefined : corpo instanceof FormData || binario ? (corpo as BodyInit) : JSON.stringify(corpo),
    });
  } catch {
    avisarForaDoAr(true);
    throw new ErroDaPonte("fora_do_ar", "A ponte do LifeOS não respondeu.");
  }
  avisarForaDoAr(false);
  if (r.status === 204) return null as T;
  const dado = await r.json().catch(() => null);
  if (!r.ok) throw new ErroDaPonte(dado?.erro?.codigo || "erro", dado?.erro?.mensagem || `Erro ${r.status}.`, r.status);
  return dado as T;
}

export const ponte = {
  ligada: !!TOKEN,
  api,
  get: <T = any>(c: string) => api<T>("GET", c),
  post: <T = any>(c: string, corpo: Corpo = {}) => api<T>("POST", c, corpo),
  put: <T = any>(c: string, corpo: Corpo) => api<T>("PUT", c, corpo),

  /** Assina um canal do SSE global. Devolve a função que cancela. */
  em(canal: string, fn: (dado: any) => void): () => void {
    abrirSse();
    const h = (e: Event) => {
      try {
        fn(JSON.parse((e as MessageEvent).data));
      } catch (err) {
        console.error("[ponte]", canal, err);
      }
    };
    fonte?.addEventListener(canal, h);
    return () => fonte?.removeEventListener(canal, h);
  },

  /** O SSE de uma execução (etapas, texto aos poucos, pergunta, aprovação, fim). */
  execucao(id: string, fn: (ev: any) => void): () => void {
    if (!TOKEN) return () => {};
    const es = new EventSource(`/api/execucoes/${encodeURIComponent(id)}/eventos?t=${encodeURIComponent(TOKEN)}`);
    es.onmessage = (e) => {
      try {
        fn(JSON.parse(e.data));
      } catch (err) {
        console.error("[ponte] execução", err);
      }
    };
    return () => es.close();
  },

  aoMudarConexao(fn: Ouvinte) {
    ouvintesConexao.add(fn);
    return () => ouvintesConexao.delete(fn);
  },
  get foraDoAr() {
    return foraDoAr;
  },
};
