import { lerManifestoDoApp, tamanhoDoWidget, urlDaTelaDoApp } from "./vista-origem.ts";
import { temTela, type TelaDoApp } from "./vista.ts";

/**
 * A revisão por print (`mcp__lifeos__app_ver`, docs/apps-vista.md): abre a vista ou o widget de um app na origem
 * isolada, num Chromium sem janela (o `playwright` da semente, carregado na hora: é dependência opcional da ponte), e
 * devolve o PNG e os erros do console. Sem navegador, devolve só um texto dizendo isso. Só lê.
 */

export type ConteudoDoVer = { type: "text"; text: string } | { type: "image"; data: string; mimeType: "image/png" };
export type ResultadoDoVer = {
  content: ConteudoDoVer[];
  isError?: boolean;
};

export interface OpcoesDoVer {
  /** A origem isolada (`http://127.0.0.1:7731`). */
  origem: string | undefined;
  raiz: string;
  slug: string;
  tela: TelaDoApp;
  tema?: "claro" | "escuro";
  /** Carrega o `playwright` (os testes trocam para simular a falta do navegador). */
  carregar?: () => Promise<unknown>;
  /** O tempo total, em ms (padrão 30 s). */
  tempo?: number;
}

export const LARGURA_DA_VISTA = 1280;
export const ALTURA_MAXIMA_DA_VISTA = 2400;
/** Um quadrado da grade do Início: 120 px por coluna, 90 px por linha (3×3 = 360×270). */
export const PX_POR_COLUNA = 120;
export const PX_POR_LINHA = 90;

const NOME_DO_MODULO = "playwright";
const carregarPlaywright = () => import(NOME_DO_MODULO);

const texto = (t: string, erro = false): ResultadoDoVer => ({ content: [{ type: "text", text: t }], ...(erro ? { isError: true } : {}) });
const semNavegador = (porque: string) =>
  texto(
    `Não há navegador para tirar o print nesta máquina (${porque}). A revisão por print fica de fora: siga sem ela e confira a vista pelo HTML. (Para ter o print: npx playwright install chromium.)`,
  );

export async function verApp(o: OpcoesDoVer): Promise<ResultadoDoVer> {
  if (!o.origem) return texto("A origem isolada não está disponível nesta ponte: não dá para tirar o print. Siga sem a revisão por print.");
  const m = lerManifestoDoApp(o.raiz, o.slug);
  if (!m) return texto(`O app ${o.slug} não existe (ou o manifesto está inválido): registre com mcp__lifeos__app_registrar antes.`, true);
  if (!temTela(o.raiz, o.slug, o.tela)) {
    return texto(`O app ${o.slug} não tem ${o.tela === "vista" ? "vista.html" : "widget.html"}: registre com mcp__lifeos__app_registrar e o campo ${o.tela === "vista" ? "vista_html" : "widget_html"}.`, true);
  }
  const tema = o.tema ?? "claro";
  const tam = tamanhoDoWidget(m);
  const url = urlDaTelaDoApp(o.origem, o.slug, o.tela, { tema, ...(o.tela === "widget" ? tam : {}) });

  let pw: any;
  try {
    pw = await (o.carregar ?? carregarPlaywright)();
  } catch (e) {
    return semNavegador(`o playwright não carregou: ${curto(e)}`);
  }
  const chromium = pw?.chromium ?? pw?.default?.chromium;
  if (!chromium?.launch) return semNavegador("o playwright veio sem o chromium");

  let navegador: any = null;
  let acabou = false;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const erros: string[] = [];
  const trabalho = (async (): Promise<ResultadoDoVer> => {
    try {
      navegador = await chromium.launch({ headless: true });
    } catch (e) {
      return semNavegador(`o Chromium não abriu: ${curto(e)}`);
    }
    if (acabou) return texto("tempo esgotado");
    const largura = o.tela === "vista" ? LARGURA_DA_VISTA : tam.largura * PX_POR_COLUNA;
    const altura0 = o.tela === "vista" ? 800 : tam.altura * PX_POR_LINHA;
    const pagina = await navegador.newPage({ viewport: { width: largura, height: altura0 }, deviceScaleFactor: 1 });
    pagina.on("console", (msg: any) => {
      if (msg.type() === "error") erros.push(`console: ${String(msg.text()).slice(0, 300)}`);
    });
    pagina.on("pageerror", (e: any) => erros.push(`erro na página: ${String(e?.message ?? e).slice(0, 300)}`));
    const resp = await pagina.goto(url, { waitUntil: "networkidle", timeout: Math.max(1000, (o.tempo ?? 30000) - 5000) });
    if (!resp || resp.status() !== 200) return texto(`A origem isolada respondeu ${resp ? resp.status() : "nada"} para ${url}.`, true);
    await pagina.waitForTimeout(300);
    let altura = altura0;
    let total = altura0;
    if (o.tela === "vista") {
      // como o iframe do app, que cresce até a altura do conteúdo (o kit manda a altura): até 2400 px
      // a altura do conteúdo (não a da janela): a do <html> e a do <body>, a maior
      total = Number(await pagina.evaluate("Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height, document.body ? document.body.scrollHeight : 0))")) || altura0;
      altura = Math.max(120, Math.min(ALTURA_MAXIMA_DA_VISTA, total));
      if (altura !== altura0) {
        await pagina.setViewportSize({ width: largura, height: altura });
        await pagina.waitForTimeout(100);
      }
    }
    const png: Buffer = await pagina.screenshot({ type: "png" });
    const linhas = [
      `${o.tela === "vista" ? "Vista" : `Widget ${tam.largura}×${tam.altura}`} de ${m.nome}: ${largura}×${altura} px, tema ${tema}.`,
      ...(o.tela === "vista" && total > ALTURA_MAXIMA_DA_VISTA ? [`A página tem ${total} px de altura: o print mostra só os primeiros ${ALTURA_MAXIMA_DA_VISTA}.`] : []),
      erros.length ? `Erros (${erros.length}):\n${erros.slice(0, 20).map((x) => `- ${x}`).join("\n")}` : "Console: sem erros.",
    ];
    return { content: [{ type: "image", data: png.toString("base64"), mimeType: "image/png" }, { type: "text", text: linhas.join("\n") }] };
  })();
  const esgotado = new Promise<ResultadoDoVer>((ok) => {
    relogio = setTimeout(() => ok(texto(`O print passou de ${Math.round((o.tempo ?? 30000) / 1000)} s e foi cancelado. ${erros.length ? `Erros até ali: ${erros.slice(0, 5).join("; ")}` : ""}`.trim(), true)), o.tempo ?? 30000);
  });
  try {
    return await Promise.race([trabalho.catch((e) => texto(`Não deu para tirar o print: ${curto(e)}`, true)), esgotado]);
  } finally {
    acabou = true;
    clearTimeout(relogio);
    // fecha sempre; se o tempo esgotou no meio do launch, fecha quando ele terminar
    const fechar = () => (navegador ? Promise.race([navegador.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]) : Promise.resolve());
    await fechar();
    void trabalho.then(fechar, fechar);
  }
}

const curto = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200);

/**
 * O print de um app de projeto no ar (`mcp__lifeos__app_ver` com `tela: "projeto"`, docs/apps-projeto.md): a URL do
 * processo principal em `127.0.0.1`, 1280 px de largura (até 2400 de altura), e os erros do console. Um servidor de
 * desenvolvimento mantém conexões abertas (o recarregar ao vivo), então espera o `load` e um instante, não a rede parar.
 */
export async function verProjeto(o: { url: string; nome: string; carregar?: () => Promise<unknown>; tempo?: number }): Promise<ResultadoDoVer> {
  let pw: any;
  try {
    pw = await (o.carregar ?? carregarPlaywright)();
  } catch (e) {
    return semNavegador(`o playwright não carregou: ${curto(e)}`);
  }
  const chromium = pw?.chromium ?? pw?.default?.chromium;
  if (!chromium?.launch) return semNavegador("o playwright veio sem o chromium");
  const tempo = o.tempo ?? 30000;
  let navegador: any = null;
  let acabou = false;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const erros: string[] = [];
  const trabalho = (async (): Promise<ResultadoDoVer> => {
    try {
      navegador = await chromium.launch({ headless: true });
    } catch (e) {
      return semNavegador(`o Chromium não abriu: ${curto(e)}`);
    }
    if (acabou) return texto("tempo esgotado");
    const pagina = await navegador.newPage({ viewport: { width: LARGURA_DA_VISTA, height: 800 }, deviceScaleFactor: 1 });
    pagina.on("console", (msg: any) => {
      if (msg.type() === "error") erros.push(`console: ${String(msg.text()).slice(0, 300)}`);
    });
    pagina.on("pageerror", (e: any) => erros.push(`erro na página: ${String(e?.message ?? e).slice(0, 300)}`));
    pagina.on("requestfailed", (r: any) => erros.push(`pedido falhou: ${String(r.url()).slice(0, 200)} (${String(r.failure?.()?.errorText ?? "?")})`));
    const resp = await pagina.goto(o.url, { waitUntil: "load", timeout: Math.max(1000, tempo - 5000) });
    await pagina.waitForTimeout(800);
    const status = resp ? resp.status() : 0;
    const total = Number(await pagina.evaluate("Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height, document.body ? document.body.scrollHeight : 0))")) || 800;
    const altura = Math.max(120, Math.min(ALTURA_MAXIMA_DA_VISTA, total));
    if (altura !== 800) {
      await pagina.setViewportSize({ width: LARGURA_DA_VISTA, height: altura });
      await pagina.waitForTimeout(100);
    }
    const png: Buffer = await pagina.screenshot({ type: "png" });
    const linhas = [
      `${o.nome} no ar: ${o.url} (HTTP ${status || "sem resposta"}), ${LARGURA_DA_VISTA}×${altura} px.`,
      ...(total > ALTURA_MAXIMA_DA_VISTA ? [`A página tem ${total} px de altura: o print mostra só os primeiros ${ALTURA_MAXIMA_DA_VISTA}.`] : []),
      erros.length ? `Erros (${erros.length}):\n${erros.slice(0, 20).map((x) => `- ${x}`).join("\n")}` : "Console: sem erros.",
    ];
    return { content: [{ type: "image", data: png.toString("base64"), mimeType: "image/png" }, { type: "text", text: linhas.join("\n") }], ...(status >= 400 ? { isError: true } : {}) };
  })();
  const esgotado = new Promise<ResultadoDoVer>((ok) => {
    relogio = setTimeout(() => ok(texto(`O print passou de ${Math.round(tempo / 1000)} s e foi cancelado. ${erros.length ? `Erros até ali: ${erros.slice(0, 5).join("; ")}` : ""}`.trim(), true)), tempo);
  });
  try {
    return await Promise.race([trabalho.catch((e) => texto(`Não deu para tirar o print de ${o.url}: ${curto(e)}`, true)), esgotado]);
  } finally {
    acabou = true;
    clearTimeout(relogio);
    const fechar = () => (navegador ? Promise.race([navegador.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]) : Promise.resolve());
    await fechar();
    void trabalho.then(fechar, fechar);
  }
}

/**
 * O endereço de um app plugin no portão (onda 4.2): `<origem>/apps/<slug>/<caminho>`, o mesmo que a pessoa abre em
 * Apps (a origem isolada, `http://127.0.0.1:<portaArtefatos>`). `caminho` é relativo à base do app (`/`, `/plantas`).
 */
export function urlDoPortao(origem: string, slug: string, caminho = "/"): string {
  const base = origem.replace(/\/+$/, "");
  const resto = caminho.replace(/^\/+/, "");
  return `${base}/apps/${slug}/${resto}`;
}

/** O print de um app plugin no ar, pelo portão (`mcp__lifeos__app_ver` com `tela: "plugin"`): como o do app de projeto. */
export function verPlugin(o: { origem: string; slug: string; nome: string; caminho?: string; carregar?: () => Promise<unknown>; tempo?: number }): Promise<ResultadoDoVer> {
  return verProjeto({ url: urlDoPortao(o.origem, o.slug, o.caminho), nome: o.nome, ...(o.carregar ? { carregar: o.carregar } : {}), ...(o.tempo ? { tempo: o.tempo } : {}) });
}
