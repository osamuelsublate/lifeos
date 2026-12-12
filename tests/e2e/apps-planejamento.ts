import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Apps em planejamento para os testes de navegador (docs/08-apps.md): a pasta `<pasta dos apps>/<slug>/` com o contrato
 * inicial (o mesmo de `ponte/src/apps/novo-app.ts`, `contratoInicial`) e `spec/`, sem `infra/`. A ponte lista cada uma
 * em `GET /api/apps` como `estado: "planejamento"`, sem Docker. `etapas`: quantos arquivos da spec já existem (0 a 6).
 */
export interface AppDeTeste {
  slug: string;
  nome: string;
  descricao: string;
  etapas?: number;
}

const SPEC = ["visao.md", "usuarios.md", "telas.md", "visual.md", "dados.md", "arquitetura.md"];

export const APPS_DE_TESTE: AppDeTeste[] = [
  { slug: "leituras", nome: "Leituras", descricao: "A fila de livros, as notas de cada livro e o que ler em seguida, num lugar só e sempre à mão.", etapas: 2 },
  { slug: "plantas", nome: "Plantas", descricao: "Quando regar cada planta, o que adubar no mês e as fotos de como elas estão crescendo na varanda." },
];

export function semearAppsEmPlanejamento(pastaDosApps: string, apps: AppDeTeste[] = APPS_DE_TESTE) {
  for (const a of apps) {
    const pasta = join(pastaDosApps, a.slug);
    mkdirSync(join(pasta, "spec"), { recursive: true });
    const contrato = {
      contrato: 1,
      slug: a.slug,
      nome: a.nome,
      descricao: a.descricao,
      icone: "apps",
      versao: "0.1.0",
      tela: { modo: "servidor" },
      servidor: { runtime: "nenhum" },
      dados: { banco: "nenhum", arquivos: false },
      servicos: [],
      rotas: { publicas: [] },
      widget: null,
      memoria: [],
      permissoes: [],
      segredos: [],
    };
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify(contrato, null, 2) + "\n");
    for (const arq of SPEC.slice(0, a.etapas ?? 0)) writeFileSync(join(pasta, "spec", arq), `# ${arq}\n\nEscrito na entrevista.\n`);
  }
}
