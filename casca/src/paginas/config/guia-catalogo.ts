// O catálogo do Guia de estilo (#/guia): os nomes e os usos dos tokens do kit @lifeos/ui (ui/src/tokens.css). Os
// valores saem das variáveis CSS na hora: nada de cor escrita aqui. Espelha `gruposDeTokens` de ui/src/tokens.ts (um
// teste confere que cobre todos). Sem React nem navegador, para o teste importar direto.

export const GRUPOS: Array<[string, Array<[string, string]>]> = [
  ["Fundos", [["bg", "A página e o fundo das caixas."], ["bg-sutil", "Cabeçalhos de caixa e botões."], ["bg-inset", "O cabeçalho global e os registros."], ["bg-sobre", "O que flutua: menus, janelas, avisos, o chat."], ["bg-hover", "Ao passar o mouse."]]],
  ["Bordas", [["borda", "Contornos de caixas, campos e botões."], ["borda-sutil", "Divisórias dentro de uma caixa."]]],
  ["Texto", [["fg", "O texto principal."], ["fg-suave", "O texto secundário: meta, legendas."], ["fg-fraco", "O apagado: dicas, ícones de fundo."]]],
  ["Marca (brasa)", [["marca", "A ação principal, a aba acesa, o que pede você."], ["marca-fg", "O texto sobre a marca."], ["marca-sutil", "O fundo de um item selecionado."], ["marca-borda", "A borda de um rótulo da marca."]]],
  ["Link", [["link", "Links e o contorno do foco."]]],
  [
    "Semânticas",
    [
      ["sucesso", "Deu certo, confirmar."], ["sucesso-sutil", "O fundo de um sucesso."], ["atencao", "Precisa de olho, está perto do limite."], ["atencao-sutil", "O fundo de uma atenção."],
      ["perigo", "Erro e ação destrutiva."], ["perigo-sutil", "O fundo de um erro."], ["feito", "Esperando você, ou concluído com decisão (roxo)."], ["feito-sutil", "O fundo do roxo."],
      ["neutro", "Sem estado: pausado, desligado."], ["neutro-sutil", "O fundo de contadores e do código."],
    ],
  ],
  ["Mapa de calor", [["heat0", "Nenhum registro."], ["heat1", "Pouco."], ["heat2", "Médio."], ["heat3", "Muito."], ["heat4", "O máximo."]]],
];
export const SOMBRAS: Array<[string, string]> = [["sombra", "Menus e avisos."], ["sombra-g", "Janelas e o chat."]];
/** [variável, medida, uso, estilo da amostra]. */
export const TIPOS: Array<[string, string, string, Record<string, string | number>]> = [
  ["--t-pag", "24 px · 400", "O título da página", { fontSize: "var(--t-pag)", fontWeight: 400, lineHeight: 1.25 }],
  ["--t-tit", "20 px · 600", "O título de um estado vazio, de uma seção grande", { fontSize: "var(--t-tit)", fontWeight: 600 }],
  ["--t-sub", "16 px · 600", "O subtítulo, o título de um item da lista", { fontSize: "var(--t-sub)", fontWeight: 600 }],
  ["--t", "14 px · 400 · 1.5", "O texto de tudo (o corpo)", { fontSize: "var(--t)" }],
  ["--t-p", "12 px · 400", "A meta, as legendas, os rótulos", { fontSize: "var(--t-p)", color: "var(--fg-suave)" }],
  ["--m", "12 px · monoespaçada", "Código, horários em grade, atalhos", { fontFamily: "var(--m)", fontSize: 12 }],
];
export const ESPACOS = ["e-1", "e-2", "e-3", "e-4", "e-5", "e-6", "e-7"];
export const RAIOS: Array<[string, string]> = [["r", "Botões, campos, caixas, cartões."], ["r-g", "Janelas, menus, o chat."]];
