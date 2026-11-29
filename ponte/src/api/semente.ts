import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import type { ServicoSemente } from "../contrato/servicos.ts";

/**
 * O serviço "semente": gera o cofre de demonstração (semente/gerar.ts). Não tem rota própria: quem chama é a
 * instalação (`POST /api/instalacao` com "cofre de demonstração"), por `servico<ServicoSemente>(ctx, "semente")`.
 * O gerador abre o protótipo num chromium (Playwright), então só é importado quando alguém pede.
 */
const GERADOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../semente/gerar.ts");

/**
 * O gerador é TypeScript (semente/ não tem build). Rodando pelo tsx (`npm run dev`, `npm start`, os testes), o
 * `import` comum já entende `.ts`. Rodando o código construído (`node ponte/dist/cli.js`, `npx lifeos`), o Node 22 não
 * carrega `.ts` sozinho: o `tsImport` do tsx (dependência da semente) carrega só o gerador, sem mexer no resto.
 */
async function carregarGerador(): Promise<Gerador> {
  // o caminho fica numa variável: o tsc da ponte não segue para fora de src/ (rootDir)
  const url = pathToFileURL(GERADOR).href;
  if (!import.meta.url.endsWith(".js")) return (await import(url)) as Gerador;
  const { tsImport } = await import("tsx/esm/api");
  return (await tsImport(url, import.meta.url)) as Gerador;
}

type Gerador = { gerarCofreDeDemonstracao: (destino: string, opcoes?: { semVolume?: boolean; hoje?: string }) => ReturnType<ServicoSemente["gerar"]> };

const rotas: ModuloDeRotas = (_app, ctx) => {
  const semente: ServicoSemente = {
    async gerar(destino, opcoes = {}) {
      const m = await carregarGerador();
      const r = await m.gerarCofreDeDemonstracao(destino, { semVolume: opcoes.semVolume, hoje: opcoes.hoje });
      return { destino: r.destino, hoje: r.hoje, deslocamento: r.deslocamento, volume: r.volume, arquivos: r.arquivos, notas: r.notas, porTipo: r.porTipo, ms: r.ms };
    },
  };
  ctx.servicos.set("semente", semente);
};

export default rotas;
