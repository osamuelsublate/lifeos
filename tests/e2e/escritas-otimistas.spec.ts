import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { abrir, contador, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * As escritas otimistas quando duas se cruzam (frente escritas otimistas e integração, portas 7960–7969):
 * - duas edições seguidas da mesma tarefa: a segunda sai depois da primeira, e a que a ponte recusar desfaz só os
 *   campos dela (nem volta para a edição recusada, nem apaga a que ainda não foi);
 * - o anexo subindo e uma edição: a edição espera o anexo, e desfazer a edição não leva o anexo junto;
 * - duas gravações seguidas da mesma nota: a segunda vai com o `mtime` da primeira, e o SSE da primeira não relê a
 *   nota por cima da mudança que ainda vai sair;
 * - aprovar o que outra aba já decidiu: a ponte recusa (409) e a pendência não volta.
 */

let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7960);
  // a instalação do cofre de demonstração refaz o índice em segundo plano: espera a árvore ficar completa
  let antes = -1;
  await expect
    .poll(async () => { const n = (await ponte.api("GET", "/api/arvore")).total as number; const ok = n > 0 && n === antes; antes = n; return ok; }, { timeout: 60_000, intervals: [500, 1000] })
    .toBe(true);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

/** Uma trava: o pedido interceptado espera `soltar()`. */
function trava() {
  let soltar!: () => void;
  const p = new Promise<void>((ok) => (soltar = ok));
  return { p, soltar };
}
const recusa = (r: Route) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "erro", mensagem: "Recusado no teste." } }) });

// ------------------------------------------------------------------ tarefas
interface NaTela { txt: string; prioridade: number; anexos: Array<{ nome: string; caminho: string | null }> }
/** Muda a tarefa no cache da loja (como qualquer tela faz) e avisa: o cliente da Agenda leva a diferença à ponte. */
async function mexer(page: Page, caminho: string, mudanca: Record<string, unknown>) {
  await page.evaluate(async ([c, m]) => {
    const { loja } = await import("/assets/loja.js");
    const t = loja.tarefas.find((x: { caminho?: string }) => x.caminho === c);
    Object.assign(t, m);
    loja.avisar();
  }, [caminho, mudanca] as const);
}
async function anexar(page: Page, caminho: string, nome: string) {
  await page.evaluate(async ([c, n]) => {
    const { loja } = await import("/assets/loja.js");
    const t = loja.tarefas.find((x: { caminho?: string }) => x.caminho === c);
    t.anexos = [...(t.anexos || []), { nome: n, arquivo: new File(["conteúdo do anexo"], n, { type: "text/plain" }) }];
    loja.avisar();
  }, [caminho, nome] as const);
}
async function naTela(page: Page, caminho: string): Promise<NaTela | null> {
  return page.evaluate(async (c) => {
    const { loja } = await import("/assets/loja.js");
    const t = loja.tarefas.find((x: { caminho?: string }) => x.caminho === c);
    return t ? { txt: t.txt, prioridade: t.prioridade, anexos: (t.anexos || []).map((a: { nome: string; caminho?: string }) => ({ nome: a.nome, caminho: a.caminho ?? null })) } : null;
  }, caminho);
}
/** Uma tarefa nova na ponte, já no cache da página aberta na Agenda. */
async function tarefaNaTela(page: Page, titulo: string) {
  const api = await ponte.api("POST", "/api/tarefas", { titulo });
  await abrir(page, ponte, "agenda/hoje");
  await expect.poll(async () => (await naTela(page, api.caminho))?.txt).toBe(titulo);
  return api as { id: string; caminho: string; titulo: string; prioridade: number };
}
const daPonte = async (id: string) => ponte.api("GET", `/api/tarefas/${encodeURIComponent(id)}`);

test("tarefa: a segunda edição recusada volta para a primeira (a que a ponte guardou)", async ({ page }) => {
  const t = await tarefaNaTela(page, "Edições em voo, a segunda recusada");
  const primeira = trava();
  const patches: Array<Record<string, unknown>> = [];
  await page.route(`**/api/tarefas/${t.id}`, async (r) => {
    if (r.request().method() !== "PATCH") return r.continue();
    patches.push(r.request().postDataJSON());
    if (patches.length === 1) { await primeira.p; return r.continue(); }
    return recusa(r);
  });

  await mexer(page, t.caminho, { prioridade: 3 }); // A
  await expect.poll(() => patches.length).toBe(1);
  await mexer(page, t.caminho, { txt: "Título da edição B" }); // B, com A ainda em voo
  primeira.soltar();
  await expect(page.locator(".toast", { hasText: "Recusado no teste." })).toBeVisible();
  expect(patches).toHaveLength(2);
  expect(patches[1]).toMatchObject({ titulo: "Título da edição B" });
  expect(patches[1]).not.toHaveProperty("prioridade");

  // a ponte guardou A; a tela também mostra A (e não fica com o B que a ponte recusou)
  const p = await daPonte(t.id);
  expect(p.prioridade).toBe(3);
  expect(p.titulo).toBe(t.titulo);
  await expect.poll(async () => (await naTela(page, t.caminho))?.txt).toBe(t.titulo);
  expect((await naTela(page, t.caminho))?.prioridade).toBe(3);

  // e a próxima edição vai sozinha, sem levar o B junto
  await page.unroute(`**/api/tarefas/${t.id}`);
  await mexer(page, t.caminho, { prioridade: 1 });
  await expect.poll(async () => (await daPonte(t.id)).prioridade).toBe(1);
  expect((await daPonte(t.id)).titulo).toBe(t.titulo);
});

test("tarefa: a primeira edição recusada desfaz só os campos dela; a segunda ainda sai", async ({ page }) => {
  const t = await tarefaNaTela(page, "Edições em voo, a primeira recusada");
  const primeira = trava();
  const patches: Array<Record<string, unknown>> = [];
  await page.route(`**/api/tarefas/${t.id}`, async (r) => {
    if (r.request().method() !== "PATCH") return r.continue();
    patches.push(r.request().postDataJSON());
    if (patches.length === 1) { await primeira.p; return recusa(r); }
    return r.continue();
  });

  await mexer(page, t.caminho, { prioridade: 2 }); // A
  await expect.poll(() => patches.length).toBe(1);
  await mexer(page, t.caminho, { txt: "Título que ainda vai sair" }); // B, com A ainda em voo
  primeira.soltar();
  await expect(page.locator(".toast", { hasText: "Recusado no teste." })).toBeVisible();

  // A voltou; B não sumiu: foi para a ponte
  await expect.poll(async () => (await daPonte(t.id)).titulo).toBe("Título que ainda vai sair");
  expect((await daPonte(t.id)).prioridade).toBe(t.prioridade);
  const tela = await naTela(page, t.caminho);
  expect(tela?.txt).toBe("Título que ainda vai sair");
  expect(tela?.prioridade).toBe(t.prioridade);
  expect(patches[1]).toMatchObject({ titulo: "Título que ainda vai sair" });
  expect(patches[1]).not.toHaveProperty("prioridade");
});

test("tarefa: a edição espera o anexo subir, e desfazê-la não tira o anexo", async ({ page }) => {
  const t = await tarefaNaTela(page, "Anexo subindo e edição recusada");
  const anexo = trava();
  let subidas = 0;
  const patches: Array<Record<string, unknown>> = [];
  const subiu = trava();
  await page.route(`**/api/tarefas/${t.id}/anexos`, async (r) => {
    subidas++;
    await anexo.p;
    await r.fulfill({ response: await r.fetch() });
    subiu.soltar();
  });
  // a edição só é recusada depois que a resposta do anexo chegou à tela
  await page.route(`**/api/tarefas/${t.id}`, async (r) => {
    if (r.request().method() !== "PATCH") return r.continue();
    patches.push(r.request().postDataJSON());
    await subiu.p;
    await new Promise((ok) => setTimeout(ok, 400));
    return recusa(r);
  });

  await anexar(page, t.caminho, "pauta.txt");
  await expect.poll(() => subidas).toBe(1);
  await mexer(page, t.caminho, { prioridade: 3 }); // com o anexo ainda subindo
  await page.waitForTimeout(500);
  anexo.soltar();
  await expect(page.locator(".toast", { hasText: "Recusado no teste." })).toBeVisible();
  expect(patches).toEqual([{ prioridade: 3 }]);

  // a ponte tem o anexo e não tem a prioridade; a tela, igual
  await expect.poll(async () => (await daPonte(t.id)).anexos.length).toBe(1);
  const p = await daPonte(t.id);
  expect(p.prioridade).toBe(t.prioridade);
  await expect.poll(async () => (await naTela(page, t.caminho))?.prioridade).toBe(t.prioridade);
  expect((await naTela(page, t.caminho))?.anexos).toEqual([{ nome: "pauta.txt", caminho: p.anexos[0] }]);
});

// ------------------------------------------------------------------ notas
test("nota: duas gravações seguidas vão uma depois da outra, e o SSE da primeira não relê por cima", async ({ page }) => {
  const c = "ideias/Meta precisa de número.md";
  const ler = () => readFileSync(join(ponte.cofre, ...c.split("/")), "utf8");
  await abrir(page, ponte, "memoria/" + c);
  await expect(page.locator("#mem-md")).toBeVisible();
  await expect(page.locator("#mem-md .mem-carregando")).toHaveCount(0, { timeout: 15_000 });

  const primeira = trava();
  const puts: string[] = [];
  const leituras: string[] = [];
  page.on("request", (q) => { if (q.method() === "GET" && q.url().includes("/api/nota?c=")) leituras.push(q.url()); });
  await page.route("**/api/nota?c=*", async (r) => {
    if (r.request().method() !== "PUT") return r.continue();
    puts.push(r.request().postData() || "");
    if (puts.length === 1) {
      const resp = await r.fetch(); // a ponte já gravou (e mandou o SSE); a resposta chega à tela depois
      await primeira.p;
      return r.fulfill({ response: resp });
    }
    return r.continue();
  });

  // duas mudanças seguidas do estágio, pela tela: a segunda com a primeira ainda sem resposta
  const NOMES: Record<string, string> = { rabisco: "Rabisco", leitura: "Leitura", permanente: "Permanente" };
  const est = (await page.locator("#mem-est .mem-est").innerText()).trim();
  const [um, dois] = Object.keys(NOMES).filter((k) => NOMES[k] !== est);
  await page.locator("#mem-est").click();
  await page.locator(`.menu [data-e="${um}"]`).click();
  await expect.poll(() => puts.length).toBe(1);
  await page.locator("#mem-est").click();
  await page.locator(`.menu [data-e="${dois}"]`).click();
  await expect(page.locator("#mem-est .mem-est")).toHaveText(NOMES[dois]);
  // o SSE da primeira chega antes da resposta dela: a tela continua com a segunda
  await expect.poll(() => ler()).toMatch(new RegExp(`estagio: ${um}`));
  await page.waitForTimeout(1200);
  await expect(page.locator("#mem-est .mem-est")).toHaveText(NOMES[dois]);
  primeira.soltar();

  await expect.poll(() => ler()).toMatch(new RegExp(`estagio: ${dois}`));
  await page.waitForTimeout(800);
  await expect(page.locator(".toast", { hasText: "mudou fora do app" })).toHaveCount(0);
  await expect(page.locator("#mem-est .mem-est")).toHaveText(NOMES[dois]);
  expect(puts).toHaveLength(2);
  expect(leituras).toHaveLength(0); // nenhuma releitura por cima da mudança local
});

// ------------------------------------------------------------------ aprovações
test("aprovar o que outra aba já recusou: a ponte diz 409 e a pendência não volta", async ({ page }) => {
  const ex = await ponte.api("POST", "/api/execucoes", { pedido: "/agendar dentista", origem: "rotina" });
  const id = String(ex.id);
  let ap: { id: string; acao: string } | undefined;
  await expect
    .poll(async () => (ap = (await ponte.api("GET", "/api/aprovacoes?estado=pendente")).find((a: { execucao: string }) => a.execucao === id)), { timeout: 30_000 })
    .toBeTruthy();
  await abrir(page, ponte, `aprovacoes/${id}`);
  await expect(page.locator('#ap-decisao [data-a="aprovar"]')).toBeVisible();
  const pendentes = await contador(page, "aprovacoes");
  expect(pendentes).toBeGreaterThan(0);

  await page.route("**/api/aprovacoes/*", async (r) => {
    if (r.request().method() !== "POST") return r.continue();
    // a outra aba recusa primeiro, e o SSE dessa recusa chega a esta antes da resposta
    await ponte.api("POST", `/api/aprovacoes/${ap!.id}`, { decisao: "recusar", nota: "decidido na outra aba" });
    await expect
      .poll(() => page.evaluate(async (x) => (await import("/assets/loja.js")).loja.exec(x)?.estado, id), { timeout: 10_000 })
      .toBe("cancelado");
    return r.continue();
  });
  await page.locator('#ap-decisao [data-a="aprovar"]').click();
  await expect(page.locator(".toast", { hasText: "já foi decidida" })).toBeVisible();

  // o cache fica com o que a ponte tem: recusada, sem pendência fantasma
  const estado = () =>
    page.evaluate(async ([x, a]) => {
      const { loja } = await import("/assets/loja.js");
      const r = loja.exec(x);
      return { estado: r?.estado, aprovacao: !!r?.aprovacao, aguardando: loja.aguardando().some((y: { id: string }) => y.id === x), ap: loja.aprovacoes.find((y: { id: string }) => y.id === a)?.estado };
    }, [id, ap!.id] as const);
  await expect.poll(estado).toEqual({ estado: "cancelado", aprovacao: false, aguardando: false, ap: "recusada" });
  await page.waitForTimeout(800);
  expect(await estado()).toEqual({ estado: "cancelado", aprovacao: false, aguardando: false, ap: "recusada" });
  expect(await contador(page, "aprovacoes")).toBe(pendentes - 1);
});
