// O processador de áudio da gravação do chat: copia o que o microfone manda e entrega em pedaços de 2048 amostras
// (~43 ms a 48 kHz) para `voz.js`. Fica num arquivo próprio porque a CSP do app não deixa carregar worklet de `blob:`.
class CapturaDoLifeOS extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
    this.port.onmessage = (e) => { if (e.data === 'esvaziar') this.esvaziar(); };
  }
  esvaziar() {
    if (this.n) this.port.postMessage(this.buf.slice(0, this.n));
    this.n = 0;
  }
  process(entradas) {
    const canais = entradas[0] || [];
    const canal = canais[0];
    if (canal) {
      for (let i = 0; i < canal.length; i++) {
        let s = canal[i];
        if (canais.length > 1) { for (let c = 1; c < canais.length; c++) s += canais[c][i]; s /= canais.length; } // mono
        this.buf[this.n++] = s;
        if (this.n === this.buf.length) this.esvaziar();
      }
    }
    return true;
  }
}
registerProcessor('lifeos-captura', CapturaDoLifeOS);
