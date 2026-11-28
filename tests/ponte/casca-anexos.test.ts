import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lerMultipart, MAX_ARQUIVO, sanearNome } from "../../ponte/src/api/anexos.ts";
import { dataNoFuso } from "../../ponte/src/execucoes/forma.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { pastaTemporaria } from "./cofre-ajuda.ts";

/** A rota dos anexos do chat (frente casca, portas 7850–7859). */
const PORTA = 7851;
const TOKEN = "c".repeat(64);
const FRONTEIRA = "----lifeos-teste";

function formulario(arquivos: Array<{ nome: string; tipo?: string; dados: Buffer | string; campo?: string }>, extra: Record<string, string> = {}): Buffer {
  const partes: Buffer[] = [];
  for (const [k, v] of Object.entries(extra)) {
    partes.push(Buffer.from(`--${FRONTEIRA}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  for (const a of arquivos) {
    partes.push(
      Buffer.from(`--${FRONTEIRA}\r\nContent-Disposition: form-data; name="${a.campo ?? "arquivos"}"; filename="${a.nome}"\r\nContent-Type: ${a.tipo ?? "application/octet-stream"}\r\n\r\n`),
      Buffer.isBuffer(a.dados) ? a.dados : Buffer.from(a.dados),
      Buffer.from("\r\n"),
    );
  }
  partes.push(Buffer.from(`--${FRONTEIRA}--\r\n`));
  return Buffer.concat(partes);
}

describe("anexos do chat", () => {
  let app: Awaited<ReturnType<typeof criarServidor>>["app"];
  let ctx: Awaited<ReturnType<typeof criarServidor>>["ctx"];
  let cofre: string;
  const pastas: string[] = [];

  beforeEach(async () => {
    cofre = pastaTemporaria("cofre");
    const config = pastaTemporaria("config");
    const dados = pastaTemporaria("dados");
    pastas.push(cofre, config, dados);
    const env = { LIFEOS_PORTA: String(PORTA), LIFEOS_CONFIG: config, LIFEOS_DADOS: dados, LIFEOS_COFRE: cofre, LIFEOS_MOTOR: "simulado" };
    ({ app, ctx } = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false }));
  });
  afterEach(async () => {
    await app.close();
    for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
  });

  const enviar = (corpo: Buffer, tipo = `multipart/form-data; boundary=${FRONTEIRA}`) =>
    app.inject({ method: "POST", url: "/api/anexos", headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN, "content-type": tipo }, payload: corpo });

  it("grava em entrada/anexos/AAAA-MM-DD/ e devolve os caminhos", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 3, 0x0d, 0x0a, 0xff]);
    const r = await enviar(formulario([{ nome: "Print da tela.PNG", tipo: "image/png", dados: png }, { nome: "notas.txt", tipo: "text/plain", dados: "olá\r\nmundo" }], { outro: "campo de texto" }));
    expect(r.statusCode).toBe(201);
    const corpo = r.json() as { caminhos: string[]; anexos: Array<{ caminho: string; nome: string; tamanho: number; tipo: string }> };
    const dia = dataNoFuso(Date.now(), ctx.config.fuso);
    expect(corpo.caminhos).toEqual([`entrada/anexos/${dia}/Print da tela.png`, `entrada/anexos/${dia}/notas.txt`]);
    expect(corpo.anexos[0]).toMatchObject({ nome: "Print da tela.png", tamanho: png.length, tipo: "image/png" });
    // os bytes chegam inteiros (inclusive o \r\n e o 0xff do meio)
    expect(readFileSync(join(cofre, corpo.caminhos[0]!)).equals(png)).toBe(true);
    expect(readFileSync(join(cofre, corpo.caminhos[1]!), "utf8")).toBe("olá\r\nmundo");
  });

  it("não sobrescreve: o mesmo nome ganha -2", async () => {
    const a = await enviar(formulario([{ nome: "recibo.pdf", dados: "um" }]));
    const b = await enviar(formulario([{ nome: "recibo.pdf", dados: "dois" }]));
    const [ca] = (a.json() as { caminhos: string[] }).caminhos;
    const [cb] = (b.json() as { caminhos: string[] }).caminhos;
    expect(cb).toBe(ca!.replace("recibo.pdf", "recibo-2.pdf"));
    expect(readFileSync(join(cofre, ca!), "utf8")).toBe("um");
  });

  it("saneia o nome: nada de caminho, de arquivo escondido ou de caractere estranho", async () => {
    const r = await enviar(formulario([{ nome: "../../.git/config", dados: "x" }, { nome: "..\\..\\.bashrc", dados: "y" }]));
    expect(r.statusCode).toBe(201);
    const { caminhos } = r.json() as { caminhos: string[] };
    for (const c of caminhos) {
      expect(c.startsWith("entrada/anexos/")).toBe(true);
      expect(c.split("/").pop()!.startsWith(".")).toBe(false);
    }
    expect(existsSync(join(cofre, ".git", "config")) && readFileSync(join(cofre, ".git", "config"), "utf8") === "x").toBe(false);

    expect(sanearNome("../../etc/passwd")).toBe("passwd");
    expect(sanearNome(".env")).toBe("env");
    expect(sanearNome("relatório <final>?.PDF")).toBe("relatório -final-.pdf");
    expect(sanearNome("")).toBe("anexo");
    expect(sanearNome("a\u0000b\u001fc.txt")).toBe("abc.txt");
    const longo = sanearNome("x".repeat(300) + ".jpeg");
    expect(longo.length).toBe(80);
    expect(longo.endsWith(".jpeg")).toBe(true);
  });

  it("recusa o que passa do limite, o vazio e o formulário sem arquivo", async () => {
    const grande = await enviar(formulario([{ nome: "video.mp4", dados: Buffer.alloc(MAX_ARQUIVO + 1) }]));
    expect(grande.statusCode).toBe(413);
    expect((grande.json() as { erro: { codigo: string } }).erro.codigo).toBe("grande_demais");
    const vazio = await enviar(formulario([{ nome: "nada.txt", dados: "" }]));
    expect(vazio.statusCode).toBe(400);
    const semArquivo = await enviar(formulario([], { texto: "oi" }));
    expect(semArquivo.statusCode).toBe(400);
    const semFronteira = await enviar(Buffer.from("x"), "multipart/form-data");
    expect(semFronteira.statusCode).toBe(400);
  });

  it("exige o token, como toda rota da API", async () => {
    const r = await app.inject({
      method: "POST",
      url: "/api/anexos",
      headers: { host: `127.0.0.1:${PORTA}`, "content-type": `multipart/form-data; boundary=${FRONTEIRA}` },
      payload: formulario([{ nome: "a.txt", dados: "a" }]),
    });
    expect(r.statusCode).toBe(401);
  });

  it("lerMultipart entende filename* (RFC 5987)", () => {
    const corpo = Buffer.from(
      `--${FRONTEIRA}\r\nContent-Disposition: form-data; name="arquivos"; filename*=UTF-8''f%C3%A9rias.txt\r\n\r\nabc\r\n--${FRONTEIRA}--\r\n`,
    );
    const [p] = lerMultipart(corpo, `multipart/form-data; boundary="${FRONTEIRA}"`);
    expect(p).toMatchObject({ campo: "arquivos", nomeDoArquivo: "férias.txt" });
    expect(p!.dados.toString()).toBe("abc");
  });
});
