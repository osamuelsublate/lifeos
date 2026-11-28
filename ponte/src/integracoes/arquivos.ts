import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Os arquivos de cache das integrações (`agenda/espelho/*.json`, `email/espelho/caixa.json`,
 * `email/demonstracao.json`). Caminhos fixos, escolhidos pela ponte: nada aqui vem de fora.
 * A leitura guarda o último conteúdo pelo `mtime`, porque a tela do e-mail lê a caixa a cada pedido.
 */

const cache = new Map<string, { mtime: number; tamanho: number; dado: unknown }>();

export interface Lido<T = unknown> {
  dado: T;
  mtime: number;
}

export function lerJson<T = unknown>(raiz: string, rel: string): Lido<T> | null {
  const arq = join(raiz, rel);
  let st;
  try {
    st = statSync(arq);
  } catch {
    return null;
  }
  const c = cache.get(arq);
  if (c && c.mtime === st.mtimeMs && c.tamanho === st.size) return { dado: c.dado as T, mtime: st.mtimeMs };
  try {
    const dado = JSON.parse(readFileSync(arq, "utf8")) as T;
    cache.set(arq, { mtime: st.mtimeMs, tamanho: st.size, dado });
    return { dado, mtime: st.mtimeMs };
  } catch {
    return null; // arquivo pela metade ou quebrado: vale como "sem espelho"
  }
}

export function gravarJson(raiz: string, rel: string, dado: unknown) {
  const arq = join(raiz, rel);
  mkdirSync(dirname(arq), { recursive: true });
  const tmp = `${arq}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(dado, null, 2) + "\n");
  renameSync(tmp, arq);
  cache.delete(arq);
}
