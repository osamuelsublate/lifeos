import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
// o codificador do front: o mesmo WAV que o navegador manda
import { codificarWav } from "../../front/assets/clientes/voz-wav.js";

/** Portas da frente voz: 7840–7849. */
export const PORTA = 7840;
export const TOKEN = "t".repeat(64);
export const CABECALHOS = { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN };

/** Uma ponte isolada (pastas temporárias, banco em memória, motor simulado), para `app.inject`. */
export async function ponteDeTeste(env: Record<string, string> = {}) {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-voz-"));
  const config = lerConfig({
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_CONFIG: join(raiz, "config"),
    LIFEOS_DADOS: env.LIFEOS_DADOS ?? join(raiz, "dados"),
    LIFEOS_COFRE: join(raiz, "cofre"),
    LIFEOS_MOTOR: "simulado",
  });
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  return {
    app,
    ctx,
    raiz,
    async fechar() {
      await app.close();
      rmSync(raiz, { recursive: true, force: true });
    },
  };
}

/** Um tom de `hz` por `segundos` (amplitude 0,3), já em WAV 16 kHz mono 16-bit. */
export function wavDeTom(segundos: number, taxa = 16000, hz = 440): Buffer {
  const n = Math.round(segundos * taxa);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = 0.3 * Math.sin((2 * Math.PI * hz * i) / taxa);
  return Buffer.from(codificarWav(a, taxa));
}

/** Troca um campo do cabeçalho de um WAV de 44 bytes. */
export function comCampo(wav: Buffer, offset: number, valor: number, bytes: 2 | 4): Buffer {
  const b = Buffer.from(wav);
  if (bytes === 2) b.writeUInt16LE(valor, offset);
  else b.writeUInt32LE(valor, offset);
  return b;
}
