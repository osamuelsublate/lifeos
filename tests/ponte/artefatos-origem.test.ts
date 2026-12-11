import { request } from "node:http";
import vm from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { subirOrigemIsolada } from "../../ponte/src/artefatos/origem.ts";
import { artefato, escrever, ponteDeArtefatos } from "./artefatos-ajuda.ts";

/**
 * A origem isolada (prompt §8.7): um segundo servidor HTTP, só leitura, que serve o HTML das versões com a CSP que
 * bloqueia rede, o `Host` exato e, num artefato vivo, só as notas listadas em `de`.
 */

let p: Awaited<ReturnType<typeof ponteDeArtefatos>>;
const PORTA = 7932;
const ORIGEM = `127.0.0.1:${PORTA + 1}`;

function pedir(caminho: string, op: { host?: string; metodo?: string; cabecalhos?: Record<string, string> } = {}) {
  return new Promise<{ status: number; corpo: string; cab: Record<string, string | string[] | undefined> }>((ok, falha) => {
    const r = request({ host: "127.0.0.1", port: PORTA + 1, path: caminho, method: op.metodo ?? "GET", headers: { host: op.host ?? ORIGEM, ...op.cabecalhos } }, (res) => {
      let corpo = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (corpo += c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, corpo, cab: res.headers }));
    });
    r.on("error", falha);
    r.end();
  });
}

/** Roda o script que a ponte injetou, com uma janela de mentira, e devolve o `window.lifeos`. */
function lifeosDe(html: string): any {
  const m = /<script>\/\* LifeOS[\s\S]*?<\/script>/.exec(html);
  if (!m) throw new Error("sem o script da ponte");
  const janela: any = { document: { documentElement: { setAttribute() {} } }, addEventListener() {}, parent: {} };
  janela.window = janela;
  vm.runInNewContext(m[0].replace(/^<script>/, "").replace(/<\/script>$/, ""), janela);
  return janela.lifeos;
}

beforeAll(async () => {
  p = await ponteDeArtefatos(PORTA);
  escrever(p.raiz, "financas/2026-11.md", "---\ntipo: nota\n---\n# Novembro\n\nMercado: 900\n");
  escrever(p.raiz, "financas/extrato.csv", "data,valor\n2026-11-01,10\n");
  escrever(p.raiz, "pessoas/ana.md", "# Ana\n\nSEGREDO-DA-ANA: o telefone dela\n");
  escrever(p.raiz, ".lifeos/preferencias.json", '{"SEGREDO-DAS-PREFERENCIAS":1}');
  escrever(p.raiz, ".env", "SEGREDO-DO-ENV=1");
  escrever(p.raiz, "habitos/2026-11.md", "# Hábitos\n\nleitura\n");
  escrever(p.raiz, "habitos/2026-10.md", "# Hábitos de outubro\n");
  artefato(p.raiz, "gastos", {
    de: ["[[financas/2026-11.md]]", "financas/extrato.csv", "../fora.md", "[[.lifeos/preferencias.json]]", ".env", "habitos/", "nao/existe.md"],
    html: () => "<!-- artefato: gastos · v1 · 2026-11-20 · x -->\n<!doctype html><html><head><title>g</title><script>window.x=1</script></head><body>oi</body></html>",
  });
  artefato(p.raiz, "retrato", { vivo: false, de: ["pessoas/ana.md"] });
  await subirOrigemIsolada(p.ctx);
});
afterAll(() => p.fechar());

describe("artefatos: a CSP da origem isolada e a do app", () => {
  it("bloqueia rede, exceto as CDNs do design system, e só deixa o app pôr num iframe", async () => {
    const r = await pedir("/v/gastos/1");
    expect(r.status).toBe(200);
    const csp = String(r.cab["content-security-policy"]);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toMatch(/connect-src https:\/\/cdn\.jsdelivr\.net https:\/\/unpkg\.com https:\/\/cdnjs\.cloudflare\.com(;|$)/);
    expect(csp).toMatch(/script-src 'unsafe-inline' https:\/\/cdn\.jsdelivr\.net https:\/\/unpkg\.com https:\/\/cdnjs\.cloudflare\.com(;|$)/);
    expect(csp).toContain("img-src data: blob:");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain(`frame-ancestors http://127.0.0.1:${PORTA}`);
    expect(csp).toContain("sandbox allow-scripts");
    expect(csp).not.toContain("allow-same-origin");
    expect(csp).not.toContain("127.0.0.1:" + PORTA + " "); // a API não está em connect-src
    expect(r.cab["set-cookie"]).toBeUndefined();
    expect(r.cab["access-control-allow-origin"]).toBeUndefined();
    expect(r.cab["cross-origin-resource-policy"]).toBe("same-origin");
    expect(r.cab["x-content-type-options"]).toBe("nosniff");
  });

  it("o app só aceita iframes da origem isolada e das portas dos apps de projeto (nunca 127.0.0.1:*)", async () => {
    const r = await p.app.inject({ method: "GET", url: "/", headers: { host: `127.0.0.1:${PORTA}` } });
    const csp = String(r.headers["content-security-policy"]);
    // docs/apps-projeto.md: o app de projeto roda na porta dele, outra origem; só a faixa das portas dos apps entra
    const fontes = /(?:^|; )frame-src ([^;]*)/.exec(csp)![1]!.split(" ");
    expect(fontes[0]).toBe(`http://${ORIGEM}`);
    expect(fontes).toContain("http://127.0.0.1:7740");
    expect(fontes).toContain("http://127.0.0.1:7799");
    expect(fontes).not.toContain("http://127.0.0.1:*");
    expect(fontes).not.toContain(`http://127.0.0.1:${PORTA}`);
    expect(csp).not.toContain("localhost");
    expect(csp).not.toContain("'unsafe-inline'; style"); // o app continua sem script em linha
    expect(csp).toMatch(/script-src 'self' [^;]*$|script-src 'self' [^;]*;/);
    expect(/script-src[^;]*'unsafe-inline'/.test(csp)).toBe(false);
  });
});

describe("artefatos: o Host e as rotas da origem isolada", () => {
  it("recusa outro Host (localhost, DNS rebinding) com 421", async () => {
    expect((await pedir("/v/gastos/1", { host: `localhost:${PORTA + 1}` })).status).toBe(421);
    expect((await pedir("/v/gastos/1", { host: "malvado.example:7933" })).status).toBe(421);
    expect((await pedir("/v/gastos/1", { host: `127.0.0.1:${PORTA}` })).status).toBe(421);
  });

  it("não tem nenhuma rota da API, nem o front, e só lê", async () => {
    for (const c of ["/api/estado", "/api/artefatos", "/", "/index.html", "/assets/app.js", "/v/gastos", "/v/..%2F..%2Fsegredo/1", "/v/gastos/0"]) {
      const r = await pedir(c, { cabecalhos: { "x-lifeos-token": "a".repeat(64) } });
      expect(r.status, c).toBe(c.includes("%2F") ? 404 : 404);
      expect(r.corpo).not.toContain("lifeos-token");
    }
    expect((await pedir("/v/gastos/1", { metodo: "POST" })).status).toBe(405);
    expect((await pedir("/v/gastos/9")).status).toBe(404);
    expect((await pedir("/v/gastos/9")).corpo).toContain("Não deu para montar este artefato.");
  });
});

describe("artefatos: o artefato vivo só alcança as notas de de", () => {
  it("injeta as notas de origem antes do script do artefato, e nada fora delas", async () => {
    const r = await pedir("/v/gastos/1?tema=claro");
    expect(r.corpo.indexOf("/* LifeOS")).toBeLessThan(r.corpo.indexOf("window.x=1"));
    expect(r.corpo).toContain("Mercado: 900");
    expect(r.corpo).toContain("leitura"); // a fonte que é pasta
    for (const s of ["SEGREDO-DA-ANA", "SEGREDO-DAS-PREFERENCIAS", "SEGREDO-DO-ENV"]) expect(r.corpo).not.toContain(s);
  });

  it("window.lifeos.notas devolve as de origem e null para qualquer outra", async () => {
    const lifeos = lifeosDe((await pedir("/v/gastos/1")).corpo);
    expect(lifeos.vivo).toBe(true);
    const todas = await lifeos.notas();
    expect(todas.map((n: any) => n.caminho).sort()).toEqual(["financas/2026-11.md", "financas/extrato.csv", "habitos/2026-10.md", "habitos/2026-11.md"]);
    expect((await lifeos.notas("[[financas/2026-11.md]]")).corpo).toContain("Mercado: 900");
    expect((await lifeos.notas("financas/2026-11")).fm.tipo).toBe("nota");
    expect((await lifeos.notas("financas/extrato.csv")).texto).toContain("2026-11-01,10");
    expect((await lifeos.notas("habitos/")).length).toBe(2);
    expect(await lifeos.notas("pessoas/ana.md")).toBeNull();
    expect(await lifeos.notas(".lifeos/preferencias.json")).toBeNull();
    expect(await lifeos.notas(["financas/2026-11.md", "pessoas/ana.md"]).then((x: any[]) => x.map((n) => n && n.caminho))).toEqual(["financas/2026-11.md", null]);
    expect([...lifeos.faltam].sort()).toEqual([".env", ".lifeos/preferencias.json", "../fora.md", "nao/existe.md"].sort());
    // a cópia devolvida não muda o que a ponte mandou
    (await lifeos.notas("financas/2026-11.md")).corpo = "mexido";
    expect((await lifeos.notas("financas/2026-11.md")).corpo).toContain("Mercado: 900");
    expect(Object.isFrozen(lifeos)).toBe(true);
  });

  it("um retrato sem instantâneo não lê as notas de hoje", async () => {
    const r = await pedir("/v/retrato/1");
    expect(r.status).toBe(200);
    expect(r.corpo).not.toContain("SEGREDO-DA-ANA");
    expect(lifeosDe(r.corpo).vivo).toBe(false);
  });

  it("o JSON injetado não fecha o <script> nem com uma nota maliciosa", async () => {
    escrever(p.raiz, "financas/2026-11.md", "# x\n\n</script><script>alert(1)</script><!--\n");
    const r = await pedir("/v/gastos/1");
    expect(r.corpo).not.toContain("</script><script>alert(1)");
    expect((await lifeosDe(r.corpo).notas("financas/2026-11.md")).corpo).toContain("</script><script>alert(1)</script>");
  });
});

describe("artefatos: a prévia de uma aprovação", () => {
  it("serve o html exato com o token certo; token errado, o id ap-N ou decidida dão 404", async () => {
    p.aprovacaoDePublicar("ap-7", { slug: "gastos", html: "<!doctype html><p>RETRATO-REVISADO</p>" });
    const r = await p.api("GET", "/api/artefatos/previa/ap-7");
    expect(r.status).toBe(200);
    const url = new URL(r.corpo.url);
    expect(url.host).toBe(ORIGEM);
    const token = url.pathname.split("/").pop()!;
    expect(token.length).toBeGreaterThanOrEqual(32);
    // o mesmo token a cada pedido, e também pela execução
    expect((await p.api("GET", "/api/artefatos/previa/ap-7")).corpo.url).toBe(r.corpo.url);
    expect((await p.api("GET", "/api/artefatos/previa/ex-ap-7")).corpo.url).toBe(r.corpo.url);

    const certa = await pedir(url.pathname);
    expect(certa.status).toBe(200);
    expect(certa.corpo).toContain("RETRATO-REVISADO");
    expect(String(certa.cab["content-security-policy"])).toContain("sandbox allow-scripts");

    expect((await pedir(`/previa/aprovacao/${token.slice(0, -2)}xx`)).status).toBe(404);
    expect((await pedir("/previa/aprovacao/ap-7")).status).toBe(404);
    expect((await pedir("/previa/aprovacao/" + "A".repeat(32))).status).toBe(404);
    expect((await pedir(url.pathname, { host: `localhost:${PORTA + 1}` })).status).toBe(421);

    p.ctx.db.prepare("UPDATE aprovacoes SET estado = 'aprovada' WHERE id = 'ap-7'").run();
    expect((await pedir(url.pathname)).status).toBe(404);
  });

  it("uma publicação pendente sem html (a da demonstração) responde a página que explica, e não 404", async () => {
    p.aprovacaoDePublicar("ap-9", { slug: "gastos" });
    const url = new URL((await p.api("GET", "/api/artefatos/previa/ap-9")).corpo.url);
    const r = await pedir(url.pathname);
    expect(r.status).toBe(200);
    expect(r.corpo).toContain("não trouxe o HTML");
    expect(String(r.cab["content-security-policy"])).toContain("sandbox allow-scripts");
    p.ctx.db.prepare("UPDATE aprovacoes SET estado = 'aprovada' WHERE id = 'ap-9'").run();
    expect((await pedir(url.pathname)).status).toBe(404);
  });

  it("a URL da prévia só sai pela API com o token da instalação", async () => {
    p.aprovacaoDePublicar("ap-8", { slug: "gastos", html: "<p>y</p>" });
    const r = await p.app.inject({ method: "GET", url: "/api/artefatos/previa/ap-8", headers: { host: `127.0.0.1:${PORTA}` } });
    expect(r.statusCode).toBe(401);
    expect((await p.api("GET", "/api/artefatos/previa/ap-99")).status).toBe(404);
  });
});
