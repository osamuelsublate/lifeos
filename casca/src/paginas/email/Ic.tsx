import { DESENHOS as DA_CASCA } from "../../desenhos.ts";
import { DESENHOS } from "./desenhos.ts";

/** Um ícone de linha do LifeOS (os do E-mail e, faltando, os da casca). Os desenhos são constantes do código. */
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
      dangerouslySetInnerHTML={{ __html: DESENHOS[n] ?? DA_CASCA[n] ?? DA_CASCA.hex ?? "" }}
    />
  );
}
