// O chat flutuante do Claude, embaixo e no meio da tela, em qualquer rota. A lógica mora em `estado.ts`; aqui, a barra,
// a lista das skills (com "/"), a conversa, os anexos, o microfone e a bolinha (minimizado).
import { Janela, useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { Ic } from "../icones.tsx";
import { loja } from "../loja.ts";
import { mdSeguro } from "../texto.ts";
import { chat, perguntasDe, terminal, type Anexo, type Mensagem, type Run } from "./estado.ts";
import { cancelarVoz, comecar, ligarVoz, transcrever, voz } from "./voz.ts";

const TIPO_IC: Record<string, string> = { arquivo: "file", imagem: "image", nota: "book", audio: "wave" };
const IC_ETAPA: Record<string, [string, string]> = { feito: ["okc", ""], rodando: ["giro", "gira"], erro: ["xc", ""], aguardando: ["relc", ""], fila: ["pontoc", ""] };
const LIMITE_DO_ANEXO = 20e6; // o mesmo de POST /api/anexos
const tamTxt = (b: number) => (b > 1e6 ? (b / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** O que a casca pede ao chat (o "peça ao Claude" de uma página, o atalho "/"). */
export const chatUi = {
  abrir: (_texto?: string) => {},
};

export interface PropsDoChat {
  /** O nome da tela (área › item), para o chip de contexto. */
  contexto: string;
}

/** A tela é de celular. A frase do campo fica curta aqui e no chat parado (a longa não cabia ao lado do contexto). */
const CELULAR = "(max-width: 640px)";
const assinarCelular = (f: () => void) => {
  const m = matchMedia(CELULAR);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
};
const ehCelular = () => matchMedia(CELULAR).matches;

export function Chat({ contexto }: PropsDoChat) {
  const celular = useSyncExternalStore(assinarCelular, ehCelular);
  useSyncExternalStore(chat.assinar, () => chat.versao);
  useSyncExternalStore(
    (f) => loja.em("muda", f),
    () => loja.versao,
  );
  const [, setV] = useState(0);
  const avisar = useAvisos();
  const [texto, setTexto] = useState("");
  const [foco, setFoco] = useState(false);
  const [sugFoco, setSugFoco] = useState(0);
  const [sugFechada, setSugFechada] = useState(false);
  const [menuMais, setMenuMais] = useState(false);
  const [janelaNota, setJanelaNota] = useState(false);
  const [nota, setNota] = useState("");
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const msgs = useRef<HTMLDivElement>(null);
  const [onda, setOnda] = useState<number[]>([]);
  const [tempo, setTempo] = useState(0);

  const aviso = (msg: string, erro = false) => avisar(msg, { erro });
  chat.aoErro = (m) => aviso(m, true);

  useEffect(() => {
    voz.aoMudar = () => setV((v) => v + 1);
    if (loja.estaHidratada) void ligarVoz(() => void transcreverNaBarra());
    else void loja.hidratada().then(() => ligarVoz(() => void transcreverNaBarra()));
    chat.restaurar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a onda e o tempo da gravação
  useEffect(() => {
    if (voz.estado !== "gravando") return;
    let raf = 0;
    const passo = () => {
      setOnda(voz.g?.niveis ?? []);
      setTempo(voz.g?.segundos ?? 0);
      raf = requestAnimationFrame(passo);
    };
    passo();
    return () => cancelAnimationFrame(raf);
  }, [voz.estado]);

  // rolar para o fim quando chega coisa nova, só se a pessoa está no fim. Rolar para cima (roda, toque, teclado) solta
  // na hora: o evento de rolagem chega depois do próximo pedaço da resposta, e sem isso o chat puxava de volta para baixo
  const perto = useRef(true);
  useEffect(() => {
    const el = msgs.current;
    if (el && perto.current) el.scrollTop = el.scrollHeight;
  });
  const soltar = () => {
    perto.current = false;
  };

  chatUi.abrir = (inicial?: string) => {
    if (chat.min) chat.minimizar(false);
    if (inicial !== undefined) setTexto(inicial);
    setSugFechada(false);
    setSugFoco(0);
    requestAnimationFrame(() => {
      const el = entrada.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  // as skills, quando a mensagem começa com "/" (como no Claude Code)
  const q = texto.startsWith("/") && !/\s/.test(texto) ? texto.slice(1).toLowerCase() : null;
  const sugestoes =
    q === null || !foco || sugFechada
      ? null
      : loja.skills
          .filter((sk) => !q || sk.nome.slice(1).toLowerCase().includes(q) || (sk.desc || "").toLowerCase().includes(q))
          .sort((a, b) => Number(b.nome.slice(1).startsWith(q)) - Number(a.nome.slice(1).startsWith(q)) || (b.usos || 0) - (a.usos || 0));
  const focoSug = sugestoes ? Math.min(sugFoco, Math.max(0, sugestoes.length - 1)) : 0;
  const completar = (k = focoSug) => {
    const sk = sugestoes?.[k];
    if (!sk) return false;
    setTexto(sk.nome + " ");
    setSugFechada(true);
    entrada.current?.focus();
    return true;
  };

  const rodando = chat.rodando();
  const mostrarParar = !!rodando && !texto.trim() && !chat.anexos.length && voz.estado === "repouso";
  const temConversa = chat.conversa.length > 0;
  const painelAberto = chat.aberto && temConversa;

  async function transcreverNaBarra() {
    const t = await transcrever(aviso);
    if (t) setTexto((v) => v + (v && !/\s$/.test(v) ? " " : "") + t);
    entrada.current?.focus();
  }

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    if (sugestoes?.length && completar()) return;
    if (voz.estado === "gravando") return void transcreverNaBarra(); // Enter na gravação: transcreve na barra
    if (voz.estado === "transcrevendo") return;
    if (!texto.trim() && !chat.anexos.length) return;
    const t = texto;
    setTexto("");
    setSugFechada(true);
    perto.current = true;
    await chat.enviar(t, { contexto });
    document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "pedir" }));
  };

  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && sugestoes?.length) {
      e.preventDefault();
      setSugFoco((focoSug + 1) % sugestoes.length);
    } else if (e.key === "ArrowUp" && sugestoes?.length) {
      e.preventDefault();
      setSugFoco((focoSug - 1 + sugestoes.length) % sugestoes.length);
    } else if (e.key === "Tab" && sugestoes?.length) {
      e.preventDefault();
      completar();
    } else if (e.key === "Escape") {
      if (voz.estado === "gravando") cancelarVoz();
      else if (sugestoes) setSugFechada(true);
      else {
        chat.aberto = false;
        chat.mudou();
        entrada.current?.blur();
      }
    }
  };

  const anexar = (a: Anexo) => {
    if (chat.min) chat.minimizar(false);
    chat.anexos.push(a);
    chat.mudou();
    entrada.current?.focus();
  };
  const anexarArquivos = (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      const img = f.type.startsWith("image/");
      if (f.size > LIMITE_DO_ANEXO) {
        aviso(`“${f.name}” passa de 20 MB e não foi anexado.`, true);
        continue;
      }
      anexar({ tipo: img ? "imagem" : f.type.startsWith("audio/") ? "audio" : "arquivo", nome: f.name || (img ? "imagem colada" : "arquivo"), info: tamTxt(f.size), url: img ? URL.createObjectURL(f) : null, arquivo: f });
    }
  };
  const tirarAnexo = (k: number) => {
    const [a] = chat.anexos.splice(k, 1);
    if (a?.url) URL.revokeObjectURL(a.url);
    chat.mudou();
  };

  // arrastar arquivos para qualquer lugar da janela: o chat acende e recebe
  useEffect(() => {
    let n = 0;
    const temArquivos = (e: DragEvent) => [...(e.dataTransfer?.types || [])].includes("Files");
    const entra = (e: DragEvent) => {
      if (!temArquivos(e)) return;
      n++;
      setArrastando(true);
      if (chat.min) chat.minimizar(false);
    };
    const sai = () => {
      if (--n <= 0) {
        n = 0;
        setArrastando(false);
      }
    };
    const sobre = (e: DragEvent) => {
      if (temArquivos(e)) e.preventDefault();
    };
    const solta = (e: DragEvent) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      n = 0;
      setArrastando(false);
      anexarArquivos(e.dataTransfer.files);
    };
    addEventListener("dragenter", entra);
    addEventListener("dragleave", sai);
    addEventListener("dragover", sobre);
    addEventListener("drop", solta);
    return () => {
      removeEventListener("dragenter", entra);
      removeEventListener("dragleave", sai);
      removeEventListener("dragover", sobre);
      removeEventListener("drop", solta);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clicarMic = () => {
    if (voz.estado === "gravando") return void transcreverNaBarra();
    if (voz.estado === "transcrevendo") return;
    if (chat.min) chat.minimizar(false);
    void comecar(aviso).then(() => entrada.current?.focus());
  };

  const notas: string[] = (Array.isArray(loja.estado?.notas?.arquivos) ? loja.estado.notas.arquivos : [])
    .map((x: any) => String(x?.c ?? x?.caminho ?? ""))
    .filter((c: string) => c.endsWith(".md"));
  const anexarNota = () => {
    const c = nota.trim();
    const x = notas.find((y) => y === c || (y.split("/").pop() ?? "").replace(/\.md$/, "").toLowerCase() === c.toLowerCase());
    if (!x) {
      aviso("Escolha uma nota da lista.");
      return;
    }
    setJanelaNota(false);
    setNota("");
    anexar({ tipo: "nota", nome: (x.split("/").pop() ?? x).replace(/\.md$/, ""), info: x });
  };

  const vozAtiva = voz.estado === "gravando" || voz.estado === "transcrevendo";
  const sit = voz.sit || {};
  const baixando = sit.estado === "baixando";
  const pct = baixando && typeof sit.progresso === "number" ? Math.round(sit.progresso) : null;
  const doModelo = baixando ? (sit.baixado ? "preparando a voz…" : `baixando o modelo de voz${pct !== null ? ` · ${pct}%` : "…"}`) : "";
  const tituloMic =
    voz.estado === "gravando"
      ? "Parar e transcrever (o texto entra na barra para você revisar)"
      : voz.estado === "transcrevendo"
        ? "Transcrevendo…"
        : voz.bloqueado
          ? "Microfone bloqueado: libere no cadeado ao lado do endereço e clique de novo"
          : sit.estado === "erro"
            ? `A voz não está disponível${sit.erro ? `: ${sit.erro}` : ""}. Clique para tentar de novo.`
            : doModelo
              ? `Gravar áudio (${doModelo})`
              : "Gravar áudio: a transcrição é feita aqui mesmo, no seu computador";

  if (chat.min) {
    return (
      <button
        className="chat-bolinha"
        id="chat-bolinha"
        title="Abrir o chat com o Claude ( / )"
        aria-label="Abrir o chat com o Claude"
        onClick={() => {
          chat.pontoNaBolinha = false;
          chat.minimizar(false);
          if (temConversa) chat.aberto = true;
          chatUi.abrir();
        }}
      >
        <Ic n="sparkle" />
        <em hidden={!chat.pontoNaBolinha} />
      </button>
    );
  }

  const classes = ["chat", foco && "foco", painelAberto && "conversando", vozAtiva && "gravando", chat.anexos.length && "com-anexo", arrastando && "soltar"].filter(Boolean).join(" ");
  return (
    <div className={classes} id="chat">
      {painelAberto ? (
        <section className="chat-painel" id="chat-painel" aria-label="Conversa com o Claude">
          <div className="chat-cab">
            <Ic n="sparkle" />
            <b>Claude</b>
            <span className="chat-cab-ctx">{chat.comTela ? `vendo ${contexto}` : "vendo o LifeOS inteiro"}</span>
            <button className="btn-ic nu" id="chat-nova" title="Nova conversa" onClick={() => (chat.novaConversa(), entrada.current?.focus())}>
              <Ic n="plus" />
            </button>
            <button className="btn-ic nu" id="chat-rec" title="Recolher a conversa" onClick={() => ((chat.aberto = false), chat.mudou())}>
              <Ic n="chevdown" />
            </button>
          </div>
          <div
            className="chat-msgs"
            id="chat-msgs"
            aria-live="polite"
            ref={msgs}
            onScroll={(e) => {
              const el = e.currentTarget;
              perto.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
            }}
            onWheel={(e) => {
              if (e.deltaY < 0) soltar();
            }}
            onTouchMove={soltar}
            onKeyDown={(e) => {
              if (["ArrowUp", "PageUp", "Home"].includes(e.key)) soltar();
            }}
            onPointerDown={(e) => {
              // a barra de rolagem: o clique cai à direita do conteúdo
              const el = e.currentTarget;
              if (e.clientX > el.getBoundingClientRect().left + el.clientWidth) soltar();
            }}
            tabIndex={0}
          >
            {chat.conversa.map((m, k) => (
              <MensagemDoChat key={k} m={m} />
            ))}
          </div>
        </section>
      ) : null}
      {sugestoes ? (
        <div className="chat-sug" id="chat-sug" onMouseDown={(e) => e.preventDefault()}>
          <div className="chat-sug-t">
            Skills<small>rodam no {chat.nomeDoModelo()}, o modelo escolhido aqui</small>
          </div>
          {sugestoes.length ? (
            sugestoes.map((sk, k) => (
              <button type="button" key={sk.nome} className={k === focoSug ? "foco" : undefined} onClick={() => completar(k)}>
                <Ic n="zap" />
                <span>
                  <code>{sk.nome}</code> {sk.desc || ""}
                </span>
              </button>
            ))
          ) : (
            <p className="p suave" style={{ padding: "8px 10px" }}>
              Nenhuma skill com esse nome.
            </p>
          )}
          <div className="chat-sug-pe">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> escolher
            </span>
            <span>
              <kbd>Enter</kbd> ou <kbd>Tab</kbd> completar
            </span>
            <span>
              <kbd>Esc</kbd> fechar
            </span>
          </div>
        </div>
      ) : null}
      {chat.anexos.length ? (
        <div className="chat-anexos" id="chat-anexos">
          {chat.anexos.map((a, k) => (
            <span key={k} className={`chat-anexo ${a.tipo}`}>
              {a.url ? <img src={a.url} alt="" /> : <Ic n={TIPO_IC[a.tipo] || "file"} />}
              <span>
                <b>{a.nome}</b>
                <small>{a.info}</small>
              </span>
              <button type="button" title="Tirar" onClick={() => tirarAnexo(k)}>
                <Ic n="x" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {menuMais ? (
        <div className="menu" style={{ position: "absolute", bottom: 54, left: 0, zIndex: 90 }} onMouseLeave={() => setMenuMais(false)}>
          <button
            onClick={() => {
              setMenuMais(false);
              if (arquivo.current) {
                arquivo.current.accept = ".pdf,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.json";
                arquivo.current.click();
              }
            }}
          >
            <Ic n="fileup" />
            Arquivos
          </button>
          <button
            onClick={() => {
              setMenuMais(false);
              if (arquivo.current) {
                arquivo.current.accept = "image/*";
                arquivo.current.click();
              }
            }}
          >
            <Ic n="image" />
            Imagens
          </button>
          <button onClick={() => (setMenuMais(false), setJanelaNota(true))}>
            <Ic n="book" />
            Memória
          </button>
        </div>
      ) : null}
      <form className="chat-barra" id="chat-form" autoComplete="off" onSubmit={enviar}>
        <button type="button" className="btn-ic nu chat-mais" id="chat-mais" title="Anexar: arquivos, imagens ou uma nota da Memória" onClick={() => setMenuMais((v) => !v)}>
          <Ic n="plus" />
        </button>
        <button
          type="button"
          className="chat-ctx"
          id="chat-ctx"
          title={chat.comTela ? `O Claude vê esta tela (${contexto}) e o LifeOS inteiro. Clique para tirar a tela.` : "O Claude vê só o LifeOS inteiro. Clique para pôr esta tela de volta."}
          onClick={() => {
            chat.comTela = !chat.comTela;
            chat.mudou();
            entrada.current?.focus();
          }}
        >
          {chat.comTela ? (
            <>
              <Ic n="olho" />
              <span>{contexto}</span>
              <i title="Tirar esta tela do contexto">
                <Ic n="x" />
              </i>
            </>
          ) : (
            <>
              <Ic n="globe" />
              <span>LifeOS inteiro</span>
            </>
          )}
        </button>
        <input
          id="chat-in"
          ref={entrada}
          placeholder={celular || !(foco || painelAberto) ? "Pergunte ao Claude…" : "Pergunte ao Claude ou peça algo…"}
          spellCheck={false}
          aria-label="Mensagem para o Claude"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setSugFoco(0);
            setSugFechada(false);
          }}
          onFocus={() => setFoco(true)}
          onBlur={() => setTimeout(() => setFoco(!!document.activeElement?.closest("#chat")), 150)}
          onKeyDown={tecla}
          onClick={() => {
            if (temConversa && !chat.aberto) {
              chat.aberto = true;
              chat.mudou();
            }
          }}
          onPaste={(e) => {
            const fs = [...(e.clipboardData?.files || [])];
            if (fs.length) {
              e.preventDefault();
              anexarArquivos(fs);
            }
          }}
        />
        <span className="chat-grava" id="chat-grava" hidden={!vozAtiva} data-voz={voz.estado}>
          <i />
          <b id="chat-grava-t">{mmss(tempo)}</b>
          <span className="chat-onda">
            {Array.from({ length: 14 }, (_, k) => (
              <em key={k} style={voz.estado === "gravando" ? { height: `${Math.round(3 + Math.min(1, (onda[k] ?? 0) * 4) * 14)}px` } : undefined} />
            ))}
          </span>
          <span id="chat-grava-txt">{voz.estado === "gravando" ? (doModelo ? `gravando · ${doModelo}` : "gravando · clique no microfone (ou Enter) para transcrever") : doModelo || "transcrevendo…"}</span>
        </span>
        <button
          type="button"
          className={["btn-ic nu chat-mic", voz.bloqueado && !vozAtiva && "bloqueado", sit.estado === "erro" && !vozAtiva && "erro"].filter(Boolean).join(" ")}
          id="chat-mic"
          title={tituloMic}
          data-pct={baixando && pct !== null && !vozAtiva ? `${pct}%` : ""}
          disabled={voz.estado === "transcrevendo"}
          onClick={clicarMic}
        >
          <Ic n={voz.estado === "gravando" ? "pausa" : voz.estado === "transcrevendo" ? "giro" : "mic"} className={voz.estado === "transcrevendo" ? "gira" : undefined} />
        </button>
        <button type="button" className="chat-modelo" id="chat-modelo" title="Modelo deste pedido" onClick={() => (chat.trocarModelo(), entrada.current?.focus())}>
          {chat.nomeDoModelo()}
        </button>
        <kbd className="chat-kbd">/</kbd>
        {mostrarParar ? (
          <button
            type="button"
            className="btn-ic chat-env chat-parar"
            id="chat-parar"
            title="Parar a resposta (cancela a execução)"
            onClick={() => {
              if (rodando?.exec) chat.cancelar(rodando.exec);
              entrada.current?.focus();
            }}
          >
            <Ic n="parc" />
          </button>
        ) : (
          <button className="btn-ic chat-env" id="chat-env" title="Enviar">
            <Ic n="send" />
          </button>
        )}
        <button type="button" className="btn-ic nu chat-min" id="chat-min" title="Minimizar o chat" onClick={() => (entrada.current?.blur(), chat.minimizar(true))}>
          <Ic n="minus" />
        </button>
        <input
          type="file"
          id="chat-arq"
          ref={arquivo}
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) anexarArquivos(e.target.files);
            e.target.value = "";
          }}
        />
      </form>
      <Janela
        aberta={janelaNota}
        titulo="Anexar uma nota da Memória"
        aoFechar={() => setJanelaNota(false)}
        rodape={
          <>
            <button className="btn" onClick={() => setJanelaNota(false)}>
              Cancelar
            </button>
            <button className="btn pri" id="chat-nota-ok" onClick={anexarNota}>
              Anexar
            </button>
          </>
        }
      >
        <input
          className="entrada"
          id="chat-nota"
          list="chat-notas"
          placeholder="Comece a digitar o nome da nota"
          autoComplete="off"
          autoFocus
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              anexarNota();
            }
          }}
        />
        <datalist id="chat-notas">
          {notas.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Janela>
    </div>
  );
}

function MensagemDoChat({ m }: { m: Mensagem }) {
  if (m.quem === "v") {
    return (
      <div className="chat-m eu">
        {m.anexos?.length ? (
          <div className="chat-m-anexos">
            {m.anexos.map((a, k) =>
              a.url ? (
                <img key={k} src={a.url} alt={a.nome} title={a.nome} />
              ) : (
                <span key={k}>
                  <Ic n={TIPO_IC[a.tipo] || "file"} />
                  {a.nome}
                </span>
              ),
            )}
          </div>
        ) : null}
        {m.txt ? <div>{m.txt}</div> : null}
        {m.ctx ? (
          <small>
            <Ic n="olho" />
            {m.ctx}
          </small>
        ) : null}
      </div>
    );
  }
  if (m.tipo === "pronto") {
    return (
      <div className="chat-m claude">
        <span className="avatar p claude">
          <Ic n="sparkle" />
        </span>
        <div>
          Pronto: <b>{m.titulo}</b>. {m.resumo}
          <a className="chat-card" href={`#/entregas/${encodeURIComponent(m.id)}`}>
            <Ic n="box" />
            <span>Abrir o resultado</span>
            <Ic n="chevright" />
          </a>
        </div>
      </div>
    );
  }
  return <RespostaDoClaude id={m.exec} r={m.run} comAnexos={m.comAnexos} m={m} />;
}

function RespostaDoClaude({ id, r, comAnexos, m }: { id: string | null; r: Run; comAnexos: boolean; m: Extract<Mensagem, { tipo: "exec" }> }) {
  const fim = terminal(r.estado);
  const qs = r.pergunta ? perguntasDe(r.pergunta.perguntas) : [];
  const multi = qs.some((q) => q.multiSelect);
  const fala =
    r.estado === "enviando"
      ? comAnexos
        ? "enviando os anexos…"
        : "enviando…"
      : r.estado === "fila"
        ? r.espera === "anterior"
          ? "na fila: esperando a anterior terminar…"
          : r.espera === "compacto"
            ? "na fila: esperando a conversa ser compactada…"
            : "na fila: outras duas execuções estão rodando…"
        : r.estado === "aguardando"
          ? "esperando o seu ok…"
          : "pensando…";
  const vis = r.etapas.slice(-6);
  const fora = r.etapas.length - vis.length;
  const enc = id ? encodeURIComponent(id) : "";
  return (
    <div className="chat-m claude" data-exec={id || ""}>
      <span className="avatar p claude">
        <Ic n="sparkle" />
      </span>
      <div>
        {r.texto ? (
          <div className="chat-texto" dangerouslySetInnerHTML={{ __html: mdSeguro(r.texto) }} />
        ) : fim && r.estado === "feito" && r.fimTexto && !r.entrega ? (
          <div className="chat-texto" dangerouslySetInnerHTML={{ __html: mdSeguro(r.fimTexto) }} />
        ) : !fim && !r.pergunta ? (
          <span className="chat-pensa">
            <Ic n="giro" className="gira" />
            {fala}
          </span>
        ) : null}
        {r.respostas.map((x, k) => (
          <p className="chat-respondeu" key={k}>
            <Ic n="check" />
            você respondeu: <b>{x}</b>
          </p>
        ))}
        {r.pergunta ? (
          <div className="chat-pergunta">
            {qs.map((q, i) => (
              <div className="chat-perg" key={i}>
                {q.header ? <small>{q.header}</small> : null}
                <b>{q.question}</b>
                <div className="chat-opcoes">
                  {q.options.map((o, j) => (
                    <button
                      type="button"
                      key={j}
                      className={`btn p ${(r.escolhas[i] || []).includes(o.label) ? "on" : ""}`}
                      title={o.description || undefined}
                      disabled={r.respondendo}
                      onClick={() => chat.escolher(m, i, j)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {multi ? (
              <button type="button" className="btn p pri" disabled={r.respondendo} onClick={() => chat.confirmarEscolhas(m)}>
                <Ic n="send" />
                Responder
              </button>
            ) : null}
            <small className="suave">{r.respondendo ? "mandando a sua resposta…" : "ou escreva a resposta na barra e aperte Enter"}</small>
          </div>
        ) : null}
        {r.etapas.length ? (
          <div className="chat-etapas" title="As etapas desta execução">
            {fora ? <span className="chat-etapa">+{fora}</span> : null}
            {vis.map((e) => {
              const [ic, cls] = IC_ETAPA[e.estado] || IC_ETAPA.fila!;
              return (
                <span className={`chat-etapa ${e.estado}`} key={e.id}>
                  <Ic n={ic} className={cls || undefined} />
                  {e.nome}
                </span>
              );
            })}
          </div>
        ) : null}
        {r.aprovacao ? (
          <p className="chat-parou">
            <Ic n="relc" />
            Parou para o seu ok: <b>{r.aprovacao}</b> <a href={`#/aprovacoes/${enc}`}>Abrir em Aprovações</a>
          </p>
        ) : null}
        {r.estado === "erro" ? (
          <p className="chat-erro">
            <Ic n="xc" />
            Não deu certo: {r.erro || "a execução falhou."}
          </p>
        ) : null}
        {r.estado === "cancelado" ? (
          <p className="chat-parou">
            <Ic n="parc" />
            Parado. Nada mais foi feito.
          </p>
        ) : null}
        {r.estado === "interrompida" ? (
          <p className="chat-erro">
            <Ic n="parc" />
            A ponte reiniciou no meio desta execução. <a href={`#/atividade/${enc}`}>Ver a execução</a>
          </p>
        ) : null}
        {id && !fim && r.estado !== "enviando" ? (
          <div className="chat-rodape">
            <button type="button" className="btn p chat-parar-m" onClick={() => chat.cancelar(id)}>
              <Ic n="parc" />
              Parar
            </button>
            <a href={`#/atividade/${enc}`}>ver a execução</a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
