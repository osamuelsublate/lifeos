/**
 * Uma fila assíncrona: o laço do stream, o `canUseTool` e os ganchos empurram eventos aqui, e o `executar` do motor
 * os entrega na ordem em que chegaram.
 */
export class Fila<T> implements AsyncIterable<T> {
  private itens: T[] = [];
  private acordar: (() => void) | null = null;
  private _fechada = false;

  get fechada() {
    return this._fechada;
  }

  empurrar(...xs: T[]) {
    if (this._fechada || !xs.length) return;
    this.itens.push(...xs);
    this.despertar();
  }

  fechar() {
    this._fechada = true;
    this.despertar();
  }

  private despertar() {
    const a = this.acordar;
    this.acordar = null;
    a?.();
  }

  async *[Symbol.asyncIterator](): AsyncIterator<T> {
    while (true) {
      if (this.itens.length) {
        yield this.itens.shift() as T;
        continue;
      }
      if (this._fechada) return;
      await new Promise<void>((r) => (this.acordar = r));
    }
  }
}
