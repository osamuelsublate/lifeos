import type { ReactNode } from "react";

/** Os ícones de linha do LifeOS (viewBox 24, traço 1.9, cantos redondos), os mesmos desenhos de icons.js. da casca antiga */
const DESENHOS = {
  giro: (
    <>
      <path d="M12 3a9 9 0 1 0 9 9" />
      <path d="M12 3a9 9 0 0 1 9 9" opacity=".25" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6 6 18" />,
  inbox: (
    <>
      <path d="M3 13.5 5.5 5h13L21 13.5V19H3z" />
      <path d="M3 13.5h5.5a3.5 3.5 0 0 0 7 0H21" />
    </>
  ),
  xc: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  okc: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16.2 9.5" />
    </>
  ),
  info: <path d="M12 11v5.5M12 7.8v.4" />,
  refresh: (
    <>
      <path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9" />
      <path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2" />
    </>
  ),
  sparkle: <path d="M12 3c.5 4.5 2.5 6.5 9 9-6.5 2.5-8.5 4.5-9 9-.5-4.5-2.5-6.5-9-9 6.5-2.5 8.5-4.5 9-9Z" />,
} satisfies Record<string, ReactNode>;

export type NomeDoIcone = keyof typeof DESENHOS;

export function Icone({ nome, className }: { nome: NomeDoIcone; className?: string }) {
  return (
    <svg className={className ? `ic ${className}` : "ic"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {nome === "info" ? <circle cx="12" cy="12" r="8.5" /> : null}
      {DESENHOS[nome]}
    </svg>
  );
}
