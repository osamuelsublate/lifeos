import yaml from "js-yaml";
import { escreverNota } from "../ponte/src/cofre/formato.ts";
import { slugDeTexto, slugDoArtefato } from "../ponte/src/artefatos/slug.ts";
import type { EstadoDoPrototipo } from "./extrair.ts";
import {
  DIAS_SEG, HOJE_PROTOTIPO, dataDeRotulo, dataLocal, deslocarMs, girarDia, hhmm, isoLocal, marcaDiaDaSemana, marcaSemana,
  quandoLocal, somarDias, marcaExtenso,
} from "./datas.ts";

/**
 * O estado do protótipo (o JSON que `navegador/extrair.js` devolve) convertido em arquivos do cofre, com os schemas de
 * `ponte/src/contrato/notas.ts`. Tudo sai na data do protótipo (26/11/2026); quem chama desloca as datas depois
 * (`deslocarTexto`). `dias` (o deslocamento) só entra aqui no que não é data: os dias da semana das repetições e os
 * instantes em milissegundos de `.lifeos/demonstracao/loja.json`.
 */

export interface ArquivoGerado {
  caminho: string;
  conteudo: string;
  /** Nota com frontmatter que tem que passar em `validarFrontmatter`. */
  nota?: boolean;
}

type Prop = { k: string; t: string; v: any; href?: string };
type Fm = Record<string, unknown>;

/** O slug de sempre (o mesmo da ponte: `ponte/src/artefatos/slug.ts`, que as entregas do motor simulado usam). */
export const slug = slugDeTexto;
const semTags = (s: string) => s.replace(/<[^>]+>/g, "");
const titulo1 = (txt: string) => /^#\s+(.+)$/m.exec(txt)?.[1]?.trim() ?? "";
const pasta = (c: string) => (c.includes("/") ? c.split("/")[0]! : "");

/** As propriedades do protótipo (`P(k, t, v, href)`) como frontmatter. Ligação para nota vira "[[caminho]]". */
function fmDe(props: Prop[]): Fm {
  const fm: Fm = {};
  for (const p of props) {
    if (p.k in fm) continue; // o protótipo repete `skill` (texto e link) em algumas notas geradas: vale a primeira
    let v: unknown = p.v;
    if (p.t === "lista") v = Array.isArray(p.v) ? p.v.map(String) : [];
    else if (p.t === "caixa") v = !!p.v;
    else if (p.t === "numero") v = typeof p.v === "number" ? p.v : Number(p.v);
    else if (p.t === "link") v = p.href ? String(p.v) : p.v ? `[[${p.v}]]` : null;
    else if (v === null || v === undefined) v = null;
    else v = typeof v === "number" || typeof v === "boolean" ? v : String(v);
    fm[p.k] = v;
  }
  return fm;
}

/** Reescreve as ligações `[[...]]` de um corpo pelo mapa de nomes novos (de → para, com ou sem `.md`). */
export function reescreverPorMapa(corpo: string, mapa: Map<string, string>): string {
  if (!mapa.size || !corpo.includes("[[")) return corpo;
  return corpo.replace(/(!?)\[\[([^\]|#\n]+)((?:#[^\]|\n]*)?(?:\|[^\]\n]*)?)\]\]/g, (todo, ex: string, alvo: string, resto: string) => {
    const a = alvo.trim();
    const novo = mapa.get(a) ?? mapa.get(a + ".md");
    if (!novo) return todo;
    return `${ex}[[${a.endsWith(".md") ? novo : novo.replace(/\.md$/, "")}${resto}]]`;
  });
}

const nota = (caminho: string, fm: Fm, corpo: string): ArquivoGerado => ({ caminho, conteudo: escreverNota({ fm, corpo }), nota: true });
const texto = (caminho: string, conteudo: string): ArquivoGerado => ({ caminho, conteudo: conteudo.endsWith("\n") ? conteudo : conteudo + "\n" });
const json = (caminho: string, dado: unknown): ArquivoGerado => texto(caminho, JSON.stringify(dado, null, 2));
const jsonl = (caminho: string, linhas: unknown[]): ArquivoGerado => texto(caminho, linhas.map((l) => JSON.stringify(l)).join("\n"));
const yml = (caminho: string, dado: unknown, cabecalho = ""): ArquivoGerado =>
  texto(caminho, cabecalho + yaml.dump(dado, { lineWidth: 120, noRefs: true }));
const csvCampo = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (caminho: string, cabeca: string[], linhas: unknown[][]) =>
  texto(caminho, [cabeca.join(","), ...linhas.map((l) => l.map(csvCampo).join(","))].join("\n"));

/** Onde fica cada coisa que é gerada a partir de outra estrutura (e não é uma nota de memoria.js). */
const DONO_PROPRIO = (c: string) =>
  /^diario\/\d{4}-\d{2}-\d{2}\.md$/.test(c) || c.startsWith("entregas/") || c.startsWith("artefatos/") || c.startsWith("entrada/");

export interface Contagens {
  [k: string]: number;
}

export function converter(e: EstadoDoPrototipo, { dias = 0 } = {}): { arquivos: ArquivoGerado[]; contagens: Contagens; mapa: Map<string, string> } {
  const saida: ArquivoGerado[] = [];
  const contagens: Contagens = {};
  const conta = (k: string, n = 1) => (contagens[k] = (contagens[k] ?? 0) + n);
  const hoje = HOJE_PROTOTIPO;
  const existe = new Set<string>(e.arquivos.map((a: any) => a.c));

  // ---------------------------------------------------------------- nomes novos (entregas e artefatos no formato do cofre real)
  const mapa = new Map<string, string>();
  const usados = new Set<string>();
  const unico = (base: string, ext = ".md") => {
    let c = base + ext, n = 2;
    while (usados.has(c)) c = `${base}-${n++}${ext}`;
    usados.add(c);
    return c;
  };
  const execComEntrega = e.execucoes.filter((r: any) => r.entrega);
  for (const r of execComEntrega) {
    const novo = unico(`entregas/${dataLocal(r.entrega.quando)}-${slug(r.entrega.titulo).slice(0, 60)}`);
    if (r.notaCofre) mapa.set(r.notaCofre, novo);
    r.__caminho = novo;
  }
  const entregasDoVolume = e.arquivos.filter((a: any) => a.c.startsWith("entregas/") && !a.exec);
  for (const a of entregasDoVolume) mapa.set(a.c, unico(`entregas/${a.c.split("/").pop()!.replace(/\.md$/, "")}`));
  const slugsArt = new Set<string>();
  for (const a of e.artefatos) {
    let s = slugDoArtefato(a.titulo), n = 2;
    while (slugsArt.has(s)) s = `${slug(a.titulo).slice(0, 56)}-${n++}`;
    slugsArt.add(s);
    a.__slug = s;
    mapa.set(a.nota, `artefatos/${s}/artefato.md`);
  }
  for (const v of mapa.values()) existe.add(v);
  // o artefato embutido numa entrega: o protótipo fala pelo id antigo ("preco-passagem"); o cofre, pelo slug da pasta
  const artefatoDaEntrega = (r: any): string | null => {
    const en = r.entrega;
    const art = en.artefato ?? (en.tipo === "artefato" ? e.artefatos.find((a: any) => r.titulo.endsWith(a.titulo))?.__slug : null) ?? null;
    return art ? e.artefatos.find((a: any) => a.id === art || a.__slug === art)?.__slug ?? art : null;
  };
  const ligar = (corpo: string) => reescreverPorMapa(corpo, mapa);
  const rotaNova = (rota: string) => (rota.startsWith("memoria/") && mapa.has(rota.slice(8)) ? "memoria/" + mapa.get(rota.slice(8)) : rota);

  // ---------------------------------------------------------------- 1. as notas de memoria.js (gaveta Notas e os registros escritos como nota)
  for (const a of e.arquivos) {
    if (DONO_PROPRIO(a.c)) continue;
    const corpo = ligar(a.txt);
    if (!a.c.endsWith(".md")) { saida.push(texto(a.c, corpo)); conta("outros_arquivos"); continue; }
    if (a.c === "CLAUDE.md" || a.c.endsWith("/CLAUDE.md")) { saida.push(texto(a.c, corpo)); conta("claude_md"); continue; }
    const fm = fmDe(a.props);
    if (fm.tipo === "lista") { fm.tipo = "nota"; fm.forma = "lista"; } // `lista` é o schema das listas de tarefas
    if (fm.tipo === "nota" && fm.estagio && !["rabisco", "leitura", "permanente"].includes(String(fm.estagio))) delete fm.estagio;
    if (!fm.titulo) fm.titulo = titulo1(a.txt) || a.c.split("/").pop()!.replace(/\.md$/, "");
    saida.push(nota(a.c, fm, corpo));
    conta(pasta(a.c) === "ideias" || pasta(a.c) === "leituras" || ["pessoas", "casa", "trabalho", "viagens"].includes(pasta(a.c)) ? "notas" : "registros_em_nota");
  }

  // ---------------------------------------------------------------- 2. a caixa de entrada (capturas)
  const sug = new Map<string, any>(e.capturas.map((k: any) => [k.c, k]));
  const DESTINO: Record<string, string> = { tarefa: "tarefa", registro: "registro", ideia: "rabisco", juntar: "juntar", descartar: "descartar" };
  for (const a of e.arquivos.filter((x: any) => x.c.startsWith("entrada/"))) {
    if (a.c.endsWith("CLAUDE.md")) { saida.push(texto(a.c, a.txt)); continue; }
    const p = fmDe(a.props), k = sug.get(a.c);
    const fm: Fm = {
      tipo: "captura", titulo: titulo1(a.txt), criada: isoLocal(a.quando), origem: "captura", dispositivo: p.origem ?? null,
      formato: String(p.formato ?? "texto"), tags: ["captura"], estagio: "rabisco", anexos: [], triada: !!p.triada, destino: null,
      destino_sugerido: k ? DESTINO[k.destino] ?? k.destino : null,
      ...(k?.alvo ? { alvo_sugerido: `[[${k.alvo}]]` } : {}), ...(k?.porque ? { porque: k.porque } : {}), ...(k?.linha ? { linha_sugerida: k.linha } : {}),
    };
    saida.push(nota(a.c, fm, ligar(a.txt)));
    conta("capturas");
  }

  // ---------------------------------------------------------------- 3. o diário (uma nota por dia)
  const entradas = new Map<string, any>(e.diario.entradas.map((x: any) => [x.data, x]));
  for (const a of e.arquivos.filter((x: any) => /^diario\/\d{4}-\d{2}-\d{2}\.md$/.test(x.c))) {
    const p = fmDe(a.props), data = String(p.data), x = entradas.get(data);
    const humor = typeof p.humor === "number" && p.humor >= 1 && p.humor <= 5 ? Math.round(p.humor) : null;
    const fm: Fm = {
      tipo: "diario", data, titulo: data === hoje ? "Hoje" : x?.titulo ?? data, humor,
      pergunta: data === hoje ? e.diario.pergunta : x?.qa?.[0]?.p ?? e.diario.pergunta,
      respondido: !!p.respondido, sono: p.sono ?? null, treinou: !!p.treinou, tags: p.tags ?? ["diario"],
      capturas: p.capturas ?? 0, entregas: p.entregas ?? 0, padroes: "[[diario/padroes.md]]", dominio: p.dominio ?? "saude", criada: data,
      ...(x?.exec ? { execucao: x.exec } : {}),
    };
    // o título por extenso ("Quinta, 26 de novembro") é refeito depois do deslocamento
    const corpo = ligar(a.txt).replace(/^# .*$/m, `# ${marcaExtenso(data)}`);
    saida.push(nota(a.c, fm, corpo));
    conta("diario");
  }

  // ---------------------------------------------------------------- 4. entregas (uma nota por execução com resultado, e as do volume)
  const TIPO_ENTREGA = new Set(["plano", "resumo", "achado", "relatorio", "rascunho", "resposta", "criado", "problema"]);
  const corpoDaEntrega = new Map<string, string>(e.arquivos.filter((a: any) => a.c.startsWith("entregas/") && a.exec).map((a: any) => [a.c, a.txt]));
  for (const r of execComEntrega) {
    const en = r.entrega, tipoE = TIPO_ENTREGA.has(en.tipo) ? en.tipo : "criado";
    const status = r.estado === "aguardando" ? "esperando ok" : r.decisao?.tipo === "recusado" ? "recusada" : en.lida ? "lida" : "nova";
    const artSlug = artefatoDaEntrega(r);
    const fm: Fm = {
      tipo: "entrega", tipo_entrega: tipoE, titulo: en.titulo, resumo: en.resumo, execucao: r.id,
      onde: (en.onde ?? []).map(([rot, rota]: [string, string]) => [rot, rotaNova(rota)]),
      decisao: r.decisao ? { tipo: r.decisao.tipo, quando: isoLocal(r.decisao.quando), ...(r.decisao.editado ? { editado: true } : {}) } : null,
      dominio: r.dominio ?? null, artefato: artSlug, skill: r.fluxo, gatilho: r.gatilho, estado: r.estado, status, lida: en.lida,
      quando: isoLocal(en.quando), tags: ["entrega", tipoE], criada: isoLocal(en.quando),
    };
    const corpo = corpoDaEntrega.get(r.notaCofre) ?? `# ${en.titulo}\n\n${en.resumo}.\n\n${en.md}\n`;
    saida.push(nota(r.__caminho, fm, ligar(corpo)));
    conta("entregas");
  }
  for (const a of entregasDoVolume) {
    const p = fmDe(a.props), t = titulo1(a.txt);
    const resumo = a.txt.replace(/^#.*\n+/, "").split("\n")[0]?.trim() ?? "";
    const fm: Fm = {
      tipo: "entrega", tipo_entrega: "resumo", titulo: t, resumo, execucao: "", onde: [], decisao: null,
      dominio: null, skill: p.skill ?? a.via, status: "lida", lida: true, quando: quandoLocal(String(p.data), "08:00"),
      tags: ["entrega", "resumo"], criada: String(p.data), historico: true,
    };
    saida.push(nota(mapa.get(a.c)!, fm, ligar(a.txt)));
    conta("entregas");
  }

  // ---------------------------------------------------------------- 5. artefatos (a nota companheira e cada versão)
  const FORMATO: Record<string, string> = { pagina: "pagina", grafico: "grafico", calculadora: "calculadora", linha: "linha-do-tempo", "3d": "3d", imagem: "imagem" };
  for (const a of e.artefatos) {
    const p = fmDe(a.notaProps), u = a.versoes[a.versoes.length - 1];
    const comp = a.compartilhado;
    const fm: Fm = {
      tipo: "artefato", titulo: a.titulo, formato: FORMATO[a.tipo] ?? a.tipo, vivo: a.modo === "vivo",
      retrato_de: a.modo === "retrato" ? dataLocal(a.retratoEm ?? u.quando) : null, versao: u.n,
      de: a.fontes.map((f: string) => `[[${mapa.get(f) ?? f}]]`),
      publicado: comp ? `https://${String(comp.link).replace(/^https?:\/\//, "")}` : false,
      publicado_versao: comp ? comp.versao : null,
      ...(comp ? { compartilhado_com: comp.com, compartilhado_em: isoLocal(comp.desde), visitas: comp.vistas } : {}),
      feito_por: a.feito, dominio: a.dominio ?? null, fixado: a.fixado, descricao: a.descricao,
      versoes: a.versoes.map((v: any) => ({ n: v.n, quando: isoLocal(v.quando), autor: v.autor === "c" ? "claude" : "voce", nota: v.nota })),
      tags: p.tags ?? ["artefato"], criada: dataLocal(a.criado), atualizada: dataLocal(u.quando),
    };
    const base = `artefatos/${a.__slug}`;
    saida.push(nota(`${base}/artefato.md`, fm, ligar(a.notaTxt)));
    a.versoes.forEach((v: any, k: number) => {
      const html = String(a.html[k]);
      saida.push(texto(`${base}/v${v.n}.html`, `<!-- artefato: ${a.__slug} · v${v.n} · ${dataLocal(v.quando)} · ${v.nota} -->\n${html}`));
      conta("artefatos_versoes");
    });
    conta("artefatos");
  }
  const claudeArt = e.arquivos.find((a: any) => a.c === "artefatos/CLAUDE.md");
  if (claudeArt) saida.push(texto(claudeArt.c, claudeArt.txt));

  // ---------------------------------------------------------------- 6. tarefas e listas
  const NOME_COR = new Map<string, string>(e.cores.map(([n, v]: [string, string]) => [v, slug(n)]));
  e.listas.forEach((l: any, k: number) => {
    saida.push(nota(`tarefas/${l.id}/_lista.md`, { tipo: "lista", nome: l.nome, cor: NOME_COR.get(l.cor) ?? "cinza", icone: l.ic, ordem: k + 1, arquivada: false }, `# ${l.nome}\n`));
    conta("listas");
  });
  const idTarefa = (id: number) => `t-${String(id).padStart(4, "0")}`;
  const caminhoTarefa = new Map<number, string>();
  const REPETE: Record<string, unknown> = {
    dia: { freq: "diaria", intervalo: 1 }, uteis: { freq: "semanal", intervalo: 1, dias: ["seg", "ter", "qua", "qui", "sex"] }, semana: { freq: "semanal", intervalo: 1 },
  };
  for (const t of e.tarefas) {
    const lista = t.dominio || "caixa-de-entrada", c = `tarefas/${lista}/${idTarefa(t.id)}.md`, x = t.extra ?? {};
    caminhoTarefa.set(t.id, c);
    const dur = t.inicio && t.fim ? Math.round((+t.fim.slice(0, 2) * 60 + +t.fim.slice(3)) - (+t.inicio.slice(0, 2) * 60 + +t.inicio.slice(3))) : null;
    const fm: Fm = {
      tipo: "tarefa", id: idTarefa(t.id), lista, titulo: t.txt, prioridade: t.prioridade ?? 0, data: t.dia ?? null, hora: t.inicio ?? null,
      duracao: dur && dur > 0 ? dur : null, repete: t.repete ? REPETE[t.repete] ?? null : null, lembrete: typeof t.lembrete === "number" ? t.lembrete : null,
      tags: t.tags ?? [], feita: !!t.feita, feita_em: t.feita ? (x.feitaEm ? isoLocal(x.feitaEm) : t.dia ?? null) : null, descartada: !!t.descartada,
      anexos: [], subtarefas: (t.sub ?? []).map((s: any) => ({ txt: s.txt, feita: !!s.feito })), skill: t.skill ?? null,
      ...(t.prazo ? { prazo: t.prazo } : {}), ...(t.quando === "agora" ? { agora: true } : {}),
      criada: x.criada ? isoLocal(x.criada) : t.dia ?? undefined, criada_por: x.por ? (/^você/.test(x.por) ? "voce" : x.por) : "voce",
    };
    const ligadas = (x.arquivos ?? []).map((f: string) => (existe.has(f) ? `[[${f}]]` : `\`${f}/\``));
    const corpo = [`# ${t.txt}`, x.desc ? `\n${x.desc}` : "", x.pedido ? `\n**Pedido ao Claude:** ${x.pedido}` : "", ligadas.length ? `\n**Notas:** ${ligadas.join(" · ")}` : "",
      x.linha?.length ? `\n## Linha do tempo\n${x.linha.map((l: any) => `- ${isoLocal(l.quando).slice(0, 16).replace("T", " ")} · ${l.quem === "voce" ? "você" : l.quem}: ${semTags(l.txt)}`).join("\n")}` : ""]
      .filter(Boolean).join("\n");
    saida.push(nota(c, fm, corpo));
    conta("tarefas");
  }

  // ---------------------------------------------------------------- 7. hábitos e o registro dos check-ins
  const registro: any[] = [];
  const nomeHab = (h: any) => String(h.id).replace(/^h-/, "");
  const diasDe = (h: any) => (h.dias ? h.dias.map((d: number) => DIAS_SEG[girarDia(d, dias)]) : undefined);
  const noDia = (h: any, iso: string) => { // 0 = seg, na data do protótipo
    const w = (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7;
    return h.dias ? h.dias.includes(w) : h.repete === "uteis" ? w < 5 : true;
  };
  for (const h of e.habitos) {
    const id = nomeHab(h);
    const fm: Fm = {
      tipo: "habito", id, nome: h.nome, icone: h.ic, lista: h.dominio ?? null, repete: h.repete ?? "dia", ...(diasDe(h) ? { dias: diasDe(h) } : {}),
      alvo: h.meta ?? null, ...(h.inicio ? { inicio: h.inicio, fim: h.fim } : {}), semanal: !!h.semanal, pausado: !!h.pausado, arquivado: false,
      sequencia: h.seq ?? 0, criada: somarDias(hoje, -365),
    };
    saida.push(nota(`habitos/${id}.md`, fm, `# ${h.nome}\n${h.nota ? `\n${h.nota}\n` : ""}`));
    conta("habitos");
    const em = (iso: string) => quandoLocal(iso, h.inicio ? hhmm(+h.inicio.slice(0, 2) + +h.inicio.slice(3) / 60 + 0.2) : "08:10");
    (h.hist ?? []).forEach((v: number, k: number) => {
      const iso = somarDias(hoje, -34 + k);
      if (v === 1) registro.push({ habito: id, data: iso, valor: 1, feito: true, em: em(iso) });
    });
    if (h.hoje) registro.push({ habito: id, data: hoje, valor: 1, feito: true, em: em(hoje) });
  }
  // o ano antes dos 34 dias: a fração de hábitos feitos por dia (loja.habitos, a grade do Início) vira check-ins
  const diarios = e.habitos.filter((h: any) => !h.semanal);
  const semanal = e.habitos.filter((h: any) => h.semanal);
  const seg0 = somarDias(hoje, -3); // a semana 51 da grade começa na segunda, 23/11
  e.habitosAno.forEach((semana: number[], s: number) => semana.forEach((f: number, d: number) => {
    const iso = somarDias(seg0, (s - 51) * 7 + d);
    if (iso >= somarDias(hoje, -34)) return;
    const cand = diarios.filter((h: any) => noDia(h, iso));
    const n = Math.round(f * cand.length);
    for (let k = 0; k < n; k++) {
      const h = cand[(k + s * 7 + d) % cand.length];
      registro.push({ habito: nomeHab(h), data: iso, valor: 1, feito: true, em: quandoLocal(iso, h.inicio ?? "08:10") });
    }
    for (const h of semanal) if (noDia(h, iso) && (s * 7 + d) % 9 !== 0) registro.push({ habito: nomeHab(h), data: iso, valor: 1, feito: true, em: quandoLocal(iso, h.inicio ?? "12:00") });
  }));
  registro.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.habito < b.habito ? -1 : 1));
  saida.push(jsonl("habitos/registro.jsonl", registro));
  conta("checkins_de_habito", registro.length);

  // ---------------------------------------------------------------- 8. foco (as sessões de hoje e o histórico que dá os totais do protótipo)
  const tarefaPorTexto = (txt: string) => {
    const t = e.tarefas.find((x: any) => x.txt === txt);
    return t ? caminhoTarefa.get(t.id)! : null;
  };
  const sessoes: any[] = [];
  const sessao = (iso: string, hora: string, min: number, modo: string, tarefa: string | null) => {
    const [h, m] = hora.split(":").map(Number);
    const ini = Date.parse(quandoLocal(iso, hora)), fim = ini + min * 60e3;
    sessoes.push({ tipo: "foco", inicio: isoLocal(ini), fim: isoLocal(fim), modo, tarefa, minutos: min, _ord: iso + String(h).padStart(2, "0") + String(m).padStart(2, "0") });
  };
  for (const s of e.foco.log) sessao(hoje, s.ini, s.min, s.tipo === "pomo" ? "pomodoro" : "cronometro", tarefaPorTexto(s.tarefa) ?? s.tarefa);
  {
    const total = e.foco.total, pomos = total.pomos - e.foco.log.filter((s: any) => s.tipo === "pomo").length;
    const minCron = total.minutos - total.pomos * 25;
    const alvos = [1, 4, 13, 22, 3].map((id) => caminhoTarefa.get(id) ?? null);
    let feitos = 0, d = 1;
    while (feitos < pomos) {
      const n = d < total.sequencia ? 3 + (d % 3) : d === total.sequencia || d % 6 === 0 ? 0 : 2 + (d % 2);
      for (let k = 0; k < n && feitos < pomos; k++, feitos++) sessao(somarDias(hoje, -d), hhmm(9 + k * 0.5 + (d % 2) * 5), 25, "pomodoro", alvos[(d + k) % alvos.length]!);
      d++;
    }
    const partes = [40, 50, 45]; partes.push(Math.max(1, minCron - 135));
    partes.forEach((min, k) => sessao(somarDias(hoje, -(2 + k * 3)), "15:00", min, "cronometro", null));
  }
  sessoes.sort((a, b) => (a._ord < b._ord ? -1 : 1));
  saida.push(jsonl("foco/registro.jsonl", sessoes.map(({ _ord, ...s }) => s)));
  conta("sessoes_de_foco", sessoes.length);

  // ---------------------------------------------------------------- 9. a agenda local "Demonstração" e os eventos
  const dia0 = e.dia0 as string;
  const isoDoDia = (d: number) => somarDias(dia0, d);
  saida.push(yml("agenda/agendas.yaml", {
    agendas: [{ id: "demonstracao", nome: "Demonstração", tipo: "local", cor: "var(--marca)", visivel: true, pasta: "agenda/eventos", demonstracao: true }],
    calendarios: e.calendarios.map((c: any) => ({ id: c.id, nome: c.nome, cor: c.cor })),
  }, "# As agendas de eventos. No cofre de demonstração, todos os eventos de exemplo moram na agenda local \"Demonstração\";\n# `calendarios` são as cores do protótipo, pela propriedade `calendario` de cada evento.\n# Conectar o Google acrescenta as agendas `google` e substitui esta.\n"));
  const FREQ: Record<string, string> = { dia: "diaria", semana: "semanal", mes: "mensal", ano: "anual" };
  for (const x of e.eventos) {
    const pessoas: string[] = x.pessoas ? x.pessoas.map((p: any) => p.nome) : x.com ? String(x.com).split(/\s*,\s*/).filter(Boolean) : [];
    const rep = x.rep ? {
      freq: FREQ[x.rep.freq] ?? "semanal", intervalo: Math.max(1, x.rep.cada || 1),
      ...(x.rep.dias?.length ? { dias: x.rep.dias.map((d: number) => DIAS_SEG[girarDia(d, dias)]) } : {}),
      ...(x.rep.ate !== null && x.rep.ate !== undefined ? { ate: isoDoDia(x.rep.ate) } : {}), ...(x.rep.vezes ? { vezes: x.rep.vezes } : {}),
    } : null;
    const proposto = ["aguarda", "montando", "criando"].includes(x.proposta);
    const fm: Fm = {
      tipo: "evento", id: x.id, agenda: "demonstracao", titulo: x.nome,
      inicio: quandoLocal(isoDoDia(x.dia), hhmm(x.ini)), fim: quandoLocal(isoDoDia(x.dia), hhmm(Math.min(x.fim ?? x.ini + 1, 23.99))),
      dia_todo: false, repete: rep, rrule: null, pessoas, link: x.link || null, local: x.onde || null, anexos: [],
      origem: x.origem === "lifeos" || x.exec ? "local" : "demonstracao", externo_id: null, proposto,
      calendario: x.cal ?? null, dominio: x.dominio ?? null,
      ...(x.exec ? { execucao: x.exec, estado_proposta: x.proposta } : {}), ...(x.foco ? { foco: true } : {}), ...(x.conflito ? { conflito: x.conflito } : {}),
    };
    saida.push(nota(`agenda/eventos/${x.id}.md`, fm, `# ${x.nome}\n${x.nota || x.desc ? `\n${x.nota || x.desc}\n` : ""}`));
    conta("eventos");
  }

  // ---------------------------------------------------------------- 10. a caixa de e-mail falsa (a ponte a serve enquanto não há conector)
  const quandoDoEmail = (m: any): string => {
    if (typeof m.quando === "number") return isoLocal(m.quando);
    const hora = /(\d{2}:\d{2})/.exec(m.hora)?.[1] ?? "08:00";
    if (m.dia === "hoje") return quandoLocal(hoje, hora);
    if (m.dia === "ontem" || /^ontem/.test(m.hora)) return quandoLocal(somarDias(hoje, -1), hora);
    const w = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].indexOf(String(m.hora).slice(0, 3));
    const hojeW = 3; // quinta
    return quandoLocal(somarDias(hoje, w >= 0 ? -(((hojeW - w + 7) % 7) || 7) : -2), hora);
  };
  saida.push(json("email/demonstracao.json", {
    sobre: "A caixa de e-mail de exemplo do cofre de demonstração. A ponte a serve enquanto o Gmail não estiver conectado.",
    grupos: e.email.grupos,
    emails: e.email.emails.map((m: any) => ({ ...m, quando: quandoDoEmail(m) })),
  }));
  conta("emails", e.email.emails.length);

  // ---------------------------------------------------------------- 11. Finanças (no formato de semente/demo/financas/CLAUDE.md)
  {
    const f = e.financas.fin, L = e.financas.lancamentos;
    const mes = "2026-11";
    const linhas = L.map((l: any) => {
      const d = dataDeRotulo(l.data) ?? hoje;
      return [`l-${mes}-${String(l.id).padStart(3, "0")}`, d, l.desc, l.cat ?? "", l.valor.toFixed(2), l.conta, l.sug ?? "", l.porque ?? ""];
    }).sort((a: any, b: any) => (a[1] < b[1] ? -1 : 1));
    saida.push(csv(`financas/lancamentos/${mes}.csv`, ["id", "data", "descricao", "categoria", "valor", "conta", "sugestao", "porque"], linhas));
    conta("lancamentos", linhas.length);
    // o mês: o frontmatter do app por cima das propriedades e do texto da nota do protótipo
    const notaMes = e.arquivos.find((a: any) => a.c === `financas/${mes}.md`);
    const ultima = /(\d{1,2} [a-z]{3}), (\d{2}:\d{2})/.exec(f.ultimaSinc);
    const fm: Fm = {
      ...(notaMes ? fmDe(notaMes.props) : {}), tipo: "financas-mes", titulo: "Novembro de 2026", mes, orcamento: f.orcamento,
      gasto: +f.categorias.reduce((s: number, c: any) => s + c[1], 0).toFixed(2), gasto_mes_passado: f.gastoOutubro,
      sem_categoria: L.filter((l: any) => !l.cat).length, lancamentos_no_mes: f.lancamentosMes,
      categorias: f.categorias.map(([nome, gasto, orcamento]: any) => ({ nome, gasto, orcamento })),
      semanas: f.semanas.map(([rotulo, gasto, mes_passado]: any) => ({ rotulo, gasto, mes_passado })),
      ultima_sinc: ultima ? quandoLocal(dataDeRotulo(ultima[1])!, ultima[2]!) : null,
    };
    // tira a nota antiga (já escrita no passo 1) e põe a do mês
    const k = saida.findIndex((x) => x.caminho === `financas/${mes}.md`);
    const corpo = notaMes ? ligar(notaMes.txt) : `# Novembro de 2026\n`;
    if (k >= 0) saida.splice(k, 1);
    saida.push(nota(`financas/${mes}.md`, fm, corpo));
    for (const c of f.contas) {
      const vence = dataDeRotulo(c.vence) ?? hoje;
      const aprov = /aprovacoes\/(\d+)/.exec(c.rota ?? "")?.[1] ?? null;
      saida.push(nota(`financas/contas/${slug(c.nome)}.md`, { tipo: "conta", nome: c.nome, valor: c.valor, vence, estado: c.estado, nota: c.nota ?? "", aprovacao: aprov }, `# ${c.nome}\n\n${c.nota ?? ""}\n`));
      conta("contas");
    }
    const m = f.meta;
    saida.push(nota(`financas/metas/${slug(m.nome)}.md`, { tipo: "meta", nome: m.nome, tem: m.tem, alvo: m.alvo, quando: "2027-03", por_mes: m.porMes }, `# ${m.nome}\n\nAté ${m.quando}. Ver [[financas/metas.md]] e [[viagens/lisboa-2027.md]].\n`));
  }

  // ---------------------------------------------------------------- 12. Treino (no formato de semente/demo/treino/CLAUDE.md)
  {
    const t = e.treino;
    const seg = somarDias(hoje, -3), dom = somarDias(hoje, 3);
    const dataDoDia = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;
    saida.push(nota("treino/plano.md", {
      tipo: "treino-plano", titulo: "Plano da semana", semana: marcaSemana(seg), de: seg, ate: dom,
      dias: t.semana.map((d: any) => ({ dia: marcaDiaDaSemana(dataDoDia(d.n)), data: dataDoDia(d.n), nome: d.nome, detalhe: d.det })),
      meta_sono: t.metaSono,
    }, `# Plano da semana\n\nForça 3 vezes por semana (A: inferiores, B: superiores, C: corpo todo) e corrida 2 vezes. ${t.nota}\n`));
    const ESTADO: Record<string, string> = { feito: "feito", hoje: "hoje", pendente: "a-fazer", descanso: "descanso" };
    const exercicio = (x: any) => {
      const sr = /(\d+)\s*×\s*(\d+)/.exec(x.serie), kg = /([\d,]+)\s*kg/.exec(x.carga);
      return { id: x.id, nome: x.nome, series: sr ? +sr[1]! : null, reps: sr ? +sr[2]! : null, serie: x.serie, carga_kg: kg ? +kg[1]!.replace(",", ".") : null, carga: x.carga, ...(x.antes ? { antes: x.antes } : {}), feito: !!x.feito };
    };
    for (const d of t.semana) {
      const data = dataDoDia(d.n), deHoje = d.estado === "hoje";
      saida.push(nota(`treino/${data}.md`, {
        tipo: "treino", titulo: d.nome, data, nome: d.nome, estado: ESTADO[d.estado] ?? d.estado, detalhe: d.det,
        ...(deHoje ? { ajuste: t.nota, exercicios: t.hoje.map(exercicio) } : {}),
      }, `# ${d.nome}\n\n${d.det || "Descanso."}\n`));
      conta("treinos");
    }
    const segundas = t.cargas.semanas.map((s: string) => dataDeRotulo(s)!);
    const SR: Record<string, [number, number]> = { "Levantamento terra": [3, 5], Agachamento: [4, 8], Supino: [4, 8] };
    const linhas: unknown[][] = [];
    segundas.forEach((iso: string, k: number) => t.cargas.series.forEach((s: any, j: number) => {
      const [series, reps] = SR[s.nome] ?? [3, 8];
      linhas.push([somarDias(iso, j * 2), s.nome, series, reps, s.v[k]]);
    }));
    for (const x of t.hoje.filter((y: any) => y.feito)) { const ex = exercicio(x); linhas.push([hoje, x.nome, ex.series, ex.reps, ex.carga_kg ?? ""]); }
    saida.push(csv("treino/registro.csv", ["data", "exercicio", "series", "reps", "carga_kg"], linhas));
    conta("series_de_treino", linhas.length);
    const recordes = t.recordes.map((r: any) => [r.nome, dataDeRotulo(r.quando) ?? hoje, r.val]);
    // as marcas também no frontmatter: é o que a tela do app (o manifesto) lê
    const marcas = recordes.map(([exercicio, data, marca]: any) => ({ exercicio, data, marca }));
    saida.push(nota("treino/recordes.md", { tipo: "treino-recordes", titulo: "Recordes", marcas },
      `# Recordes\n\n| Exercício | Data | Marca |\n|---|---|---|\n${recordes.map((r: any) => `| ${r.join(" | ")} |`).join("\n")}\n`));
    // a recuperação e o sono da semana (o /treino escreve a partir do diário; a tela não lê fora de treino/)
    const an = Object.fromEntries(t.aneis.map((a: any) => [a.id, a]));
    const noites = t.sono.map(([dia, horas, treinou]: any, k: number) => ({ data: somarDias(hoje, k - (t.sono.length - 1)), dia, horas: +Number(horas).toFixed(2), treinou }));
    saida.push(nota("treino/recuperacao.md", {
      tipo: "treino-recuperacao", titulo: "Recuperação", data: hoje,
      recuperacao: an.recup?.valor ?? null, recuperacao_nota: an.recup?.txt ?? "",
      sono_media: +(noites.reduce((s: number, n: any) => s + n.horas, 0) / Math.max(1, noites.length)).toFixed(2), meta_sono: t.metaSono, noites,
    }, `# Recuperação\n\nO sono dos últimos 7 dias e a recuperação que o /treino usa para ajustar o volume.\n`));
    // o volume de cada dia do último ano (0–100), para o Gráfico e o Skyline 3D
    const sessoes: unknown[][] = [];
    (t.volume ?? []).forEach((sem: number[], s: number) => sem.forEach((v: number, d: number) => {
      if (v > 0.02) sessoes.push([somarDias(seg, (s - (t.volume.length - 1)) * 7 + d), Math.round(v * 100)]);
    }));
    saida.push(csv("treino/sessoes.csv", ["data", "volume"], sessoes));
  }

  // ---------------------------------------------------------------- 13. skills e rotinas do protótipo que o cofre-modelo não tem (o modelo vem por cima)
  for (const s of e.skills) {
    const nome = s.nome.replace(/^\//, "");
    const regra = (r: string) => (r === "livre" ? "livre" : r === "aprova" ? "pede aprovação" : "nunca");
    saida.push(texto(`.claude/skills/${nome}/SKILL.md`, `---
name: ${nome}
description: ${JSON.stringify(`${s.desc}. ${s.quando}`)}
---

# ${s.nome}

${s.desc}.

## Quando usar

${s.quando}

## Regras

${(s.regras ?? []).map((r: string) => `- ${r}`).join("\n") || "- Siga o CLAUDE.md da pasta antes de mexer nela."}

## Permissões

${(s.perms ?? []).map((p: any) => `- ${p.con} · ${p.acao}: ${regra(p.regra)}`).join("\n") || "- Só lê e escreve no cofre."}

## Exemplos

${(s.exemplos ?? [s.nome]).map((x: string) => `- \`${x}\``).join("\n")}
`));
    conta("skills_do_prototipo");
  }
  const MODELO = (m: string) => String(m || "sonnet").toLowerCase();
  for (const r of e.rotinas) {
    const ag = r.ag ?? { freq: "dia", hora: "09:00" };
    const DIAS_CRON = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
    let quando: Record<string, unknown>, cron: string;
    if (ag.freq === "horas") {
      quando = { frequencia: "horas", a_cada: ag.cada, ...(ag.inicio ? { a_partir_de: hhmm(ag.inicio) } : {}) };
      cron = ag.inicio ? `0 ${Array.from({ length: 24 / ag.cada }, (_, i) => ag.inicio + i * ag.cada).join(",")} * * *` : `0 */${ag.cada} * * *`;
    } else {
      const [h, m] = String(ag.hora).split(":").map(Number);
      const dsem = ag.freq === "dia" ? DIAS_CRON : ag.freq === "uteis" ? DIAS_CRON.slice(0, 5) : [DIAS_CRON[ag.dia]!];
      quando = { frequencia: ag.freq === "dia" ? "diaria" : ag.freq === "uteis" ? "dias_uteis" : "semanal", dias: dsem, hora: ag.hora };
      cron = `${m} ${h} * * ${ag.freq === "dia" ? "*" : ag.freq === "uteis" ? "1-5" : (ag.dia + 1) % 7}`;
    }
    saida.push(yml(`.lifeos/rotinas/${r.id}.yaml`, {
      nome: r.nome, skill: r.skill ?? r.fluxo ?? r.nome, quando, cron, modelo: MODELO(r.modelo), teto_usd: 0.5, teto_mes_usd: r.teto ?? null, // o teto do protótipo é por mês
      livre: ["Read", "Grep", "Glob", "mcp__lifeos__entregar"], aprovacao: [], nunca: [], avisa: ["entrega", "problema"], ligada: true, perdida: "rodar",
      descricao: r.desc ?? "",
    }, `# Rotina do cofre de demonstração (vinda do protótipo). O que ela pode fazer, em palavras:\n${[...(r.livre ?? []).map((x: string) => `#   livre: ${x}`), ...(r.aprova ?? []).map((x: string) => `#   pede aprovação: ${x}`), ...(r.nunca ?? []).map((x: string) => `#   nunca: ${x}`)].join("\n")}\n`));
    conta("rotinas_do_prototipo");
  }

  // ---------------------------------------------------------------- 14. o estado operacional de exemplo (a ponte pode semear o SQLite com ele)
  const ms = (t: any) => deslocarMs(t, dias);
  saida.push(json(".lifeos/demonstracao/loja.json", {
    sobre: "Estado operacional do protótipo (execuções, notificações, uso), no formato da loja. Instantes em milissegundos, já deslocados.",
    execucoes: e.execucoes.map((r: any) => ({
      ...r, __caminho: undefined, inicio: ms(r.inicio), fim: ms(r.fim), decisao: r.decisao ? { ...r.decisao, quando: ms(r.decisao.quando) } : null,
      entrega: r.entrega ? { ...r.entrega, quando: ms(r.entrega.quando), onde: r.entrega.onde.map(([a, b]: [string, string]) => [a, rotaNova(b)]), artefato: artefatoDaEntrega(r) } : null,
      notaCofre: r.__caminho ?? null,
    })),
    notificacoes: e.notificacoes.map((n: any) => ({ ...n, quando: ms(n.quando) })),
    uso: e.uso,
    plano: { ...e.plano, sessao: { ...e.plano.sessao, reinicia: ms(e.plano.sessao.reinicia) } },
    foco: { total: e.foco.total, hoje: { ...e.foco.hoje, tarefa: caminhoTarefa.get(e.foco.hoje.tarefa) ?? null } },
    conflitos: e.conflitos.map((c: any) => ({ ...c, dia: c.dia !== undefined && c.dia !== null ? isoDoDia(c.dia) : null })),
    apps: e.apps,
  }));

  return { arquivos: saida, contagens, mapa };
}
