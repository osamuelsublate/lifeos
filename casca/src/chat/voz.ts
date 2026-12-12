// O microfone do chat: grava no navegador (WAV 16 kHz) com o gravador de front/assets/clientes/voz.js e transcreve na
// ponte (`POST /api/voz/transcrever`, o Whisper local). O texto entra na barra para você revisar: nada é enviado
// sozinho. A situação do modelo de voz vem do estado e do SSE da própria casca (sem abrir outra conexão).
import { loja } from "../loja.ts";
import { ponte } from "../ponte.ts";

export type EstadoDaVoz = "repouso" | "gravando" | "transcrevendo";
interface Gravador {
  iniciar(): Promise<void>;
  parar(): Promise<{ texto?: string } | null>;
  cancelar(): void;
  readonly segundos: number;
  readonly niveis: number[];
}
interface Situacao {
  estado?: string;
  progresso?: number;
  baixado?: boolean;
  tamanhoMB?: number;
  erro?: string;
}

export const voz = {
  estado: "repouso" as EstadoDaVoz,
  sit: null as Situacao | null,
  bloqueado: false,
  avisou: false,
  g: null as Gravador | null,
  mod: null as any,
  aoMudar: null as null | (() => void),
};
const mudar = () => voz.aoMudar?.();

// o caminho é montado em tempo de execução: é um módulo da casca de hoje, servido pela ponte (fora do build da casca)
const MODULO_DA_VOZ = ["", "assets", "clientes", "voz.js"].join("/");

export async function ligarVoz(aoLimite: () => void) {
  try {
    voz.mod = await import(/* @vite-ignore */ MODULO_DA_VOZ);
    voz.g = voz.mod.gravador({ aoLimite });
    ponte.em("muda", (m) => {
      if (m?.recurso === "voz" && m.dado) {
        voz.sit = m.dado;
        mudar();
      }
    });
    voz.sit = loja.estado?.voz || (await ponte.get("/api/voz").catch(() => null));
    voz.bloqueado = (await voz.mod.permissaoDoMicrofone()) === "denied";
  } catch (e) {
    console.warn("[voz]", e);
  }
  mudar();
}

/** Começa a gravar. Devolve a mensagem de erro (para o aviso), ou nada. */
export async function comecar(avisar: (msg: string, erro?: boolean) => void) {
  if (!voz.g) {
    avisar("A voz ainda está carregando. Tente de novo em instantes.");
    return;
  }
  const sit = voz.sit;
  if (!sit || sit.estado === "desligado" || sit.estado === "erro") {
    if (sit && !sit.baixado && !voz.avisou) {
      voz.avisou = true;
      avisar(`Baixando o modelo de voz (~${sit.tamanhoMB ?? "?"} MB), só desta vez.`);
    }
    ponte
      .post("/api/voz/preparar")
      .then((s) => {
        if (s) {
          voz.sit = s;
          mudar();
        }
      })
      .catch(() => {});
  }
  try {
    await voz.g.iniciar();
    voz.bloqueado = false;
    voz.estado = "gravando";
  } catch (e: any) {
    if (e?.codigo === "sem_permissao") voz.bloqueado = true;
    voz.estado = "repouso";
    avisar(e?.message || "Não deu para abrir o microfone.", true);
  }
  mudar();
}

/** Para e transcreve. Devolve o texto transcrito (ou vazio). */
export async function transcrever(avisar: (msg: string, erro?: boolean) => void): Promise<string> {
  if (voz.estado !== "gravando" || !voz.g) return "";
  voz.estado = "transcrevendo";
  mudar();
  try {
    const r = await voz.g.parar();
    const t = String(r?.texto || "").trim();
    if (!t) avisar("Não ouvi nada no áudio.");
    return t;
  } catch (e: any) {
    if (e?.codigo === "voz_indisponivel" || e?.status === 503) voz.sit = { ...(voz.sit || {}), estado: "erro", erro: e.message };
    avisar(e?.message || "A transcrição falhou.", e?.codigo !== "curto_demais");
    return "";
  } finally {
    voz.estado = "repouso";
    mudar();
  }
}

export function cancelarVoz() {
  if (voz.estado !== "gravando") return;
  voz.g?.cancelar();
  voz.estado = "repouso";
  mudar();
}
