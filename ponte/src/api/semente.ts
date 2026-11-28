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

type Gerador = { gerarCofreDeDemonstracao: (destino: string, opcoes?: { semVolume?: boolean; hoje?: string }) => ReturnType<ServicoSemente["gerar"]> };

const rotas: ModuloDeRotas = (_app, ctx) => {
  const semente: ServicoSemente = {
    async gerar(destino, opcoes = {}) {
      // o caminho fica numa variável: o tsc da ponte não segue para fora de src/ (rootDir)
      const m = (await import(pathToFileURL(GERADOR).href)) as Gerador;
      const r = await m.gerarCofreDeDemonstracao(destino, { semVolume: opcoes.semVolume, hoje: opcoes.hoje });
      return { destino: r.destino, hoje: r.hoje, deslocamento: r.deslocamento, volume: r.volume, arquivos: r.arquivos, notas: r.notas, porTipo: r.porTipo, ms: r.ms };
    },
  };
  ctx.servicos.set("semente", semente);
};

export default rotas;
