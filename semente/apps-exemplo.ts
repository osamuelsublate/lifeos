/**
 * Os apps de exemplo do front sem a ponte (`front/assets/dados/apps-exemplo.js`): Finanças e Treino do cofre de
 * demonstração, com a tela já resolvida pela mesma biblioteca de blocos da ponte. Assim, aberto por um servidor de
 * arquivos, o front desenha os dois apps do mesmo manifesto.
 *
 *   npm run apps-exemplo -w semente     # na raiz, depois de mudar um app.yaml de semente/demo/ ou os dados de exemplo
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NotaLida, ServicoCofre } from "../ponte/src/contrato/servicos.ts";
import { criarLeitor, resolverTela } from "../ponte/src/apps/resolver.ts";
import { validarFrontmatter } from "../ponte/src/contrato/notas.ts";
import { analisarNota } from "../ponte/src/cofre/formato.ts";
import { lerYaml, validarManifesto } from "../ponte/src/motor/claude/manifesto.ts";
import { gerarCofreDeDemonstracao } from "./gerar.ts";
import { readFile, readdir, stat } from "node:fs/promises";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const HOJE = "2026-11-26";

function cofreSoLeitura(raiz: string): ServicoCofre {
  const abs = (c: string) => join(raiz, c);
  const listar = async (pasta: string): Promise<string[]> => {
    const out: string[] = [];
    for (const d of await readdir(abs(pasta), { withFileTypes: true })) {
      const c = `${pasta}/${d.name}`;
      if (d.isDirectory()) out.push(...(await listar(c)));
      else out.push(c);
    }
    return out;
  };
  const nao = () => Promise.reject(new Error("só leitura"));
  return {
    raiz,
    resolver: abs,
    existe: (c) => stat(abs(c)).then(() => true, () => false),
    async lerNota(c): Promise<NotaLida> {
      const { fm, corpo } = analisarNota(await readFile(abs(c), "utf8"));
      return { caminho: c, fm, corpo, validacao: validarFrontmatter(fm), ligacoes: [], mtime: 0 };
    },
    lerTexto: (c) => readFile(abs(c), "utf8"),
    listar: (p) => listar(p.replace(/\/+$/, "")),
    gravarNota: nao, gravarTexto: nao, acrescentarLinha: nao, mover: nao, excluir: nao, restaurar: nao,
  };
}

const destino = mkdtempSync(join(tmpdir(), "lifeos-apps-exemplo-"));
try {
  const cofre = join(destino, "cofre");
  await gerarCofreDeDemonstracao(cofre, { hoje: HOJE, semGit: true, semVolume: true, log: () => {} });
  const c = cofreSoLeitura(cofre);
  const apps = [];
  for (const slug of ["financas", "treino"]) {
    const v = validarManifesto(lerYaml(await readFile(join(cofre, ".lifeos/apps", slug, "app.yaml"), "utf8")));
    if (!v.ok) throw new Error(`${slug}: ${v.motivos.join("; ")}`);
    const blocos = await resolverTela(v.manifesto.tela as never, criarLeitor(c, v.manifesto.pasta, HOJE));
    const notas = (await c.listar(v.manifesto.pasta)).filter((x) => /\.(md|csv)$/.test(x) && !x.endsWith("CLAUDE.md")).length;
    apps.push({ manifesto: { ...v.manifesto, notas }, blocos, hoje: HOJE, notas });
  }
  const js = `// Gerado por semente/apps-exemplo.ts a partir do cofre de demonstração: não edite à mão.
// Finanças e Treino com a tela já resolvida, para o front sem a ponte (os mesmos manifestos de semente/demo/.lifeos/apps/).
export const EXEMPLO = ${JSON.stringify(apps)};
`;
  writeFileSync(join(RAIZ, "front/assets/dados/apps-exemplo.js"), js);
  console.log(`apps-exemplo: ${apps.length} apps, ${(js.length / 1024).toFixed(1)} KB`);
} finally {
  rmSync(destino, { recursive: true, force: true });
}
