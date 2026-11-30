import { diaDaSemana, partes, somarDias } from "../dominio/tempo.ts";

/**
 * Os agregados de uso (prompt §8.10 e §8.12), como funções puras: recebem as linhas das execuções (do SQLite) e
 * devolvem o que Insights e o widget mostram. A medida principal é a % da semana do plano que cada execução usou
 * (`pctSemana`: a diferença entre a leitura do plano antes e a depois dela, aproximada; ver plano.ts). O custo
 * (`total_cost_usd` do SDK, a preço de lista) fica como campo secundário: é **estimativa**, não cobrança. Nenhum
 * percentual sai do custo.
 */

export const MODELOS = ["haiku", "sonnet", "opus", "fable"] as const;
export type AliasDoModelo = (typeof MODELOS)[number];
export const NOME: Record<AliasDoModelo, string> = { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus", fable: "Fable" };

/** "Sonnet", "sonnet", "claude-sonnet-5-5", "sonnet[1m]" → `sonnet`; o que não se reconhece vira `outro`. */
export function aliasDe(modelo: string | null | undefined): AliasDoModelo | "outro" {
  const m = String(modelo ?? "").toLowerCase();
  for (const a of MODELOS) if (m.includes(a)) return a;
  return "outro";
}

export interface ParteDoModelo {
  custo: number;
  tokens: number;
}

/** Uma execução, como o agregador precisa. */
export interface LinhaDeUso {
  id: string;
  titulo: string;
  fluxo: string;
  rotina: string | null;
  origem: string;
  estado: string;
  modelo: string;
  inicio: number;
  custo: number;
  tokens: number;
  arquivos: number;
  /** O detalhe do `modelUsage` (uso_execucao); sem ele, tudo vai para o modelo da execução. */
  porModelo?: Record<string, ParteDoModelo> | null;
  entrada?: number;
  cacheLeitura?: number;
  cacheCriacao?: number;
  /** Pontos percentuais da semana do plano que a execução usou (≈); `null` = não medido. */
  pctSemana?: number | null;
  /** O mesmo, da sessão de 5 h. */
  pctSessao?: number | null;
}

export interface Aprovacao {
  estado: string;
  decidida: number | null;
}

export type IdDoPeriodo = "7" | "30" | "mes";

export interface Periodo {
  id: IdDoPeriodo;
  nome: string;
  /** Datas `AAAA-MM-DD` no fuso, inclusivas. */
  de: string;
  ate: string;
  dias: string[];
  /** O período anterior, do mesmo tamanho. */
  antes: { de: string; ate: string };
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function periodo(id: IdDoPeriodo, hoje: string): Periodo {
  let de: string;
  let nome: string;
  if (id === "mes") {
    de = `${hoje.slice(0, 8)}01`;
    nome = MESES[Number(hoje.slice(5, 7)) - 1] ?? "o mês";
  } else {
    de = somarDias(hoje, -(Number(id) - 1));
    nome = `últimos ${id} dias`;
  }
  const dias: string[] = [];
  for (let d = de; d <= hoje; d = somarDias(d, 1)) dias.push(d);
  const n = dias.length;
  return { id, nome, de, ate: hoje, dias, antes: { de: somarDias(de, -n), ate: somarDias(de, -1) } };
}

const r2 = (v: number) => Math.round(v * 1e4) / 1e4;
const r1 = (v: number) => Math.round(v * 10) / 10;
const medida = (l: LinhaDeUso) => (typeof l.pctSemana === "number" && Number.isFinite(l.pctSemana) ? l.pctSemana : null);
const TERMINOU_MAL = new Set(["erro", "interrompida"]);

/** As partes por modelo de uma execução (o detalhe, ou tudo no modelo dela). */
export function partesDe(l: LinhaDeUso): Record<string, ParteDoModelo> {
  if (l.porModelo && Object.keys(l.porModelo).length) return l.porModelo;
  return { [aliasDe(l.modelo)]: { custo: l.custo, tokens: l.tokens } };
}

/** Skill, rotina ou pedido avulso (para o link de "quem mais usa"). */
export function tipoDoFluxo(l: Pick<LinhaDeUso, "fluxo" | "rotina">): "rotina" | "skill" | "pedido" {
  if (l.rotina) return "rotina";
  return l.fluxo.startsWith("/") ? "skill" : "pedido";
}

/** Por onde se agrupa "quem mais usa": a rotina, a skill, ou "pedidos avulsos". */
export function fluxoDe(l: Pick<LinhaDeUso, "fluxo" | "rotina">): { chave: string; nome: string; tipo: "rotina" | "skill" | "pedido"; rotina: string | null } {
  const tipo = tipoDoFluxo(l);
  return {
    chave: tipo === "pedido" ? "pedidos avulsos" : l.rotina ? `rotina:${l.rotina}` : l.fluxo,
    nome: tipo === "pedido" ? "pedidos avulsos" : l.fluxo,
    tipo,
    rotina: l.rotina,
  };
}

function numeros(linhas: LinhaDeUso[]) {
  const custo = linhas.reduce((s, l) => s + l.custo, 0);
  const terminadas = linhas.filter((l) => l.estado === "feito" || TERMINOU_MAL.has(l.estado));
  const falhas = linhas.filter((l) => TERMINOU_MAL.has(l.estado)).length;
  const medidas = linhas.filter((l) => medida(l) !== null);
  return {
    /** A soma dos % da semana das execuções medidas (≈). */
    pct: medidas.length ? r1(medidas.reduce((s, l) => s + medida(l)!, 0)) : null,
    medidas: medidas.length,
    custo: r2(custo),
    execucoes: linhas.length,
    falhas,
    // sucesso só entre as que terminaram (as que ainda rodam ou foram canceladas por você não contam)
    sucesso: terminadas.length ? Math.round(((terminadas.length - falhas) / terminadas.length) * 1000) / 10 : null,
    tokens: linhas.reduce((s, l) => s + l.tokens, 0),
  };
}

export interface Agregado {
  periodo: Periodo;
  rotulo: "estimativa";
  moeda: "USD";
  resumo: { execucoes: number; fluxos: number; falhas: number; aprovacoes: number; aprovadas: number; recusadas: number; arquivos: number };
  numeros: ReturnType<typeof numeros> & { anterior: ReturnType<typeof numeros>; mediaPorDia: number };
  cache: { pct: number | null; leitura: number; criacao: number; entrada: number };
  porDia: Array<{ data: string; pct: number | null; custo: number; execucoes: number; falhas: number; porModelo: Record<string, number>; pctPorModelo: Record<string, number> }>;
  porModelo: Array<{ modelo: string; nome: string; pct: number | null; custo: number; execucoes: number; tokens: number }>;
  porFluxo: Array<{ nome: string; tipo: "rotina" | "skill" | "pedido"; rotina: string | null; execucoes: number; pct: number | null; custo: number }>;
  /** As execuções que mais usaram a semana do plano (as sem medida, pelo custo, depois). */
  maisCaras: Array<{ id: string; titulo: string; estado: string; inicio: number; tokens: number; modelo: string; pct: number | null; custo: number }>;
  /** [dia da semana 0=domingo][hora] → execuções nas últimas 4 semanas. */
  horas: number[][];
}

/**
 * Agrega por execução, por skill/rotina, por modelo e por dia. `linhas` pode trazer mais do que o período (o anterior e
 * as últimas 4 semanas para o mapa de horas): o filtro é pela data no fuso.
 */
export function agregar(linhas: LinhaDeUso[], aprovacoes: Aprovacao[], p: Periodo, fuso: string): Agregado {
  const dataDe = (t: number) => partes(t, fuso).data;
  const comData = linhas.map((l) => ({ l, data: dataDe(l.inicio) }));
  const atual = comData.filter((x) => x.data >= p.de && x.data <= p.ate).map((x) => x.l);
  const antes = comData.filter((x) => x.data >= p.antes.de && x.data <= p.antes.ate).map((x) => x.l);

  const n = numeros(atual);
  const porDia = p.dias.map((data) => ({ data, pct: null as number | null, custo: 0, execucoes: 0, falhas: 0, porModelo: {} as Record<string, number>, pctPorModelo: {} as Record<string, number> }));
  const indiceDoDia = new Map(porDia.map((d, i) => [d.data, i]));
  const porModelo = new Map<string, { pct: number | null; custo: number; execucoes: number; tokens: number }>();
  const porFluxo = new Map<string, { nome: string; tipo: "rotina" | "skill" | "pedido"; rotina: string | null; execucoes: number; pct: number | null; custo: number }>();
  const somar = (a: number | null, b: number | null) => (b === null ? a : r1((a ?? 0) + b));
  let leitura = 0;
  let criacao = 0;
  let entrada = 0;
  for (const { l, data } of comData) {
    if (data < p.de || data > p.ate) continue;
    const d = porDia[indiceDoDia.get(data)!]!;
    d.execucoes++;
    d.custo = r2(d.custo + l.custo);
    if (TERMINOU_MAL.has(l.estado)) d.falhas++;
    const pct = medida(l);
    d.pct = somar(d.pct, pct);
    const partesDaExecucao = partesDe(l);
    // o % da execução vai para os modelos na proporção do custo de cada um (a mesma régua do plano)
    const custoDasPartes = Object.values(partesDaExecucao).reduce((s, x) => s + x.custo, 0);
    const nPartes = Object.keys(partesDaExecucao).length || 1;
    for (const [m, parte] of Object.entries(partesDaExecucao)) {
      d.porModelo[m] = r2((d.porModelo[m] ?? 0) + parte.custo);
      const pm = porModelo.get(m) ?? { pct: null, custo: 0, execucoes: 0, tokens: 0 };
      pm.custo = r2(pm.custo + parte.custo);
      pm.tokens += parte.tokens;
      if (pct !== null) {
        const fatia = pct * (custoDasPartes > 0 ? parte.custo / custoDasPartes : 1 / nPartes);
        pm.pct = somar(pm.pct, fatia);
        d.pctPorModelo[m] = r1((d.pctPorModelo[m] ?? 0) + fatia);
      }
      porModelo.set(m, pm);
    }
    // a mistura por número de execuções conta o modelo de quem disparou
    const principal = aliasDe(l.modelo);
    const pm = porModelo.get(principal) ?? { pct: null, custo: 0, execucoes: 0, tokens: 0 };
    pm.execucoes++;
    porModelo.set(principal, pm);

    const { chave, nome, tipo } = fluxoDe(l);
    const f = porFluxo.get(chave) ?? { nome, tipo, rotina: l.rotina, execucoes: 0, pct: null, custo: 0 };
    f.execucoes++;
    f.pct = somar(f.pct, pct);
    f.custo = r2(f.custo + l.custo);
    porFluxo.set(chave, f);

    leitura += l.cacheLeitura ?? 0;
    criacao += l.cacheCriacao ?? 0;
    entrada += l.entrada ?? 0;
  }

  // o mapa de horas: as últimas 4 semanas, independente do período
  const horas = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const desde = somarDias(p.ate, -27);
  for (const { l, data } of comData) {
    if (data < desde || data > p.ate) continue;
    const h = Math.floor(partes(l.inicio, fuso).h);
    horas[diaDaSemana(data)]![h]!++;
  }

  const naJanela = aprovacoes.filter((a) => a.decidida !== null && dataDe(a.decidida) >= p.de && dataDe(a.decidida) <= p.ate);
  const lidas = entrada + leitura + criacao;
  return {
    periodo: p,
    rotulo: "estimativa",
    moeda: "USD",
    resumo: {
      execucoes: n.execucoes,
      fluxos: porFluxo.size,
      falhas: n.falhas,
      aprovacoes: naJanela.filter((a) => a.estado === "aprovada" || a.estado === "recusada").length,
      aprovadas: naJanela.filter((a) => a.estado === "aprovada").length,
      recusadas: naJanela.filter((a) => a.estado === "recusada").length,
      arquivos: atual.reduce((s, l) => s + l.arquivos, 0),
    },
    numeros: { ...n, anterior: numeros(antes), mediaPorDia: r2(n.custo / Math.max(1, p.dias.length)) },
    // sem o `usage` do SDK (o motor simulado não manda), a parte do cache fica vazia
    cache: { pct: lidas > 0 ? Math.round((leitura / lidas) * 1000) / 10 : null, leitura, criacao, entrada },
    porDia,
    porModelo: [...porModelo.entries()]
      .map(([modelo, v]) => ({ modelo, nome: NOME[modelo as AliasDoModelo] ?? modelo, ...v }))
      .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.custo - a.custo || b.execucoes - a.execucoes),
    porFluxo: [...porFluxo.values()].sort((a, b) => b.execucoes - a.execucoes || (b.pct ?? -1) - (a.pct ?? -1) || b.custo - a.custo),
    maisCaras: [...atual]
      .filter((l) => (medida(l) ?? 0) > 0 || l.custo > 0)
      .sort((a, b) => (medida(b) ?? -1) - (medida(a) ?? -1) || b.custo - a.custo)
      .slice(0, 5)
      .map((l) => ({ id: l.id, titulo: l.titulo, estado: l.estado, inicio: l.inicio, tokens: l.tokens, modelo: l.modelo, pct: medida(l), custo: l.custo })),
    horas,
  };
}

/**
 * O detalhe por modelo de uma execução a partir do `modelUsage` do SDK, na proporção da execução: numa sessão retomada
 * o `modelUsage` é o acumulado da sessão, e o custo e os tokens da execução já são a diferença.
 */
export function detalheDoModelUsage(modelUsage: unknown, custo: number, tokens: number, modeloDaExecucao: string) {
  const por: Record<string, ParteDoModelo> = {};
  let entrada = 0;
  let saida = 0;
  let cacheLeitura = 0;
  let cacheCriacao = 0;
  const brutos: Array<[string, { custo: number; tokens: number; entrada: number; saida: number; leitura: number; criacao: number }]> = [];
  if (modelUsage && typeof modelUsage === "object") {
    for (const [nome, u] of Object.entries(modelUsage as Record<string, Record<string, unknown>>)) {
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
      const e = num(u?.inputTokens);
      const s = num(u?.outputTokens);
      const l = num(u?.cacheReadInputTokens);
      const c = num(u?.cacheCreationInputTokens);
      brutos.push([aliasDe(nome), { custo: num(u?.costUSD), tokens: e + s + l + c, entrada: e, saida: s, leitura: l, criacao: c }]);
    }
  }
  const somaCusto = brutos.reduce((s, [, b]) => s + b.custo, 0);
  const somaTokens = brutos.reduce((s, [, b]) => s + b.tokens, 0);
  if (!brutos.length || (somaCusto <= 0 && somaTokens <= 0)) {
    return { porModelo: { [aliasDe(modeloDaExecucao)]: { custo, tokens } }, entrada: 0, saida: 0, cacheLeitura: 0, cacheCriacao: 0 };
  }
  const fc = somaCusto > 0 ? custo / somaCusto : 0;
  const ft = somaTokens > 0 ? tokens / somaTokens : 0;
  for (const [m, b] of brutos) {
    const p = por[m] ?? { custo: 0, tokens: 0 };
    p.custo = r2(p.custo + b.custo * fc);
    p.tokens += Math.round(b.tokens * ft);
    por[m] = p;
    entrada += Math.round(b.entrada * ft);
    saida += Math.round(b.saida * ft);
    cacheLeitura += Math.round(b.leitura * ft);
    cacheCriacao += Math.round(b.criacao * ft);
  }
  return { porModelo: por, entrada, saida, cacheLeitura, cacheCriacao };
}
