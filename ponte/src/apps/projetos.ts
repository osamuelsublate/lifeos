import { realpathSync, statSync } from "node:fs";
import { join, relative, isAbsolute, resolve } from "node:path";
import { caminhoDoManifesto, lerYaml, pastaDoProjeto, validarManifesto, type Manifesto, type ProjetoDoManifesto } from "../motor/claude/manifesto.ts";
import { origemDosArtefatos } from "../nucleo/config.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import type { FonteDoPortao, RotaDoPortao } from "./portao.ts";
import { baseDoProcesso, SupervisorDeProcessos, type EstadoDoProcessoPublico, type LinhaDeLog, type OpcoesDoSupervisor } from "./processos.ts";
import { TunelUnico, type OpcoesDoTunel, type SituacaoDoNgrok, type SituacaoDoTunel } from "./tunel.ts";
import { readFile } from "node:fs/promises";

/**
 * Os apps de projeto (docs/apps-projeto.md): junta o manifesto (`projeto:`), o supervisor dos processos e o túnel, e
 * diz à tela como cada app está (`projeto` em `GET /api/apps`, o SSE `app-projeto`). Registrado em
 * `ctx.servicos.get("projetos")`. Também é a fonte do portão (`portao.ts`): para que processo vai `/apps/<slug>/…` e
 * quem pode ser alcançado pela internet.
 *
 * O túnel é um só (o ngrok da conta grátis tem um domínio fixo e uma sessão só): o `TunelUnico` (`tunel.ts`), dividido
 * com os apps plugin (onda 3.3), aponta para o portão inteiro e fica ligado enquanto algum app pediu internet. Cada app
 * de projeto segura o túnel como `projeto:<slug>`. Pela internet, o portão só deixa passar o processo `tunel.processo`
 * dos apps de projeto que pediram (e as `rotas.publicas` dos apps plugin com a internet ligada).
 */

/** O dono do túnel único de um app de projeto. */
const donoDoTunel = (slug: string) => `projeto:${slug}`;

export interface ProjetoNaApi {
  pasta: string;
  ligar_sozinho: boolean;
  /** A URL do processo principal no portão (`http://127.0.0.1:7731/apps/<slug>/…`), quando ele está ligado. */
  url: string | null;
  /** `url` do principal + a rota `widget`, quando ele está ligado e o app tem widget. */
  widget_url: string | null;
  processos: EstadoDoProcessoPublico[];
  tunel: (SituacaoDoTunel & { processo: string; dominio: string | null }) | null;
  ngrok: SituacaoDoNgrok;
}

/** O que impede registrar este projeto (a pasta tem de existir, fora do cofre; porta fixa fora das da ponte). */
export function motivosDoProjeto(slug: string, p: ProjetoDoManifesto, o: { pastaDosApps: string; raizDoCofre: string; portasDaPonte?: number[] }): string[] {
  const motivos: string[] = [];
  const pasta = pastaDoProjeto(slug, p, o.pastaDosApps);
  let st;
  try {
    st = statSync(pasta);
  } catch {
    st = null;
  }
  if (!st) motivos.push(`projeto.pasta: ${pasta} não existe. Crie a pasta (e o código) antes de registrar`);
  else if (!st.isDirectory()) motivos.push(`projeto.pasta: ${pasta} não é uma pasta`);
  else {
    const real = (x: string) => {
      try {
        return realpathSync(x);
      } catch {
        return resolve(x);
      }
    };
    const rel = relative(real(o.raizDoCofre), real(pasta));
    if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) motivos.push(`projeto.pasta: ${pasta} fica dentro do cofre. O código de um app mora fora dele (ex.: ${join(o.pastaDosApps, slug)})`);
  }
  for (const x of p.processos) {
    if (typeof x.porta === "number" && (o.portasDaPonte ?? []).includes(x.porta)) motivos.push(`projeto.processos.${x.nome}.porta: ${x.porta} é uma porta do próprio LifeOS`);
  }
  return motivos;
}

export interface OpcoesDosProjetos {
  supervisor?: Partial<OpcoesDoSupervisor>;
  /** As opções de um túnel só deste serviço (quando não vem `tunelUnico`). */
  tunel?: Partial<OpcoesDoTunel>;
  /** O túnel único dividido com os apps plugin (`internet.ts`, `tunelUnicoDe`). */
  tunelUnico?: TunelUnico;
}

export function criarServicoProjetos(ctx: Contexto, o: OpcoesDosProjetos = {}) {
  /** Os manifestos de projeto já lidos (o último que a ponte viu de cada app). */
  const projetos = new Map<string, ProjetoDoManifesto>();
  /** O nome de cada app (para as páginas do portão). */
  const nomes = new Map<string, string>();
  /** Os apps que pediram internet (o túnel único fica ligado enquanto há algum). */
  const naInternet = new Set<string>();
  const emitindo = new Set<string>();

  const emitir = (slug: string) => {
    // várias mudanças no mesmo instante (todos os processos ligando) viram um evento só
    if (emitindo.has(slug)) return;
    emitindo.add(slug);
    queueMicrotask(async () => {
      emitindo.delete(slug);
      try {
        ctx.eventos.emitir("app-projeto", { slug, projeto: await estado(slug) });
      } catch {
        /* o app sumiu no meio */
      }
    });
  };

  const supervisor = new SupervisorDeProcessos({
    pastaDeDados: ctx.config.pastaDeDados,
    raizDoCofre: () => ctx.config.pastaDoCofre,
    reservadas: () => [ctx.config.porta, ctx.config.portaArtefatos],
    ...(ctx.config.faixaDosApps ? { faixa: ctx.config.faixaDosApps } : {}),
    aoMudar: emitir,
    portao: () => origemDosArtefatos(ctx.config),
    ...(o.supervisor ?? {}),
  });
  // o túnel único muda: todos os apps que pediram internet mudam junto
  const tuneis = o.tunelUnico ?? new TunelUnico({ porta: () => ctx.config.portaArtefatos, ...(o.tunel ?? {}) });
  tuneis.aoMudar(() => [...naInternet].forEach(emitir));

  /** O manifesto do app, lido do disco agora (`null` se não existe ou não é válido). */
  async function lerManifesto(slug: string): Promise<Manifesto | null> {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
    try {
      const v = validarManifesto(lerYaml(await readFile(join(ctx.config.pastaDoCofre, caminhoDoManifesto(slug)), "utf8")));
      if (!v.ok || v.manifesto.slug !== slug) return null;
      nomes.set(slug, v.manifesto.nome);
      return v.manifesto;
    } catch {
      return null;
    }
  }

  const pastaDe = (slug: string, p: ProjetoDoManifesto) => pastaDoProjeto(slug, p, ctx.config.pastaDosApps);

  /**
   * O que impede ligar este projeto, conferido de novo a cada leitura do disco: o manifesto pode ter mudado por fora
   * da ferramenta (a pasta foi para dentro do cofre, uma porta fixa virou a da ponte).
   */
  const motivosDe = (slug: string, p: ProjetoDoManifesto) =>
    motivosDoProjeto(slug, p, { pastaDosApps: ctx.config.pastaDosApps, raizDoCofre: ctx.config.pastaDoCofre, portasDaPonte: [ctx.config.porta, ctx.config.portaArtefatos] });

  /** Passa a definição do manifesto ao supervisor. Devolve os processos que mudaram (e estão ligados). */
  async function configurar(slug: string, p: ProjetoDoManifesto) {
    projetos.set(slug, p);
    return supervisor.configurar({ slug, pasta: pastaDe(slug, p), processos: p.processos.map((x) => ({ ...x })) });
  }

  /** O projeto do app, relendo o manifesto. Lança se o app não existe ou não é de projeto. */
  async function sincronizar(slug: string): Promise<ProjetoDoManifesto> {
    const m = await lerManifesto(slug);
    if (!m) {
      if (projetos.has(slug)) await remover(slug);
      throw new ErroDaPonte(404, "nao_encontrado", "Esse app não existe (ou o manifesto está inválido).");
    }
    if (!m.projeto) {
      if (projetos.has(slug)) await remover(slug);
      throw new ErroDaPonte(409, "sem_projeto", `O app ${m.nome} não é um app de projeto (o manifesto não tem o bloco projeto).`);
    }
    const motivos = motivosDe(slug, m.projeto);
    if (motivos.length) {
      // o que já estava rodando com o manifesto de antes para: este não vale
      if (supervisor.conhece(slug)) await remover(slug);
      throw new ErroDaPonte(409, "projeto_invalido", `O projeto de ${m.nome} não vale: ${motivos.join("; ")}. Registre de novo com mcp__lifeos__app_registrar.`);
    }
    const antes = projetos.get(slug);
    if (!antes || JSON.stringify(antes) !== JSON.stringify(m.projeto) || !supervisor.conhece(slug)) await configurar(slug, m.projeto);
    return m.projeto;
  }

  /**
   * Como o app está, sem efeito nenhum: um app que o supervisor ainda não conhece aparece com tudo desligado (as portas
   * fixas e as guardadas). Quem configura é ligar, registrar e a subida. `conferir`: detecta o ngrok de novo agora,
   * sem o guardado (o "Conferir de novo" depois de instalar).
   */
  async function estado(slug: string, p0?: ProjetoDoManifesto, o: { conferir?: boolean } = {}): Promise<ProjetoNaApi | null> {
    const p = (supervisor.conhece(slug) ? projetos.get(slug) : undefined) ?? p0 ?? projetos.get(slug) ?? (await lerManifesto(slug))?.projeto;
    if (!p) return null;
    const origem = origemDosArtefatos(ctx.config);
    // a porta é detalhe interno: a URL de cada processo é a do portão
    const processos = (supervisor.conhece(slug) ? supervisor.estado(slug) : supervisor.estadoSemConfigurar(slug, p.processos)).map((x) => ({
      ...x,
      url: x.url ? `${origem}${baseDoProcesso(slug, x).replace(/\/$/, "")}${x.caminho}` : null,
    }));
    const principal = processos.find((x) => x.principal) ?? processos[0];
    const url = principal?.url ?? null;
    const ngrok = p.tunel || o.conferir ? await tuneis.ngrok(!!o.conferir) : tuneis.ngrokGuardado();
    return {
      pasta: pastaDe(slug, p),
      ligar_sozinho: p.ligar_sozinho,
      url,
      widget_url: principal && url && p.widget ? `${origem}${baseDoProcesso(slug, principal).replace(/\/$/, "")}${p.widget}` : null,
      processos,
      tunel: p.tunel ? { processo: p.tunel.processo, dominio: p.tunel.dominio ?? null, ...tunelDoApp(slug, p) } : null,
      ngrok,
    };
  }

  /** O túnel visto de um app: desligado se o app não pediu internet; senão o túnel único, com a URL do processo. */
  function tunelDoApp(slug: string, p: ProjetoDoManifesto): SituacaoDoTunel {
    if (!naInternet.has(slug) || !p.tunel) return { estado: "desligado", url: null, erro: null };
    const t = tuneis.estado();
    const def = p.processos.find((x) => x.nome === p.tunel!.processo);
    return { ...t, url: t.url && def ? `${t.url.replace(/\/+$/, "")}${baseDoProcesso(slug, def)}` : null };
  }

  /** O app sai da internet; sem nenhum app (de projeto ou plugin) pedindo, o túnel único desliga. */
  async function soltarTunel(slug: string) {
    const estava = naInternet.delete(slug);
    await tuneis.soltar(donoDoTunel(slug));
    if (estava) emitir(slug);
  }

  const processoValido = (p: ProjetoDoManifesto, processo?: string) => {
    if (processo !== undefined && !p.processos.some((x) => x.nome === processo)) {
      throw invalido(`O app não tem o processo ${processo} (tem: ${p.processos.map((x) => x.nome).join(", ")}).`);
    }
  };

  async function ligar(slug: string, processo?: string) {
    const p = await sincronizar(slug);
    processoValido(p, processo);
    await supervisor.ligar(slug, processo);
    return (await estado(slug))!;
  }

  async function desligar(slug: string, processo?: string) {
    const p = await sincronizar(slug);
    processoValido(p, processo);
    await supervisor.desligar(slug, processo);
    // sem o processo do túnel no ar, o app sai da internet
    if (p.tunel && (processo === undefined || processo === p.tunel.processo)) await soltarTunel(slug);
    return (await estado(slug))!;
  }

  async function reiniciar(slug: string, processo?: string) {
    const p = await sincronizar(slug);
    processoValido(p, processo);
    await supervisor.reiniciar(slug, processo);
    return (await estado(slug))!;
  }

  async function logs(slug: string, processo?: string, linhas = 200): Promise<{ linhas: LinhaDeLog[] }> {
    const p = await sincronizar(slug);
    processoValido(p, processo);
    return { linhas: supervisor.logs(slug, processo, linhas) };
  }

  /**
   * Põe o app na internet (ou tira). Ligar liga antes o processo do túnel, se ele está desligado, e liga o túnel único
   * (para o portão inteiro) se ele ainda não está no ar. O endereço público do app é `https://<dominio>/apps/<slug>/…`.
   */
  async function tunel(slug: string, ligarTunel: boolean) {
    const p = await sincronizar(slug);
    if (!p.tunel) throw new ErroDaPonte(409, "sem_tunel", "Este app não tem túnel: ponha `tunel: { processo: <nome> }` no bloco projeto do manifesto.");
    if (!ligarTunel) {
      await soltarTunel(slug);
      return (await estado(slug))!;
    }
    const proc = supervisor.estado(slug).find((x) => x.nome === p.tunel!.processo);
    if (!proc || proc.estado === "desligado" || proc.estado === "erro") await supervisor.ligar(slug, p.tunel.processo);
    naInternet.add(slug);
    // o domínio do manifesto vale quando Configurações não tem um (o túnel é o mesmo dos apps plugin)
    await tuneis.segurar(donoDoTunel(slug), p.tunel.dominio);
    emitir(slug);
    return (await estado(slug))!;
  }

  /**
   * Depois de registrar (ou registrar de novo) um app: o supervisor pega a definição nova, reinicia os processos que
   * mudaram e, com `ligar_sozinho`, liga os que estão desligados. Um app que deixou de ser de projeto é desligado.
   */
  async function aoRegistrar(slug: string): Promise<{ reiniciados: string[]; ligados: boolean } | null> {
    const m = await lerManifesto(slug);
    if (!m?.projeto || motivosDe(slug, m.projeto).length) {
      if (projetos.has(slug) || supervisor.conhece(slug)) await remover(slug);
      return null;
    }
    const tunelAntes = projetos.get(slug)?.tunel;
    const { mudaram } = await configurar(slug, m.projeto);
    if (JSON.stringify(tunelAntes) !== JSON.stringify(m.projeto.tunel)) await soltarTunel(slug);
    for (const nome of mudaram) await supervisor.reiniciar(slug, nome);
    if (m.projeto.ligar_sozinho) await supervisor.ligar(slug);
    return { reiniciados: mudaram, ligados: m.projeto.ligar_sozinho };
  }

  /** Desliga e esquece (o app foi excluído). */
  async function remover(slug: string) {
    projetos.delete(slug);
    await soltarTunel(slug);
    await supervisor.remover(slug);
  }

  /** Na subida da ponte: liga os apps de projeto com `ligar_sozinho` (o túnel nunca liga sozinho). */
  async function subir(): Promise<string[]> {
    const { readdir } = await import("node:fs/promises");
    let slugs: string[] = [];
    try {
      slugs = (await readdir(join(ctx.config.pastaDoCofre, ".lifeos", "apps"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      return [];
    }
    if (supervisor.fechado) return [];
    // o que uma ponte anterior deixou vivo (caiu, ou o fechar passou do prazo) morre antes de ligar de novo
    await supervisor.limparOrfaos();
    const ligados: string[] = [];
    for (const slug of slugs.sort()) {
      const m = await lerManifesto(slug);
      if (!m?.projeto || motivosDe(slug, m.projeto).length) continue;
      await configurar(slug, m.projeto);
      if (!m.projeto.ligar_sozinho) continue;
      try {
        await supervisor.ligar(slug);
        ligados.push(slug);
      } catch {
        /* o erro fica no estado do processo */
      }
    }
    return ligados;
  }

  /** Para onde vai `/apps/<slug>/<segmento>…` no portão (`portao.ts`). */
  async function rota(slug: string, segmento: string | null): Promise<RotaDoPortao> {
    let p = supervisor.conhece(slug) ? projetos.get(slug) : undefined;
    if (!p) p = (await lerManifesto(slug))?.projeto;
    if (!p) return { tipo: "nenhum" };
    const procs = supervisor.conhece(slug) ? supervisor.estado(slug) : supervisor.estadoSemConfigurar(slug, p.processos);
    const peloNome = segmento ? procs.find((x) => x.nome === segmento) : undefined;
    const alvo = peloNome ?? procs.find((x) => x.principal) ?? procs[0];
    if (!alvo) return { tipo: "nenhum" };
    return {
      tipo: "processo",
      nome: nomes.get(slug) ?? slug,
      app: slug,
      processo: alvo.nome,
      principal: alvo.principal,
      porta: alvo.porta,
      estado: alvo.estado,
      base: baseDoProcesso(slug, alvo),
      peloNome: !!peloNome,
      naInternet: !!p.tunel && p.tunel.processo === alvo.nome && naInternet.has(slug) && tuneis.estado().estado === "ligado",
      erro: alvo.erro,
    };
  }

  const portao: FonteDoPortao = { rota, hostDoTunel: () => tuneis.host() };

  async function fechar() {
    await Promise.all([tuneis.desligarTudo(), supervisor.desligarTudo()]);
  }

  return { portao, estado, ligar, desligar, reiniciar, logs, tunel, aoRegistrar, remover, subir, fechar, sincronizar, supervisor, tuneis };
}

export type ServicoProjetos = ReturnType<typeof criarServicoProjetos>;
