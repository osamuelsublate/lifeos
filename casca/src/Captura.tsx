// A captura rápida (tecla `c`): joga um texto na caixa de entrada sem decidir onde vai; o Claude sugere o destino depois.
// `POST /api/captura` grava `entrada/<data>-<slug>.md`. Otimista: o aviso sai na hora; se a ponte recusar, o aviso de
// erro traz o texto de volta para a janela.
import { Janela, useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState } from "react";
import { ponte } from "./ponte.ts";

let abrirFora: (inicial?: string) => void = () => {};
/** Abre a janela "Capturar" (com um texto inicial, se vier). */
export const abrirCaptura = (inicial = "") => abrirFora(inicial);

export function Captura() {
  const avisar = useAvisos();
  const [aberta, setAberta] = useState(false);
  const [texto, setTexto] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    abrirFora = (inicial = "") => {
      setTexto(inicial);
      setAberta(true);
    };
    return () => {
      abrirFora = () => {};
    };
  }, []);
  useEffect(() => {
    if (aberta) setTimeout(() => campo.current?.focus(), 0);
  }, [aberta]);

  const guardar = () => {
    const v = texto.trim();
    if (!v) {
      campo.current?.focus();
      return;
    }
    setAberta(false);
    avisar(
      <>
        Guardado na caixa de entrada. <a href="#/memoria/entrada">Abrir</a>
      </>,
    );
    ponte.post("/api/captura", { texto: v, origem: "captura" }).catch((e: Error) =>
      avisar(<>A captura não foi guardada: {e.message}</>, {
        erro: true,
        duracao: 8000,
        acao: (
          <button type="button" className="btn p" data-recapturar="" onClick={() => abrirCaptura(v)}>
            Tentar de novo
          </button>
        ),
      }),
    );
  };

  return (
    <Janela
      aberta={aberta}
      titulo={
        <span className="captura">
          <b>Capturar</b> <span className="suave p">vai para a caixa de entrada; o Claude sugere o destino depois</span>
        </span>
      }
      aoFechar={() => setAberta(false)}
      rodape={
        <>
          <span className="suave p" style={{ marginRight: "auto" }}>
            <kbd>Ctrl</kbd> <kbd>Enter</kbd> guarda
          </span>
          <button type="button" className="btn" onClick={() => setAberta(false)}>
            Cancelar
          </button>
          <button type="button" className="btn pri" id="cap-ok" onClick={guardar}>
            Guardar
          </button>
        </>
      }
    >
      <textarea
        ref={campo}
        className="entrada"
        id="cap-txt"
        rows={4}
        placeholder="Uma ideia, um lembrete, um link, um gasto… escreva sem pensar onde guardar"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            guardar();
          }
        }}
      />
    </Janela>
  );
}
