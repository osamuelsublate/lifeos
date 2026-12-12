import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { parse } from "yaml";
import { analisarNota } from "../cofre/formato.ts";
import { conflito, invalido, naoAchou } from "../nucleo/erros.ts";
import { NOME_DO_CONTRATO, SLUG_DO_APP, validarContrato } from "./contrato.ts";

/**
 * O conversor dos apps de notas (onda 6.2, docs/08-apps.md "Um app de notas antigo"). Até a fase 6, um app podia ser só
 * um manifesto (`.lifeos/apps/<slug>/app.yaml`) com blocos sobre uma pasta de notas do cofre. Esse jeito saiu: aqui, um
 * app de notas vira um app plugin a partir de `modelos/app-react/`, em `<pasta dos apps>/<slug>/`.
 *
 * - As **entidades** saem das notas: uma por `tipo` (a propriedade `tipo` do frontmatter; sem ela, `registros`), com os
 *   campos tirados das propriedades das notas daquele tipo. O tipo de cada campo é inferido dos valores: `numero`,
 *   `data` (AAAA-MM-DD), `sim-nao`, `lista` (guardada como JSON) ou `texto`.
 * - Cada **nota vira uma linha** da tabela da entidade, com `nota` (o caminho de origem no cofre), `titulo` (a
 *   propriedade `titulo`/`nome`/`title`, o primeiro `# título` ou o nome do arquivo) e `corpo` (o texto da nota). As
 *   linhas entram pela migração `002-notas.sql`, que o LifeOS aplica antes de subir o app (uma vez só).
 * - As **notas originais ficam como estão** no cofre: o conversor só lê. O manifesto antigo vai para o `backup` (nunca é
 *   apagado), para o app não aparecer duas vezes e as notas deixarem de ser "do app".
 * - A **tela** é genérica (`tela/src/App.tsx`): uma aba por entidade, a lista dos registros e o formulário de um novo,
 *   com o kit `@lifeos/ui`; o servidor (`servidor/rotas.mjs`) lê `servidor/entidades.json`. Dali, a pessoa ajusta com
 *   o Claude (o `/spec-plan` e o `/construir-app`) como qualquer app.
 *
 * Linha de comando: `npm run converter-app -w ponte -- <slug> [--cofre <pasta>] [--apps <pasta>] [--backup <pasta>]`.
 */

export type TipoDoCampo = "texto" | "numero" | "data" | "sim-nao" | "lista";

export interface CampoDaEntidade {
  /** A coluna no banco (`[a-z_][a-z0-9_]*`). */
  coluna: string;
  /** A propriedade da nota de onde veio. */
  propriedade: string;
  tipo: TipoDoCampo;
}

export interface Entidade {
  /** A tabela no banco. */
  tabela: string;
  /** Como a tela chama (o `tipo` das notas, ou "Registros"). */
  nome: string;
  campos: CampoDaEntidade[];
  /** Quantas notas viraram linha desta entidade. */
  linhas: number;
}

export interface OpcoesDoConversor {
  /** A raiz do cofre. */
  cofre: string;
  slug: string;
  /** Onde nasce o app plugin (`<pastaDosApps>/<slug>/`). */
  pastaDosApps: string;
  /** A pasta dos modelos do LifeOS (com `app-react/`). */
  pastaDosModelos: string;
  /** Para onde vai o manifesto antigo (`<backup>/manifesto/`); `null` deixa onde está (os testes, a conferência). */
  backup: string | null;
  /** `AAAA-MM-DD` da conversão (padrão: hoje). */
  hoje?: string;
  /** Faz o git do app com o primeiro commit (padrão: sim). */
  git?: boolean;
}

export interface ResultadoDaConversao {
  slug: string;
  nome: string;
  /** A pasta do app plugin. */
  pasta: string;
  /** A pasta das notas no cofre (relativa, sem `/` no fim). */
  origem: string;
  entidades: Entidade[];
  /** Quantas notas a pasta tinha (e quantas linhas entraram). */
  notas: number;
  /** Para onde foi o manifesto antigo, ou `null`. */
  manifesto: string | null;
}

const COLUNAS_FIXAS = new Set(["id", "nota", "titulo", "corpo", "criado_em"]);
const PROPRIEDADES_DO_TITULO = ["titulo", "nome", "title"];
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** `Data de início` → `data_de_inicio`; o que sobra vazio ou começa por número ganha `c_`. */
export function nomeDeColuna(texto: string): string {
  const base = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return !base ? "campo" : /^[0-9]/.test(base) ? `c_${base}` : base;
}

/** O tipo de um campo a partir de todos os valores que ele tem nas notas (sem os vazios). */
export function tipoDosValores(valores: unknown[]): TipoDoCampo {
  const v = valores.filter((x) => x !== null && x !== undefined && x !== "");
  if (!v.length) return "texto";
  if (v.every((x) => typeof x === "boolean")) return "sim-nao";
  if (v.every((x) => typeof x === "number" && Number.isFinite(x))) return "numero";
  if (v.every((x) => typeof x === "string" && DATA.test(x))) return "data";
  if (v.some((x) => Array.isArray(x) || (typeof x === "object" && x !== null))) return "lista";
  return "texto";
}

const SQL_DO_TIPO: Record<TipoDoCampo, string> = { texto: "TEXT", numero: "REAL", data: "TEXT", "sim-nao": "INTEGER", lista: "TEXT" };

/** Um valor no SQL (`NULL`, número ou texto entre aspas simples, com as aspas dobradas). */
function literal(v: unknown, tipo: TipoDoCampo): string {
  if (v === null || v === undefined || v === "") return "NULL";
  if (tipo === "sim-nao") return v === true ? "1" : v === false ? "0" : "NULL";
  if (tipo === "numero" && typeof v === "number" && Number.isFinite(v)) return String(v);
  const texto = tipo === "lista" || (typeof v === "object" && v !== null) ? JSON.stringify(v) : String(v);
  return `'${texto.replace(/'/g, "''")}'`;
}

interface NotaLida {
  caminho: string;
  fm: Record<string, unknown>;
  corpo: string;
}

/** As notas da pasta (`.md`, sem `CLAUDE.md` e sem pastas ocultas), em ordem. */
function lerNotas(cofre: string, pasta: string): NotaLida[] {
  const saida: NotaLida[] = [];
  const andar = (rel: string) => {
    for (const d of readdirSync(join(cofre, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (d.name.startsWith(".")) continue;
      const filho = `${rel}/${d.name}`;
      if (d.isDirectory()) andar(filho);
      else if (d.isFile() && /\.md$/i.test(d.name) && !/^CLAUDE(\.local)?\.md$/i.test(d.name)) {
        const { fm, corpo } = analisarNota(readFileSync(join(cofre, filho), "utf8"));
        saida.push({ caminho: filho, fm, corpo });
      }
    }
  };
  andar(pasta);
  return saida;
}

const tituloDa = (n: NotaLida): string => {
  for (const k of PROPRIEDADES_DO_TITULO) if (typeof n.fm[k] === "string" && (n.fm[k] as string).trim()) return (n.fm[k] as string).trim();
  const h = /^#\s+(.+)$/m.exec(n.corpo);
  return h ? h[1]!.trim() : basename(n.caminho).replace(/\.md$/i, "");
};

/** As entidades e as linhas de cada uma, a partir das notas. */
export function entidadesDasNotas(notas: NotaLida[]): { entidades: Entidade[]; porTabela: Map<string, NotaLida[]> } {
  const grupos = new Map<string, NotaLida[]>();
  for (const n of notas) {
    const tipo = typeof n.fm.tipo === "string" && n.fm.tipo.trim() ? n.fm.tipo.trim() : "registros";
    if (!grupos.has(tipo)) grupos.set(tipo, []);
    grupos.get(tipo)!.push(n);
  }
  const entidades: Entidade[] = [];
  const porTabela = new Map<string, NotaLida[]>();
  const tabelas = new Set<string>();
  for (const [tipo, lista] of grupos) {
    let tabela = nomeDeColuna(tipo);
    if (tabela.startsWith("_") || tabela.startsWith("sqlite")) tabela = `t_${tabela}`;
    while (tabelas.has(tabela)) tabela += "_2";
    tabelas.add(tabela);
    const propriedades: string[] = [];
    for (const n of lista) for (const k of Object.keys(n.fm)) if (!propriedades.includes(k)) propriedades.push(k);
    const colunas = new Set(COLUNAS_FIXAS);
    const campos: CampoDaEntidade[] = [];
    for (const p of propriedades) {
      if (p === "tipo" || p.startsWith("__") || PROPRIEDADES_DO_TITULO.includes(p)) continue;
      let coluna = nomeDeColuna(p);
      while (colunas.has(coluna)) coluna += "_2";
      colunas.add(coluna);
      campos.push({ coluna, propriedade: p, tipo: tipoDosValores(lista.map((n) => n.fm[p])) });
    }
    entidades.push({ tabela, nome: tipo === "registros" ? "Registros" : tipo, campos, linhas: lista.length });
    porTabela.set(tabela, lista);
  }
  return { entidades, porTabela };
}

function sqlDasTabelas(entidades: Entidade[]): string {
  return [
    "-- As entidades do app, tiradas das propriedades das notas pelo conversor do LifeOS (apps de notas → app plugin).",
    ...entidades.map(
      (e) =>
        `CREATE TABLE ${e.tabela} (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  nota TEXT UNIQUE,\n  titulo TEXT NOT NULL,\n  corpo TEXT NOT NULL DEFAULT '',\n${e.campos.map((c) => `  ${c.coluna} ${SQL_DO_TIPO[c.tipo]},\n`).join("")}  criado_em TEXT NOT NULL\n);`,
    ),
    "",
  ].join("\n");
}

function sqlDasLinhas(entidades: Entidade[], porTabela: Map<string, NotaLida[]>, origem: string, hoje: string): string {
  const linhas = [`-- As notas de ${origem}/, uma linha por nota, convertidas em ${hoje}. As notas originais ficam no cofre.`];
  for (const e of entidades) {
    const cols = ["nota", "titulo", "corpo", ...e.campos.map((c) => c.coluna), "criado_em"];
    for (const n of porTabela.get(e.tabela) ?? []) {
      const valores = [literal(n.caminho, "texto"), literal(tituloDa(n), "texto"), literal(n.corpo.trim(), "texto") === "NULL" ? "''" : literal(n.corpo.trim(), "texto"), ...e.campos.map((c) => literal(n.fm[c.propriedade], c.tipo)), literal(hoje, "texto")];
      linhas.push(`INSERT INTO ${e.tabela} (${cols.join(", ")}) VALUES (${valores.join(", ")});`);
    }
  }
  return linhas.join("\n") + "\n";
}

function git(pasta: string, args: string[]): Promise<void> {
  return new Promise((ok, falhou) =>
    execFile("git", ["-C", pasta, ...args], { timeout: 20_000 }, (e, _o, err) => (e ? falhou(new Error(`git ${args[0]}: ${String(err || e.message).trim()}`)) : ok())),
  );
}

const hojeLocal = () => new Date().toLocaleDateString("en-CA");

/** Converte o app de notas `slug` num app plugin. Não sobe o app: depois, a tela de Apps ou o `/subir-app`. */
export async function converterAppDeNotas(o: OpcoesDoConversor): Promise<ResultadoDaConversao> {
  if (!SLUG_DO_APP.test(o.slug)) throw invalido("slug: só minúsculas, números e hífens.");
  const pastaDoManifesto = join(o.cofre, ".lifeos", "apps", o.slug);
  const arquivo = join(pastaDoManifesto, "app.yaml");
  if (!existsSync(arquivo)) throw naoAchou(`Não há app de notas ${o.slug} (falta .lifeos/apps/${o.slug}/app.yaml).`);
  let m: Record<string, unknown>;
  try {
    m = (parse(readFileSync(arquivo, "utf8")) ?? {}) as Record<string, unknown>;
  } catch (e) {
    throw invalido(`O app.yaml de ${o.slug} não é YAML válido: ${(e as Error).message.split("\n")[0]}`);
  }
  const origem = typeof m.pasta === "string" ? m.pasta.trim().replace(/^\.\//, "").replace(/\/+$/, "") : "";
  if (!origem || origem.split("/").some((p) => p === ".." || p.startsWith("."))) throw invalido(`O app ${o.slug} não tem uma pasta de notas (o campo pasta do app.yaml): não é um app de notas.`);
  if (!existsSync(join(o.cofre, origem))) throw naoAchou(`A pasta ${origem}/ do app ${o.slug} não existe no cofre.`);
  const destino = join(o.pastaDosApps, o.slug);
  if (existsSync(destino)) throw conflito(`Já existe ${destino}: escolha outro destino (--apps) ou tire a pasta de lá.`);
  const modelo = join(o.pastaDosModelos, "app-react");
  if (!existsSync(join(modelo, NOME_DO_CONTRATO))) throw naoAchou(`O modelo ${modelo} não existe.`);

  const hoje = o.hoje ?? hojeLocal();
  const nome = (typeof m.nome === "string" && m.nome.trim() ? m.nome.trim() : o.slug).slice(0, 60);
  const descricao = (typeof m.descricao === "string" && m.descricao.trim() ? m.descricao.trim() : `As notas de ${origem}/, num app.`).slice(0, 300);
  const icone = typeof m.icone === "string" && /^[a-z0-9-]{1,40}$/.test(m.icone) ? m.icone : "apps";
  const notas = lerNotas(o.cofre, origem);
  const { entidades, porTabela } = entidadesDasNotas(notas);
  if (!entidades.length) entidades.push({ tabela: "registros", nome: "Registros", campos: [], linhas: 0 });

  // o modelo, sem o que é construído ou instalado
  mkdirSync(o.pastaDosApps, { recursive: true });
  cpSync(modelo, destino, { recursive: true, filter: (f) => !/(^|[\\/])(node_modules|dist|vendor|\.git)([\\/]|$)/.test(relative(modelo, f)) });
  try {
    const contrato = JSON.parse(readFileSync(join(destino, NOME_DO_CONTRATO), "utf8")) as Record<string, unknown>;
    Object.assign(contrato, {
      slug: o.slug,
      nome,
      descricao,
      icone,
      widget: "/widget",
      // a busca da Memória acha os registros pelo título e pelo texto
      memoria: entidades.map((e) => ({ tabela: e.tabela, titulo: "titulo", texto: ["corpo"] })),
    });
    const v = validarContrato(contrato, o.slug);
    if (!v.ok) throw invalido(`O contrato gerado não passou: ${v.motivos.join("; ")}`);
    writeFileSync(join(destino, NOME_DO_CONTRATO), JSON.stringify(contrato, null, 2) + "\n");
    const titulo = join(destino, "tela", "index.html");
    writeFileSync(titulo, readFileSync(titulo, "utf8").replace(/<title>[^<]*<\/title>/, `<title>${nome.replace(/[<&]/g, "")}</title>`));
    const esquema = { app: nome, origem: `${origem}/`, convertido_em: hoje, entidades: entidades.map(({ linhas: _l, ...e }) => e) };
    writeFileSync(join(destino, "servidor", "entidades.json"), JSON.stringify(esquema, null, 2) + "\n");
    const migracoes = join(destino, "servidor", "migracoes");
    rmSync(join(migracoes, ".gitkeep"), { force: true });
    writeFileSync(join(migracoes, "001-entidades.sql"), sqlDasTabelas(entidades));
    writeFileSync(join(migracoes, "002-notas.sql"), sqlDasLinhas(entidades, porTabela, origem, hoje));
    writeFileSync(join(destino, "servidor", "rotas.mjs"), ROTAS);
    writeFileSync(join(destino, "tela", "src", "App.tsx"), APP);
    writeFileSync(join(destino, "tela", "src", "Widget.tsx"), WIDGET);
    writeFileSync(join(destino, "tela", "src", "estilo.css"), ESTILO);
    writeFileSync(
      join(destino, "README.md"),
      `# ${nome}\n\n${descricao}\n\nConvertido em ${hoje} pelo conversor do LifeOS (docs/08-apps.md): era um app de notas sobre \`${origem}/\`. Cada nota virou uma linha do banco do app (\`servidor/migracoes/002-notas.sql\`, com a coluna \`nota\` = o caminho de origem); as notas originais continuam no cofre. As entidades estão em \`servidor/entidades.json\`; a tela genérica em \`tela/src/App.tsx\`. Feito com o modelo \`modelos/app-react/\` (veja o \`GUIA.md\`).\n\n${entidades.map((e) => `- **${e.nome}** (\`${e.tabela}\`): ${e.linhas} ${e.linhas === 1 ? "nota" : "notas"}; campos: ${e.campos.map((c) => `${c.coluna} (${c.tipo})`).join(", ") || "nenhum além de título e texto"}`).join("\n")}\n`,
    );
    if (o.git !== false) {
      await git(destino, ["init", "-q", "-b", "main"]);
      await git(destino, ["add", "-A"]);
      await git(destino, ["-c", "user.name=LifeOS", "-c", "user.email=lifeos@127.0.0.1", "commit", "-q", "-m", `${nome}: convertido do app de notas (${origem}/)`]);
    }
  } catch (e) {
    // nada pela metade: o app gerado sai, e o manifesto e as notas ficam como estavam
    rmSync(destino, { recursive: true, force: true });
    throw e;
  }

  let manifesto: string | null = null;
  if (o.backup) {
    manifesto = join(o.backup, "manifesto");
    mkdirSync(dirname(manifesto), { recursive: true });
    try {
      renameSync(pastaDoManifesto, manifesto);
    } catch {
      // outro disco: copia e só então tira do cofre
      cpSync(pastaDoManifesto, manifesto, { recursive: true });
      rmSync(pastaDoManifesto, { recursive: true });
    }
  }
  return { slug: o.slug, nome, pasta: destino, origem, entidades, notas: notas.length, manifesto };
}

// ------------------------------------------------------------------ o código do app gerado (genérico, lê entidades.json)

const ROTAS = `// A API do app (gerada pelo conversor de apps de notas do LifeOS), embaixo de <base>api/:
//   GET  oi                 um JSON de "oi" (a verificação de saúde usa)
//   GET  esquema            { app, origem, entidades: [{ tabela, nome, campos: [{ coluna, propriedade, tipo }] }] }
//   GET  resumo             { entidades: [{ tabela, nome, total }] } (o widget do Início)
//   GET  registros/:tabela  { registros: [...] }, do mais novo para o mais velho (até 1000)
//   POST registros/:tabela  { titulo, corpo?, <campos> } → 201 { registro }; sem título dá 400
// As tabelas vêm de servidor/migracoes/ (001: as entidades; 002: as notas de antes, uma linha por nota).
import { readFileSync } from "node:fs";

const ESQUEMA = JSON.parse(readFileSync(new URL("./entidades.json", import.meta.url), "utf8"));
const MAXIMO = 20000;

/** @param {unknown} v @param {string} tipo */
function paraOBanco(v, tipo) {
  if (v === undefined || v === null || v === "") return null;
  if (tipo === "sim-nao") return v === true || v === "true" || v === 1 ? 1 : 0;
  if (tipo === "numero") {
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n)) throw new Error("um número");
    return n;
  }
  if (tipo === "data") {
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(v))) throw new Error("uma data (AAAA-MM-DD)");
    return String(v);
  }
  if (tipo === "lista") return JSON.stringify(Array.isArray(v) ? v : String(v).split(",").map((x) => x.trim()).filter(Boolean));
  return String(v).slice(0, MAXIMO);
}

/** @param {Record<string, unknown>} linha @param {{ campos: Array<{ coluna: string, tipo: string }> }} e */
function daTabela(linha, e) {
  const r = { ...linha };
  for (const c of e.campos) {
    if (r[c.coluna] === null || r[c.coluna] === undefined) continue;
    if (c.tipo === "sim-nao") r[c.coluna] = r[c.coluna] === 1;
    else if (c.tipo === "lista") {
      try {
        r[c.coluna] = JSON.parse(String(r[c.coluna]));
      } catch {
        /* fica o texto */
      }
    }
  }
  return r;
}

/** @param {import("fastify").FastifyInstance} api @param {{ db: import("node:sqlite").DatabaseSync }} opcoes */
export async function rotas(api, { db }) {
  const entidade = (/** @type {string} */ t) => ESQUEMA.entidades.find((/** @type {{ tabela: string }} */ e) => e.tabela === t);

  api.get("/oi", async () => ({ ok: true, app: ESQUEMA.app, hora: new Date().toISOString() }));
  api.get("/esquema", async () => ESQUEMA);
  api.get("/resumo", async () => ({
    entidades: ESQUEMA.entidades.map((/** @type {{ tabela: string, nome: string }} */ e) => ({ tabela: e.tabela, nome: e.nome, total: Number(/** @type {{ n: number }} */ (db.prepare(\`SELECT count(*) AS n FROM \${e.tabela}\`).get()).n) })),
  }));

  api.get("/registros/:tabela", async (req, res) => {
    const e = entidade(/** @type {{ tabela: string }} */ (req.params).tabela);
    if (!e) return res.code(404).send({ ok: false, erro: "Essa lista não existe neste app." });
    return { registros: db.prepare(\`SELECT * FROM \${e.tabela} ORDER BY id DESC LIMIT 1000\`).all().map((l) => daTabela(/** @type {Record<string, unknown>} */ (l), e)) };
  });

  api.post("/registros/:tabela", async (req, res) => {
    const e = entidade(/** @type {{ tabela: string }} */ (req.params).tabela);
    if (!e) return res.code(404).send({ ok: false, erro: "Essa lista não existe neste app." });
    const corpo = /** @type {Record<string, unknown>} */ (req.body ?? {});
    const titulo = typeof corpo.titulo === "string" ? corpo.titulo.trim() : "";
    if (!titulo) return res.code(400).send({ ok: false, erro: "Escreva o título" });
    const colunas = ["titulo", "corpo", "criado_em"];
    const valores = [titulo.slice(0, 300), typeof corpo.corpo === "string" ? corpo.corpo.slice(0, MAXIMO) : "", new Date().toISOString()];
    for (const c of e.campos) {
      try {
        colunas.push(c.coluna);
        valores.push(paraOBanco(corpo[c.coluna], c.tipo));
      } catch (err) {
        return res.code(400).send({ ok: false, erro: \`\${c.propriedade}: escreva \${/** @type {Error} */ (err).message}\` });
      }
    }
    const linha = db.prepare(\`INSERT INTO \${e.tabela} (\${colunas.join(", ")}) VALUES (\${colunas.map(() => "?").join(", ")}) RETURNING *\`).get(...valores);
    return res.code(201).send({ registro: daTabela(/** @type {Record<string, unknown>} */ (linha), e) });
  });
}
`;

const APP = `// A tela do app (gerada pelo conversor de apps de notas do LifeOS): uma aba por entidade, a lista dos registros (as
// notas de antes e os novos) e o formulário de um registro novo. Só componentes e variáveis do @lifeos/ui.
import { Abas, CabecalhoDePagina, Campo, Carregando, Erro, Formulario, Lista, ItemDaLista, ProvedorDeAvisos, Seletor, Vazio, useAvisos, useTemaDoLifeOS } from "@lifeos/ui";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";
import "./estilo.css";

type Tipo = "texto" | "numero" | "data" | "sim-nao" | "lista";
interface CampoDoApp {
  coluna: string;
  propriedade: string;
  tipo: Tipo;
}
interface Entidade {
  tabela: string;
  nome: string;
  campos: CampoDoApp[];
}
interface Esquema {
  app: string;
  origem: string;
  entidades: Entidade[];
}
type Registro = Record<string, unknown> & { id: number; titulo: string; nota: string | null };

const mostrar = (v: unknown) => (v === null || v === undefined || v === "" ? "" : Array.isArray(v) ? v.join(", ") : typeof v === "boolean" ? (v ? "sim" : "não") : String(v));

export function App() {
  useTemaDoLifeOS();
  return (
    <ProvedorDeAvisos>
      <Tela />
    </ProvedorDeAvisos>
  );
}

function Tela() {
  const [esquema, setEsquema] = useState<Esquema | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(() => {
    setErro(null);
    api.get<Esquema>("esquema").then(setEsquema, (e: Error) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);
  if (erro)
    return (
      <main className="pagina convertido">
        <Erro titulo="Não deu para abrir o app" aoTentarDeNovo={carregar}>
          {erro}
        </Erro>
      </main>
    );
  if (!esquema) return <Carregando>Abrindo o app…</Carregando>;
  return (
    <main className="pagina convertido">
      <CabecalhoDePagina titulo={esquema.app} subtitulo={\`Os registros vieram das notas de \${esquema.origem}; as notas continuam no cofre.\`} />
      {esquema.entidades.length === 1 ? (
        <Registros entidade={esquema.entidades[0]!} />
      ) : (
        <Abas abas={esquema.entidades.map((e) => ({ id: e.tabela, rotulo: e.nome }))}>{(id) => <Registros entidade={esquema.entidades.find((e) => e.tabela === id)!} />}</Abas>
      )}
    </main>
  );
}

function Registros({ entidade }: { entidade: Entidade }) {
  const avisar = useAvisos();
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [novo, setNovo] = useState<Record<string, string>>({});
  const [erroDoForm, setErroDoForm] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    setErro(null);
    setRegistros(null);
    try {
      setRegistros((await api.get<{ registros: Registro[] }>(\`registros/\${entidade.tabela}\`)).registros);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [entidade.tabela]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar() {
    if (!novo.titulo?.trim()) {
      setErroDoForm("Escreva o título.");
      return;
    }
    setEnviando(true);
    setErroDoForm(null);
    try {
      const corpo: Record<string, unknown> = { ...novo };
      for (const c of entidade.campos) if (c.tipo === "sim-nao") corpo[c.coluna] = novo[c.coluna] === "sim";
      const { registro } = await api.post<{ registro: Registro }>(\`registros/\${entidade.tabela}\`, corpo);
      setRegistros((l) => [registro, ...(l ?? [])]);
      setNovo({});
      avisar("Registro salvo");
    } catch (e) {
      setErroDoForm((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const campo = (c: CampoDoApp) =>
    c.tipo === "sim-nao" ? (
      <Seletor key={c.coluna} rotulo={c.propriedade} opcoes={["", "sim", "não"]} value={novo[c.coluna] ?? ""} onChange={(e) => setNovo((n) => ({ ...n, [c.coluna]: e.target.value }))} />
    ) : (
      <Campo
        key={c.coluna}
        rotulo={c.propriedade}
        type={c.tipo === "numero" ? "number" : c.tipo === "data" ? "date" : "text"}
        dica={c.tipo === "lista" ? "Separe por vírgulas." : undefined}
        value={novo[c.coluna] ?? ""}
        onChange={(e) => setNovo((n) => ({ ...n, [c.coluna]: e.target.value }))}
      />
    );

  return (
    <div className="convertido-lista">
      <Formulario titulo={\`Novo registro em \${entidade.nome}\`} aoEnviar={() => void criar()} rotuloDoEnviar="Salvar" enviando={enviando}>
        <Campo rotulo="Título" value={novo.titulo ?? ""} erro={erroDoForm} onChange={(e) => setNovo((n) => ({ ...n, titulo: e.target.value }))} />
        {entidade.campos.map(campo)}
      </Formulario>
      {erro ? (
        <Erro titulo="Não deu para carregar os registros" aoTentarDeNovo={() => void carregar()}>
          {erro}
        </Erro>
      ) : registros === null ? (
        <Carregando>Carregando os registros…</Carregando>
      ) : registros.length === 0 ? (
        <div className="caixa">
          <Vazio titulo="Nada por aqui ainda">Escreva um registro acima e clique em Salvar.</Vazio>
        </div>
      ) : (
        <Lista titulo={\`\${entidade.nome} · \${registros.length}\`}>
          {registros.map((r) => (
            <ItemDaLista
              key={r.id}
              titulo={r.titulo}
              meta={entidade.campos
                .map((c) => (mostrar(r[c.coluna]) ? \`\${c.propriedade}: \${mostrar(r[c.coluna])}\` : ""))
                .filter(Boolean)
                .join(" · ") || (r.nota ? \`de \${r.nota}\` : "novo")}
            />
          ))}
        </Lista>
      )}
    </div>
  );
}
`;

const WIDGET = `// O cartão do app no Início (gerado pelo conversor): quantos registros cada entidade tem.
import { Carregando, Erro, useTemaDoLifeOS } from "@lifeos/ui";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";
import "./widget.css";

interface Resumo {
  entidades: Array<{ tabela: string; nome: string; total: number }>;
}

export function Widget() {
  useTemaDoLifeOS();
  const [r, setR] = useState<Resumo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(() => {
    setErro(null);
    api.get<Resumo>("resumo").then(setR, (e: Error) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);
  const total = r?.entidades.reduce((s, e) => s + e.total, 0) ?? 0;
  return (
    <main className="widget">
      {erro ? (
        <Erro titulo="Não deu para ler" aoTentarDeNovo={carregar}>
          {erro}
        </Erro>
      ) : !r ? (
        <Carregando>Lendo…</Carregando>
      ) : (
        <>
          <p className="widget-numero">{total}</p>
          <p className="suave p">{r.entidades.map((e) => \`\${e.total} em \${e.nome}\`).join(" · ")}</p>
        </>
      )}
    </main>
  );
}
`;

const ESTILO = `/* O arranjo da tela gerada (cores, fontes e espaços vêm das variáveis do kit). */
.convertido { display: grid; gap: var(--e-5); max-width: 880px; }
.convertido-lista { display: grid; gap: var(--e-5); }
`;
