import { readdir, stat } from "node:fs/promises";
import type { Autor, ServicoCofre } from "../contrato/servicos.ts";
import { VOCE, cofreDe, emFila, emitir, lerTextoSeExiste } from "../dominio/comum.ts";
import { criarServicoPreferencias } from "../dominio/preferencias.ts";
import { hoje as hojeNoFuso } from "../dominio/tempo.ts";
import {
  caminhoDoManifesto,
  ehPastaDoSistema,
  ehSkillDeManutencaoDoApp,
  escreverYaml,
  lerYaml,
  partesDoApp,
  pastaCriadaAoRegistrar,
  validarManifesto,
  type Manifesto,
  type PartesDoApp,
} from "../motor/claude/manifesto.ts";
import { RepositorioDeRotinas } from "../agendador/rotinas.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido, naoAchou } from "../nucleo/erros.ts";
import type { Bloco } from "./blocos.ts";
import { campoEditavel } from "./blocos.ts";
import { padraoDaFonte, type Registro } from "./consulta.ts";
import { escreverCsv, lerCsv } from "./csv.ts";
import { COLUNAS, ErroDeExtrato, juntarNoMes, lerExtrato } from "./importar.ts";
import { criarLeitor, resolverTela, type BlocoResolvido } from "./resolver.ts";
import { caminhoDaTela, claudeMdDoAjuste, motivoDoHtmlDaTela, telasDoApp } from "./vista.ts";
import { motivosDoProjeto, type ServicoProjetos } from "./projetos.ts";

/**
 * Os apps do cofre (prompt §8.9): os manifestos de `.lifeos/apps/<slug>/app.yaml`, a tela resolvida, fixar no menu,
 * as ações tipo A da tela (marcar, escolher a categoria) e a importação do extrato. Registrado em
 * `ctx.servicos.get("apps")`.
 */

export interface AppNaLista extends Manifesto {
  /** Quantas notas (e arquivos de dados) a pasta tem. */
  notas: number;
  /** Tem `vista.html` (a tela desenhada, na origem isolada): o front mostra o iframe no lugar dos blocos. */
  vista: boolean;
  /** Tem `widget.html`: o Início mostra o widget desenhado no lugar do de sempre. */
  widget_vista: boolean;
}

export interface ManifestoInvalido {
  slug: string;
  motivos: string[];
}

const PREF = "apps_fixados";

const lerYamlOuNulo = (texto: string): unknown => {
  try {
    return lerYaml(texto);
  } catch {
    return null;
  }
};

export function criarServicoApps(ctx: Contexto) {
  const cofre = (): ServicoCofre => cofreDe(ctx);
  const prefs = criarServicoPreferencias(ctx);
  const hoje = () => hojeNoFuso(ctx.config.fuso);

  async function lerUm(slug: string): Promise<{ ok: true; manifesto: Manifesto } | { ok: false; motivos: string[] } | null> {
    const c = cofre();
    const texto = await lerTextoSeExiste(c, caminhoDoManifesto(slug));
    if (texto === null) return null;
    let bruto: unknown;
    try {
      bruto = lerYaml(texto);
    } catch (e) {
      return { ok: false, motivos: [`o app.yaml não é YAML válido: ${e instanceof Error ? e.message.split("\n")[0] : e}`] };
    }
    const v = validarManifesto(bruto);
    if (v.ok && v.manifesto.slug !== slug) return { ok: false, motivos: [`slug: o do manifesto (${v.manifesto.slug}) não é o da pasta (${slug})`] };
    return v;
  }

  async function slugs(): Promise<string[]> {
    try {
      const abs = cofre().resolver(".lifeos/apps");
      return (await readdir(abs, { withFileTypes: true })).filter((d) => d.isDirectory() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.name)).map((d) => d.name).sort();
    } catch {
      return [];
    }
  }

  async function contarNotas(pasta: string | undefined): Promise<number> {
    const base = (pasta ?? "").replace(/\/+$/, "");
    if (!base) return 0; // um app de projeto sem pasta de notas
    try {
      if (!(await cofre().existe(base))) return 0;
      return (await cofre().listar(base, { recursivo: true })).filter((c) => /\.(md|csv)$/.test(c) && !c.endsWith("CLAUDE.md")).length;
    } catch {
      return 0;
    }
  }

  async function listar(): Promise<{ apps: AppNaLista[]; invalidos: ManifestoInvalido[] }> {
    const apps: AppNaLista[] = [];
    const invalidos: ManifestoInvalido[] = [];
    for (const s of await slugs()) {
      const v = await lerUm(s);
      if (!v) continue;
      if (v.ok) apps.push({ ...v.manifesto, notas: await contarNotas(v.manifesto.pasta), ...telasDoApp(ctx.config.pastaDoCofre, s) });
      else invalidos.push({ slug: s, motivos: v.motivos });
    }
    // a ordem do índice: a de criação (o mtime do manifesto), com Finanças e Treino na frente quando vêm da demonstração
    const quando = new Map<string, number>();
    for (const a of apps) {
      try {
        quando.set(a.slug, (await stat(cofre().resolver(caminhoDoManifesto(a.slug)))).birthtimeMs || 0);
      } catch {
        quando.set(a.slug, 0);
      }
    }
    apps.sort((a, b) => ordem(a) - ordem(b) || (quando.get(a.slug) ?? 0) - (quando.get(b.slug) ?? 0) || a.slug.localeCompare(b.slug));
    return { apps, invalidos };
  }
  const ordem = (m: Manifesto) => (typeof m.ordem === "number" ? m.ordem : 1000);

  async function manifesto(slug: string): Promise<Manifesto> {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw invalido("slug: só minúsculas, números e hífens.");
    const v = await lerUm(slug);
    if (!v) throw naoAchou("Esse app não existe.");
    if (!v.ok) throw new ErroDaPonte(422, "manifesto_invalido", `O manifesto de ${slug} está inválido: ${v.motivos.join("; ")}.`);
    return v.manifesto;
  }

  async function obter(slug: string): Promise<{ manifesto: Manifesto; blocos: BlocoResolvido[]; hoje: string; notas: number; vista: boolean; widget_vista: boolean }> {
    const m = await manifesto(slug);
    // um app de projeto sem pasta de notas não tem blocos para resolver (a tela é o app web)
    const leitor = m.pasta ? criarLeitor(cofre(), m.pasta, hoje()) : null;
    const blocos = leitor ? await resolverTela(m.tela as Bloco[], leitor) : [];
    return { manifesto: m, blocos, hoje: leitor?.hoje ?? hoje(), notas: await contarNotas(m.pasta), ...telasDoApp(ctx.config.pastaDoCofre, slug) };
  }

  /**
   * Valida e grava um manifesto (o mesmo que `mcp__lifeos__app_registrar`, para quem está dentro da ponte), com a
   * vista e o widget desenhados, se vierem. Registrar de novo um app que existe atualiza tudo (o `CLAUDE.md` da pasta
   * também, guardando as regras ensinadas).
   */
  async function registrar(bruto: unknown, claudeMd?: string, autor: Autor = VOCE, telas: { vista_html?: string; widget_html?: string } = {}): Promise<Manifesto> {
    for (const [campo, html] of Object.entries(telas)) {
      if (html === undefined) continue;
      const motivo = motivoDoHtmlDaTela(campo, html);
      if (motivo) throw invalido(motivo);
    }
    const c = cofre();
    const slugBruto = bruto && typeof bruto === "object" ? String((bruto as Record<string, unknown>).slug ?? "") : "";
    const comVista = telas.vista_html !== undefined || (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugBruto) && (await c.existe(caminhoDaTela(slugBruto, "vista"))));
    const v = validarManifesto(bruto && typeof bruto === "object" && comVista ? { ...(bruto as object), vista: true } : bruto);
    if (!v.ok) throw invalido(`Manifesto recusado: ${v.motivos.join("; ")}.`);
    if (v.manifesto.projeto) {
      const motivos = motivosDoProjeto(v.manifesto.slug, v.manifesto.projeto, {
        pastaDosApps: ctx.config.pastaDosApps,
        raizDoCofre: ctx.config.pastaDoCofre,
        portasDaPonte: [ctx.config.porta, ctx.config.portaArtefatos],
      });
      if (motivos.length) throw invalido(`Manifesto recusado: ${motivos.join("; ")}.`);
    }
    const caminho = caminhoDoManifesto(v.manifesto.slug);
    const existia = await c.existe(caminho);
    // `pasta_criada` é a ponte quem marca: só a pasta que o app criou sai com ele (manifesto.ts)
    const { pasta_criada: _ignorado, ...semMarca } = v.manifesto;
    const m: Manifesto = { ...semMarca, ...(v.manifesto.pasta && (await pastaCriadaAoRegistrar(c.raiz, v.manifesto.slug, v.manifesto.pasta)) ? { pasta_criada: true } : {}) };
    await c.gravarTexto(caminho, escreverYaml(m), autor);
    if (telas.vista_html !== undefined) await c.gravarTexto(caminhoDaTela(v.manifesto.slug, "vista"), telas.vista_html, autor);
    if (telas.widget_html !== undefined) await c.gravarTexto(caminhoDaTela(v.manifesto.slug, "widget"), telas.widget_html, autor);
    const doApp = `${v.manifesto.pasta}CLAUDE.md`;
    if (claudeMd?.trim() && v.manifesto.pasta) {
      const atual = await lerTextoSeExiste(c, doApp);
      if (atual === null) await c.gravarTexto(doApp, claudeMd.endsWith("\n") ? claudeMd : claudeMd + "\n", autor);
      else if (existia) await c.gravarTexto(doApp, claudeMdDoAjuste(atual, claudeMd), autor);
    }
    emitir(ctx, "apps", existia ? "mudou" : "criou", m.slug, m);
    // um app de projeto: liga (ligar_sozinho) e reinicia o que mudou
    await (ctx.servicos.get("projetos") as ServicoProjetos | undefined)?.aoRegistrar(m.slug);
    return m;
  }

  // ------------------------------------------------------------------ fixar no menu (preferências, chave apps_fixados)
  async function fixar(slug: string, o: { fixado?: boolean; posicao?: number }): Promise<{ apps_fixados: string[] }> {
    await manifesto(slug);
    return emFila("apps-fixados", async () => {
      const atual = await prefs.ler();
      let lista = Array.isArray(atual[PREF]) ? (atual[PREF] as unknown[]).filter((x): x is string => typeof x === "string") : [];
      const estava = lista.includes(slug);
      const fica = o.fixado ?? estava;
      lista = lista.filter((x) => x !== slug);
      if (fica) {
        const pos = o.posicao === undefined ? (estava ? undefined : lista.length) : Math.max(0, Math.min(lista.length, Math.trunc(o.posicao)));
        // sem posição nova, um app que já estava fixado fica onde estava
        const antes = Array.isArray(atual[PREF]) ? (atual[PREF] as string[]).indexOf(slug) : -1;
        lista.splice(pos ?? (antes >= 0 ? antes : lista.length), 0, slug);
      }
      await prefs.gravar({ [PREF]: lista });
      return { apps_fixados: lista };
    });
  }

  // ------------------------------------------------------------------ tipo A: um registro da tela
  /**
   * Muda um campo de um registro, pelo bloco que deixa (o `marcar` de uma lista, o `editar` de uma tabela). O caminho
   * tem de ser da pasta do app e casar com a fonte do bloco; o campo tem de ser o que o bloco declara. Nada mais.
   */
  async function mudarRegistro(
    slug: string,
    p: { bloco: number; caminho: string; linha?: number; indice?: number; id?: string; valor: unknown },
  ): Promise<{ ok: true; caminho: string; completo?: boolean; regra?: string | null }> {
    const m = await manifesto(slug);
    const b = (m.tela as Bloco[])[p.bloco];
    if (!b || !m.pasta) throw invalido("Esse bloco não existe na tela do app.");
    const campo = campoEditavel(b);
    if (!campo) throw new ErroDaPonte(403, "proibido", "Esse bloco só mostra: nada nele é editável.");
    const caminho = String(p.caminho ?? "").replace(/\\/g, "/");
    if (!caminho.startsWith(m.pasta) || caminho.split("/").some((s) => s === ".." || s.startsWith("."))) throw new ErroDaPonte(403, "proibido", "Esse arquivo não é da pasta do app.");
    const fonte = b.consulta?.fonte ?? "**/*.md";
    if (!padraoDaFonte(fonte).test(caminho.slice(m.pasta.length))) throw new ErroDaPonte(403, "proibido", "Esse arquivo não é da consulta do bloco.");
    if (b.bloco === "lista-pendencias" && typeof p.valor !== "boolean") throw invalido("Marque com verdadeiro ou falso.");
    if (b.bloco === "tabela-notas" && (typeof p.valor !== "string" || p.valor.length > 60)) throw invalido("O valor é um texto curto (até 60 caracteres).");
    const c = cofre();
    return emFila(`app:${caminho}`, async () => {
      if (!(await c.existe(caminho))) throw naoAchou("Esse registro não existe mais.");
      if (caminho.endsWith(".csv")) {
        const texto = await c.lerTexto(caminho);
        const { colunas, linhas } = lerCsv(texto, { numeros: false });
        const k = p.id !== undefined ? linhas.findIndex((l) => String(l.id) === String(p.id)) : (p.linha ?? -1);
        const alvo = linhas[k];
        if (!alvo) throw naoAchou("Essa linha não existe mais no arquivo.");
        if (!colunas.includes(campo)) colunas.push(campo);
        alvo[campo] = p.valor;
        await c.gravarTexto(caminho, escreverCsv(colunas, linhas), VOCE);
        let regra: string | null = null;
        const ed = b.editar as { regra?: boolean } | undefined;
        if (ed?.regra && typeof p.valor === "string" && p.valor) regra = await ensinarRegra(m, String(alvo.descricao ?? alvo.titulo ?? ""), p.valor);
        emitir(ctx, "apps", "mudou", slug, { dados: true });
        return { ok: true, caminho, regra };
      }
      // uma nota: o campo do frontmatter, ou o de um item desdobrado (exercicios[i].feito)
      const n = await c.lerNota(caminho);
      const fm = { ...n.fm } as Registro;
      const desd = b.consulta?.desdobrar;
      let completo: boolean | undefined;
      if (desd) {
        const lista = Array.isArray(fm[desd]) ? [...(fm[desd] as Registro[])] : null;
        const i = p.indice ?? -1;
        if (!lista || !lista[i] || typeof lista[i] !== "object") throw naoAchou("Esse item não existe mais na nota.");
        lista[i] = { ...lista[i], [campo]: p.valor };
        fm[desd] = lista;
        const ac = b.ao_completar as { campo: string; valor: unknown; senao?: unknown } | undefined;
        completo = lista.every((x) => (x as Registro)[campo] === true);
        if (ac) {
          if (completo) fm[ac.campo] = ac.valor;
          else if (ac.senao !== undefined && fm[ac.campo] === ac.valor) fm[ac.campo] = ac.senao;
        }
      } else fm[campo] = p.valor;
      await c.gravarNota(caminho, { fm, corpo: n.corpo }, VOCE);
      emitir(ctx, "apps", "mudou", slug, { dados: true });
      return { ok: true, caminho, completo };
    });
  }

  /** A regra ensinada vai no fim do `CLAUDE.md` da pasta, como o `regra_ensinar` faz: uma linha, com a data. */
  async function ensinarRegra(m: Manifesto, descricao: string, valor: string): Promise<string | null> {
    if (!descricao || !m.pasta) return null;
    const c = cofre();
    const caminho = `${m.pasta}CLAUDE.md`;
    const atual = (await lerTextoSeExiste(c, caminho)) ?? "";
    const limpo = descricao.replace(/["\n\r]/g, " ").trim().slice(0, 80);
    const linha = `- ${hoje()} · "${limpo}" → ${valor.replace(/[\n\r]/g, " ")}`;
    if (atual.includes(`"${limpo}" → `)) return null;
    await c.gravarTexto(caminho, (atual.endsWith("\n") || !atual ? atual : atual + "\n") + linha + "\n", VOCE);
    return caminho;
  }

  // ------------------------------------------------------------------ importar o extrato (Finanças, tipo A)
  async function importarExtrato(slug: string, arquivo: { nome: string; texto: string }, conta = "") {
    const m = await manifesto(slug);
    const b = (m.tela as Bloco[]).find((x) => x.bloco === "importar");
    if (!b || !m.pasta) throw new ErroDaPonte(403, "proibido", "Este app não importa extrato: a tela dele não tem o bloco importar.");
    let lidos;
    try {
      lidos = lerExtrato(arquivo.nome, arquivo.texto, conta);
    } catch (e) {
      if (e instanceof ErroDeExtrato) throw invalido(e.message);
      throw e;
    }
    const pastaDeLancamentos = String(b.fonte ?? "lancamentos/*.csv").replace(/\/[^/]*$/, "");
    const porMes = new Map<string, typeof lidos.lancamentos>();
    for (const l of lidos.lancamentos) {
      const mes = l.data.slice(0, 7);
      if (!porMes.has(mes)) porMes.set(mes, []);
      porMes.get(mes)!.push(l);
    }
    const c = cofre();
    let importados = 0, repetidos = 0;
    const arquivos: string[] = [];
    for (const [mes, novos] of [...porMes].sort()) {
      const caminho = `${m.pasta}${pastaDeLancamentos}/${mes}.csv`;
      await emFila(`app:${caminho}`, async () => {
        const atual = await lerTextoSeExiste(c, caminho);
        const existentes = atual ? lerCsv(atual, { numeros: false }).linhas : [];
        const r = juntarNoMes(mes, existentes, novos);
        importados += r.importados;
        repetidos += r.repetidos;
        if (r.importados) {
          const colunas = [...COLUNAS, ...(atual ? lerCsv(atual).colunas.filter((x) => !(COLUNAS as readonly string[]).includes(x)) : [])];
          await c.gravarTexto(caminho, escreverCsv(colunas, r.linhas), VOCE);
          arquivos.push(caminho);
        }
      });
    }
    if (importados) emitir(ctx, "apps", "mudou", slug, { dados: true });
    return { formato: lidos.formato, lidos: lidos.lancamentos.length, importados, repetidos, arquivos, meses: [...porMes.keys()].sort() };
  }

  // ------------------------------------------------------------------ excluir (para a lixeira)
  /**
   * Exclui o app inteiro, a pedido da pessoa (a tela, ou o Claude num pedido dela): o manifesto (com a vista e o
   * widget), a pasta das notas, a skill dona e as rotinas. Cada parte vai para a lixeira, de onde dá para restaurar;
   * nada é apagado de vez. Revisão de 30/11:
   * - lê pasta, skill e rotinas do YAML campo a campo: um manifesto inválido também sai;
   * - a pasta só vai junto se o app a criou (`pasta_criada`), nunca uma pasta do sistema, nem a que outro app usa ou
   *   que tem dentro a pasta de outro app; a skill, nunca uma de manutenção nem a que outro app usa; a rotina, nunca a
   *   que outro app lista; a rotina sai pelo arquivo que existe (`.yaml` ou `.yml`);
   * - tudo é conferido antes de mover; se uma parte falha no meio, o que já saiu volta da lixeira.
   * O manifesto sai primeiro: enquanto ele existe, a pasta do app é protegida contra exclusão.
   */
  async function excluir(
    slug: string,
    autor: Autor = VOCE,
  ): Promise<{ slug: string; lixeira: Array<{ caminho: string; idLixeira: string }>; notas: number; ficaram: Array<{ caminho: string; motivo: string }> }> {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw invalido("slug: só minúsculas, números e hífens.");
    return emFila("apps-excluir", async () => {
      const c = cofre();
      const texto = await lerTextoSeExiste(c, caminhoDoManifesto(slug));
      if (texto === null) throw naoAchou("Esse app não existe.");
      const p = partesDoApp(lerYamlOuNulo(texto));
      const outros: PartesDoApp[] = [];
      for (const s of await slugs()) {
        if (s === slug) continue;
        const t = await lerTextoSeExiste(c, caminhoDoManifesto(s));
        if (t !== null) outros.push(partesDoApp(lerYamlOuNulo(t)));
      }
      const semBarra = (x: string | null) => (x ?? "").replace(/\/+$/, "").toLowerCase();

      // o plano, conferido inteiro antes de mover qualquer coisa
      const plano: string[] = [`.lifeos/apps/${slug}`];
      const ficaram: Array<{ caminho: string; motivo: string }> = [];
      let notas = 0;
      const pasta = (p.pasta ?? "").replace(/\/+$/, "");
      if (pasta && (await c.existe(pasta))) {
        const k = pasta.toLowerCase();
        const dentro = outros.find((o) => o.pasta && semBarra(o.pasta).startsWith(k + "/"));
        const motivo = ehPastaDoSistema(pasta)
          ? "é uma pasta do sistema"
          : !p.pasta_criada
            ? "já existia antes do app: as notas dela ficam"
            : outros.some((o) => semBarra(o.pasta) === k)
              ? "outro app usa a mesma pasta"
              : dentro
                ? `dentro dela está a pasta de outro app (${dentro.pasta})`
                : null;
        if (motivo) ficaram.push({ caminho: pasta, motivo });
        else {
          plano.push(pasta);
          notas = await contarNotas(pasta);
        }
      }
      const skill = (p.skill ?? "").replace(/^\//, "");
      if (skill && (await c.existe(`.claude/skills/${skill}`))) {
        const motivo = ehSkillDeManutencaoDoApp(skill)
          ? "é uma skill de manutenção do LifeOS"
          : outros.some((o) => o.skill === `/${skill}` || o.skills.includes(`/${skill}`))
            ? "outro app usa a mesma skill"
            : null;
        if (motivo) ficaram.push({ caminho: `.claude/skills/${skill}`, motivo });
        else plano.push(`.claude/skills/${skill}`);
      }
      const repo = new RepositorioDeRotinas(c.raiz);
      for (const r of p.rotinas) {
        const arquivo = repo.arquivoNoCofre(r);
        if (!arquivo) continue;
        if (outros.some((o) => o.rotinas.includes(r))) ficaram.push({ caminho: arquivo, motivo: "outro app usa a mesma rotina" });
        else plano.push(arquivo);
      }

      const lixeira: Array<{ caminho: string; idLixeira: string }> = [];
      try {
        for (const caminho of plano) {
          if (!(await c.existe(caminho))) continue;
          lixeira.push({ caminho, idLixeira: (await c.excluir(caminho, autor)).idLixeira });
        }
      } catch (e) {
        // nada pela metade: o que já saiu volta, do último para o primeiro (o manifesto por último)
        for (const item of [...lixeira].reverse()) {
          try {
            await c.restaurar(item.idLixeira, autor);
          } catch {
            /* fica na lixeira, de onde a pessoa restaura */
          }
        }
        throw e;
      }
      // sai do menu fixado e o agendador relê as rotinas
      const atual = await prefs.ler();
      if (Array.isArray(atual[PREF]) && (atual[PREF] as unknown[]).includes(slug)) {
        await prefs.gravar({ [PREF]: (atual[PREF] as unknown[]).filter((x) => x !== slug) });
      }
      (ctx.servicos.get("agendador") as { recarregar?: (forcar?: boolean) => unknown } | undefined)?.recarregar?.(true);
      // os processos e o túnel de um app de projeto param junto (a pasta de código, fora do cofre, fica)
      await (ctx.servicos.get("projetos") as ServicoProjetos | undefined)?.remover(slug);
      emitir(ctx, "apps", "removeu", slug, { slug, removido: true });
      return { slug, lixeira, notas, ficaram };
    });
  }

  return { listar, manifesto, obter, registrar, fixar, mudarRegistro, importarExtrato, excluir };
}

export type ServicoApps = ReturnType<typeof criarServicoApps>;
