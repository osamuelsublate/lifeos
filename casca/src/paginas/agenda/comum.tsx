// Peças pequenas da Agenda: o ícone, o menu suspenso (as mesmas classes `.menu` da casca), o mês pequeno e a paleta.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DESENHOS } from "../../desenhos.ts";
import { DESENHOS_DA_AGENDA } from "./desenhos.ts";
import { CORES, DIAS, MES_CHEIO, cap, dataCheia, deParts, hoje, partes } from "./modelo.ts";

/** Um ícone de linha. Os desenhos são constantes do código (nunca texto de fora). */
export function Ic({ n, className }: { n: string; className?: string }) {
  return (
    <svg
      className={className ? `ic ${className}` : "ic"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: DESENHOS_DA_AGENDA[n] ?? DESENHOS[n] ?? DESENHOS_DA_AGENDA.hex ?? DESENHOS.hex ?? "" }}
    />
  );
}

export interface EstadoDoMenu {
  ancora: HTMLElement;
  conteudo: ReactNode;
  esquerda?: boolean;
  largura?: number;
}

/** O menu suspenso ancorado num botão: fecha ao clicar fora, com Esc e depois de escolher um item. */
export function Menu({ menu, aoFechar }: { menu: EstadoDoMenu | null; aoFechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
  useLayoutEffect(() => {
    if (!menu) return;
    const r = menu.ancora.getBoundingClientRect();
    const alto = ref.current?.offsetHeight ?? 0;
    const top = r.bottom + 6 + alto > innerHeight - 8 ? Math.max(8, r.top - 6 - alto) : r.bottom + 6;
    setPos(menu.esquerda ? { top, left: Math.min(r.left, innerWidth - (menu.largura ?? 240) - 8) } : { top, right: Math.max(8, innerWidth - r.right) });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !menu.ancora.contains(t)) aoFechar();
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [menu, aoFechar]);
  if (!menu) return null;
  return createPortal(
    <div
      ref={ref}
      className="menu agd-menu"
      role="menu"
      style={{ top: pos.top, left: pos.left, right: pos.right, width: menu.largura }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button:not([data-fica]), a")) aoFechar();
      }}
    >
      {menu.conteudo}
    </div>,
    document.body,
  );
}

/** Um mês pequeno: a grade de dias (segunda primeiro), com o dia escolhido, hoje e uma marca por dia. */
export function MiniMes({
  ano,
  mes,
  sel = null,
  aoEscolher,
  marca,
  nav,
  titulo = true,
}: {
  ano: number;
  mes: number;
  sel?: number | null;
  aoEscolher?: (d: number) => void;
  marca?: (d: number) => string;
  nav?: ReactNode;
  titulo?: boolean;
}) {
  const H = hoje();
  const p1 = deParts(ano, mes, 1);
  const ult = partes(deParts(ano, mes + 1, 0)).dia;
  const off = (((p1 + 3) % 7) + 7) % 7;
  return (
    <div className="agd-mini">
      {titulo ? (
        <div className="agd-mini-cab">
          <b>
            {cap(MES_CHEIO[mes]!)} {ano}
          </b>
          {nav}
        </div>
      ) : null}
      <div className="agd-mini-g">
        {DIAS.map((x) => (
          <span key={x}>{x[0]}</span>
        ))}
        {Array.from({ length: off }, (_, k) => (
          <i key={"v" + k} />
        ))}
        {Array.from({ length: ult }, (_, k) => {
          const d = p1 + k;
          return (
            <button key={d} type="button" className={[d === H ? "hoje" : "", d === sel ? "sel" : "", marca?.(d) ?? ""].filter(Boolean).join(" ") || undefined} title={dataCheia(d)} onClick={() => aoEscolher?.(d)}>
              {k + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A paleta de 9 cores das listas e agendas. */
export function Cores({ sel, aoEscolher }: { sel: string; aoEscolher: (c: string) => void }) {
  return (
    <div className="agd-cores">
      {CORES.map(([n, c]) => (
        <button key={c} type="button" data-fica="" className={c === sel ? "agd-cor on" : "agd-cor"} style={dc(c)} title={n} aria-label={n} onClick={() => aoEscolher(c)} />
      ))}
    </div>
  );
}

/** "há 3 min", "há 2 h", "há 1 d". */
export const ha = (t: number) => {
  const m = Math.round((Date.now() - t) / 60e3);
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};

/** O texto com **negrito**, *itálico* e `código` (sem HTML cru: escapa antes). */
export function mdSimples(s: string): string {
  const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return esc(s)
    .split("\n")
    .map((l) => (/^- /.test(l) ? `<li>${l.slice(2)}</li>` : l ? `<p>${l}</p>` : ""))
    .join("")
    .replace(/(<li>.*?<\/li>)+/g, (m) => `<ul>${m}</ul>`)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<i>$1</i>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

/** O estilo com a cor da lista ou da agenda (`--dc`). */
export const dc = (c: string, mais: CSSProperties = {}) => ({ "--dc": c, ...mais }) as CSSProperties;
