// O comando do "como" do Docker (onda 8.1): a ponte manda o que fazer por extenso (`docker.ts`, as mensagens da 8.2) e a
// casca mostra o comando à parte, para copiar. Puro (sem navegador), para o teste.

/** O comando que o "como" pede para rodar (`sudo usermod -aG docker $USER`), se houver. */
export function comandoDoComo(como: string): string | null {
  const m = /\((?:ou rode )?(sudo [^)]+)\)/.exec(como) || /\b(sudo [^,;.()]+)/.exec(como);
  return m ? m[1]!.replace(/\s+no WSL$/, "").trim() : null;
}
