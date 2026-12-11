import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { resolverNoCofre } from "../cofre/caminhos.ts";
import { hoje as hojeNoFuso } from "../dominio/tempo.ts";
import { caminhoDoManifesto, lerYaml, validarManifesto, type Manifesto } from "../motor/claude/manifesto.ts";
import { HOST, type Config } from "../nucleo/config.ts";
import { dadosDasFontes, jsonSeguro, type DadosDasFontes } from "../artefatos/origem.ts";
import { caminhoDaTela, SLUG_DE_APP, type TelaDoApp } from "./vista.ts";

/**
 * A vista e o widget de um app na origem isolada (docs/apps-vista.md): `GET /app/<slug>/vista` e
 * `GET /app/<slug>/widget`, com o kit (`front/assets/apps-kit/kit.css` e `kit.js`, lidos do disco no pedido) e os dados
 * (só as notas da `pasta` do app) injetados logo depois de `<head>`, antes de qualquer script do app.
 */

/** A CSP das rotas de app: a dos artefatos sem nenhuma CDN (exatamente a do contrato). */
export function cspDasVistas(c: Pick<Config, "porta">): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "font-src data:",
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors http://${HOST}:${c.porta}`,
    "sandbox allow-scripts",
  ].join("; ");
}

const EXTENSOES = /\.(md|csv|txt|json|jsonl)$/i;
export const MAX_NOTAS_DO_APP = 200;
/** Quantas entradas a varredura olha, no máximo (uma pasta enorme não trava o pedido). */
const MAX_VARRIDOS = 5000;

/**
 * As notas da pasta do app, em todos os níveis: até 200 arquivos `.md/.csv/.json/.jsonl/.txt` (os mais recentes, se
 * houver mais), sem pastas e arquivos ocultos e sem `CLAUDE.md`. A leitura (e os limites de tamanho) é a de
 * `dadosDasFontes`, que confere cada caminho contra o cofre de novo. Em `pastas`, cada pasta (`clima/`, `clima/2026/`)
 * aponta para as notas de dentro dela, em qualquer nível.
 */
export function notasDaPastaDoApp(raiz: string, pasta: string): DadosDasFontes {
  const base = pasta.replace(/\/+$/, "");
  const achados: Array<{ rel: string; quando: number }> = [];
  let vistos = 0;
  const varrer = (rel: string, nivel: number) => {
    if (nivel > 8 || vistos > MAX_VARRIDOS) return;
    let itens;
    try {
      itens = readdirSync(resolverNoCofre(raiz, rel).abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of itens) {
      if (++vistos > MAX_VARRIDOS) return;
      if (d.name.startsWith(".")) continue;
      const filho = `${rel}/${d.name}`;
      if (d.isDirectory()) varrer(filho, nivel + 1);
      else if (d.isFile() && EXTENSOES.test(d.name) && !/^CLAUDE(\.local)?\.md$/i.test(d.name)) {
        let quando = 0;
        try {
          quando = statSync(join(raiz, filho)).mtimeMs;
        } catch {
          /* some no meio: dadosDasFontes pula */
        }
        achados.push({ rel: filho, quando });
      }
    }
  };
  if (base && !base.split("/").some((p) => p === ".." || p.startsWith("."))) varrer(base, 0);
  const escolhidos = achados
    .sort((a, b) => b.quando - a.quando || a.rel.localeCompare(b.rel))
    .slice(0, MAX_NOTAS_DO_APP)
    .map((x) => x.rel)
    .sort();
  const d = dadosDasFontes(raiz, escolhidos);
  const pastas: Record<string, string[]> = { [`${base}/`]: [] };
  for (const rel of Object.keys(d.notas)) {
    const partes = rel.slice(base.length + 1).split("/");
    let p = `${base}/`;
    pastas[p]!.push(rel);
    for (const parte of partes.slice(0, -1)) {
      p += `${parte}/`;
      (pastas[p] ??= []).push(rel);
    }
  }
  return { notas: d.notas, pastas, faltam: [] };
}

export interface ParametrosDaTela {
  tela: TelaDoApp;
  tema: string | null;
  /** Só no widget: o tamanho na grade do Início (colunas × linhas). */
  tamanho: { largura: number; altura: number } | null;
}

/** O `lifeos.app` que a vista vê. */
export function appDaVista(m: Manifesto) {
  const skills = Array.isArray(m.skills) ? (m.skills as unknown[]).filter((s): s is string => typeof s === "string" && /^\/?[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)).map((s) => (s.startsWith("/") ? s : "/" + s)) : [];
  return { slug: m.slug, nome: m.nome, pasta: m.pasta, skill: m.skill, skills, icone: m.icone, descricao: m.descricao };
}

/**
 * O script de dados de uma vista: o tema e a API `window.lifeos` (a de leitura do artefato vivo, mais o que é de app).
 * As ações (`rodar`, `abrir`, `ajustar`) só **pedem** ao app por `postMessage`; quem confere e age é o app.
 */
export function scriptDaVista(op: { app: ReturnType<typeof appDaVista>; dados: DadosDasFontes; agora: number; hoje: string; fuso: string } & ParametrosDaTela): string {
  const extra = { agora: op.agora, hoje: op.hoje, fuso: op.fuso, tela: op.tela, tamanho: op.tamanho };
  const corpo = `(function(){var A=${jsonSeguro(op.app)},D=${jsonSeguro(op.dados)},X=${jsonSeguro(extra)},T=${jsonSeguro(op.tema)};
var R=document.documentElement;if(T)R.setAttribute('data-tema',T);
addEventListener('message',function(e){if(e.source!==parent)return;var t=e.data&&e.data.tema;if(t==='claro'||t==='escuro')R.setAttribute('data-tema',t);});
function c(x){return x==null?null:JSON.parse(JSON.stringify(x));}
function n(k){k=String(k==null?'':k).trim();var m=/^!?\\[\\[([^\\]|#]+)/.exec(k);if(m)k=m[1].trim();if(k&&!/\\/$/.test(k)&&!/\\.[a-z0-9]{1,6}$/i.test(k))k+='.md';return k.normalize?k.normalize('NFC'):k;}
function um(k){k=n(k);if(Object.prototype.hasOwnProperty.call(D.pastas,k))return D.pastas[k].map(function(x){return c(D.notas[x]);});return Object.prototype.hasOwnProperty.call(D.notas,k)?c(D.notas[k]):null;}
function p(m){try{parent.postMessage(m,'*');}catch(e){}}
function f(o){if(o&&typeof o==='object'){Object.keys(o).forEach(function(k){f(o[k]);});Object.freeze(o);}return o;}
var api={app:f(A),agora:X.agora,hoje:X.hoje,fuso:X.fuso,tela:X.tela,tamanho:f(X.tamanho),
notas:function(k){return Promise.resolve(k===undefined?Object.keys(D.notas).map(function(x){return c(D.notas[x]);}):Array.isArray(k)?k.map(um):um(k));},
nota:function(k){var r=um(k);return Promise.resolve(Array.isArray(r)?null:r);},
rodar:function(s){s=String(s==null?'':s).trim();if(s&&s.charAt(0)!=='/')s='/'+s;p({lifeos:'rodar',skill:s});},
abrir:function(k){p({lifeos:'abrir',caminho:String(k==null?'':k).trim()});},
ajustar:function(t){p({lifeos:'ajustar',texto:String(t==null?'':t).slice(0,500)});}};
try{Object.defineProperty(window,'lifeos',{value:Object.freeze(api),enumerable:true});}catch(e){}})();`;
  return `<script>/* LifeOS: tema, notas do app e pedidos ao app */${corpo}</script>`;
}

/** Um arquivo do kit (`front/assets/apps-kit/<nome>`), lido do disco no pedido; vazio se ainda não existe. */
export function lerDoKit(pastaDoFront: string, nome: "kit.css" | "kit.js"): string {
  try {
    return readFileSync(join(pastaDoFront, "assets", "apps-kit", nome), "utf8");
  } catch {
    return "";
  }
}

/** O kit e os dados, na ordem do contrato: `<style>` do kit, `<script>` dos dados, `<script>` do kit. */
export function blocosInjetados(pastaDoFront: string, dados: string): string {
  const css = lerDoKit(pastaDoFront, "kit.css").replace(/<\/style/gi, "<\\/style");
  const js = lerDoKit(pastaDoFront, "kit.js").replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  return `<style data-lifeos="kit">${css}</style>${dados}<script>/* LifeOS: kit */${js}</script>`;
}

const inteiroEntre = (v: string | null, min: number, max: number): number | null => {
  if (v === null || !/^\d{1,3}$/.test(v)) return null;
  const n = Number(v);
  return n >= min && n <= max ? n : null;
};

/** O manifesto válido de um app, lido do disco (ou `null`). */
export function lerManifestoDoApp(raiz: string, slug: string): Manifesto | null {
  if (!SLUG_DE_APP.test(slug)) return null;
  try {
    const v = validarManifesto(lerYaml(readFileSync(resolverNoCofre(raiz, caminhoDoManifesto(slug)).abs, "utf8")));
    return v.ok && v.manifesto.slug === slug ? v.manifesto : null;
  } catch {
    return null;
  }
}

/** O tamanho do widget: o do pedido (`largura`, `altura` em colunas e linhas), senão o do manifesto, senão 3×3. */
export function tamanhoDoWidget(m: Manifesto | null, largura: string | null = null, altura: string | null = null) {
  return {
    largura: inteiroEntre(largura, 1, 12) ?? m?.widget?.largura ?? 3,
    altura: inteiroEntre(altura, 1, 12) ?? m?.widget?.altura ?? 3,
  };
}

/**
 * O HTML da vista (ou do widget) como ele roda: com o kit e os dados injetados. `null` se o app não existe, tem o
 * manifesto inválido ou não tem o arquivo desta tela.
 */
export function htmlDaTelaDoApp(
  c: Pick<Config, "pastaDoCofre" | "pastaDoFront" | "fuso">,
  slug: string,
  tela: TelaDoApp,
  q: { tema?: string | null; largura?: string | null; altura?: string | null } = {},
): string | null {
  const m = lerManifestoDoApp(c.pastaDoCofre, slug);
  if (!m) return null;
  let html: string;
  try {
    html = readFileSync(resolverNoCofre(c.pastaDoCofre, caminhoDaTela(slug, tela)).abs, "utf8");
  } catch {
    return null;
  }
  const tema = q.tema === "claro" || q.tema === "escuro" ? q.tema : null;
  const agora = Date.now(); // o relógio da ponte (no modo de teste, o de `nucleo/relogio.ts`)
  const dados = scriptDaVista({
    app: appDaVista(m),
    dados: notasDaPastaDoApp(c.pastaDoCofre, m.pasta ?? ""),
    agora,
    hoje: hojeNoFuso(c.fuso, agora),
    fuso: c.fuso,
    tela,
    tema,
    tamanho: tela === "widget" ? tamanhoDoWidget(m, q.largura ?? null, q.altura ?? null) : null,
  });
  return injetarAntesDosScripts(html, blocosInjetados(c.pastaDoFront, dados));
}

/**
 * Logo depois de `<head>` (como `injetar`), mas nunca depois de um `<script>` do app: se o HTML tem script antes do
 * `<head>`, o kit entra depois do `<html>` (ou do `<!doctype>`, ou no começo).
 */
export function injetarAntesDosScripts(html: string, bloco: string): string {
  const primeiro = html.search(/<script\b/i);
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(html);
    if (m && (primeiro < 0 || m.index + m[0].length <= primeiro)) return html.slice(0, m.index + m[0].length) + bloco + html.slice(m.index + m[0].length);
  }
  return bloco + html;
}

/** `/app/<slug>/vista` ou `/app/<slug>/widget`: o slug e a tela, ou `null` se o caminho não é de app. */
export function rotaDeApp(caminho: string): { slug: string; tela: TelaDoApp } | null {
  const m = /^\/app\/([^/]+)\/(vista|widget)$/.exec(caminho);
  return m && SLUG_DE_APP.test(m[1]!) ? { slug: m[1]!, tela: m[2] as TelaDoApp } : null;
}

/** O endereço da vista ou do widget na origem isolada. */
export function urlDaTelaDoApp(origem: string, slug: string, tela: TelaDoApp, q: { tema?: string; largura?: number; altura?: number } = {}): string {
  const u = new URL(`/app/${slug}/${tela}`, origem);
  if (q.tema) u.searchParams.set("tema", q.tema);
  if (tela === "widget" && q.largura) u.searchParams.set("largura", String(q.largura));
  if (tela === "widget" && q.altura) u.searchParams.set("altura", String(q.altura));
  return u.toString();
}
