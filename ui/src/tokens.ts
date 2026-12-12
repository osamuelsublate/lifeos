/**
 * O espelho tipado de `tokens.css` (os testes conferem que os dois dizem o mesmo). Para estilo, use as variáveis CSS
 * (`var(--marca)`, ou `cor("marca")`): o tema troca sozinho. Os valores daqui servem para o que não lê CSS (um canvas,
 * um gráfico, o cálculo de contraste).
 */

export type Tema = "escuro" | "claro";
export const TEMAS: readonly Tema[] = ["escuro", "claro"];

const escuro = {
  bg: "#0d1117", "bg-sutil": "#151b23", "bg-inset": "#010409", "bg-sobre": "#1c232c", "bg-hover": "rgba(177,186,196,.08)",
  borda: "#3d444d", "borda-sutil": "#2a313c",
  fg: "#f0f6fc", "fg-suave": "#9198a1", "fg-fraco": "#6e7681",
  marca: "#ff6a2b", "marca-fg": "#1a0800", "marca-sutil": "rgba(255,106,43,.13)", "marca-borda": "rgba(255,106,43,.45)",
  link: "#4493f8",
  sucesso: "#3fb950", "sucesso-sutil": "rgba(46,160,67,.15)",
  atencao: "#d29922", "atencao-sutil": "rgba(187,128,9,.15)",
  perigo: "#f85149", "perigo-sutil": "rgba(248,81,73,.13)",
  feito: "#ab7df8", "feito-sutil": "rgba(171,125,248,.15)",
  neutro: "#656c76", "neutro-sutil": "rgba(101,108,118,.2)",
  sombra: "0 8px 24px rgba(1,4,9,.7)", "sombra-g": "0 16px 48px rgba(1,4,9,.85)",
  heat0: "#151b23", heat1: "#5a2a14", heat2: "#99421a", heat3: "#d95a22", heat4: "#ff8a4c",
} as const;

export type TokenDeTema = keyof typeof escuro;

const claro: Record<TokenDeTema, string> = {
  bg: "#ffffff", "bg-sutil": "#f6f8fa", "bg-inset": "#f6f8fa", "bg-sobre": "#ffffff", "bg-hover": "rgba(129,139,152,.1)",
  borda: "#d1d9e0", "borda-sutil": "#e4e9ee",
  fg: "#1f2328", "fg-suave": "#59636e", "fg-fraco": "#818b98",
  marca: "#d4500f", "marca-fg": "#ffffff", "marca-sutil": "#fff1e8", "marca-borda": "rgba(212,80,15,.4)",
  link: "#0969da",
  sucesso: "#1a7f37", "sucesso-sutil": "#dafbe1",
  atencao: "#9a6700", "atencao-sutil": "#fff8c5",
  perigo: "#d1242f", "perigo-sutil": "#ffebe9",
  feito: "#8250df", "feito-sutil": "#fbefff",
  neutro: "#59636e", "neutro-sutil": "#eaeef2",
  sombra: "0 8px 24px rgba(140,149,159,.2)", "sombra-g": "0 16px 48px rgba(37,41,46,.24)",
  heat0: "#eff2f5", heat1: "#ffd8bf", heat2: "#ffac7d", heat3: "#f0733a", heat4: "#c2480c",
};

/** Os valores de cada tema. */
export const tokensDosTemas: Readonly<Record<Tema, Readonly<Record<TokenDeTema, string>>>> = { escuro, claro };

/** O que não muda com o tema. */
export const tokensFixos = {
  f: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
  m: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  r: "6px", "r-g": "12px",
  "t-p": "12px", t: "14px", "t-sub": "16px", "t-tit": "20px", "t-pag": "24px",
  "e-1": "4px", "e-2": "8px", "e-3": "12px", "e-4": "16px", "e-5": "24px", "e-6": "32px", "e-7": "48px",
} as const;
export type TokenFixo = keyof typeof tokensFixos;
export type Token = TokenDeTema | TokenFixo;

/** `var(--nome)`, para estilo em linha sem cor fixa. */
export const cor = (nome: Token) => `var(--${nome})`;

/** O catálogo do guia: cada grupo com o uso de cada token. */
export const gruposDeTokens: readonly { grupo: string; tokens: readonly { nome: TokenDeTema; uso: string }[] }[] = [
  { grupo: "Fundos", tokens: [
    { nome: "bg", uso: "A página e o fundo das caixas." },
    { nome: "bg-sutil", uso: "Cabeçalhos de caixa e botões." },
    { nome: "bg-inset", uso: "O cabeçalho global e os registros." },
    { nome: "bg-sobre", uso: "O que flutua: menus, janelas, avisos, o chat." },
    { nome: "bg-hover", uso: "Ao passar o mouse." },
  ] },
  { grupo: "Bordas", tokens: [
    { nome: "borda", uso: "Contornos de caixas, campos e botões." },
    { nome: "borda-sutil", uso: "Divisórias dentro de uma caixa." },
  ] },
  { grupo: "Texto", tokens: [
    { nome: "fg", uso: "O texto principal." },
    { nome: "fg-suave", uso: "O texto secundário: meta, legendas." },
    { nome: "fg-fraco", uso: "O apagado: dicas, ícones de fundo." },
  ] },
  { grupo: "Marca (brasa)", tokens: [
    { nome: "marca", uso: "A ação principal, a aba acesa, o que pede você." },
    { nome: "marca-fg", uso: "O texto sobre a marca." },
    { nome: "marca-sutil", uso: "O fundo de um item selecionado." },
    { nome: "marca-borda", uso: "A borda de um rótulo da marca." },
  ] },
  { grupo: "Link", tokens: [{ nome: "link", uso: "Links e o contorno do foco." }] },
  { grupo: "Semânticas", tokens: [
    { nome: "sucesso", uso: "Deu certo, confirmar." },
    { nome: "sucesso-sutil", uso: "O fundo de um sucesso." },
    { nome: "atencao", uso: "Precisa de olho, está perto do limite." },
    { nome: "atencao-sutil", uso: "O fundo de uma atenção." },
    { nome: "perigo", uso: "Erro e ação destrutiva." },
    { nome: "perigo-sutil", uso: "O fundo de um erro." },
    { nome: "feito", uso: "Esperando você, ou concluído com decisão (roxo)." },
    { nome: "feito-sutil", uso: "O fundo do roxo." },
    { nome: "neutro", uso: "Sem estado: pausado, desligado." },
    { nome: "neutro-sutil", uso: "O fundo de contadores e do código." },
  ] },
  { grupo: "Sombras", tokens: [
    { nome: "sombra", uso: "Menus e avisos." },
    { nome: "sombra-g", uso: "Janelas e o chat." },
  ] },
  { grupo: "Mapa de calor", tokens: [
    { nome: "heat0", uso: "Nenhum registro." },
    { nome: "heat1", uso: "Pouco." },
    { nome: "heat2", uso: "Médio." },
    { nome: "heat3", uso: "Muito." },
    { nome: "heat4", uso: "O máximo." },
  ] },
];
