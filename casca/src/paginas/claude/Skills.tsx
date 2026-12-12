// Skills: o que o Claude sabe fazer. A lista segue a de repositórios do GitHub; a página de uma skill, a de um
// repositório (o SKILL.md como README, execuções, aprendizados como commits, configuração). A mesma tela de
// paginas/skills.js, da casca antiga em React: tudo vem do cofre pela ponte (`GET /api/skills`, `GET /api/skills/:nome`);
// editar o arquivo é tipo A (`PUT /api/skills/:nome`, que recusa `model`/`effort` no cabeçalho); "Editar com o Claude"
// e "Nova skill" rodam `/criar-skill` (tipo B).
import { Janela, useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { esc } from "../../texto.ts";
import type { PropsDaPagina } from "../../rotas.ts";
import { dur, GATILHO, ha, Html, Ic, ir, St, Uso, usoDoCusto } from "../entregas/comum.tsx";
import { aplicarBlocos, diffDoAprendizado, exec, excluirSkill, execucoes, gravarSkill, lerSkill, ligarRotina, listaDeRotinas, listaDeSkills, pedir, restaurarDaLixeira, skillDe, useTrabalho, type Qualquer } from "../entregas/trabalho.ts";
import { acaoDaFerramenta, CONECTOR_IC, conectorDaFerramenta, ferramentasDe, REGRAS_DA_SKILL, trocarListaNoCabecalho } from "./horario.ts";
import { Pipeline, type EtapaDoPipeline } from "./Pipeline.tsx";
import "./claude.css";

const SKILLS_DE_MANUTENCAO = new Set(["/aplicar-acoes", "/espelhar-agenda", "/espelhar-email"]);
const deManutencao = (s: Qualquer) => SKILLS_DE_MANUTENCAO.has("/" + String(s?.slug || s?.nome || "").replace(/^\//, ""));
const MANUTENCAO_TXT = "É uma skill de manutenção do LifeOS: a agenda e o e-mail dependem dela, por isso não se exclui.";
const rotinasDa = (s: Qualquer) => listaDeRotinas().filter((r) => String(r.skill || "").split(/\s+/)[0] === s.nome);
const temAprovacao = (s: Qualquer) => rotinasDa(s).some((r) => r.aprova?.length) || (s.perms || []).some((p: Qualquer) => p.regra === "aprova");
const semAcento = (t: string) =>
  String(t)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
const ORDENS: Record<string, string> = { usos: "Mais usadas", recentes: "Usadas há pouco", nome: "Nome" };

/** O mini gráfico de usos (12 semanas). */
function Faisca({ v }: { v: number[] }) {
  const max = Math.max(...v, 1);
  const L = 96;
  const A = 24;
  const pts = v.map((n, i) => `${((i * L) / Math.max(1, v.length - 1)).toFixed(1)},${(A - 2 - (n / max) * (A - 5)).toFixed(1)}`).join(" ");
  return (
    <svg className="sk-faisca some-p" viewBox={`0 0 ${L} ${A}`} aria-hidden="true">
      <polygon points={`0,${A} ${pts} ${L},${A}`} />
      <polyline points={pts} />
    </svg>
  );
}
function Lista3({ xs }: { xs: string[] }) {
  const mostrar = xs.length > 3 ? xs.slice(0, 3) : xs;
  return (
    <>
      {mostrar.map((x, k) => (
        <span key={x}>
          {k ? ", " : ""}
          <code>{x}</code>
        </span>
      ))}
      {xs.length > 3 ? ` +${xs.length - 3}` : ""}
    </>
  );
}

// ------------------------------------------------------------------ o SKILL.md: o cabeçalho e um leitor de Markdown seguro
function separarCabecalho(md: string) {
  const linhas = md.split("\n");
  if (linhas[0]?.trim() !== "---") return { cab: [] as string[], corpo: md };
  const fim = linhas.findIndex((l, k) => k > 0 && l.trim() === "---");
  return fim < 0 ? { cab: [] as string[], corpo: md } : { cab: linhas.slice(1, fim), corpo: linhas.slice(fim + 1).join("\n") };
}
const valorDoCabecalho = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v && typeof v === "object" ? JSON.stringify(v) : String(v ?? ""));
/** Markdown sem HTML cru: tudo é escapado antes; depois só código, negrito, itálico, títulos, listas, citações e blocos. */
function lerMd(md: string, fm: Qualquer = null) {
  const emLinha = (t: string) =>
    esc(t)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1");
  const { cab, corpo } = separarCabecalho(md);
  let html = "";
  const pares: Array<[string, string]> =
    fm && typeof fm === "object"
      ? Object.entries(fm)
          .filter(([k]) => !k.startsWith("__"))
          .map(([k, v]) => [k, valorDoCabecalho(v)])
      : cab
          .filter((l) => /^[\w-]+\s*:/.test(l))
          .map((l) => {
            const k = l.indexOf(":");
            return [l.slice(0, k), l.slice(k + 1).trim()];
          });
  if (pares.length) html += `<table class="sk-frente"><tbody>${pares.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>`;
  const linhas = corpo.split("\n");
  let secao = "";
  let passo = 0;
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i] ?? "";
    if (!l.trim()) continue;
    if (/^\s*(```|~~~)/.test(l)) {
      const bloco: string[] = [];
      for (i++; i < linhas.length && !/^\s*(```|~~~)/.test(linhas[i] ?? ""); i++) bloco.push(linhas[i] ?? "");
      html += `<pre class="sk-bloco">${esc(bloco.join("\n"))}</pre>`;
      continue;
    }
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (h) {
      const n = Math.min(h[1]!.length, 3);
      if (n === 2) secao = semAcento(h[2]!);
      html += `<h${n}>${emLinha(h[2]!)}</h${n}>`;
      continue;
    }
    if (/^\s{0,3}>/.test(l)) {
      const q: string[] = [];
      for (; i < linhas.length && /^\s{0,3}>/.test(linhas[i] ?? ""); i++) q.push((linhas[i] ?? "").replace(/^\s{0,3}>\s?/, ""));
      i--;
      html += `<blockquote>${emLinha(q.join(" "))}</blockquote>`;
      continue;
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (item) {
      const ordenada = /\d/.test(item[2]!);
      const itens: Array<{ sub: boolean; txt: string }> = [];
      for (; i < linhas.length; i++) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(linhas[i] ?? "");
        if (m) {
          itens.push({ sub: m[1]!.length >= 2, txt: m[3]! });
          continue;
        }
        if (/^\s{2,}\S/.test(linhas[i] ?? "") && itens.length) {
          itens[itens.length - 1]!.txt += " " + (linhas[i] ?? "").trim();
          continue;
        }
        break;
      }
      i--;
      const tag = ordenada ? "ol" : "ul";
      html += `<${tag}>${itens.map((x) => `<li${x.sub ? ' class="sub"' : ""}${ordenada && !x.sub && secao === "passos" ? ` data-p="${passo++}"` : ""}>${emLinha(x.txt)}</li>`).join("")}</${tag}>`;
      continue;
    }
    if (/^\s*\|/.test(l)) {
      const t: string[][] = [];
      for (; i < linhas.length && /^\s*\|/.test(linhas[i] ?? ""); i++)
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(linhas[i] ?? ""))
          t.push(
            (linhas[i] ?? "")
              .trim()
              .replace(/^\||\|$/g, "")
              .split("|")
              .map((c) => c.trim()),
          );
      i--;
      html += `<table class="sk-frente"><tbody>${t.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${emLinha(c)}</td>` : `<th>${emLinha(c)}</th>`)).join("")}</tr>`).join("")}</tbody></table>`;
      continue;
    }
    const p = [l.trim()];
    for (i++; i < linhas.length && (linhas[i] ?? "").trim() && !/^(#{1,6}\s|\s*([-*+]|\d+[.)])\s|\s*(```|~~~)|\s{0,3}>|\s*\|)/.test(linhas[i] ?? ""); i++) p.push((linhas[i] ?? "").trim());
    i--;
    html += `<p>${emLinha(p.join(" "))}</p>`;
  }
  return html;
}
/** As etapas de "## Passos" do SKILL.md (uma depois da outra): o pipeline de uma skill que ainda não rodou. */
function passosDe(corpo: string) {
  const linhas = String(corpo || "").split("\n");
  const saida: string[] = [];
  let dentro = false;
  for (const l of linhas) {
    const h = /^(#{1,6})\s+(.+?)\s*$/.exec(l);
    if (h) {
      dentro = h[1]!.length === 2 && semAcento(h[2]!) === "passos";
      if (!dentro && saida.length) break;
      continue;
    }
    if (!dentro) continue;
    const m = /^\d+[.)]\s+(.*)$/.exec(l);
    if (m) saida.push(m[1]!);
    else if (/^\s{2,}\S/.test(l) && saida.length) saida[saida.length - 1] += " " + l.trim();
  }
  return saida.map((t, k) => {
    const negrito = /^\s*\*\*([^*]+)\*\*/.exec(t)?.[1];
    let nome = (negrito || t.replace(/[`*_]/g, "").split(/[.:;(—]|, /)[0] || "").trim();
    if (nome.length > 38) nome = nome.slice(0, 36).replace(/\s+\S*$/, "") + "…";
    return { id: `p${k + 1}`, nome: nome || `Passo ${k + 1}`, deps: k ? [`p${k}`] : [], log: [t] };
  });
}

/** A janela "descreva em uma frase" (nova skill, editar skill). */
function PedirFrase({ aberta, aoFechar, titulo, rotulo, exemplo, ideias = [], botao, nota, aoConfirmar }: { aberta: boolean; aoFechar: () => void; titulo: string; rotulo: string; exemplo: string; ideias?: string[]; botao: string; nota: ReactNode; aoConfirmar: (t: string) => void }) {
  const [t, setT] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (aberta) setTimeout(() => campo.current?.focus(), 0);
  }, [aberta]);
  const ok = () => {
    const v = t.trim();
    if (!v) {
      campo.current?.focus();
      return;
    }
    aoFechar();
    setT("");
    aoConfirmar(v);
  };
  return (
    <Janela
      aberta={aberta}
      aoFechar={aoFechar}
      titulo={
        <span className="linha-flex">
          <Ic n="zap" />
          {titulo}
        </span>
      }
      rodape={
        <>
          <button className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn pri" id="sk-ok" onClick={ok}>
            <Ic n="sparkle" />
            {botao}
          </button>
        </>
      }
    >
      <div className="pilha">
        <label className="pilha" style={{ gap: 6 }}>
          <b>{rotulo}</b>
          <textarea ref={campo} className="entrada" id="sk-frase" rows={3} placeholder={exemplo} value={t} onChange={(e) => setT(e.target.value)} />
        </label>
        {ideias.length ? (
          <div className="sk-ideias">
            {ideias.map((i) => (
              <button key={i} className="rotulo" data-ideia={i} onClick={() => (setT(i), campo.current?.focus())}>
                {i}
              </button>
            ))}
          </div>
        ) : null}
        <p className="p suave">{nota}</p>
      </div>
    </Janela>
  );
}
function useCriarSkill() {
  const avisar = useAvisos();
  return (frase: string) =>
    void pedir("/criar-skill " + frase, { modelo: "opus" }).then((r) => {
      if (!r) return;
      avisar("O Claude está escrevendo a skill. Aviso quando estiver pronto.");
      ir("entregas/" + r.id);
    });
}
/** Rodar uma skill é pedir no chat: ela roda no modelo escolhido lá (a skill não tem modelo próprio). */
const rodar = (s: Qualquer) => chatUi.abrir(s.nome + " ");

// ------------------------------------------------------------------ lista
export function PaginaSkills(_: PropsDaPagina) {
  useTrabalho();
  const criar = useCriarSkill();
  const [q, setQ] = useState("");
  const [ordem, setOrdem] = useState("usos");
  const [menuOrdem, setMenuOrdem] = useState<{ topo: number; esquerda: number } | null>(null);
  const [nova, setNova] = useState(false);
  useEffect(() => {
    if (!menuOrdem) return;
    const fechar = (e: MouseEvent) => !(e.target as HTMLElement).closest(".menu, #sk-ordem") && setMenuOrdem(null);
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [menuOrdem]);
  const skills = listaDeSkills();
  const ultima = (s: Qualquer) => {
    const u = s.ultima;
    if (!u) return null;
    const vivo = exec(u.id);
    return { t: vivo?.inicio ?? u.quando, estado: vivo?.estado ?? u.estado, id: u.id };
  };
  const ql = q.trim().toLowerCase();
  const vis = skills
    .filter((s) => s?.nome && (!ql || (s.nome + s.desc + (s.conectores || []).join(" ")).toLowerCase().includes(ql)))
    .sort((a, b) => (ordem === "usos" ? b.usos - a.usos || a.nome.localeCompare(b.nome) : ordem === "recentes" ? (ultima(b)?.t || 0) - (ultima(a)?.t || 0) : a.nome.localeCompare(b.nome)));
  const tot = skills.reduce((n, s) => n + (s.usos || 0), 0);
  const medio = skills.reduce((n, s) => n + (s.custoMedio || 0) * (s.usos || 0), 0) / Math.max(tot, 1);
  const um = usoDoCusto(medio);
  return (
    <>
      <div className="titulo-pag sk-topo">
        <div>
          <h1>Skills</h1>
          <p className="suave">
            O que o Claude sabe fazer por você. Cada skill é um arquivo <code>SKILL.md</code> que ele segue passo a passo.
          </p>
        </div>
        <div className="acoes">
          <button className="btn pri" id="sk-nova" data-tour="skills.nova" onClick={() => setNova(true)}>
            <Ic n="plus" />
            Nova skill
          </button>
        </div>
      </div>
      <div className="colunas">
        <div>
          <div className="filtros" data-tour="skills.filtros">
            <label className="campo" data-tour="skills.busca">
              <Ic n="search" />
              <input id="sk-q" placeholder="Achar uma skill" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <button
              className="btn"
              id="sk-ordem"
              data-tour="skills.ordem"
              onClick={(e) => {
                const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setMenuOrdem(menuOrdem ? null : { topo: b.bottom + 6, esquerda: b.left });
              }}
            >
              <Ic n="list2" />
              <span className="sk-ordem-t">{ORDENS[ordem]}</span>
              <Ic n="chevdown" />
            </button>
          </div>
          {menuOrdem ? (
            <div className="menu" style={{ top: menuOrdem.topo, left: menuOrdem.esquerda }}>
              <h4>Ordenar por</h4>
              {Object.entries(ORDENS).map(([k, n]) => (
                <button key={k} data-o={k} onClick={() => (setOrdem(k), setMenuOrdem(null))}>
                  <Ic n={k === ordem ? "check" : "minus"} />
                  {n}
                </button>
              ))}
            </div>
          ) : null}
          <div className="caixa" data-tour="skills.lista">
            <div className="caixa-cab">
              <span id="sk-n">
                {vis.length} {vis.length === 1 ? "skill" : "skills"}
              </span>
              <span className="direita p suave" style={{ fontWeight: 400 }}>
                usos nas últimas 12 semanas
              </span>
            </div>
            <div id="sk-lista">
              {vis.length ? (
                vis.map((s, k) => {
                  const u = ultima(s);
                  const con: string[] = s.conectores || [];
                  return (
                    <div key={s.nome} className="item sk-linha" data-tour={k ? undefined : "skills.linha"}>
                      <div className="corpo">
                        <div className="linha-flex quebra">
                          <a className="tit mono" href={`#/skills/${encodeURIComponent(s.slug)}`}>
                            {s.nome}
                          </a>
                          {temAprovacao(s) ? (
                            <span className="rotulo feito" title="Tem uma etapa que para e espera o seu ok">
                              pede aprovação
                            </span>
                          ) : null}
                          {(s.rotinas || []).length ? (
                            <span className="rotulo link" title="Uma rotina dispara esta skill sozinha">
                              <Ic n="clock" />
                              rotina
                            </span>
                          ) : null}
                        </div>
                        <p className="sk-desc">{s.desc}</p>
                        {s.le.length || s.escreve.length ? (
                          <div className="meta sk-le">
                            {s.le.length ? (
                              <span>
                                Lê <Lista3 xs={s.le} />
                              </span>
                            ) : null}
                            {s.escreve.length ? (
                              <span>
                                Escreve <Lista3 xs={s.escreve} />
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        <div className="meta">
                          <span>
                            <Ic n="play" /> {s.usos} {s.usos === 1 ? "uso" : "usos"}
                          </span>
                          {con.length ? (
                            <span>
                              {con.map((c, j) => (
                                <span key={c}>
                                  {j ? "  " : ""}
                                  <Ic n={CONECTOR_IC[c] || "link"} /> {c}
                                </span>
                              ))}
                            </span>
                          ) : (
                            <span>
                              <Ic n="book" /> só a memória
                            </span>
                          )}
                          <span>
                            {u ? (
                              <>
                                <St e={u.estado} />{" "}
                                {u.id ? (
                                  <>
                                    <a href={`#/atividade/${encodeURIComponent(u.id)}`}>#{u.id}</a> ·{" "}
                                  </>
                                ) : null}
                                {ha(u.t)}
                              </>
                            ) : (
                              "ainda não rodou"
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="fim">
                        <Faisca v={s.semanas} />
                        <button className="btn p" data-rodar={s.slug} data-tour={k ? undefined : "skills.rodar"} title="Rodar pelo chat, no modelo escolhido lá" onClick={() => rodar(s)}>
                          <Ic n="play" />
                          Rodar
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="vazio">
                  <Ic n="search" />
                  <h3>Nenhuma skill</h3>
                  <p>
                    {q ? (
                      "Nada bate com esse filtro. Quer que o Claude crie uma?"
                    ) : (
                      <>
                        Ainda não há skills em <code>.claude/skills/</code>. Quer que o Claude crie uma?
                      </>
                    )}
                  </p>
                  {q ? (
                    <button className="btn pri" data-criar-busca onClick={() => criar(q.trim())}>
                      <Ic n="plus" />
                      Criar “{q.trim()}”
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>
        <aside className="lateral">
          <section data-tour="skills.modelos">
            <h3>E o modelo?</h3>
            <p className="p suave">
              A skill diz <b>o que</b> fazer, não com qual modelo. Quem roda escolhe: no chat, vale o modelo da barra; numa rotina, o modelo da rotina.
            </p>
            <div id="sk-prop">
              <p className="p suave" style={{ marginTop: 8 }}>
                {tot.toLocaleString("pt-BR")} {tot === 1 ? "execução" : "execuções"} · <span title={um.titulo}>uso médio {um.txt} da semana por execução</span>
              </p>
            </div>
          </section>
          <section data-tour="skills.sugestoes">
            <h3>
              <Ic n="sparkle" />
              Sugestões do Claude
            </h3>
            <p className="p suave">Nenhuma sugestão por enquanto. Quando você pede a mesma coisa várias vezes, o Claude sugere aqui transformar o pedido numa skill.</p>
          </section>
          <section data-tour="skills.onde">
            <h3>Onde ficam</h3>
            <p className="p suave">
              Em <code>.claude/skills/&lt;nome&gt;/SKILL.md</code>, dentro da pasta do LifeOS. São arquivos de texto: dá para ler, editar e versionar.
            </p>
          </section>
        </aside>
      </div>
      <PedirFrase
        aberta={nova}
        aoFechar={() => setNova(false)}
        titulo="Nova skill"
        rotulo="Descreva em uma frase o que ela deve fazer"
        exemplo="Resumir um PDF em 5 pontos e salvar na memória"
        ideias={["Resumir um PDF em 5 pontos e salvar na memória", "Preparar o contexto antes de uma reunião", "Montar o cardápio da semana com o que tem em casa"]}
        botao="Criar com o Claude"
        nota={
          <>
            O Claude escreve o <code>SKILL.md</code>, testa sem agir fora do LifeOS e te mostra. A skill só entra em uso depois que você olhar.
          </>
        }
        aoConfirmar={criar}
      />
    </>
  );
}

// ------------------------------------------------------------------ uma skill
export function PaginaSkill({ params, trilha }: PropsDaPagina) {
  useTrabalho();
  const nome = String(params.nome ?? "");
  const [pag, setPag] = useState<Qualquer>(null);
  const [erro, setErro] = useState<Qualquer>(null);
  const [, setV] = useState(0);
  useEffect(() => {
    trilha([`/${nome}`]);
    let vivo = true;
    lerSkill(nome).then(
      (p) => vivo && setPag(p),
      (e) => vivo && setErro(e),
    );
    return () => {
      vivo = false;
    };
  }, [nome]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = skillDe(nome) || (pag ? pag : null);
  if (erro)
    return (
      <div className="caixa" data-tour="skill.topo">
        <div className="vazio">
          <Ic n={erro?.status === 404 || erro?.status === 400 ? "search" : "xc"} />
          <h3>{erro?.status === 404 || erro?.status === 400 ? `A skill /${nome} não existe` : `Não deu para abrir /${nome}`}</h3>
          <p>{erro?.status === 404 || erro?.status === 400 ? "Ela pode ter sido arquivada, ou o nome mudou." : String(erro?.message || "A ponte não respondeu.")}</p>
          <a className="btn" href="#/skills">
            Ver todas as skills
          </a>
        </div>
      </div>
    );
  if (!pag || !s)
    return (
      <div className="caixa">
        <div className="vazio">
          <Ic n="giro" className="st gira" />
          <h3>Abrindo /{nome}</h3>
          <p>
            Lendo <code>.claude/skills/{nome}/SKILL.md</code> no cofre.
          </p>
        </div>
      </div>
    );
  return <Skill s={s} pag={pag} aoMudar={() => setV((k) => k + 1)} />;
}

function Skill({ s, pag, aoMudar }: { s: Qualquer; pag: Qualquer; aoMudar: () => void }) {
  const avisar = useAvisos();
  const [aba, setAba] = useState<"skill" | "exec" | "aprend" | "config">("skill");
  const [cru, setCru] = useState(false);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set([pag.aprendizados?.[0]?.commit || "0"]));
  const [desfeitos, setDesfeitos] = useState<Set<string>>(new Set());
  const [diffs, setDiffs] = useState<Map<string, Qualquer>>(new Map());
  const [editar, setEditar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [mais, setMais] = useState<{ topo: number; direita: number } | null>(null);
  const [alvoPasso, setAlvoPasso] = useState<number | null>(null);
  const md = useRef<HTMLDivElement>(null);
  const saindo = useRef(false);
  const manutencao = deManutencao(s);
  const caminho = `.claude/skills/${s.slug}/SKILL.md`;
  // a skill mudou no cofre (fora do app, ou pelo Claude): relê o arquivo, a não ser que você esteja editando
  const versaoDaLista = JSON.stringify([s.desc, s.usos, s.ultima]);
  useEffect(() => {
    if (editando || saindo.current) return;
    let vivo = true;
    lerSkill(s.slug).then((nova) => {
      if (!vivo || nova === pag || editando) return;
      Object.assign(pag, nova);
      aoMudar();
    }, () => {});
    return () => {
      vivo = false;
    };
  }, [versaoDaLista]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mais) return;
    const fechar = (e: MouseEvent) => !(e.target as HTMLElement).closest(".menu, #sk-mais") && setMais(null);
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [mais]);
  useEffect(() => {
    if (alvoPasso === null) return;
    const li = md.current?.querySelector<HTMLElement>(`[data-p="${alvoPasso}"]`);
    if (!li) return;
    li.scrollIntoView({ behavior: "smooth", block: "center" });
    li.classList.add("sk-alvo");
    const t = setTimeout(() => li.classList.remove("sk-alvo"), 1800);
    setAlvoPasso(null);
    return () => clearTimeout(t);
  }, [alvoPasso]);

  const rots = rotinasDa(s);
  const con: string[] = s.conectores || [];
  const execsDaSkill = () => {
    const ids = new Set((pag.execucoes || []).map((x: Qualquer) => x.id));
    const vivas = execucoes().filter((r) => !ids.has(r.id) && (r.fluxo === s.nome || rots.some((x) => x.id === r.rotina)));
    return [...vivas, ...(pag.execucoes || []).map((x: Qualquer) => exec(x.id) || { ...x, inicio: x.quando, fim: x.dur != null ? x.quando + x.dur * 1000 : null, etapas: [], modelo: "" })].sort((a, b) => b.inicio - a.inicio);
  };
  const lista = execsDaSkill();
  const ultimaExec = lista[0];
  const passos = passosDe(pag.corpo);
  const etapas3d: EtapaDoPipeline[] = ultimaExec?.etapas?.length
    ? ultimaExec.etapas.map((e: Qualquer) => ({ id: e.id, nome: e.nome, estado: e.estado, dur: e.estado === "fila" || e.aprova ? "" : `${e.t ?? 0} s`, deps: e.deps || [] }))
    : passos.map((e) => ({ id: e.id, nome: e.nome, estado: "fila", dur: "", deps: e.deps }));
  const mdTxt: string = pag.texto || "";
  const aprendizados: Qualquer[] = pag.aprendizados || [];
  const chave = (k: number) => aprendizados[k]?.commit || String(k);
  const um = usoDoCusto(s.custoMedio);

  // as permissões: `allowed-tools` (livre), `disallowed-tools` (nunca); o resto pede o seu ok numa rotina ou tarefa
  const fm = pag.fm || {};
  const livres = ferramentasDe(fm["allowed-tools"]);
  const nunca = ferramentasDe(fm["disallowed-tools"]);
  const perms = [...new Set([...livres, ...nunca])].map((f) => ({ f, con: conectorDaFerramenta(f), acao: acaoDaFerramenta(f), regra: livres.includes(f) ? "livre" : nunca.includes(f) ? "nunca" : "aprova" }));

  const focarPasso = (id: string) => {
    if (ultimaExec?.etapas?.length) {
      ir("atividade/" + ultimaExec.id);
      return;
    }
    if (editando) return;
    setCru(false);
    setAlvoPasso(passos.findIndex((e) => e.id === id));
  };
  const salvarArquivo = async () => {
    setSalvando(true);
    try {
      await gravarSkill(s.slug, texto, pag);
      setEditando(false);
      aoMudar();
      avisar(
        <>
          <code>{caminho}</code> salvo
        </>,
      );
    } catch (e: Qualquer) {
      avisar(String(e?.message || "A ponte recusou."), { erro: true, duracao: 7000 });
    } finally {
      setSalvando(false);
    }
  };
  const carregarDiff = (k: number) => {
    const a = aprendizados[k];
    if (!a || diffs.has(a.commit)) return;
    diffDoAprendizado(a.commit, caminho).then(
      (d) => setDiffs((m) => new Map(m).set(a.commit, d)),
      (e) => setDiffs((m) => new Map(m).set(a.commit, { erro: `Não deu para ler o commit: ${e?.message || "a ponte recusou."}` })),
    );
  };
  useEffect(() => {
    if (aba === "aprend") aprendizados.forEach((_, k) => abertos.has(chave(k)) && carregarDiff(k));
  }, [aba, abertos]); // eslint-disable-line react-hooks/exhaustive-deps
  const desfazer = async (k: number) => {
    const a = aprendizados[k];
    const c = chave(k);
    let d = diffs.get(a.commit);
    try {
      if (!d) {
        d = await diffDoAprendizado(a.commit, caminho);
        setDiffs((m) => new Map(m).set(a.commit, d));
      }
    } catch (e: Qualquer) {
      avisar(`Não deu para ler o commit: ${e?.message || ""}`, { erro: true, duracao: 6000 });
      return;
    }
    if (d.novo) {
      avisar('Este commit criou o arquivo: desfazer apagaria a skill. Para mudar o texto, use "Editar".', { erro: true, duracao: 6000 });
      return;
    }
    const voltar = !desfeitos.has(c);
    const novo = aplicarBlocos(pag.texto, d.blocos, voltar ? "depois" : "antes", voltar ? "antes" : "depois");
    if (novo === null) {
      avisar('O arquivo mudou depois deste aprendizado: não dá para desfazer sozinho. Use "Editar" ou "Editar com o Claude".', { erro: true, duracao: 7000 });
      return;
    }
    try {
      await gravarSkill(s.slug, novo, pag);
      setDesfeitos((ds) => {
        const n = new Set(ds);
        if (voltar) n.add(c);
        else n.delete(c);
        return n;
      });
      aoMudar();
      avisar(
        voltar ? (
          <>
            Desfeito: a mudança saiu do <code>SKILL.md</code>
          </>
        ) : (
          "Refeito: a mudança voltou"
        ),
      );
    } catch (e: Qualquer) {
      avisar(String(e?.message || "A ponte recusou."), { erro: true, duracao: 6000 });
    }
  };
  const mudarPermissao = async (f: string, regra: string) => {
    const novas = perms.map((p) => (p.f === f ? { ...p, regra } : p));
    let novo = trocarListaNoCabecalho(pag.texto, "allowed-tools", novas.filter((x) => x.regra === "livre").map((x) => x.f));
    novo = trocarListaNoCabecalho(novo, "disallowed-tools", novas.filter((x) => x.regra === "nunca").map((x) => x.f));
    try {
      await gravarSkill(s.slug, novo, pag);
      aoMudar();
      avisar(
        <>
          {acaoDaFerramenta(f)}: <b>{REGRAS_DA_SKILL[regra]![0].toLowerCase()}</b> · salvo no <code>SKILL.md</code>
        </>,
      );
    } catch (e: Qualquer) {
      aoMudar();
      avisar(String(e?.message || "A ponte recusou."), { erro: true, duracao: 6000 });
    }
  };
  const pausar = async () => {
    const ligadas = rots.filter((r) => r.ligada);
    if (!ligadas.length) {
      avisar(`Nenhuma rotina ligada usa ${s.nome}: ela só roda quando você pede.`);
      return;
    }
    const feitas = (await Promise.all(ligadas.map((r) => ligarRotina(r, false).catch(() => null)))).filter(Boolean) as Qualquer[];
    if (feitas.length)
      avisar(
        <>
          {feitas.length === 1 ? (
            <>
              <b>{feitas[0].nome}</b> pausada
            </>
          ) : (
            `${feitas.length} rotinas pausadas`
          )}
          : {s.nome} não roda sozinha até você religar.
        </>,
      );
  };
  const confirmarExcluir = async () => {
    if (manutencao) {
      avisar(MANUTENCAO_TXT, { erro: true, duracao: 6000 });
      return;
    }
    if (excluindo) return;
    setExcluindo(true);
    saindo.current = true;
    try {
      const x = await excluirSkill(s);
      setExcluir(false);
      avisar(
        <>
          Skill <b>{s.nome}</b> foi para a lixeira.
        </>,
        {
          duracao: 8000,
          acao: x?.idLixeira ? (
            <a
              href="#"
              data-desfazer-lixeira={x.idLixeira}
              onClick={(e) => {
                e.preventDefault();
                restaurarDaLixeira(x.idLixeira).then(
                  () =>
                    avisar(
                      <>
                        <b>{s.nome}</b> voltou da lixeira.
                      </>,
                    ),
                  (err) => avisar(`${s.nome} não voltou da lixeira: ${err?.message || "a ponte recusou."}`, { erro: true }),
                );
              }}
            >
              Desfazer
            </a>
          ) : undefined,
        },
      );
      ir("skills");
    } catch (e: Qualquer) {
      saindo.current = false;
      setExcluindo(false);
      setExcluir(false);
      avisar(`A skill não foi excluída: ${e?.message || "a ponte recusou."}`, { erro: true, duracao: 6000 });
    }
  };
  const pedirEdicao = (t: string) =>
    void pedir(`/criar-skill ajustar ${s.nome}: ${t}`, { modelo: "sonnet", tela: `Skills › ${s.nome}`, contexto: [caminho] }).then((r) => {
      if (!r) return;
      avisar("Pedido enviado. Aviso quando estiver pronto.");
      ir("entregas/" + r.id);
    });

  const ABAS: Array<[typeof aba, string, string, number?]> = [
    ["skill", "file", "SKILL.md"],
    ["exec", "play", "Execuções", lista.length],
    ["aprend", "branch", "Aprendizados", aprendizados.length],
    ["config", "gear", "Configuração"],
  ];
  const grupos = [...new Set(aprendizados.map((a) => a.data))];
  return (
    <>
      <div className="titulo-pag sk-topo" data-tour="skill.topo">
        <span className="sk-emblema">
          <Ic n="zap" />
        </span>
        <div className="sk-tit">
          <h1 className="mono">{s.nome}</h1>
          <p className="suave">{s.desc}</p>
        </div>
        <div className="acoes">
          <button className="btn" id="sk-editar" data-tour="skill.editar" onClick={() => setEditar(true)}>
            <Ic n="pencil" />
            Editar com o Claude
          </button>
          <button className="btn pri" id="sk-rodar" data-tour="skill.rodar" onClick={() => rodar(s)}>
            <Ic n="play" />
            Rodar
          </button>
          <button
            className="btn-ic nu"
            id="sk-mais"
            data-tour="skill.mais"
            title="Mais"
            aria-label="Mais ações da skill"
            onClick={(e) => {
              const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMais(mais ? null : { topo: b.bottom + 6, direita: Math.max(8, innerWidth - b.right) });
            }}
          >
            <Ic n="dots" />
          </button>
        </div>
      </div>
      {mais ? (
        <div className="menu" style={{ top: mais.topo, right: mais.direita }}>
          <button data-sm="excluir" className="perigo" disabled={manutencao} title={manutencao ? MANUTENCAO_TXT : undefined} onClick={() => (setMais(null), setExcluir(true))}>
            <Ic n="trash" />
            Excluir a skill
          </button>
          {manutencao ? <p className="p suave sk-mais-nota">{MANUTENCAO_TXT}</p> : null}
        </div>
      ) : null}
      <div className="colunas">
        <div>
          <nav className="abas internas" id="sk-abas" data-tour="skill.abas">
            {ABAS.map(([id, ic, nome, n]) => (
              <button key={id} className={aba === id ? "on" : ""} data-aba={id} data-tour={`skill.aba-${id}`} onClick={() => setAba(id)}>
                <Ic n={ic} />
                {nome}
                {n ? <span className="contador">{n}</span> : null}
              </button>
            ))}
          </nav>
          <div id="sk-corpo" className="pilha g">
            {aba === "skill" ? (
              <>
                <Pipeline
                  tour="skill.pipeline"
                  titulo="Como ela trabalha"
                  legenda={
                    ultimaExec ? (
                      <>
                        {ultimaExec.etapas?.length ? "" : "os passos do arquivo · "}última execução <a href={`#/atividade/${encodeURIComponent(ultimaExec.id)}`}>#{ultimaExec.id}</a> · {ultimaExec.estado}
                      </>
                    ) : (
                      "os passos do arquivo · ainda não rodou"
                    )
                  }
                  etapas={etapas3d}
                  aoClicar={focarPasso}
                  vazio={
                    <p className="p suave" style={{ padding: "12px 16px" }}>
                      O arquivo não tem a seção <code>## Passos</code>: o desenho aparece quando a skill rodar.
                    </p>
                  }
                  idCena="sk-pipe"
                  idLista="sk-pipe-lista"
                  idModo="sk-modo"
                />
                <section className="caixa" data-tour="skill.arquivo">
                  <div className="caixa-cab sk-cab">
                    <Ic n="file" />
                    <span className="mono sk-caminho">{caminho}</span>
                    <span className="suave p" style={{ fontWeight: 400 }} id="sk-linhas">
                      {mdTxt.split("\n").length - (mdTxt.endsWith("\n") ? 1 : 0)} linhas · {(new Blob([mdTxt]).size / 1024).toFixed(1).replace(".", ",")} KB
                    </span>
                    <div className="linha-flex direita">
                      <button
                        className="btn p"
                        id="sk-ed-abrir"
                        title="Editar o arquivo aqui mesmo (sem o Claude)"
                        onClick={() => {
                          setTexto(mdTxt);
                          setEditando(true);
                        }}
                      >
                        <Ic n="pencil" />
                        Editar
                      </button>
                      <div className="seg" id="sk-cru">
                        <button className={cru ? "" : "on"} data-c="0" onClick={() => (setCru(false), setEditando(false))}>
                          Leitura
                        </button>
                        <button className={cru ? "on" : ""} data-c="1" onClick={() => (setCru(true), setEditando(false))}>
                          Código
                        </button>
                      </div>
                    </div>
                  </div>
                  <div id="sk-md" ref={md}>
                    {editando ? (
                      <div className="sk-editor">
                        <textarea
                          className="entrada mono"
                          id="sk-texto"
                          spellCheck={false}
                          aria-label="O SKILL.md"
                          autoFocus
                          value={texto}
                          style={{ height: Math.min(640, Math.max(240, texto.split("\n").length * 20 + 24)) }}
                          onChange={(e) => setTexto(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && e.key === "s") {
                              e.preventDefault();
                              void salvarArquivo();
                            }
                          }}
                        />
                        <div className="sk-editor-pe">
                          <span className="p suave">
                            O cabeçalho leva só <code>name</code>, <code>description</code> e <code>allowed-tools</code>: sem <code>model</code> nem <code>effort</code> (o modelo é de quem roda).
                          </span>
                          <button className="btn" id="sk-ed-cancelar" onClick={() => setEditando(false)}>
                            Cancelar
                          </button>
                          <button className="btn pri" id="sk-ed-salvar" disabled={salvando} onClick={() => void salvarArquivo()}>
                            <Ic n="check" />
                            Salvar
                          </button>
                        </div>
                      </div>
                    ) : cru ? (
                      <pre className="sk-cod">
                        {mdTxt.split("\n").map((l, n) => (
                          <span key={n} data-n={n + 1}>
                            {l || " "}
                          </span>
                        ))}
                      </pre>
                    ) : (
                      <Html como="article" className="sk-md" html={lerMd(mdTxt, pag.fm)} />
                    )}
                  </div>
                </section>
              </>
            ) : aba === "exec" ? (
              <>
                <div className="caixa">
                  <div className="caixa-cab">
                    <span>
                      {s.usos} {s.usos === 1 ? "execução" : "execuções"} no total
                    </span>
                    <span className="direita p suave" style={{ fontWeight: 400 }}>
                      {lista.length ? `as ${lista.length} mais recentes` : ""}
                    </span>
                  </div>
                  {lista.length ? (
                    lista.map((r) => {
                      const e = (r.etapas || []).find((x: Qualquer) => x.estado === "aguardando" || x.estado === "rodando" || x.estado === "erro");
                      return (
                        <div key={r.id} className="item">
                          <St e={r.estado} />
                          <div className="corpo">
                            <a className="tit" href={`#/atividade/${encodeURIComponent(r.id)}`}>
                              {r.titulo}
                            </a>
                            <div className="meta">
                              <span>#{r.id}</span>
                              <span>{GATILHO[r.gatilho] || r.gatilho || ""}</span>
                              {r.estado === "aguardando" ? <span className="rotulo feito">aguarda você: {e?.aprova || ""}</span> : r.estado === "erro" ? <span className="rotulo perigo">falhou{e ? ` em ${e.nome}` : ""}</span> : r.estado === "rodando" ? <span className="rotulo atencao">{e?.nome || "iniciando"}</span> : null}
                            </div>
                          </div>
                          <div className="fim">
                            <Uso r={r} className="mono some-p" />
                            <span style={{ minWidth: 88, textAlign: "right" }}>
                              <Ic n="calendar" /> {ha(r.inicio)}
                              <br />
                              <Ic n="clock" /> {r.estado === "fila" ? "—" : dur(r)}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="vazio">
                      <Ic n="play" />
                      <h3>Ainda não rodou</h3>
                      <p>Rode pelo chat ("Rodar", no topo) ou ligue uma rotina que a use.</p>
                    </div>
                  )}
                </div>
                <p className="p suave">
                  Cada execução guarda o passo a passo, os registros e quanto usou do plano. <a href="#/atividade">Ver toda a atividade</a>
                </p>
              </>
            ) : aba === "aprend" ? (
              <>
                <div className="aviso">
                  <Ic n="info" className="st neutro" />
                  <span>
                    Quando você corrige, edita ou recusa algo, o Claude propõe uma mudança no <code>SKILL.md</code>. Cada linha abaixo é uma dessas mudanças (um commit do arquivo, no histórico do cofre), e dá para desfazer.
                  </span>
                </div>
                {grupos.length ? (
                  grupos.map((g) => (
                    <div key={g} className="sk-grupo">
                      <div className="sk-data">
                        <Ic n="branch" />
                        Aprendizados de {g}
                      </div>
                      <div className="caixa">
                        {aprendizados.map((a, k) => {
                          if (a.data !== g) return null;
                          const c = chave(k);
                          const d = diffs.get(a.commit);
                          return (
                            <div key={c} className={`sk-aprend ${abertos.has(c) ? "aberto" : ""} ${desfeitos.has(c) ? "desfeito" : ""}`}>
                              <div className="item">
                                <span className="avatar p claude lead" title="Claude">
                                  <Ic n="sparkle" />
                                </span>
                                <div className="corpo">
                                  <button className="tit sk-msg" data-abrir={k} onClick={() => setAbertos((s0) => (s0.has(c) ? new Set([...s0].filter((x) => x !== c)) : new Set(s0).add(c)))}>
                                    {a.txt}
                                  </button>
                                  <div className="meta">
                                    <span>{a.origem}</span>
                                    {desfeitos.has(c) ? <span className="rotulo perigo">desfeito</span> : null}
                                  </div>
                                </div>
                                <div className="fim">
                                  <code className="some-p">{a.hash}</code>
                                  <button className="btn p" data-desfazer={k} onClick={() => void desfazer(k)}>
                                    {desfeitos.has(c) ? "Refazer" : "Desfazer"}
                                  </button>
                                  <button className="btn-ic nu" data-abrir={k} title="Ver o que mudou no SKILL.md" onClick={() => setAbertos((s0) => (s0.has(c) ? new Set([...s0].filter((x) => x !== c)) : new Set(s0).add(c)))}>
                                    <Ic n="seta" className="sk-seta" />
                                  </button>
                                </div>
                              </div>
                              <div className="sk-diff" data-diff={k}>
                                {abertos.has(c) ? <DiffDoCommit d={d} a={a} caminho={caminho} /> : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="caixa">
                    <div className="vazio">
                      <Ic n="branch" />
                      <h3>Nada aprendido ainda</h3>
                      <p>Use a skill algumas vezes. Quando você corrigir algo, a mudança aparece aqui.</p>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <section className="caixa">
                  <div className="caixa-cab">Modelo</div>
                  <div className="caixa-corpo pilha">
                    <p className="suave">Esta skill não tem modelo próprio. Quem roda escolhe: pelo chat, vale o modelo da barra; numa rotina, o modelo da rotina.</p>
                    {rots.length ? (
                      rots.map((r) => (
                        <div key={r.id} className="sk-campo">
                          <div>
                            <b>
                              <a href={`#/rotinas/${encodeURIComponent(r.id)}`}>{r.nome}</a>
                            </b>
                            <p className="p suave">rotina · {r.quando || ""}</p>
                          </div>
                          <span>
                            <i className={`bolinha ${String(r.modelo || "").toLowerCase()}`} /> {r.modelo || ""}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="p suave">Nenhuma rotina usa esta skill: ela só roda quando você pede.</p>
                    )}
                  </div>
                </section>
                <section className="caixa">
                  <div className="caixa-cab">
                    Permissões{" "}
                    <span className="suave p direita" style={{ fontWeight: 400 }}>
                      valem só para esta skill
                    </span>
                  </div>
                  {perms.length ? (
                    perms.map((p, k) => (
                      <div key={p.f} className="item compacto sk-perm">
                        <Ic n={CONECTOR_IC[p.con] || "link"} className="lead" />
                        <div className="corpo">
                          <span className="tit">{p.acao}</span>
                          <div className="meta">
                            <span>{p.con}</span>
                            <code>{p.f}</code>
                            <span id={`sk-pr-${k}`}>{REGRAS_DA_SKILL[p.regra]![2]}</span>
                          </div>
                        </div>
                        <select className="entrada sk-sel" data-perm={k} aria-label={`Regra para ${p.acao}`} value={p.regra} onChange={(e) => void mudarPermissao(p.f, e.target.value)}>
                          {Object.entries(REGRAS_DA_SKILL).map(([v, [n]]) => (
                            <option key={v} value={v}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  ) : (
                    <div className="caixa-corpo p suave">O cabeçalho não lista ferramentas: tudo o que agir fora do LifeOS pede o seu ok.</div>
                  )}
                  <div className="caixa-corpo p suave" style={{ borderTop: "1px solid var(--borda-sutil)" }}>
                    Livre vai para <code>allowed-tools</code> e Nunca para <code>disallowed-tools</code>, no cabeçalho do <code>SKILL.md</code>; o resto pede o seu ok quando uma rotina ou uma tarefa dispara a skill. Agir fora do LifeOS (enviar, criar, pagar) nunca fica "livre" por padrão. As regras gerais de cada conector ficam em <a href="#/config">Configurações</a>.
                  </div>
                </section>
                <section className="caixa">
                  <div className="caixa-cab">Uso do plano</div>
                  <div className="caixa-corpo pilha">
                    <p className="p suave" title={um.titulo}>
                      Em média ela usa {um.txt} da semana do plano por execução.
                    </p>
                    <p className="p suave">Sem teto: cada execução roda até o fim. Se o plano acabar, o Claude para até a janela reiniciar.</p>
                  </div>
                </section>
                <section className="caixa sk-perigo">
                  <div className="caixa-cab">Zona de perigo</div>
                  <div className="item compacto">
                    <div className="corpo">
                      <span className="tit">Pausar a skill</span>
                      <div className="meta">
                        <span>As rotinas que a usam param de disparar. Nada é apagado.</span>
                      </div>
                    </div>
                    <button className="btn perigo" data-zona="pausada" onClick={() => void pausar()}>
                      Pausar
                    </button>
                  </div>
                  <div className="item compacto">
                    <div className="corpo">
                      <span className="tit">Excluir a skill</span>
                      <div className="meta">
                        <span>{manutencao ? MANUTENCAO_TXT : "A pasta da skill vai para a lixeira. Dá para restaurar em Memória › Lixeira."}</span>
                      </div>
                    </div>
                    <button className="btn perigo" data-zona="excluir" disabled={manutencao} title={manutencao ? MANUTENCAO_TXT : undefined} onClick={() => setExcluir(true)}>
                      <Ic n="trash" />
                      Excluir
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
        <aside className="lateral" id="sk-sobre" data-tour="skill.sobre">
          <section data-tour="skill.resumo">
            <h3>Sobre</h3>
            <p className="suave">
              {s.desc}
              {/[.!?]$/.test(s.desc) ? "" : "."}
            </p>
            <ul className="mini-lista" style={{ marginTop: 12 }}>
              <li>
                <Ic n="sparkle" />
                <span>roda no modelo de quem chama: o do chat ou o da rotina</span>
              </li>
              <li>
                <Ic n="play" />
                <span>
                  {s.usos} {s.usos === 1 ? "uso" : "usos"}
                </span>
              </li>
              <li>
                <Ic n="coins" />
                <span title={um.titulo}>{um.txt} da semana por execução, em média</span>
              </li>
              <li>
                <Ic n="calendar" />
                <span>criada em {pag.criada || s.criada || "—"}</span>
              </li>
            </ul>
          </section>
          <section data-tour="skill.conectores">
            <h3>Conectores</h3>
            {con.length ? (
              <ul className="mini-lista">
                {con.map((c) => (
                  <li key={c}>
                    <Ic n={CONECTOR_IC[c] || "link"} />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p suave">Nenhum. Esta skill só lê e escreve na memória.</p>
            )}
          </section>
          <section data-tour="skill.dispara">
            <h3>Quem dispara</h3>
            <ul className="mini-lista">
              <li>
                <Ic n="user" />
                <span>Você, pelo chat flutuante</span>
              </li>
              {rots.map((r) => (
                <li key={r.id}>
                  <Ic n="clock" />
                  <span>
                    <a href={`#/rotinas/${encodeURIComponent(r.id)}`}>{r.nome}</a>{" "}
                    <small className="suave">
                      <i className={`bolinha ${String(r.modelo || "").toLowerCase()}`} /> {r.modelo || ""}
                    </small>
                  </span>
                  <small>{r.ligada ? r.proxima || "" : "pausada"}</small>
                </li>
              ))}
            </ul>
          </section>
          <section data-tour="skill.memoria">
            <h3>Arquivos da memória</h3>
            <p className="p suave">Lê</p>
            <ul className="sk-arqs">
              {s.le.length ? (
                s.le.map((a: string) => (
                  <li key={a}>
                    <a className="mono" href="#/memoria">
                      {a}
                    </a>
                  </li>
                ))
              ) : (
                <li className="p suave">só o CLAUDE.md</li>
              )}
            </ul>
            <p className="p suave" style={{ marginTop: 8 }}>
              Escreve
            </p>
            <ul className="sk-arqs">
              {s.escreve.length ? (
                s.escreve.map((a: string) => (
                  <li key={a}>
                    <a className="mono" href="#/memoria">
                      {a}
                    </a>
                  </li>
                ))
              ) : (
                <li className="p suave">nada</li>
              )}
            </ul>
          </section>
        </aside>
      </div>
      <PedirFrase
        aberta={editar}
        aoFechar={() => setEditar(false)}
        titulo={`Editar ${s.nome}`}
        rotulo="O que deve mudar nesta skill?"
        exemplo="Não marcar nada na sexta à tarde"
        botao="Pedir ao Claude"
        nota={
          <>
            O Claude muda o <code>SKILL.md</code> e a mudança aparece em Aprendizados, onde dá para desfazer.
          </>
        }
        aoConfirmar={pedirEdicao}
      />
      <Janela
        aberta={excluir}
        aoFechar={() => !excluindo && setExcluir(false)}
        titulo={
          <span className="linha-flex">
            <Ic n="trash" />
            Excluir a skill {s.nome}?
          </span>
        }
        rodape={
          <>
            <button className="btn" onClick={() => setExcluir(false)}>
              Cancelar
            </button>
            <button className="btn perigo" id="sk-ex-ok" disabled={excluindo} onClick={() => void confirmarExcluir()}>
              <Ic n={excluindo ? "giro" : "trash"} className={excluindo ? "st gira" : undefined} />
              {excluindo ? "Excluindo…" : "Excluir"}
            </button>
          </>
        }
      >
        <div className="pilha">
          <p>
            A skill <b>{s.nome}</b> vai para a lixeira. Dá para restaurar em Memória › Lixeira.
          </p>
          <p className="p suave">
            A pasta <code>.claude/skills/{s.slug}/</code> sai do cofre, com o <code>SKILL.md</code> e o que mais houver nela.{" "}
            {rots.length ? (
              <>
                {rots.length === 1 ? "A rotina" : "As rotinas"} {rots.map((r) => r.nome).join(", ")} {rots.length === 1 ? "continua, mas falha" : "continuam, mas falham"} sem ela: pause ou exclua {rots.length === 1 ? "a rotina" : "as rotinas"} também.
              </>
            ) : (
              "Nenhuma rotina usa esta skill."
            )}
          </p>
        </div>
      </Janela>
    </>
  );
}

function DiffDoCommit({ d, a, caminho }: { d: Qualquer; a: Qualquer; caminho: string }) {
  if (!d)
    return (
      <p className="p suave">
        <Ic n="giro" className="st gira" /> Lendo o commit <code>{a.hash}</code>…
      </p>
    );
  if (d.erro) return <p className="p suave">{d.erro}</p>;
  const linhas: Array<[string, string]> = (d.blocos as Array<{ antes: string[]; depois: string[] }>).flatMap((b) => {
    const antes = new Set(b.antes);
    const depois = new Set(b.depois);
    return [...b.antes.filter((l) => !depois.has(l)).map((l): [string, string] => ["menos", "− " + l]), ...b.depois.filter((l) => !antes.has(l)).map((l): [string, string] => ["mais", "+ " + l])];
  });
  const mostrar = d.novo ? linhas.slice(0, 12) : linhas.slice(0, 80);
  return (
    <div className="diff">
      <div className="cab">
        {caminho} · {d.novo ? "o arquivo foi criado neste commit" : `commit ${a.hash}`}
      </div>
      {mostrar.map(([c, l], k) => (
        <div key={k} className={c}>
          {l || " "}
        </div>
      ))}
      {d.novo && linhas.length > 12 ? <div className="cab">… mais {linhas.length - 12} linhas</div> : null}
      {linhas.length ? null : <div className="cab">Nenhuma linha mudou neste arquivo.</div>}
    </div>
  );
}
