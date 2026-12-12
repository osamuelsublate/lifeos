import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O cofre VAZIO não mostra nada do protótipo (portas 7900–7919). A pessoa instala com "cofre vazio" e nenhuma tela pode
 * cair nos dados de exemplo de `dados/*.js` da casca antiga e `loja.js`: com a ponte ligada, o que a ponte devolve
 * (inclusive uma lista vazia) substitui os exemplos, e o que ela ainda não fornece fica vazio. Os exemplos só existem
 * sem a ponte (o protótipo) ou no cofre de demonstração, que vem da semente pela ponte.
 *
 * A varredura passa por todas as rotas do roteador (as 9 áreas e as subrotas) e pelos links internos que elas mostram,
 * e procura nomes marcantes dos dados fictícios no texto da página inteira (o conteúdo, os painéis laterais, o menu).
 *
 *   npx playwright test --config tests/e2e/vazio.config.ts
 */

const PORTA = 7901;
const RAIZ = fileURLToPath(new URL("../../", import.meta.url));

/** As rotas do roteador (`paginas` de cada módulo em paginas/ da casca antiga), com as subrotas que não dependem de um id. */
const ROTAS = [
  "", "agenda", "agenda/hoje", "agenda/semana", "agenda/calendario", "agenda/dia", "agenda/tarefas", "agenda/habitos", "agenda/foco",
  "agenda/lista/caixa-de-entrada", "diario", "email", "entregas", "aprovacoes", "memoria", "memoria/entrada", "memoria/triagem",
  "memoria/perguntar", "memoria/artefatos", "memoria/grafo", "memoria/historico", "memoria/jardim", "memoria/dia", "apps", "apps/financas",
  "apps/treino", "claude", "skills", "rotinas", "atividade", "insights", "config", "config/conectores", "config/notificacoes", "config/servidor",
];

/**
 * Nomes e textos específicos dos dados de exemplo (pessoas, eventos, tarefas, e-mails, entregas, notas, finanças,
 * treino, artefatos, execuções e avisos). Específicos o bastante para não aparecerem num cofre vazio de verdade: o
 * teste confere que nenhum deles está no `cofre-modelo/` (o que o cofre vazio tem).
 */
const MARCADORES = [
  // agenda: eventos, conflitos, tarefas e hábitos
  "Imobiliária Lar", "Workshop de produto", "Futebol com o Pedro", "Almoço na casa da mãe", "Reunião de pais", "Fechamento com o financeiro",
  "Reunião semanal da equipe", "1:1 com Rafael", "Revisão do relatório Q4", "Call com a Atlas", "Almoço com a Ana",
  "Assembleia do condomínio", "Sala Jatobá", "Sala Ipê", "Cantina da Praça", "Revisar proposta do cliente", "Pagar boleto do condomínio",
  "Ligar para o dentista", "Comprar presente da Ana", "Assinar o contrato do apartamento", "Renovar o seguro do carro", "Reservar hotel em Lisboa",
  "Levar o terno para a lavanderia", "Trocar a lâmpada do corredor", "Curso de inglês: lição 12",
  // e-mail
  "Escola Aurora", "Marina Costa", "Ana Ribeiro", "Pedro Almeida", "Condomínio Ed. Aurora", "Clínica Sorriso", "Luísa Prado", "Rafael Nunes",
  "Bruno Teixeira", "Carla Mendes", "Thiago Lopes", "Semana em Dados", "Café com Código", "Livraria Travessa do Sol", "imobiliarialar",
  // entregas, execuções, aprovações e avisos
  "Plano da semana 47", "SP–Lisboa", "Vigia de passagens", "Dra. Helena", "Vigia de preços",
  // diário
  "Proposta entregue, corpo pedindo cama", "Terça arrastada", "Segunda que começou bem", "Domingo sem relógio", "10 km em 56:40", "Sexta de pendências",
  // memória e artefatos
  "lisboa-2027", "proposta-cliente", "Comparar apartamentos", "Quanto guardar para Lisboa", "Lisboa em 14 dias",
  "Proposta Atlas", "GRU → LIS",
  // apps Finanças e Treino
  "Padaria Estação", "Mercado Bom Dia", "Internet Fibra+", "Reserva da viagem a Lisboa", "Supino",
];

function textosDoModelo(pasta: string, acc: string[] = []): string[] {
  for (const nome of readdirSync(pasta)) {
    const p = join(pasta, nome);
    if (statSync(p).isDirectory()) textosDoModelo(p, acc);
    else acc.push(readFileSync(p, "utf8"));
  }
  return acc;
}

const LINKS = `() => [...new Set([...document.querySelectorAll('a[href^="#/"]')].map((a) => decodeURIComponent(a.getAttribute('href').slice(2).split('?')[0])))]`;

async function ir(page: Page, rota: string) {
  await page.evaluate((r) => { location.hash = "#/" + r; }, rota);
  // a tela desenha, e o que vem depois (conflitos, propostas, listas sob demanda) tem tempo de chegar
  await page.waitForTimeout(900);
}

/** Os marcadores que aparecem no texto da página inteira. */
async function achados(page: Page): Promise<string[]> {
  const txt = await page.evaluate(() => document.body.innerText);
  return MARCADORES.filter((m) => txt.includes(m));
}

let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(PORTA, { comeco: "vazio" });
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("os marcadores dos dados fictícios não estão no cofre vazio", () => {
  // sem as quebras de linha e a marcação: o texto como a tela mostra
  const modelo = textosDoModelo(join(RAIZ, "cofre-modelo")).join("\n").replace(/[\s`*_]+/g, " ");
  expect(MARCADORES.filter((m) => modelo.includes(m)), "marcador ambíguo: está no cofre-modelo").toEqual([]);
});

test("cofre vazio: nenhuma tela mostra os dados do protótipo", async ({ page }) => {
  test.setTimeout(300_000);
  const erros: string[] = [];
  let atual = "";
  page.on("pageerror", (e) => erros.push(`#/${atual}: ${e}\n${e.stack?.split("\n").slice(1, 3).join("\n")}`));
  expect(await ponte.api("GET", "/api/conflitos")).toEqual([]);

  await abrir(page, ponte);
  const fila = [...ROTAS];
  const vistas = new Set<string>();
  const vazamentos: string[] = [];
  const moldes = new Map<string, number>();
  while (fila.length && vistas.size < 200) {
    const rota = fila.shift()!;
    if (vistas.has(rota)) continue;
    // no máximo 3 rotas por molde de detalhe (ids, datas, nomes de arquivo), como a varredura
    const molde = rota.replace(/\/[^/]*(\d|\.md)[^/]*/g, "/#").replace(/^(entregas|aprovacoes|atividade|email|memoria\/[^/]+)\/[^/]+$/, "$1/#");
    moldes.set(molde, (moldes.get(molde) ?? 0) + 1);
    if (molde !== rota && moldes.get(molde)! > 3) continue;
    vistas.add(rota);
    atual = rota;
    await ir(page, rota);
    const a = await achados(page);
    if (a.length) vazamentos.push(`#/${rota}: ${a.join(" · ")}`);
    for (const l of await page.evaluate<string[]>(`(${LINKS})()`)) if (!vistas.has(l) && !fila.includes(l)) fila.push(l);
  }
  console.log(`${vistas.size} rotas visitadas`);
  expect(vazamentos, "telas com dados do protótipo").toEqual([]);
  expect(vistas.size).toBeGreaterThanOrEqual(ROTAS.length);

  // o menu: nada espera você num cofre vazio (sem tarefas, e-mails, entregas, aprovações nem execuções de exemplo)
  const contadores = await page.locator("#abas .contador").allTextContents();
  expect(contadores.filter((c) => c.trim() && c.trim() !== "0"), "contadores do menu").toEqual([]);
  // o menu do perfil: sem o plano do protótipo
  await page.click("#btn-eu");
  expect(await achados(page)).toEqual([]);
  await expect(page.locator(".menu h4, h4").filter({ hasText: /^você/ }).first()).not.toContainText("Max");
  await page.keyboard.press("Escape");
  // o painel de conflitos da Agenda: vazio, sem os conflitos "resolvidos" do protótipo
  await ir(page, "agenda/semana");
  const painel = page.locator('[data-tour="agd.conflitos"]');
  await expect(painel.locator(".agd-li-t small")).toHaveText("0");
  await expect(painel.locator(".agd-conf")).toHaveCount(0);
  expect(erros, "erros de página").toEqual([]);
});

/** Hoje (AAAA-MM-DD) no fuso da ponte. */
const hojeEm = (fuso: string, agora: number) => new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);

test("cofre vazio: dois eventos que se sobrepõem viram um conflito de verdade, e mover um resolve", async ({ page }) => {
  const estado = await ponte.api("GET", "/api/estado");
  const dia = hojeEm(estado.fuso, estado.agora);
  const a = await ponte.api("POST", "/api/agenda/eventos", { titulo: "Revisão do orçamento", data: dia, ini: 14, fim: 15.5 });
  const b = await ponte.api("POST", "/api/agenda/eventos", { titulo: "Consulta com o pediatra", data: dia, ini: 15, fim: 16 });
  expect(a.origem).toBe("local");
  const conflitos = await ponte.api("GET", `/api/conflitos?de=${dia}&ate=${dia}`);
  expect(conflitos).toHaveLength(1);
  expect(conflitos[0]).toMatchObject({ a: "Revisão do orçamento (14:00–15:30)", b: "Consulta com o pediatra (15:00–16:00)", data: dia });

  await abrir(page, ponte, "agenda/semana");
  const painel = page.locator('[data-tour="agd.conflitos"]');
  await expect(painel.locator(".agd-li-t small")).toHaveText("1");
  const conf = painel.locator(".agd-conf");
  await expect(conf).toHaveCount(1);
  await expect(conf).toContainText("Revisão do orçamento (14:00–15:30)");
  await expect(conf).toContainText("Consulta com o pediatra (15:00–16:00)");
  await expect(conf).not.toHaveClass(/\bok\b/);
  await expect(conf).not.toContainText("Resolvido");
  // a sugestão do LifeOS: passar a consulta para depois da revisão
  await expect(conf).toContainText("Passar “Consulta com o pediatra” para 16:00–17:00");

  // mover a consulta para as 17:00 (fora do app, pela API): a ponte para de acusar, e a tela acompanha
  await ponte.api("PATCH", `/api/agenda/eventos/${b.id}`, { ini: 17, fim: 18 });
  expect(await ponte.api("GET", `/api/conflitos?de=${dia}&ate=${dia}`)).toEqual([]);
  await expect(painel.locator(".agd-li-t small")).toHaveText("0");
  await expect(conf).toHaveClass(/\bok\b/);
  await expect(conf).toContainText("Resolvido");
});
