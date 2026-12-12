import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../nucleo/config.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";
import { PERMISSAO_DO_APP, SLUG_DO_APP, type ContratoDoApp } from "./contrato.ts";
import { pastasDoApp } from "./dados-app.ts";

/**
 * As permissões de um app plugin (docs/reestruturacao/spec.md §6.3, onda 5.3). O app pede no contrato
 * (`permissoes`: `notas:<pasta>`, `agenda`, `email`, `claude`, `avisos`); a pessoa concede na tela do app (menu ›
 * Permissões); a API do LifeOS para os apps (`api-dos-apps.ts`) só responde ao que foi pedido **e** concedido.
 *
 * - As concessões ficam em `<pastaDeDados>/apps/<slug>/permissoes.json` (`{ versao: 1, concedidas: [...] }`), na raiz da
 *   pasta do app, fora das pastas montadas no container (`dados/` e `arquivos/`): o app não concede nada a si mesmo.
 * - A chave do app (`LIFEOS_CHAVE_APP`) é gerada pelo LifeOS na primeira subida e fica em
 *   `<pastaDeDados>/apps/<slug>/chave-da-api` (permissão 600), também fora das pastas montadas; o container recebe só
 *   pela variável. Uma permissão tirada do contrato deixa de valer, mesmo concedida antes.
 * - A chave pública do app (`LIFEOS_CHAVE_PUBLICA`, onda 3.3) é outra: a que quem chama as `rotas.publicas` pela
 *   internet manda em `X-API-Key` (o app confere). Fica em `<pastaDeDados>/apps/<slug>/chave-publica` (600), gerada na
 *   primeira vez, e a pessoa copia no painel Internet. Vazar uma nunca dá a outra.
 */

export const ARQUIVO_DAS_PERMISSOES = "permissoes.json";
export const ARQUIVO_DA_CHAVE = "chave-da-api";
export const ARQUIVO_DA_CHAVE_PUBLICA = "chave-publica";
export const PREFIXO_DA_API = "/_lifeos/v1/";
/** Como o container chega ao host (o compose do app traz `extra_hosts: host.docker.internal:host-gateway`). */
export const HOST_NO_CONTAINER = "host.docker.internal";

/** Como dizer na mensagem o que vale como permissão. */
export const PERMISSAO_DO_APP_TEXTO = "notas:<pasta>, agenda, email, claude ou avisos";

export type TipoDePermissao = "notas" | "agenda" | "email" | "claude" | "avisos";

export interface PermissaoDoApp {
  /** Como está no contrato (`notas:financas`, `avisos`). */
  permissao: string;
  tipo: TipoDePermissao;
  /** A pasta de `notas:<pasta>`; `null` nas outras. */
  alvo: string | null;
  /** O nome na tela ("Mandar avisos"). */
  nome: string;
  /** O que o app pode fazer com ela, numa frase. */
  descricao: string;
  concedida: boolean;
}

export interface Concessoes {
  versao: 1;
  concedidas: string[];
  em: string | null;
}

/** O tipo e a pasta de uma permissão do contrato (`notas:financas` → `notas`, `financas`). */
export function lerPermissao(p: string): { tipo: TipoDePermissao; alvo: string | null } | null {
  if (!PERMISSAO_DO_APP.test(p)) return null;
  const [tipo, ...resto] = p.split(":");
  return { tipo: tipo as TipoDePermissao, alvo: resto.length ? resto.join(":") : null };
}

/** O nome e a frase de cada permissão, como a tela e o 403 mostram. */
export function descreverPermissao(p: string): { nome: string; descricao: string } {
  const l = lerPermissao(p);
  switch (l?.tipo) {
    case "notas":
      return { nome: `Ler as notas de ${l.alvo}/`, descricao: `Ler (nunca mudar) as notas da pasta ${l.alvo}/ do cofre.` };
    case "agenda":
      return { nome: "Ler a agenda", descricao: "Ler os eventos da agenda (nunca criar, mudar ou apagar)." };
    case "email":
      return { nome: "Ler o e-mail e preparar rascunhos", descricao: "Ler a caixa de entrada e guardar rascunhos. Enviar, nunca: só você envia." };
    case "claude":
      return { nome: "Fazer pedidos ao Claude", descricao: "Mandar pedidos curtos ao Claude, sem ferramentas; cada um aparece em Atividade." };
    case "avisos":
      return { nome: "Mandar avisos", descricao: "Mandar avisos para o sino do LifeOS." };
    default:
      return { nome: p, descricao: "Permissão desconhecida." };
  }
}

const arquivoDasPermissoes = (pastaDeDados: string, slug: string) => join(pastasDoApp(pastaDeDados, slug).raiz, ARQUIVO_DAS_PERMISSOES);
const arquivoDaChave = (pastaDeDados: string, slug: string, arquivo = ARQUIVO_DA_CHAVE) => join(pastasDoApp(pastaDeDados, slug).raiz, arquivo);

function exigirSlug(slug: string) {
  if (!SLUG_DO_APP.test(slug)) throw new ErroDaPonte(400, "invalido", `Slug de app inválido: ${slug}`);
}

/** As concessões gravadas (arquivo ausente ou quebrado = nenhuma). */
export function lerConcessoes(pastaDeDados: string, slug: string): Concessoes {
  exigirSlug(slug);
  try {
    const x = JSON.parse(readFileSync(arquivoDasPermissoes(pastaDeDados, slug), "utf8")) as Partial<Concessoes>;
    const concedidas = Array.isArray(x.concedidas) ? [...new Set(x.concedidas.filter((p): p is string => typeof p === "string" && PERMISSAO_DO_APP.test(p)))] : [];
    return { versao: 1, concedidas, em: typeof x.em === "string" ? x.em : null };
  } catch {
    return { versao: 1, concedidas: [], em: null };
  }
}

/** Grava as concessões por cima, de uma vez (temporário e `rename`), com permissão 600. */
export function gravarConcessoes(pastaDeDados: string, slug: string, concedidas: string[]): Concessoes {
  exigirSlug(slug);
  const raiz = pastasDoApp(pastaDeDados, slug).raiz;
  mkdirSync(raiz, { recursive: true, mode: 0o700 });
  const c: Concessoes = { versao: 1, concedidas: [...new Set(concedidas)].sort(), em: new Date().toISOString() };
  const arq = arquivoDasPermissoes(pastaDeDados, slug);
  const tmp = `${arq}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(c, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, arq);
  return c;
}

/** O que o app pediu, cada um com o nome na tela e se está concedido. */
export function permissoesDoApp(contrato: Pick<ContratoDoApp, "permissoes">, c: Concessoes): PermissaoDoApp[] {
  const dadas = new Set(c.concedidas);
  return [...new Set(contrato.permissoes)].flatMap((p) => {
    const l = lerPermissao(p);
    return l ? [{ permissao: p, tipo: l.tipo, alvo: l.alvo, ...descreverPermissao(p), concedida: dadas.has(p) }] : [];
  });
}

/** Liga ou desliga uma permissão que o app pediu. Pedir o que o contrato não traz é recusado. */
export function concederPermissao(pastaDeDados: string, contrato: Pick<ContratoDoApp, "slug" | "permissoes">, permissao: string, concedida: boolean): PermissaoDoApp[] {
  if (!contrato.permissoes.includes(permissao))
    throw new ErroDaPonte(400, "invalido", `O app ${contrato.slug} não pediu a permissão "${permissao}" (só dá para conceder o que está no contrato).`);
  const atual = lerConcessoes(pastaDeDados, contrato.slug).concedidas.filter((p) => p !== permissao);
  const c = gravarConcessoes(pastaDeDados, contrato.slug, concedida ? [...atual, permissao] : atual);
  return permissoesDoApp(contrato, c);
}

/** As permissões valendo agora: pedidas no contrato e concedidas. */
export function permissoesValendo(contrato: Pick<ContratoDoApp, "permissoes">, c: Concessoes): Set<string> {
  const pedidas = new Set(contrato.permissoes);
  return new Set(c.concedidas.filter((p) => pedidas.has(p)));
}

/** O 403 com o motivo, pronto para o app mostrar. */
export function semPermissao(nomeDoApp: string, permissao: string, pedida: boolean): ErroDaPonte {
  const { nome } = descreverPermissao(permissao);
  return new ErroDaPonte(
    403,
    "sem_permissao",
    pedida
      ? `O app ${nomeDoApp} não tem permissão para isto (${nome.toLowerCase()}): a pessoa ainda não concedeu. Ela concede na tela do app › Permissões.`
      : `O app ${nomeDoApp} não pediu a permissão "${permissao}" (${nome.toLowerCase()}): ponha em "permissoes" no lifeos-app.json, e a pessoa concede na tela do app › Permissões.`,
  );
}

/** Lança o 403 se a permissão não vale. */
export function exigirPermissao(contrato: Pick<ContratoDoApp, "nome" | "permissoes">, c: Concessoes, permissao: string) {
  if (permissoesValendo(contrato, c).has(permissao)) return;
  throw semPermissao(contrato.nome, permissao, contrato.permissoes.includes(permissao));
}

/**
 * As pastas de notas valendo (`notas:<pasta>`), e se `caminho` (relativo ao cofre) cai dentro de uma delas. O caminho
 * já vem normalizado (`a/b/c.md`).
 */
export function pastasDeNotas(contrato: Pick<ContratoDoApp, "permissoes">, c: Concessoes): string[] {
  return [...permissoesValendo(contrato, c)].flatMap((p) => {
    const l = lerPermissao(p);
    return l?.tipo === "notas" && l.alvo ? [l.alvo] : [];
  });
}
export const dentroDaPasta = (caminho: string, pasta: string) => caminho === pasta || caminho.startsWith(`${pasta}/`);

/** Lê a chave do arquivo, ou gera (32 bytes aleatórios, arquivo 600) na primeira vez. */
function chaveEmArquivo(pastaDeDados: string, slug: string, arquivo: string): string {
  exigirSlug(slug);
  const arq = arquivoDaChave(pastaDeDados, slug, arquivo);
  if (existsSync(arq)) {
    const k = readFileSync(arq, "utf8").trim();
    if (/^[a-f0-9]{64}$/.test(k)) return k;
  }
  mkdirSync(pastasDoApp(pastaDeDados, slug).raiz, { recursive: true, mode: 0o700 });
  const k = randomBytes(32).toString("hex");
  writeFileSync(arq, k + "\n", { mode: 0o600 });
  chmodSync(arq, 0o600);
  return k;
}

/** A chave existente no arquivo (sem gerar), ou `null`. */
function chaveDoArquivo(pastaDeDados: string, slug: string, arquivo: string): string | null {
  if (!SLUG_DO_APP.test(slug)) return null;
  try {
    const k = readFileSync(arquivoDaChave(pastaDeDados, slug, arquivo), "utf8").trim();
    return /^[a-f0-9]{64}$/.test(k) ? k : null;
  } catch {
    return null;
  }
}

/** A chave do app (a da API do LifeOS): lê, ou gera (32 bytes aleatórios, arquivo 600) na primeira vez. */
export const chaveDoApp = (pastaDeDados: string, slug: string): string => chaveEmArquivo(pastaDeDados, slug, ARQUIVO_DA_CHAVE);

/** A chave existente do app (sem gerar), ou `null`. */
export const chaveExistente = (pastaDeDados: string, slug: string): string | null => chaveDoArquivo(pastaDeDados, slug, ARQUIVO_DA_CHAVE);

/** A chave pública do app (`X-API-Key` das rotas públicas): lê, ou gera (arquivo 600) na primeira vez. */
export const chavePublicaDoApp = (pastaDeDados: string, slug: string): string => chaveEmArquivo(pastaDeDados, slug, ARQUIVO_DA_CHAVE_PUBLICA);

/** Compara a chave recebida com a do app, em tempo constante. */
export function chaveConfere(recebida: string, certa: string | null): boolean {
  if (!certa || !recebida) return false;
  const a = Buffer.from(recebida);
  const b = Buffer.from(certa);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** O endereço da API como o container vê (`http://host.docker.internal:7732/_lifeos/v1/`). */
export const urlDaApiNoContainer = (c: Pick<Config, "portaDaApiDosApps">) => `http://${HOST_NO_CONTAINER}:${c.portaDaApiDosApps ?? 7732}${PREFIXO_DA_API}`;

/** As variáveis que o compose do app recebe: `LIFEOS_API` e `LIFEOS_CHAVE_APP` (gerada aqui na primeira vez). */
export function envDaApi(c: Pick<Config, "pastaDeDados" | "portaDaApiDosApps">, slug: string): { LIFEOS_API: string; LIFEOS_CHAVE_APP: string } {
  return { LIFEOS_API: urlDaApiNoContainer(c), LIFEOS_CHAVE_APP: chaveDoApp(c.pastaDeDados, slug) };
}

// ------------------------------------------------------------------ a rede do Docker

/** A rede de um app (`<prefixo><slug>-rede`): as sub-redes e os gateways (o lado do host, que nunca conta como app). */
export interface RedeDoApp {
  slug: string;
  subredes: string[];
  gateways: string[];
}

/** `::ffff:172.18.0.2` → `172.18.0.2`; só IPv4 (as redes dos apps são IPv4). */
export function ipv4(endereco: string | undefined): string | null {
  if (!endereco) return null;
  const e = endereco.startsWith("::ffff:") ? endereco.slice(7) : endereco;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(e);
  if (!m || m.slice(1).some((x) => Number(x) > 255)) return null;
  return e;
}

const numero = (ip: string) => ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);

/** O IPv4 está na sub-rede (`172.18.0.0/16`)? */
export function naSubrede(ip: string, cidr: string): boolean {
  const [base, bits] = cidr.split("/");
  const b = ipv4(base);
  const n = Number(bits);
  if (!b || !Number.isInteger(n) || n < 8 || n > 32) return false;
  const mascara = n === 32 ? 0xffffffff : (0xffffffff << (32 - n)) >>> 0;
  return ((numero(ip) & mascara) >>> 0) === ((numero(b) & mascara) >>> 0);
}

/**
 * De que app vem o pedido, pelo IP de origem: o app cuja rede contém o IP (e o IP não é o gateway, que é o host).
 * `null` = fora da rede de qualquer app (o host, a rede local, outro container): recusa.
 */
export function appDoIp(ip: string | null, redes: RedeDoApp[]): string | null {
  if (!ip) return null;
  for (const r of redes) {
    if (r.gateways.includes(ip)) continue;
    if (r.subredes.some((s) => naSubrede(ip, s))) return r.slug;
  }
  return null;
}
