// Varredura geral: visita todas as telas (seguindo os links internos a partir do menu) em tema escuro, tema claro e celular.
// Em cada rota confere: sem erro de página nem de console, a tela tem conteúdo, e não há rolagem horizontal.
import { test } from "@playwright/test";
import { Teste, chamar, ir, pagina, tamanho, type OpcoesDaPagina } from "./_comum.ts";

const AREAS = ["", "agenda", "agenda/semana", "agenda/calendario", "agenda/dia", "agenda/hoje", "agenda/tarefas", "agenda/habitos", "agenda/foco", "diario", "email", "entregas",
  "aprovacoes", "memoria", "memoria/entrada", "memoria/triagem", "memoria/perguntar", "memoria/artefatos", "memoria/grafo", "memoria/historico", "apps", "apps/financas", "apps/treino",
  "claude", "skills", "rotinas", "atividade", "insights", "config", "config/conectores", "config/notificacoes"];
const LINKS = `() => [...new Set([...document.querySelectorAll('#conteudo a[href^="#/"]')].map((a) => decodeURIComponent(a.getAttribute('href').slice(2).split('?')[0])))]`;
// no protótipo, o limite vinha da linha de comando (`varredura.py 200`); aqui, de LIFEOS_VARREDURA_MAX
const MAX = Number(process.env.LIFEOS_VARREDURA_MAX ?? 140);
const barras = (r: string) => r.split("/").length - 1;

test("varredura", async ({ browser: b }) => {
  const t = new Teste("varredura");
  const rolaDeLado = (pg: import("@playwright/test").Page) => pg.evaluate<boolean>("document.documentElement.scrollWidth > innerWidth + 1");
  let pg = await pagina(b, t, { tema: "escuro" });
  const fila = [...AREAS];
  const vistas: string[] = [];
  const moldes: Record<string, number> = {};
  while (fila.length && vistas.length < MAX) {
    // largura primeiro; no máximo 3 rotas por molde de detalhe (ids, datas, nomes de arquivo)
    const r = fila.shift()!;
    if (vistas.includes(r)) continue;
    let molde = barras(r) ? r.replace(/\/[^/]*(\d|\.md)[^/]*/g, "/#") : r;
    molde = molde.replace(/^(skills|rotinas|entregas|aprovacoes|atividade|email|apps|memoria\/[^/]+)\/[^/]+$/, "$1/#");
    moldes[molde] = (moldes[molde] ?? 0) + 1;
    if (moldes[molde]! > 3) continue;
    const n0 = t.erros.length;
    await ir(pg, r, 1100);
    vistas.push(r);
    const txt = (await pg.innerText("#conteudo")).trim();
    const problemas: string[] = [];
    if (tamanho(txt) < 40) problemas.push("tela quase vazia");
    if (txt.toLowerCase().includes("não encontrada") || [...txt.toLowerCase()].slice(0, 200).join("").includes("não existe")) problemas.push("rota sem página");
    if (await rolaDeLado(pg)) problemas.push("rolagem horizontal");
    if (t.erros.length > n0) problemas.push("erro: " + t.erros.at(-1)!.slice(0, 120));
    if (problemas.length) t.checa(`[escuro 1440] #/${r}: ${problemas.join("; ")}`, false);
    if (barras(r) < 3) {
      for (const l of await chamar<string[]>(pg, LINKS)) if (!vistas.includes(l) && !fila.includes(l)) fila.push(l);
    }
  }
  t.checa(`${vistas.length} rotas visitadas no tema escuro (1440 px)`, vistas.length >= 60);
  await pg.context().close();
  const outros: Array<[string, OpcoesDaPagina]> = [
    ["claro 1440", { tema: "claro" }],
    ["celular 390", { largura: 390, altura: 844, celular: true }],
  ];
  for (const [nome, kw] of outros) {
    pg = await pagina(b, t, kw);
    let ruins = 0;
    for (const r of vistas) {
      const n0 = t.erros.length;
      await ir(pg, r, 800);
      const problemas: string[] = [];
      if (tamanho((await pg.innerText("#conteudo")).trim()) < 40) problemas.push("tela quase vazia");
      if (await rolaDeLado(pg)) problemas.push(`rolagem horizontal (${await pg.evaluate("document.documentElement.scrollWidth")} px)`);
      if (t.erros.length > n0) problemas.push("erro: " + t.erros.at(-1)!.slice(0, 120));
      if (problemas.length) {
        ruins += 1;
        t.checa(`[${nome}] #/${r}: ${problemas.join("; ")}`, false);
      }
    }
    t.checa(`${vistas.length} rotas em ${nome}: ${ruins} com problema`, ruins === 0);
    await pg.context().close();
  }
  t.fim();
});
