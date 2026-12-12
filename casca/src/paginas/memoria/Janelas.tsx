// As janelas da Memória: nova nota, nova pasta, mover, renomear, excluir, a lixeira, a troca rápida (Ctrl+O),
// escolher uma nota e "Novo artefato". Todas falam com a ponte pelo cofre (otimista, com o aviso se ela recusar).
import { useEffect, useRef, useState } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { loja } from "../../loja.ts";
import { ir } from "../../rotas.ts";
import { Ic, ha } from "../entregas/comum.tsx";
import * as K from "./cofre.ts";
import { C, arquivo, ehLivre } from "./cofre.ts";
import { curto, icArq, slugDe } from "./md.ts";
import { E, irMem, pastasLivres } from "./tela.ts";
import { JanelaDaMemoria, type Ferramentas } from "./ui.tsx";

type F = Ferramentas;

export function janelaNovaNota(f: F, pastaIni = "") {
  f.janela((fechar) => <NovaNota fechar={fechar} f={f} pastaIni={pastaIni} />);
}
function NovaNota({ fechar, f, pastaIni, nomeIni = "" }: { fechar: () => void; f: F; pastaIni: string; nomeIni?: string }) {
  const pastas = pastasLivres();
  const [nome, setNome] = useState(nomeIni);
  const [pasta, setPasta] = useState(pastaIni && ehLivre(pastaIni) && pastas.includes(pastaIni) ? pastaIni : pastas.includes("entrada") ? "entrada" : (pastas[0] ?? ""));
  const [txt, setTxt] = useState("");
  const [indo, setIndo] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const criar = () => {
    if (!slugDe(nome)) return ref.current?.focus();
    setIndo(true);
    K.criarNota({ pasta, nome: nome.trim() }).then(
      (a) => {
        fechar();
        E.editar = true;
        E.nova = true;
        irMem(a.c);
      },
      (e) => {
        setIndo(false);
        f.avisar(e.message, { erro: true });
      },
    );
  };
  const peloClaude = () => {
    const t = txt.trim() || nome.trim();
    if (!t) return;
    fechar();
    chatUi.abrir(`Guardar nota${pasta ? " em " + pasta + "/" : ""}: ${t}`);
  };
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="pencil" />
          Nova nota
        </>
      }
      fechar={fechar}
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button className="btn" id="mem-nn-claude" onClick={peloClaude}>
            <Ic n="sparkle" />
            Pedir ao Claude
          </button>
          <button className="btn pri" id="mem-nn-ok" disabled={indo} onClick={criar}>
            Criar em branco
          </button>
        </>
      }
    >
      <label className="p suave" htmlFor="mem-nn-nome">
        Nome
      </label>
      <input className="entrada" id="mem-nn-nome" ref={ref} placeholder="Ex.: encanador" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && criar()} />
      <label className="p suave" style={{ display: "block", marginTop: 12 }} htmlFor="mem-nn-pasta">
        Pasta
      </label>
      <select className="entrada" id="mem-nn-pasta" value={pasta} onChange={(e) => setPasta(e.target.value)}>
        {pastas.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      <p className="p suave" style={{ marginTop: 12 }}>
        Crie em branco e escreva você, ou diga o que guardar e deixe o Claude escrever a nota, escolher as propriedades e ligar com as outras.
      </p>
      <textarea className="entrada" id="mem-nn-txt" rows={3} placeholder="Para o Claude (opcional): o encanador vem na terça às 9 h, cobrar o orçamento" style={{ marginTop: 8 }} value={txt} onChange={(e) => setTxt(e.target.value)} />
    </JanelaDaMemoria>
  );
}
/** "Criar a nota “…”" da busca do fundo: a janela já com o nome. */
export function janelaNovaNotaCom(f: F, nome: string) {
  f.janela((fechar) => <NovaNota fechar={fechar} f={f} pastaIni="" nomeIni={nome} />);
}

export function janelaNovaPasta(f: F, pai: string) {
  f.janela((fechar) => <NovaPasta fechar={fechar} f={f} pai={pai} />);
}
function NovaPasta({ fechar, f, pai }: { fechar: () => void; f: F; pai: string }) {
  const livres = pastasLivres();
  const [nome, setNome] = useState("");
  const [base, setBase] = useState(livres.includes(pai) ? pai : "");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const ok = () => {
    const n = slugDe(nome);
    if (!n) return ref.current?.focus();
    const c = (base ? base + "/" : "") + n;
    if (C.arquivos.some((a) => a.c.startsWith(c + "/"))) return f.avisar(<>Já existe a pasta <b>{c}</b>.</>);
    K.criarPasta(base, n).then(
      (r) => {
        fechar();
        String(r.caminho)
          .split("/")
          .forEach((_, k, l) => E.pastas.add(l.slice(0, k + 1).join("/")));
        f.avisar(
          <>
            Pasta <b>{r.caminho}</b> criada. Arraste notas para ela.
          </>,
        );
        irMem(r.caminho);
      },
      (e) => f.avisar(e.message, { erro: true }),
    );
  };
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="pasta" />
          Nova pasta
        </>
      }
      fechar={fechar}
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button className="btn pri" id="mem-np-ok" onClick={ok}>
            Criar a pasta
          </button>
        </>
      }
    >
      <div className="pilha">
        <label className="pilha">
          <span className="neg">Nome</span>
          <input className="entrada" id="mem-np-nome" ref={ref} placeholder="Ex.: receitas" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok()} />
        </label>
        <label className="pilha">
          <span className="neg">Dentro de</span>
          <select className="entrada" id="mem-np-pai" value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">Notas (primeiro nível)</option>
            {livres.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <p className="p suave">
          Fica na gaveta Notas, que é sua. Depois é só arrastar notas para ela. Ela nasce com um <code>CLAUDE.md</code>: as regras que o Claude segue ali, se você quiser escrever alguma.
        </p>
      </div>
    </JanelaDaMemoria>
  );
}

/**
 * Mover uma nota (ou uma pasta inteira) para outra pasta de Notas (ou renomear, com `nomeNovo`): as ligações que
 * apontam para ela passam a apontar para o lugar novo. Devolve se saiu.
 */
export function mover(f: F, orig: string, dest: string, aqui: string, nomeNovo: string | null = null): boolean {
  const ehP = !arquivo(orig);
  const nome = nomeNovo || orig.split("/").pop()!;
  const novo = (dest ? dest + "/" : "") + nome;
  if (!ehP && !dest) {
    f.avisar("Uma nota fica sempre dentro de uma pasta de Notas.");
    return false;
  }
  if (novo === orig || (ehP && (dest === orig || dest.startsWith(orig + "/")))) return false;
  if (ehP ? C.arquivos.some((a) => a.c.startsWith(novo + "/")) : arquivo(novo)) {
    f.avisar(
      <>
        Já existe {ehP ? "uma pasta" : "uma nota"} <b>{nome.replace(/\.md$/, "")}</b> em {dest || "Notas"}.
      </>,
    );
    return false;
  }
  const troca = (x: string) => (x === orig || x.startsWith(orig + "/") ? novo + x.slice(orig.length) : x);
  const abas0 = [...E.abas];
  const vistos0 = [...E.vistos];
  const ida = aqui && (aqui === orig || aqui.startsWith(orig + "/")) ? troca(aqui) : null;
  E.abas = E.abas.map(troca);
  E.vistos = E.vistos.map(troca);
  for (const pp of [dest, ehP ? novo : ""].filter(Boolean)) pp.split("/").forEach((_, k, l) => E.pastas.add(l.slice(0, k + 1).join("/")));
  const aviso = nomeNovo ? (
    <>
      Agora se chama <b>{nome.replace(/\.md$/, "")}</b>. As ligações foram atualizadas.
    </>
  ) : (
    <>
      {ehP ? "Pasta" : "Nota"} <b>{nome.replace(/\.md$/, "")}</b> movida para <b>{dest || "Notas"}</b>. As ligações foram atualizadas.
    </>
  );
  void K.mover(orig, novo, {
    nome: nomeNovo,
    aoDesfazer: () => {
      E.abas = abas0;
      E.vistos = vistos0;
      if (ida && location.hash.slice(2).startsWith("memoria/" + ida)) irMem(aqui);
    },
  }).then((r) => r && f.avisar(aviso));
  if (ida) {
    E.ultimo = "memoria/" + ida; // a aba já foi trocada acima
    irMem(ida);
  } else f.redesenhar();
  return true;
}

export function janelaMover(f: F, orig: string, aqui: string) {
  f.janela((fechar) => <Mover fechar={fechar} f={f} orig={orig} aqui={aqui} />);
}
function Mover({ fechar, f, orig, aqui }: { fechar: () => void; f: F; orig: string; aqui: string }) {
  const livres = pastasLivres().filter((x) => x !== orig && !x.startsWith(orig + "/"));
  const ehNota = !!arquivo(orig);
  const [dest, setDest] = useState(ehNota ? (livres[0] ?? "") : "");
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="pasta" />
          Mover {orig.split("/").pop()!.replace(/\.md$/, "")}
        </>
      }
      fechar={fechar}
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button className="btn pri" id="mem-mv-ok" onClick={() => mover(f, orig, dest, aqui) && fechar()}>
            Mover
          </button>
        </>
      }
    >
      <select className="entrada" id="mem-mv-dest" value={dest} onChange={(e) => setDest(e.target.value)}>
        {ehNota ? null : <option value="">Notas (primeiro nível)</option>}
        {livres.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    </JanelaDaMemoria>
  );
}

export function janelaRenomear(f: F, c: string, aqui: string) {
  f.janela((fechar) => <Renomear fechar={fechar} f={f} c={c} aqui={aqui} />);
}
function Renomear({ fechar, f, c, aqui }: { fechar: () => void; f: F; c: string; aqui: string }) {
  const ehP = !arquivo(c);
  const atual = c.split("/").pop()!.replace(/\.md$/, "");
  const [nome, setNome] = useState(atual);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const ok = () => {
    const n = nome.trim().replace(/[/\\]/g, "-");
    if (!n) return ref.current?.focus();
    if (n === atual) return fechar();
    if (mover(f, c, c.split("/").slice(0, -1).join("/"), aqui, ehP ? n : n + ".md")) fechar();
  };
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="pencil" />
          Renomear {ehP ? "a pasta" : "a nota"}
        </>
      }
      fechar={fechar}
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button className="btn pri" id="mem-rn-ok" onClick={ok}>
            Renomear
          </button>
        </>
      }
    >
      <input className="entrada" id="mem-rn-nome" ref={ref} autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), ok())} />
      <p className="p suave" style={{ marginTop: 8 }}>
        As ligações <code>[[…]]</code> que apontam para {ehP ? "as notas dela" : "ela"} são atualizadas.
      </p>
    </JanelaDaMemoria>
  );
}

/** O aviso com "Desfazer" (volta a nota da lixeira para o mesmo lugar). */
export function restaurar(f: F, id: string) {
  const item = C.lixeira.find((x) => x.id === id);
  K.restaurar(id).then(
    (r) => {
      const c = String(r.caminho || item?.caminho || "");
      f.avisar(
        <>
          <b>{c.split("/").pop()!.replace(/\.md$/, "")}</b> voltou para {c.includes("/") ? c.split("/").slice(0, -1).join("/") : "Notas"}.
        </>,
      );
    },
    (e) => f.avisar(`Não deu para restaurar: ${e.message}`, { erro: true }),
  );
}

/** Excluir: vai para a lixeira (dá para desfazer e restaurar); entrada/ e ideias/ e as regras não saem. */
export async function excluir(f: F, c: string, aqui: string) {
  const ehP = !arquivo(c);
  const itens = ehP ? C.arquivos.filter((a) => a.c.startsWith(c + "/")) : [arquivo(c)].filter(Boolean);
  if (!itens.length || K.FIXAS.includes(c) || c.endsWith("CLAUDE.md")) return;
  if (!ehP) await K.carregarLigacoes(c).catch(() => {});
  const nome = c.split("/").pop()!.replace(/\.md$/, "");
  const lig = ehP ? 0 : (C.ligacoes.get(c)?.entradas || []).length;
  f.janela((fechar) => (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="trash" />
          Excluir {ehP ? "a pasta" : "a nota"} {nome}?
        </>
      }
      fechar={fechar}
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button
            className="btn perigo"
            id="mem-ex-ok"
            onClick={() => {
              fechar();
              const saiu = (x: string) => x === c || x.startsWith(c + "/");
              const abas0 = [...E.abas];
              const ativa0 = E.ativa;
              const vistos0 = [...E.vistos];
              E.abas = E.abas.filter((x) => !saiu(x));
              if (E.ativa >= E.abas.length) E.ativa = E.abas.length - 1;
              E.vistos = E.vistos.filter((x) => !saiu(x));
              void K.excluir(c, {
                aoDesfazer: () => {
                  E.abas = abas0;
                  E.ativa = ativa0;
                  E.vistos = vistos0;
                },
              }).then((r) => {
                if (!r) return;
                const id = String(r.idLixeira ?? r.item?.id ?? "");
                f.avisar(
                  <>
                    {ehP ? "Pasta" : "Nota"} <b>{nome}</b> foi para a lixeira.{" "}
                    <a
                      href="#"
                      data-restaurar={id}
                      onClick={(e) => {
                        e.preventDefault();
                        (e.currentTarget.closest(".toast") as HTMLElement | null)?.remove();
                        restaurar(f, id);
                      }}
                    >
                      Desfazer
                    </a>
                  </>,
                  { duracao: 8000 },
                );
              });
              if (aqui && saiu(aqui)) irMem("");
              else f.redesenhar();
            }}
          >
            <Ic n="trash" />
            Excluir
          </button>
        </>
      }
    >
      <div className="pilha">
        <p>
          {ehP ? `A pasta e ${itens.length === 1 ? "a nota dentro dela vão" : `as ${itens.length} notas dentro dela vão`}` : "A nota vai"} para a <b>lixeira</b>. Dá para restaurar depois.
        </p>
        {lig ? (
          <p className="p suave">
            {lig} {lig === 1 ? "nota aponta" : "notas apontam"} para esta nota: as ligações ficam marcadas como "nota que não existe" até você restaurar.
          </p>
        ) : null}
      </div>
    </JanelaDaMemoria>
  ));
}

export function janelaLixeira(f: F) {
  f.janela((fechar) => <Lixeira fechar={fechar} f={f} />);
}
function Lixeira({ fechar, f }: { fechar: () => void; f: F }) {
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="trash" />
          Lixeira
        </>
      }
      fechar={fechar}
    >
      <div className="mem-lixo" id="mem-lixo">
        {C.lixeira.length ? (
          C.lixeira.map((x) => (
            <div className="mem-lixo-i" key={x.id}>
              <Ic n={x.tipo === "pasta" ? "pasta" : "file"} />
              <span>
                <b>{String(x.nome || "").replace(/\.md$/, "")}</b>
                <small>
                  {x.caminho}
                  {x.tipo === "pasta" ? ` · ${x.notas} notas` : ""} · {ha(Date.parse(x.excluidoEm))}
                </small>
              </span>
              <button
                className="btn p"
                data-restaurar={x.id}
                onClick={() => {
                  restaurar(f, x.id);
                  fechar();
                }}
              >
                Restaurar
              </button>
            </div>
          ))
        ) : (
          <p className="mem-dica">A lixeira está vazia.</p>
        )}
      </div>
      <p className="p suave" style={{ marginTop: 12 }}>
        O que você exclui vai para <code>.lixeira/</code> no cofre: nada se apaga de verdade.
      </p>
    </JanelaDaMemoria>
  );
}

/** A troca rápida (Ctrl+O): abrir uma nota pelo nome. */
export function janelaTroca(f: F, novaAba = false) {
  if (document.querySelector(".mem-troca")) return;
  f.janela((fechar) => <Troca fechar={fechar} novaAba={novaAba} />);
}
function Troca({ fechar, novaAba }: { fechar: () => void; novaAba: boolean }) {
  const [q, setQ] = useState("");
  const [foco, setFoco] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const ql = q.trim().toLowerCase();
  const itens = C.arquivos
    .filter((a) => !ql || a.c.toLowerCase().includes(ql))
    .sort((a, b) => (ql ? curto(a.c).toLowerCase().indexOf(ql) - curto(b.c).toLowerCase().indexOf(ql) : 0) || b.quando - a.quando)
    .slice(0, 9);
  const k = Math.min(foco, Math.max(0, itens.length - 1));
  const abrir = (i: number, nova: boolean) => {
    const a = itens[i];
    if (!a) return;
    fechar();
    E.nova = nova;
    irMem(a.c);
  };
  return (
    <div className="veu" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className="janela mem-troca" role="dialog" aria-modal="true" onKeyDown={(e) => e.key === "Escape" && fechar()}>
        <div className="paleta-topo">
          <Ic n="search" />
          <input
            id="mem-tr"
            ref={ref}
            placeholder="Abrir nota pelo nome…"
            autoComplete="off"
            spellCheck={false}
            value={q}
            onChange={(e) => (setQ(e.target.value), setFoco(0))}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setFoco((k + 1) % Math.max(1, itens.length)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setFoco((k - 1 + itens.length) % Math.max(1, itens.length)));
              else if (e.key === "Enter") (e.preventDefault(), abrir(k, novaAba || e.ctrlKey || e.metaKey));
            }}
          />
          {novaAba ? <span className="rotulo">em aba nova</span> : null}
        </div>
        <div className="paleta-lista" id="mem-tr-lista">
          {itens.length ? (
            itens.map((a, i) => (
              <button key={a.c} className={i === k ? "foco" : undefined} onClick={(e) => abrir(i, novaAba || e.ctrlKey || e.metaKey)}>
                <Ic n={icArq(a.c)} />
                <span>{curto(a.c)}</span>
                <small>{a.c}</small>
              </button>
            ))
          ) : (
            <p className="mem-dica" style={{ padding: 12 }}>
              Nenhuma nota com esse nome.
            </p>
          )}
        </div>
        <div className="paleta-pe">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> escolher
          </span>
          <span>
            <kbd>Enter</kbd> abrir
          </span>
          <span>
            <kbd>Ctrl</kbd> <kbd>Enter</kbd> em aba nova
          </span>
        </div>
      </div>
    </div>
  );
}

/** Escolher uma nota pelo nome (juntar, ligar a outra). */
export function janelaEscolherNota(f: F, titulo: string, feito: (c: string) => void, filtro: (c: string) => boolean = () => true) {
  f.janela((fechar) => <Escolher fechar={fechar} f={f} titulo={titulo} feito={feito} filtro={filtro} />);
}
function Escolher({ fechar, f, titulo, feito, filtro }: { fechar: () => void; f: F; titulo: string; feito: (c: string) => void; filtro: (c: string) => boolean }) {
  const [v, setV] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const ok = () => {
    const a = arquivo(v.trim()) || C.arquivos.find((x) => curto(x.c).toLowerCase() === v.trim().toLowerCase());
    if (!a) {
      ref.current?.focus();
      return f.avisar("Escolha uma nota da lista.");
    }
    fechar();
    feito(a.c);
  };
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="link" />
          {titulo}
        </>
      }
      fechar={fechar}
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button className="btn pri" id="mem-esc-ok" onClick={ok}>
            Escolher
          </button>
        </>
      }
    >
      <input className="entrada" id="mem-esc" ref={ref} list="mem-esc-l" placeholder="Comece a digitar o nome da nota" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok()} />
      <datalist id="mem-esc-l">
        {C.arquivos
          .filter((a) => a.c.endsWith(".md") && filtro(a.c))
          .slice(0, 3000)
          .map((a) => (
            <option key={a.c} value={a.c} />
          ))}
      </datalist>
    </JanelaDaMemoria>
  );
}

// ------------------------------------------------------------------ "Novo artefato": o pedido vai para a skill /artefato
function adivinharTipo(t: string) {
  const s = t.toLowerCase();
  if (/gr[aá]fico|evolu|compar(a|e) .* m[eê]s|por m[eê]s|curva/.test(s)) return "grafico";
  if (/calcul|simul|quanto (guardar|preciso|falta)/.test(s)) return "calculadora";
  if (/roteiro|linha do tempo|cronograma|dia a dia/.test(s)) return "linha";
  if (/\b3d\b/.test(s)) return "3d";
  return "pagina";
}
const EXEMPLOS = ["Um gráfico do meu sono nas últimas duas semanas", "Uma página com a lista de presentes, para mostrar à família", "Uma calculadora de quanto falta para a reserva de 6 meses"];
/** Pede ao Claude um artefato novo (`/artefato`). Devolve a execução (ou null). */
export async function pedirArtefato(f: F, { titulo, tipo, fontes, descricao, tabela }: { titulo: string; tipo: string; fontes: string[]; descricao: string; tabela?: { pasta: string; coluna: string } }) {
  const de = tabela ? `a coluna ${tabela.coluna} das notas de ${tabela.pasta}/` : fontes.map((c) => `[[${c}]]`).join(", ");
  const pedido = `/artefato ${descricao || titulo} (forma: ${K.TIPOS_ART[tipo]?.[0] || "a que servir"}${de ? `; feito de: ${de}` : ""}${descricao ? `; título: ${titulo}` : ""})`;
  const r = await loja.criar(pedido, { modelo: "sonnet", origem: "voce", contexto: tabela ? [tabela.pasta + "/"] : fontes, tela: "Memória › Artefatos" });
  if (!r) return null;
  document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "pedir" }));
  f.avisar("O Claude está montando o artefato. Aviso quando estiver pronto.");
  ir("entregas/" + r.id);
  return r;
}
export function janelaNovoArtefato(f: F, { nota = null as string | null, texto = "" } = {}) {
  f.janela((fechar) => <NovoArtefato fechar={fechar} f={f} nota={nota} texto={texto} />);
}
function NovoArtefato({ fechar, f, nota, texto }: { fechar: () => void; f: F; nota: string | null; texto: string }) {
  const [txt, setTxt] = useState(texto);
  const [tipo, setTipo] = useState(nota ? "pagina" : "");
  const [fontes, setFontes] = useState<string[]>(nota ? [nota] : []);
  const [nova, setNova] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const juntar = (v = nova) => {
    const a = arquivo(v.trim()) || C.arquivos.find((x) => curto(x.c).toLowerCase() === v.trim().toLowerCase());
    if (!a) return false;
    setFontes((l) => [...new Set([...l, a.c])]);
    setNova("");
    return true;
  };
  const ok = () => {
    const pedido = txt.trim();
    if (!pedido && !nota) {
      ref.current?.focus();
      return f.avisar("Diga em uma frase o que você quer ver.");
    }
    const titulo =
      nota && !pedido
        ? curto(nota)
        : pedido
            .replace(/^(um|uma|o|a)\s+/i, "")
            .split(/\s+/)
            .slice(0, 7)
            .join(" ")
            .replace(/[.,;:]$/, "")
            .replace(/^./, (m) => m.toUpperCase());
    fechar();
    void pedirArtefato(f, { titulo, tipo: tipo || adivinharTipo(pedido), fontes, descricao: pedido ? pedido.replace(/^./, (m) => m.toUpperCase()).replace(/([^.])$/, "$1.") : "" });
  };
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="board" />
          Novo artefato
        </>
      }
      fechar={fechar}
      grande
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button className="btn pri" id="an-ok" onClick={ok}>
            <Ic n="sparkle" />
            Pedir ao Claude
          </button>
        </>
      }
    >
      <div className="pilha art-novo">
        <label className="pilha">
          <span className="neg">O que você quer ver?</span>
          <textarea className="entrada" id="an-txt" ref={ref} rows={3} placeholder={nota ? `Ex.: ${curto(nota)} como uma página para mostrar a alguém` : "Ex.: um gráfico do meu sono nas últimas duas semanas"} value={txt} onChange={(e) => setTxt(e.target.value)} />
        </label>
        {nota ? null : (
          <div className="linha-flex quebra">
            <span className="p suave">Ideias:</span>
            {EXEMPLOS.map((x) => (
              <button key={x} className="btn p" onClick={() => (setTxt(x), ref.current?.focus())}>
                {x}
              </button>
            ))}
          </div>
        )}
        <div className="pilha">
          <span className="neg">Forma</span>
          <div className="seg art-formas" id="an-tipo">
            <button className={tipo ? undefined : "on"} onClick={() => setTipo("")}>
              <Ic n="sparkle" />O Claude escolhe
            </button>
            {Object.entries(K.TIPOS_ART)
              .filter(([k]) => k !== "imagem")
              .map(([k, [n, icone]]) => (
                <button key={k} className={tipo === k ? "on" : undefined} title={n} onClick={() => setTipo(k)}>
                  <Ic n={icone} />
                  <span>{n}</span>
                </button>
              ))}
          </div>
        </div>
        <div className="pilha">
          <span className="neg">Feito de</span>
          <div className="art-fontes-ed" id="an-fontes">
            {fontes.length ? (
              fontes.map((c) => (
                <span className="mem-pil" key={c}>
                  <Ic n={c.endsWith(".csv") ? "list" : "file"} />
                  {curto(c)}
                  <button title="Tirar" onClick={() => setFontes((l) => l.filter((x) => x !== c))}>
                    <Ic n="x" />
                  </button>
                </span>
              ))
            ) : (
              <span className="p suave">nenhuma ainda: o Claude procura as que servem</span>
            )}
          </div>
          <input
            className="entrada"
            id="an-nota"
            list="an-notas"
            placeholder="Acrescentar uma nota: comece a digitar o nome"
            autoComplete="off"
            value={nova}
            onChange={(e) => {
              setNova(e.target.value);
              if (arquivo(e.target.value)) juntar(e.target.value);
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), juntar() || f.avisar("Escolha uma nota da lista."))}
          />
          <datalist id="an-notas">
            {C.arquivos
              .filter((a) => !a.c.startsWith("artefatos/") && !a.c.endsWith("CLAUDE.md"))
              .slice(0, 3000)
              .map((a) => (
                <option key={a.c} value={a.c} />
              ))}
          </datalist>
        </div>
        <p className="p suave">
          O Claude monta o artefato a partir dessas notas e avisa em Entregas. Ele nasce <b>vivo</b> e fica só no LifeOS: para mandar a alguém, você publica depois.
        </p>
      </div>
    </JanelaDaMemoria>
  );
}
