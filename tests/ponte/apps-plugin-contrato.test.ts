import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";

/** O contrato dos apps plugin (`lifeos-app.json` v1, docs/reestruturacao/spec.md §3.2): o validador da ponte. */

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const exemplo = () => JSON.parse(readFileSync(join(RAIZ, "modelos/app-exemplo/lifeos-app.json"), "utf8")) as Record<string, any>;
const motivos = (v: unknown, slug?: string) => {
  const r = validarContrato(v, slug);
  return r.ok ? [] : r.motivos;
};

describe("contrato do app plugin", () => {
  it("o contrato do app de exemplo vale, e os campos que faltam ganham o padrão", () => {
    const r = validarContrato(readFileSync(join(RAIZ, "modelos/app-exemplo/lifeos-app.json"), "utf8"), "exemplo");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.contrato).toMatchObject({ contrato: 1, slug: "exemplo", nome: "Exemplo", servidor: { runtime: "node", entrada: "servidor/index.mjs" }, tela: { modo: "servidor" } });
    const minimo = validarContrato({ contrato: 1, slug: "x", nome: "X" });
    expect(minimo.ok).toBe(true);
    if (minimo.ok) expect(minimo.contrato).toMatchObject({ icone: "apps", versao: "0.1.0", dados: { banco: "nenhum", arquivos: false }, rotas: { publicas: [] }, segredos: [], widget: null });
  });

  it("recusa o que não é contrato: JSON quebrado, versão errada, slug ruim, campo desconhecido, tipo errado", () => {
    expect(motivos("{ nao é json")[0]).toMatch(/não é um JSON válido/);
    expect(motivos([])[0]).toMatch(/tem de ser um objeto/);
    expect(motivos({ ...exemplo(), contrato: 2 }).join()).toMatch(/versão aceita é 1/);
    expect(motivos({ ...exemplo(), slug: "Meu App" }).join()).toMatch(/slug: só minúsculas/);
    expect(motivos({ ...exemplo(), nome: "" }).join()).toMatch(/nome: o app precisa de um nome/);
    expect(motivos({ ...exemplo(), extra: 1 }).join()).toMatch(/campo desconhecido: extra/);
    expect(motivos({ ...exemplo(), servidor: { runtime: "ruby" } }).join()).toMatch(/servidor.runtime: node, python ou nenhum/);
    expect(motivos({ ...exemplo(), segredos: ["minha senha"] }).join()).toMatch(/nunca o valor/);
    const { nome: _n, ...semNome } = exemplo();
    expect(motivos(semNome).join()).toMatch(/nome: falta este campo/);
  });

  it("recusa caminho absoluto, em qualquer campo", () => {
    expect(motivos({ ...exemplo(), servidor: { runtime: "node", entrada: "/home/x/servidor.mjs" } }).join()).toMatch(/servidor.entrada: caminho absoluto não entra no contrato/);
    expect(motivos({ ...exemplo(), tela: { modo: "estatico", pasta: "~/site" } }).join()).toMatch(/tela.pasta: caminho absoluto/);
    expect(motivos({ ...exemplo(), tela: { modo: "estatico", pasta: "C:\\site" } }).join()).toMatch(/tela.pasta: caminho absoluto/);
    expect(motivos({ ...exemplo(), rotas: { publicas: ["/api/webhook"] } }).join()).toMatch(/rotas.publicas.0: caminho absoluto/);
    expect(motivos({ ...exemplo(), servidor: { runtime: "node", entrada: "../fora.mjs" } }).join()).toMatch(/não pode sair da pasta do app/);
    expect(motivos({ ...exemplo(), rotas: { publicas: ["api/webhook"] } })).toEqual([]);
  });

  it("recusa porta e comando (são do LifeOS e do infra/), em qualquer nível", () => {
    expect(motivos({ ...exemplo(), porta: 3000 }).join()).toMatch(/porta: a porta é escolhida pelo LifeOS/);
    expect(motivos({ ...exemplo(), servidor: { runtime: "node", port: 8080 } }).join()).toMatch(/servidor.port: a porta é escolhida pelo LifeOS/);
    expect(motivos({ ...exemplo(), servidor: { runtime: "node", comando: "npm start" } }).join()).toMatch(/servidor.comando: comando de máquina não entra/);
    expect(motivos({ ...exemplo(), servicos: [{ nome: "worker", command: "python w.py" }] }).join()).toMatch(/servicos.0.command: comando de máquina/);
  });

  it("widget: /widget ou widget viram a rota relativa widget; endereço, // e .. são recusados", () => {
    for (const w of ["/widget", "widget"]) {
      const r = validarContrato({ ...exemplo(), widget: w }, "exemplo");
      expect(r.ok && r.contrato.widget).toBe("widget");
    }
    const r = validarContrato(exemplo(), "exemplo");
    expect(r.ok && r.contrato.widget).toBe("widget");
    expect(motivos({ ...exemplo(), widget: "//outro.site/x" }).join()).toMatch(/widget: caminho absoluto/);
    expect(motivos({ ...exemplo(), widget: "https://outro.site/x" }).join()).toMatch(/widget: a rota é um caminho/);
    expect(motivos({ ...exemplo(), widget: "/../fora" }).join()).toMatch(/widget: a rota não pode sair/);
    expect(motivos({ ...exemplo(), widget: null })).toEqual([]);
  });

  it("o slug tem de bater com o nome da pasta", () => {
    expect(motivos(exemplo(), "outro").join()).toMatch(/não bate com o nome da pasta/);
    expect(motivos(exemplo(), "exemplo")).toEqual([]);
  });
});
