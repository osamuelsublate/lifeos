/**
 * O kit dos apps (front/assets/apps-kit/, docs/apps-vista.md): os ícones do LifeOS copiados no kit.js continuam iguais
 * aos de front/assets/icons.js, os exemplos do catálogo (kit.md) são os mesmos arquivos que a vitrine e os testes
 * rodam, e a API `K` formata em pt-BR e escapa o que vem do cofre.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { I } from "../../front/assets/icons.js";

const RAIZ = fileURLToPath(new URL("../..", import.meta.url));
const KIT = join(RAIZ, "front/assets/apps-kit");
const fonte = readFileSync(join(KIT, "kit.js"), "utf8");

/** Roda o kit.js num contexto mínimo (sem DOM), com um `window.lifeos` falso. */
function carregarKit(lifeos: Record<string, unknown> = { hoje: "2026-11-30", agora: Date.parse("2026-11-30T09:05:00-03:00"), fuso: "America/Sao_Paulo", tela: "vista" }) {
  const raiz = { attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, getAttribute(k: string) { return this.attrs[k] ?? null; }, getBoundingClientRect: () => ({ height: 0 }) };
  const ctx: Record<string, unknown> = { document: { documentElement: raiz, addEventListener() {} }, location: { pathname: "/app/x/vista", search: "" }, addEventListener() {}, Intl, URLSearchParams, lifeos };
  ctx.window = ctx; ctx.parent = ctx;
  createContext(ctx);
  runInContext(fonte, ctx);
  return { K: ctx.K as any, raiz };
}

describe("kit dos apps", () => {
  it("tem os ícones do LifeOS iguais aos de icons.js (o kit só acrescenta e troca sol, check, info e pasta)", () => {
    const bloco = /@lifeos-icones-inicio[^\n]*\n([\s\S]*?)\/\* @lifeos-icones-fim/.exec(fonte)![1]!;
    const copiados = runInContext(`({${bloco}})`, createContext({})) as Record<string, string>;
    expect(copiados).toEqual(I);
    const { K } = carregarKit();
    for (const n of Object.keys(I)) expect(K.icones()).toContain(n);
  });

  it("o catálogo kit.md traz os exemplos de referência exatamente como os arquivos", () => {
    const md = readFileSync(join(RAIZ, "cofre-modelo/.claude/skills/criar-app/kit.md"), "utf8");
    for (const nome of ["clima-vista.html", "clima-widget.html", "leituras-vista.html"]) {
      const m = new RegExp(`<!-- @exemplo ${nome.replace(".", "\\.")} -->\\n\`\`\`html\\n([\\s\\S]*?)\\n\`\`\`\\n`).exec(md);
      expect(m, nome).not.toBeNull();
      expect(m![1] + "\n").toBe(readFileSync(join(KIT, "exemplos", nome), "utf8"));
    }
    // e lista todos os ícones do kit
    const { K } = carregarKit();
    for (const n of K.icones()) expect(md, n).toContain("`" + n + "`");
  });

  it("formata números, dinheiro e datas em pt-BR, relativos ao lifeos.hoje", () => {
    const { K } = carregarKit();
    const s = (x: unknown) => String(x).replace(/ /g, " ");
    expect(s(K.num(29.63, { casas: 1, unidade: "°C" }))).toBe("29,6 °C");
    expect(s(K.num(29.6, { casas: 0, unidade: "°" }))).toBe("30°");
    expect(s(K.num("1.234,5"))).toBe("1.234,5");
    expect(s(K.num(-0.04))).toBe("0");
    expect(s(K.num(-3.2, { casas: 1 }))).toBe("−3,2");
    expect(s(K.num(null))).toBe("—");
    expect(K.pct(62)).toBe("62%");
    expect(K.pct(0.973, { fracao: true, casas: 1 })).toBe("97,3%");
    expect(s(K.reais(1234.5))).toBe("R$ 1.234,50");
    expect(s(K.reais(-742, { centavos: false }))).toBe("−R$ 742");
    expect(K.plural(1, "nota")).toBe("1 nota");
    expect(K.plural(6, "mês", "meses")).toBe("6 meses");
    expect(K.data("2026-11-30")).toBe("Hoje");
    expect(K.data("2026-12-01")).toBe("Amanhã");
    expect(K.data("2026-11-29")).toBe("Ontem");
    expect(K.data("2026-12-02")).toBe("qua, 2 dez");
    expect(K.data("2026-12-02", { curta: true })).toBe("qua");
    expect(K.data("2026-12-20", { curta: true })).toBe("20 dez");
    expect(K.data("2027-01-05")).toBe("ter, 5 jan 2027");
    expect(K.data("2026-12-02", { longa: true })).toBe("quarta, 2 de dezembro");
    expect(K.data("2026-11-30", { longa: true, relativa: false })).toBe("segunda, 30 de novembro");
    expect(K.data("30/11/2026")).toBe("Hoje");
    expect(K.data("2026-12-01T01:00:00Z")).toBe("Hoje"); // 22:00 do dia 30 em São Paulo
    expect(K.diaMes("2026-12-02")).toBe("2 dez");
    expect(K.hora("2026-11-30T14:30:00-03:00")).toBe("14:30");
    expect(K.hora("7:05")).toBe("07:05");
    expect(K.ha("2026-11-30T07:00:00-03:00")).toBe("há 2 h");
    expect(K.ha("2026-11-30T09:00:00-03:00")).toBe("há 5 min");
    expect(K.dias("2026-12-03")).toBe(3);
  });

  it("acha o ícone do clima por código WMO ou por texto", () => {
    const { K } = carregarKit();
    expect([0, 2, 3, 45, 53, 63, 81, 73, 95].map((c) => K.iconeDoClima(c))).toEqual(["sol", "sol-nuvem", "nublado", "neblina", "garoa", "chuva", "chuva", "neve", "tempestade"]);
    expect(K.iconeDoClima(0, { noite: true })).toBe("lua");
    expect(K.iconeDoClima("Parcialmente nublado")).toBe("sol-nuvem");
    expect(K.iconeDoClima("Chuva forte à tarde")).toBe("chuva");
    expect(K.iconeDoClima("Garoa fraca")).toBe("garoa");
    expect(K.iconeDoClima("Céu limpo", { noite: true })).toBe("lua");
    expect(K.iconeDoClima("Trovoadas")).toBe("tempestade");
  });

  it("K.html escapa o texto e deixa passar o que é do kit", () => {
    const { K } = carregarKit();
    const nome = '<img src=x onerror="alert(1)">';
    const h = String(K.html`<b title="${nome}">${nome}</b>${K.icone("sol")}${[K.html`<i>${"&"}</i>`, "<"]}${null}${false}`);
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(h).toContain('<svg class="k-ic" data-k-icone="sol"');
    expect(h).toContain("<i>&amp;</i>&lt;");
    expect(String(K.icone("nao-existe"))).toContain('data-k-icone="nao-existe"');
    expect(String(K.icone("sol", { classe: '"><script>' }))).not.toContain("<script>");
  });

  it("marca a tela e o tamanho do widget no <html>", () => {
    expect(carregarKit({ hoje: "2026-11-30", tela: "widget", tamanho: { largura: 3, altura: 3 } }).raiz.attrs).toMatchObject({ "data-k-tela": "widget", "data-k-tam": "m" });
    expect(carregarKit({ hoje: "2026-11-30", tela: "widget", tamanho: { largura: 3, altura: 2 } }).raiz.attrs["data-k-tam"]).toBe("p");
    expect(carregarKit({ hoje: "2026-11-30", tela: "widget", tamanho: { largura: 6, altura: 4 } }).raiz.attrs["data-k-tam"]).toBe("g");
    expect(carregarKit().raiz.attrs).toEqual({ "data-k-tela": "vista" });
  });
});
