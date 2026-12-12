/**
 * A revisão por print (`mcp__lifeos__app_ver`, docs/08-apps.md): abre um app plugin no ar pelo portão, num Chromium sem
 * janela (o `playwright` da semente, carregado na hora: é dependência opcional da ponte), e devolve o PNG e os erros do
 * console. Sem navegador, devolve só um texto dizendo isso. Só lê.
 */

export type ConteudoDoVer = { type: "text"; text: string } | { type: "image"; data: string; mimeType: "image/png" };
export type ResultadoDoVer = {
  content: ConteudoDoVer[];
  isError?: boolean;
};

export const LARGURA_DA_VISTA = 1280;
export const ALTURA_MAXIMA_DA_VISTA = 2400;

const NOME_DO_MODULO = "playwright";
const carregarPlaywright = () => import(NOME_DO_MODULO);

const texto = (t: string, erro = false): ResultadoDoVer => ({ content: [{ type: "text", text: t }], ...(erro ? { isError: true } : {}) });
const semNavegador = (porque: string) =>
  texto(
    `Não há navegador para tirar o print nesta máquina (${porque}). A revisão por print fica de fora: siga sem ela e confira pelos logs. (Para ter o print: npx playwright install chromium.)`,
  );

const curto = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200);

/**
 * O print de uma página no ar em `127.0.0.1`: 1280 px de largura (até 2400 de altura), e os erros do console. Um
 * servidor de desenvolvimento mantém conexões abertas (o recarregar ao vivo), então espera o `load` e um instante, não
 * a rede parar.
 */
export async function verPagina(o: { url: string; nome: string; carregar?: () => Promise<unknown>; tempo?: number }): Promise<ResultadoDoVer> {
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

/** O print de um app plugin no ar, pelo portão (`mcp__lifeos__app_ver`). */
export function verPlugin(o: { origem: string; slug: string; nome: string; caminho?: string; carregar?: () => Promise<unknown>; tempo?: number }): Promise<ResultadoDoVer> {
  return verPagina({ url: urlDoPortao(o.origem, o.slug, o.caminho), nome: o.nome, ...(o.carregar ? { carregar: o.carregar } : {}), ...(o.tempo ? { tempo: o.tempo } : {}) });
}
