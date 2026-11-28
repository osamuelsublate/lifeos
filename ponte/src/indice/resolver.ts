import { posix } from "node:path";
import { chaveDaNota, ultimoPedaco } from "./ler.ts";

/**
 * Resolve uma `[[ligação]]` para o caminho de uma nota, como o Obsidian:
 *
 * 1. o caminho a partir da raiz (`[[pessoas/ana]]`, com ou sem `.md`; `./` e `../` já vêm resolvidos na chave);
 * 2. o caminho relativo à pasta de quem liga (`[[reunioes/retro]]` dentro de `trabalho/`);
 * 3. o fim de um caminho (`[[reunioes/retro]]` acha `trabalho/reunioes/retro.md`);
 * 4. só o nome, sem pasta (`[[ana]]`): havendo mais de uma, a de caminho mais curto.
 *
 * Sem diferença de maiúsculas. Fica em memória e acompanha cada nota que entra ou sai.
 */
export class Resolvedor {
  private porChave = new Map<string, Set<string>>();
  private porNome = new Map<string, Set<string>>();

  adicionar(caminho: string) {
    const chave = chaveDaNota(caminho);
    pegar(this.porChave, chave).add(caminho);
    pegar(this.porNome, ultimoPedaco(chave)).add(caminho);
  }

  remover(caminho: string) {
    const chave = chaveDaNota(caminho);
    this.porChave.get(chave)?.delete(caminho);
    this.porNome.get(ultimoPedaco(chave))?.delete(caminho);
  }

  limpar() {
    this.porChave.clear();
    this.porNome.clear();
  }

  resolver(de: string, chave: string): string | null {
    if (!chave) return null;
    const exata = this.porChave.get(chave);
    if (exata?.size) return escolher(exata);
    if (!chave.includes("/")) {
      const nome = this.porNome.get(chave);
      return nome?.size ? escolher(nome) : null;
    }
    const pasta = posix.dirname(de).toLowerCase();
    if (pasta !== ".") {
      const relativa = this.porChave.get(posix.normalize(posix.join(pasta, chave)));
      if (relativa?.size) return escolher(relativa);
    }
    const candidatos = [...(this.porNome.get(ultimoPedaco(chave)) ?? [])].filter((c) => chaveDaNota(c).endsWith("/" + chave));
    return candidatos.length ? escolher(candidatos) : null;
  }
}

function pegar(m: Map<string, Set<string>>, k: string): Set<string> {
  let s = m.get(k);
  if (!s) m.set(k, (s = new Set()));
  return s;
}

/** O caminho mais curto; no empate, a ordem alfabética (para dar sempre o mesmo resultado). */
function escolher(cs: Iterable<string>): string {
  let melhor: string | null = null;
  for (const c of cs) if (melhor === null || c.length < melhor.length || (c.length === melhor.length && c < melhor)) melhor = c;
  return melhor!;
}
