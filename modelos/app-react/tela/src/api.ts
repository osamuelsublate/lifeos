// O cliente da API do app: sempre relativo ao prefixo do portão (import.meta.env.BASE_URL = LIFEOS_BASE), nunca um
// endereço fixo. Um erro vira uma exceção com a mensagem que o servidor mandou ({ erro }), pronta para mostrar.

const RAIZ = `${import.meta.env.BASE_URL}api/`;

export class ErroDaApi extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
  }
}

async function pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(RAIZ + caminho.replace(/^\//, ""), {
      method: metodo,
      headers: corpo === undefined ? {} : { "content-type": "application/json" },
      body: corpo === undefined ? null : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroDaApi("O app não respondeu. Confira se ele está ligado.", 0);
  }
  const dado = (await r.json().catch(() => null)) as (T & { erro?: string }) | null;
  if (!r.ok) throw new ErroDaApi(dado?.erro || `O app respondeu com o erro ${r.status}.`, r.status);
  return dado as T;
}

export const api = {
  get: <T>(caminho: string) => pedir<T>("GET", caminho),
  post: <T>(caminho: string, corpo: unknown) => pedir<T>("POST", caminho, corpo),
  put: <T>(caminho: string, corpo: unknown) => pedir<T>("PUT", caminho, corpo),
  delete: <T>(caminho: string) => pedir<T>("DELETE", caminho),
};
