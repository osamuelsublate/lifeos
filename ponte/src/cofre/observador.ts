import { watch, type FSWatcher } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { ehIgnorado, juntar } from "./caminhos.ts";

/**
 * O observador do cofre: vê o que muda **fora** do app (um editor, um `git pull`, o Claude no terminal).
 *
 * Usa `fs.watch` não recursivo, uma pasta por vez (inotify no Linux e no WSL, FSEvents no macOS), e acrescenta
 * pastas novas conforme aparecem — o mesmo que o chokidar faz por baixo, sem dependência. (O `fs.watch` recursivo do
 * Node 22 no Linux observa cada arquivo por consulta periódica, o que pesa num cofre de milhares de notas.)
 *
 * Ignora `.git/`, `.lixeira/`, `node_modules/` e temporários; agrupa as mudanças por `esperaMs` (debounce).
 * Limite conhecido: pastas do Windows montadas no WSL (`/mnt/c/...`) não avisam mudanças pelo inotify.
 */

export interface MudancaDeFora {
  caminho: string;
  op: "criou" | "mudou" | "removeu";
  mtime: number | null;
}

export interface OpcoesDoObservador {
  raiz: string;
  esperaMs?: number;
  /** Devolve true se a mudança foi feita pela própria ponte (aí não é avisada de novo). */
  foiProprio?: (caminho: string, mtime: number | null) => boolean;
  aoMudar: (mudancas: MudancaDeFora[]) => void | Promise<void>;
  aoFalhar?: (e: unknown) => void;
}

export class Observador {
  private vigias = new Map<string, FSWatcher>();
  private conhecidos = new Set<string>();
  private sujos = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private parado = false;
  private readonly esperaMs: number;
  /** Resolve quando a primeira varredura terminou (os testes esperam por isto). */
  readonly pronto: Promise<void>;

  constructor(private readonly op: OpcoesDoObservador) {
    this.esperaMs = op.esperaMs ?? 150;
    this.pronto = this.vigiar("", false).catch((e) => op.aoFalhar?.(e));
  }

  private abs(rel: string) {
    return rel ? join(this.op.raiz, ...rel.split("/")) : this.op.raiz;
  }

  /** Começa a vigiar uma pasta e as de dentro. `avisar`: os arquivos achados contam como criados (pasta nova). */
  private async vigiar(rel: string, avisar: boolean): Promise<void> {
    if (this.parado || this.vigias.has(rel) || (rel && ehIgnorado(rel))) return;
    let vigia: FSWatcher;
    try {
      vigia = watch(this.abs(rel), { persistent: false }, (_tipo, nome) => {
        if (nome === null || nome === undefined) {
          this.marcar(rel);
          return;
        }
        this.marcar(juntar(rel, String(nome)));
      });
    } catch {
      return; // a pasta sumiu antes de vigiar
    }
    vigia.on("error", () => this.esquecer(rel));
    this.vigias.set(rel, vigia);

    let itens: import("node:fs").Dirent[] = [];
    try {
      itens = await readdir(this.abs(rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const it of itens) {
      const filho = juntar(rel, it.name);
      if (ehIgnorado(filho)) continue;
      if (it.isDirectory()) await this.vigiar(filho, avisar);
      else if (it.isFile()) {
        if (avisar && !this.conhecidos.has(filho)) this.marcar(filho);
        else this.conhecidos.add(filho);
      }
    }
  }

  private esquecer(rel: string) {
    for (const [k, v] of this.vigias) {
      if (k === rel || (rel === "" ? true : k.startsWith(rel + "/"))) {
        v.close();
        this.vigias.delete(k);
      }
    }
  }

  private marcar(rel: string) {
    if (this.parado || ehIgnorado(rel)) return;
    this.sujos.add(rel);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.processar().catch((e) => this.op.aoFalhar?.(e));
    }, this.esperaMs);
    this.timer.unref?.();
  }

  private async processar() {
    const lote = [...this.sujos];
    this.sujos.clear();
    const saida: MudancaDeFora[] = [];
    for (const rel of lote) {
      if (this.parado) return;
      let st: import("node:fs").Stats | null = null;
      try {
        st = await stat(this.abs(rel));
      } catch {
        st = null;
      }
      if (st?.isDirectory()) {
        // pasta nova (ou renomeada para cá): passa a ser vigiada, e os arquivos de dentro contam como criados
        if (!this.vigias.has(rel)) await this.vigiar(rel, true);
        continue;
      }
      if (!st) {
        // sumiu: um arquivo, ou uma pasta inteira (os arquivos conhecidos de dentro dela saem juntos)
        const de_dentro = [...this.conhecidos].filter((c) => c.startsWith(rel + "/"));
        if (this.vigias.has(rel)) this.esquecer(rel);
        for (const c of de_dentro) {
          this.conhecidos.delete(c);
          if (!this.op.foiProprio?.(c, null)) saida.push({ caminho: c, op: "removeu", mtime: null });
        }
        if (this.conhecidos.delete(rel) && !this.op.foiProprio?.(rel, null)) saida.push({ caminho: rel, op: "removeu", mtime: null });
        continue;
      }
      if (!st.isFile()) continue;
      const novo = !this.conhecidos.has(rel);
      this.conhecidos.add(rel);
      if (this.op.foiProprio?.(rel, st.mtimeMs)) continue;
      saida.push({ caminho: rel, op: novo ? "criou" : "mudou", mtime: st.mtimeMs });
    }
    if (saida.length && !this.parado) await this.op.aoMudar(saida);
  }

  fechar() {
    this.parado = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const v of this.vigias.values()) v.close();
    this.vigias.clear();
  }
}
