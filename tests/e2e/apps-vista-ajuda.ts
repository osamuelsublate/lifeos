/**
 * Ajuda dos testes da vista de app (docs/apps-vista.md): monta o HTML de uma vista (ou de um widget) como a ponte serve
 * na origem isolada, com o kit e um `window.lifeos` na forma do contrato, para os testes que só conferem o front e o
 * kit (sem depender das rotas `/app/<slug>/vista|widget` da ponte), e os dados de exemplo do Clima e das Leituras.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("../..", import.meta.url));
export const KIT = join(RAIZ, "front/assets/apps-kit");
export const exemplo = (nome: string) => readFileSync(join(KIT, "exemplos", nome), "utf8");

export interface NotaDoApp { caminho: string; fm?: Record<string, unknown>; corpo?: string; texto?: string }
export interface OpVista {
  app: { slug: string; nome: string; pasta: string; skill: string; skills?: string[]; icone?: string; descricao?: string };
  notas: NotaDoApp[];
  hoje: string;
  agora?: number;
  fuso?: string;
  tela?: "vista" | "widget";
  tamanho?: { largura: number; altura: number } | null;
  tema?: "claro" | "escuro";
}

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** O script com os dados e a API `window.lifeos`, como o contrato descreve (a ponte injeta o seu). */
export function scriptLifeos(op: OpVista): string {
  const meta = {
    app: { skills: [op.app.skill], icone: "apps", descricao: "", ...op.app },
    agora: op.agora ?? Date.parse(`${op.hoje}T09:05:00-03:00`),
    hoje: op.hoje,
    fuso: op.fuso ?? "America/Sao_Paulo",
    tela: op.tela ?? "vista",
    tamanho: op.tela === "widget" ? op.tamanho ?? { largura: 3, altura: 3 } : null,
  };
  return `<script>(function(){var M=${json(meta)},N=${json(op.notas)},T=${json(op.tema ?? null)},R=document.documentElement;
if(T)R.setAttribute('data-tema',T);
addEventListener('message',function(e){if(e.source!==parent)return;var t=e.data&&e.data.tema;if(t==='claro'||t==='escuro')R.setAttribute('data-tema',t);});
function c(x){return x==null?null:JSON.parse(JSON.stringify(x));}
function p(m){try{parent.postMessage(m,'*');}catch(e){}}
var api={app:M.app,agora:M.agora,hoje:M.hoje,fuso:M.fuso,tela:M.tela,tamanho:M.tamanho,
notas:function(k){if(k==null)return Promise.resolve(c(N));var x=N.filter(function(n){return n.caminho===k;})[0];return Promise.resolve(c(x||null));},
rodar:function(s){p({lifeos:'rodar',skill:String(s==null?'':s)});},
abrir:function(k){p({lifeos:'abrir',caminho:String(k==null?'':k)});},
ajustar:function(t){p({lifeos:'ajustar',texto:String(t==null?'':t).slice(0,500)});}};
Object.defineProperty(window,'lifeos',{value:Object.freeze(api),enumerable:true});})();</script>`;
}

/** O HTML como a ponte serve: logo depois de `<head>`, o kit.css, o `window.lifeos` e o kit.js. */
export function montarVista(html: string, op: OpVista): string {
  const css = readFileSync(join(KIT, "kit.css"), "utf8");
  const js = readFileSync(join(KIT, "kit.js"), "utf8");
  const injetado = `<style>${css}</style>${scriptLifeos(op)}<script>${js}</script>`;
  const m = /<head[^>]*>/i.exec(html);
  return m ? html.slice(0, m.index + m[0].length) + injetado + html.slice(m.index + m[0].length) : injetado + html;
}

/** Os dias do Clima de exemplo, a partir de `hoje` (AAAA-MM-DD): o frontmatter de `clima/<dia>.md`. */
export function diasDoClima(hoje: string): NotaDoApp[] {
  const base = Date.parse(`${hoje}T12:00:00Z`);
  const dia = (k: number) => new Date(base + k * 864e5).toISOString().slice(0, 10);
  const tempo = [
    { condicao: "Parcialmente nublado", codigo: 2, max: 29.6, min: 19.2, agora: 27.4, sensacao: 29, chuva_chance: 20, chuva_mm: 0, umidade: 64, vento_kmh: 14, uv: 8 },
    { condicao: "Chuva forte à tarde", codigo: 63, max: 24.1, min: 18.4, chuva_chance: 85, chuva_mm: 18, umidade: 88, vento_kmh: 22, uv: 3 },
    { condicao: "Garoa", codigo: 53, max: 22.3, min: 17.9, chuva_chance: 55, chuva_mm: 3, umidade: 82, vento_kmh: 12, uv: 4 },
    { condicao: "Nublado", codigo: 3, max: 25.8, min: 18.1, chuva_chance: 15, chuva_mm: 0, umidade: 70, vento_kmh: 9, uv: 6 },
    { condicao: "Ensolarado", codigo: 0, max: 31.2, min: 20.4, chuva_chance: 0, chuva_mm: 0, umidade: 52, vento_kmh: 8, uv: 10 },
    { condicao: "Tempestade", codigo: 95, max: 27.0, min: 21.0, chuva_chance: 90, chuva_mm: 30, umidade: 90, vento_kmh: 35, uv: 2 },
  ];
  return tempo.map((t, k) => ({
    caminho: `clima/${dia(k)}.md`,
    fm: { data: dia(k), cidade: "São Paulo", nascer: "05:12", por: "18:41", atualizado: `${hoje}T07:00:00-03:00`, fonte: "Open-Meteo", ...t },
    corpo: `Previsão para ${dia(k)}.`,
  }));
}

/** As leituras de exemplo: `leituras/<livro>.md`. */
export function livros(hoje: string): NotaDoApp[] {
  const ano = hoje.slice(0, 4);
  const l = (slug: string, fm: Record<string, unknown>) => ({ caminho: `leituras/${slug}.md`, fm, corpo: "" });
  return [
    l("o-avesso-da-pele", { titulo: "O Avesso da Pele", autor: "Jeferson Tenório", status: "lendo", pagina: 128, paginas: 192, comecei: `${ano}-11-20` }),
    l("torto-arado", { titulo: "Torto Arado", autor: "Itamar Vieira Junior", status: "lido", nota: 5, paginas: 264, terminei: `${ano}-10-12` }),
    l("a-hora-da-estrela", { titulo: "A Hora da Estrela", autor: "Clarice Lispector", status: "lido", nota: 4, paginas: 88, terminei: `${ano}-08-03` }),
    l("grande-sertao", { titulo: "Grande Sertão: Veredas", autor: "Guimarães Rosa", status: "fila" }),
    l("o-som-do-rugido-da-onca", { titulo: "O Som do Rugido da Onça", autor: "Micheliny Verunschk", status: "fila" }),
  ];
}
