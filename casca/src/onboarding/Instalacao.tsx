// O assistente da primeira vez (docs/onboarding.md, docs/instalacao.md): sem cofre escolhido, a casca abre esta
// janela antes das boas-vindas.
//
// 1. Claude Code: a versão e o login (`GET /api/motor`, que roda `claude --version` e `claude auth status`, sem chamar
//    o modelo). Sem login, diz o comando; o cofre de demonstração funciona sem ele (motor simulado).
// 2. A pasta: padrão `~/lifeos`. Se já tem notas (um cofre do Obsidian), a ponte adota sem apagar nada.
// 3. Começar com: cofre vazio ou de demonstração.
// 4. Google e Gmail: opcionais, pelos conectores da conta do claude.ai (Configurações → Conectores, depois).
//
// Criar é `POST /api/instalacao` (tipo A, sem o Claude). Pronto, a página recarrega e abre as boas-vindas.
import { useAvisos } from "@lifeos/ui";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ic } from "../icones.tsx";
import { ponte } from "../ponte.ts";

const PADRAO = "~/lifeos";

interface Inst {
  configurado?: boolean;
  origem?: string;
  pasta?: string;
  demonstracao?: boolean;
  git?: { disponivel?: boolean };
}

export function Instalacao() {
  const avisar = useAvisos();
  const [inst, setInst] = useState<Inst | null>(null);
  const [aberta, setAberta] = useState(false);
  const [pasta, setPasta] = useState(PADRAO);
  const [comeco, setComeco] = useState<"vazio" | "demonstracao">("vazio");
  const [claude, setClaude] = useState<{ tipo: "ok" | "atencao" | "erro" | "conferindo"; versao?: string; metodo?: string }>({ tipo: "conferindo" });
  const [erro, setErro] = useState("");
  const [criando, setCriando] = useState(false);

  useEffect(() => {
    if (!ponte.ligada) return;
    let vivo = true;
    ponte.get<Inst>("/api/instalacao").then(
      (i) => {
        if (!vivo || !i || i.configurado) return;
        setInst(i);
        setPasta(i.origem === "variavel" ? String(i.pasta || PADRAO) : PADRAO);
        setAberta(true);
        ponte.get("/api/motor").then(
          (m) => {
            const c = m?.claude;
            if (!vivo) return;
            if (!c?.versao) setClaude({ tipo: "erro" });
            else setClaude({ tipo: c.login?.presente ? "ok" : "atencao", versao: String(c.versao), metodo: c.login?.metodo ? String(c.login.metodo) : undefined });
          },
          () => vivo && setClaude({ tipo: "erro", versao: "?" }),
        );
      },
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, []);

  if (!aberta || !inst) return null;
  const fixa = inst.origem === "variavel"; // LIFEOS_COFRE manda na pasta
  const git = !!inst.git?.disponivel;

  const criar = async () => {
    const p = pasta.trim();
    if (!p) {
      setErro("Escolha a pasta do cofre.");
      return;
    }
    setErro("");
    setCriando(true);
    try {
      const r = await ponte.post<{ pasta: string }>("/api/instalacao", { pasta: p, comeco });
      avisar(
        <>
          Cofre pronto em <code>{r?.pasta}</code>. Abrindo…
        </>,
        { duracao: 3000 },
      );
      setTimeout(() => location.reload(), 900);
    } catch (e: any) {
      setErro(e?.message || "A ponte recusou.");
      setCriando(false);
    }
  };

  return createPortal(
    <div className="veu">
      <div className="janela g" role="dialog" aria-modal="true" aria-label="Primeira vez no LifeOS">
        <div className="janela-cab">
          <Ic n="home" />
          Primeira vez no LifeOS
        </div>
        <div className="janela-corpo instalacao" style={{ display: "grid", gap: 16 }}>
          <p className="p">O LifeOS guarda tudo numa pasta sua (o cofre): notas em Markdown, com git. O Claude Code trabalha nela quando você pede ou numa rotina.</p>
          <section>
            <h4 style={{ margin: "0 0 6px" }}>1. Claude Code</h4>
            <div id="ins-claude" className="p suave">
              {claude.tipo === "conferindo" ? (
                "Conferindo…"
              ) : claude.tipo === "ok" ? (
                <>
                  <Ic n="check" className="st feito" /> Claude Code {claude.versao}, com login{claude.metodo ? ` (${claude.metodo})` : ""}.
                </>
              ) : claude.tipo === "atencao" ? (
                <>
                  <Ic n="info" className="st atencao" /> Claude Code {claude.versao}, <b>sem login</b>. No terminal, rode <code>claude auth login</code> e entre com a sua conta (o passo a passo está em <code>docs/instalacao.md</code>). O cofre de demonstração funciona sem login.
                </>
              ) : claude.versao === "?" ? (
                "Não deu para conferir o Claude Code agora. Dá para seguir e ver depois em Configurações → Servidor local."
              ) : (
                <>
                  <Ic n="info" className="st atencao" /> Não achei o Claude Code. Rode <code>npm install</code> de novo na pasta do LifeOS (o pacote do SDK traz o Claude Code).
                </>
              )}
            </div>
          </section>
          <section>
            <h4 style={{ margin: "0 0 6px" }}>2. A pasta do cofre</h4>
            <input className="entrada" id="ins-pasta" value={pasta} readOnly={fixa} title={fixa ? "Fixada pela variável LIFEOS_COFRE" : undefined} aria-label="A pasta do cofre" onChange={(e) => setPasta(e.target.value)} />
            <p className="p suave" style={{ margin: "6px 0 0" }}>
              {fixa ? (
                <>
                  Fixada pela variável <code>LIFEOS_COFRE</code>.
                </>
              ) : (
                <>
                  Se a pasta já tiver notas (um cofre do Obsidian, por exemplo), o LifeOS acrescenta só <code>CLAUDE.md</code>, <code>.claude/</code> e <code>.lifeos/</code>, sem apagar nada.
                </>
              )}
            </p>
            <p className="p suave" style={{ margin: "6px 0 0" }}>
              Ao criar, o LifeOS marca esta pasta como confiável no Claude Code (o mesmo que aceitar o aviso “Do you trust the files in this folder?” do <code>claude</code>), para ele usar as permissões do cofre.
            </p>
          </section>
          <section>
            <h4 style={{ margin: "0 0 6px" }}>3. Começar com</h4>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 6 }}>
              <input type="radio" name="ins-comeco" value="vazio" checked={comeco === "vazio"} onChange={() => setComeco("vazio")} />
              <span>
                <b>Cofre vazio</b>
                <br />
                <span className="p suave">
                  Só o modelo: as skills, as rotinas sugeridas (pausadas) e as pastas com o seu <code>CLAUDE.md</code>.
                </span>
              </span>
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <input type="radio" name="ins-comeco" value="demonstracao" disabled={!inst.demonstracao} checked={comeco === "demonstracao"} onChange={() => setComeco("demonstracao")} />
              <span>
                <b>Cofre de demonstração</b>
                <br />
                <span className="p suave">Os dados de exemplo, com as datas trazidas para hoje, e o motor simulado: nada vai ao Claude. A pasta precisa estar vazia.</span>
              </span>
            </label>
          </section>
          <section>
            <h4 style={{ margin: "0 0 6px" }}>4. Google Agenda e Gmail (opcional)</h4>
            <p className="p suave" style={{ margin: 0 }}>
              Vêm dos conectores da sua conta do claude.ai, não de uma senha guardada aqui. Depois, em Configurações → Conectores.
            </p>
          </section>
          {git ? null : (
            <div className="aviso perigo">
              <Ic n="info" className="st perigo" />
              <div>O git não foi encontrado. Instale o git e recarregue a página.</div>
            </div>
          )}
          {erro ? (
            <div id="ins-erro" className="aviso perigo">
              {erro}
            </div>
          ) : null}
        </div>
        <div className="janela-pe">
          <button className="btn" title="Fechar e olhar o painel sem cofre" onClick={() => setAberta(false)}>
            Depois
          </button>
          <span style={{ marginLeft: "auto" }} />
          <button className="btn pri" id="ins-criar" disabled={!git || criando} onClick={() => void criar()}>
            {criando ? (comeco === "demonstracao" ? "Gerando a demonstração…" : "Criando…") : "Criar o cofre"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
