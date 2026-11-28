/**
 * Ajuda dos testes do Início e do Diário: falar com a ponte do teste direto (o token vem do `index.html` que ela serve).
 *
 * O arranjo do Início também fica nas preferências do cofre (`lifeos-inicio-v2` em `.lifeos/preferencias.json`), e
 * vale em qualquer navegador: um teste que mexe no arranjo muda o Início do próximo. Quem precisa do arranjo padrão
 * chama `arranjoPadrao()` antes de abrir a página.
 */
import { ORIGEM } from "./_comum.ts";

let token: string | null = null;
export async function tokenDaPonte(): Promise<string> {
  if (token) return token;
  const html = await (await fetch(ORIGEM + "/index.html")).text();
  token = /name="lifeos-token" content="([^"]+)"/.exec(html)?.[1] ?? "";
  return token;
}

export async function api<T = unknown>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(ORIGEM + caminho, {
    method: metodo,
    headers: { "X-LifeOS-Token": await tokenDaPonte(), ...(corpo === undefined ? {} : { "Content-Type": "application/json" }) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${t.slice(0, 200)}`);
  return (t ? JSON.parse(t) : null) as T;
}

/** Tira o arranjo do Início das preferências do cofre: um navegador novo abre o Início no arranjo padrão. */
export async function arranjoPadrao(): Promise<void> {
  await api("PUT", "/api/preferencias", { "lifeos-inicio-v2": null });
}
