// Configurações na casca: cada seção lê `GET /api/config/<seção>` e grava com `PUT`, de forma otimista (a tela muda na
// hora; se a ponte recusar, volta e mostra o motivo). A fatia `config` do `GET /api/estado` traz o que vale logo ao
// abrir: o movimento das cenas 3D e o modelo padrão do chat.
import { chat } from "../../chat/estado.ts";
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

const CACHE = new Map<string, any>();

/** O movimento das cenas 3D: `<html data-movimento="parado">` (o 3D relê o atributo sozinho). */
export function aplicarMovimento(a: any) {
  if (!a || typeof a !== "object") return;
  if (a.movimento === false) document.documentElement.dataset.movimento = "parado";
  else delete document.documentElement.dataset.movimento;
}

// Ao hidratar, a aparência guardada vale em todas as telas (e não só depois de abrir Configurações); uma mudança feita
// em outra aba chega pelo SSE.
let ligado = false;
loja.em("muda", () => {
  if (ligado || !loja.estado) return;
  ligado = true;
  aplicarMovimento(loja.estado?.config?.aparencia);
  ponte.em("muda", (m) => {
    if (m?.recurso !== "config" || !m.id) return;
    CACHE.delete(m.id);
    if (m.id === "aparencia") {
      aplicarMovimento(m.dado);
      atualizarEstado("aparencia", m.dado);
    }
    if (m.id === "modelos" && m.dado?.padrao) atualizarEstado("modelos", { padrao: m.dado.padrao });
  });
});

/**
 * Guarda na fatia `config` da loja o que as outras telas leem (o chat lê `config.modelos.padrao`). Antes de a loja
 * hidratar (o primeiro `GET /api/estado` pode demorar), espera por ela: o valor gravado é o mais novo.
 */
export function atualizarEstado(secao: string, dado: any) {
  if (!dado || typeof dado !== "object") return;
  const aplicar = () => {
    if (!loja.estado) return;
    const c = (loja.estado.config ||= {});
    c[secao] = { ...(c[secao] || {}), ...dado };
    if (secao === "modelos") chat.mudou(); // o botão do modelo no chat redesenha
  };
  if (loja.estado) aplicar();
  else void loja.hidratada().then(aplicar);
}

/** Lê uma seção (`geral`, `aparencia`, `notificacoes`, `permissoes`, `modelos`, `uso`). */
export async function ler(secao: string, { fresco = false } = {}) {
  if (!fresco && CACHE.has(secao)) return CACHE.get(secao);
  const v = await ponte.get(`/api/config/${secao}`);
  CACHE.set(secao, v);
  return v;
}
/** Grava campos de uma seção; devolve a seção como a ponte guardou. */
export async function gravar(secao: string, campos: Record<string, unknown>) {
  const v = await ponte.put(`/api/config/${secao}`, campos);
  CACHE.set(secao, v);
  if (secao === "aparencia") atualizarEstado("aparencia", v);
  if (secao === "modelos" && v?.padrao) atualizarEstado("modelos", { padrao: v.padrao });
  if (secao === "geral" && v) atualizarEstado("geral", { nome: v.nome, chama: v.chama, idioma: v.idioma, semana: v.semana });
  return v;
}
export const servidor = () => ponte.get("/api/servidor?claude=0");
export const motor = () => ponte.get("/api/motor");
export const trocarMotor = (m: string) => ponte.post("/api/servidor/motor", { motor: m });
export const reindexar = () => ponte.post("/api/servidor/reindexar", {});
export const perigo = (corpo: Record<string, unknown>) => ponte.post("/api/servidor/perigo", corpo);
export const conectores = () => ponte.get("/api/conectores");
export const ligarConector = (id: string, ligado: boolean) => ponte.post(`/api/conectores/${encodeURIComponent(id)}/ligar`, { ligado });
export const relerConectores = () => ponte.post("/api/motor/conectores", {});
export const notificacaoDeTeste = () => ponte.post("/api/notificacoes/teste", {});
export const dominioDoTunel = (dominio: string | null) => ponte.post("/api/servidor/dominio", { dominio });
export const pausarRotina = (id: string) => ponte.post(`/api/rotinas/${encodeURIComponent(id)}/pausar`, {});
