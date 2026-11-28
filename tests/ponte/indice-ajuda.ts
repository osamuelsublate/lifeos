import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { abrirBanco, type Banco } from "../../ponte/src/db/index.ts";
import { IndiceDoCofre } from "../../ponte/src/indice/servico.ts";

/** Um cofre pequeno, com um pouco de tudo que o índice precisa entender. */
export const COFRE_DE_TESTE: Record<string, string> = {
  "CLAUDE.md": "# LifeOS\n\nAs regras gerais. Quem importa: [[pessoas/ana]].\n",
  "quebrada.md": "---\ntitulo: [sem fechar\n---\nEsta nota tem o frontmatter quebrado.\n",
  "entrada/Ligar para o dentista.md": "---\ntipo: captura\ncriada: 2026-11-26\n---\nLigar para a Dra. Helena amanhã cedo.\n",
  "ideias/CLAUDE.md": "# Ideias\n\nUma ideia por nota, com as minhas palavras.\n",
  "ideias/Coração tranquilo.md":
    "---\ntipo: nota\nestagio: permanente\ntags: [saude]\ncriada: 2026-11-10\n---\n# Coração tranquilo\n\nDormir cedo deixa o coração em paz e o dia rende.\nLiga com [[Planejamento semanal]] e com [[nao-existe]].\n\nAnotado com #sono.\n\n```\n[[dentro-de-codigo]]\n```\n",
  "ideias/Planejamento semanal.md": "---\ntags: [rotina]\ncriada: 2026-11-20\n---\nPlanejar no domingo tira o peso da segunda-feira inteira.\n",
  "pessoas/ana.md":
    "---\ntipo: pessoa\naniversario: 2026-12-03\ncom: \"[[viagens/lisboa]]\"\n---\n# Ana\n\nAna gosta de cerâmica e de fotografia. Ver [[ideias/Coração tranquilo|o coração]].\n",
  "viagens/lisboa.md": "# Lisboa\n\nMarço de 2027, com a Ana.\n",
  "trabalho/proposta.md": "# Proposta\n\nO que saiu da [[reunioes/retro]] vai para a proposta do cliente.\n",
  "trabalho/reunioes/retro.md": "# Retrospectiva\n\nRetrospectiva com [[ana]] e [[../../pessoas/ana.md]] sobre a entrega.\n",
  "diario/2026-11-24.md": "---\ntipo: diario\ndata: 2026-11-24\nhumor: 4\n---\nHoje foi um dia bom, treinei cedo e dormi bem.\n",
  "diario/2026-11-25.md": "---\ntipo: diario\ndata: ontem\n---\nUm dia puxado no trabalho e pouco sono.\n",
  "tarefas/casa/comprar filtro.md": "---\ntipo: tarefa\ntitulo: Comprar filtro\n---\nO filtro da geladeira vence em janeiro.\n",
  "financas/2026-11.csv": "data,valor,categoria\n2026-11-02,120.50,mercado\n",
  "financas/2026-11.md": "---\ntipo: fechamento\n---\n# Novembro\n\nGastos do mês contra o orçamento da casa.\n",
  "artefatos/gastos/artefato.md":
    "---\ntipo: artefato\ntipo_artefato: grafico\ntitulo: Gastos de novembro\ndescricao: Quanto foi para cada categoria do mês.\nde: [financas/2026-11.md]\n---\nO gráfico dos gastos.\n",
  "leituras/CLAUDE.md": "# Leituras\n\nO app Leituras guarda uma nota por livro.\n",
  "leituras/Por que nós dormimos.md": "---\ntipo: leitura\nautor: Matthew Walker\n---\nO sono fixa o que aprendemos durante o dia.\n",
  ".claude/skills/diario/SKILL.md": "---\nname: diario\ndescription: Fecha o dia no diário sem tocar no que a pessoa escreveu.\n---\n# Diário\n",
  ".lifeos/rotinas/diario.yaml":
    'nome: Diário\nskill: /diario\nquando:\n  frequencia: diaria\n  dias: [seg, ter, qua, qui, sex, sab, dom]\n  hora: "22:30"\ncron: "30 22 * * *"\nligada: false\n',
  ".lifeos/apps/leituras/app.yaml": "nome: Leituras\nicone: book\ncategoria: estudos\ndescricao: Os livros que li e o que tirei deles.\npasta: leituras/\n",
  ".git/HEAD": "ref: refs/heads/main\n",
  ".git/coracao.md": "coração escondido no git\n",
  ".lixeira/velha.md": "# Velha\n\nUma nota velha sobre o coração.\n",
  "node_modules/pacote/README.md": "# Pacote\n\ncoração de dependência\n",
  ".obsidian/notas.md": "coração do obsidian\n",
};

export function escrever(raiz: string, caminho: string, texto: string) {
  const abs = join(raiz, caminho);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, texto);
}

export function criarCofre(arquivos: Record<string, string> = COFRE_DE_TESTE): string {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-indice-"));
  for (const [c, t] of Object.entries(arquivos)) escrever(raiz, c, t);
  return raiz;
}

export interface Montagem {
  raiz: string;
  db: Banco;
  indice: IndiceDoCofre;
  limpar: () => void;
}

export async function montar(arquivos?: Record<string, string>): Promise<Montagem> {
  const raiz = criarCofre(arquivos);
  const db = abrirBanco(":memory:");
  const indice = new IndiceDoCofre(db, raiz);
  await indice.reindexar();
  return {
    raiz,
    db,
    indice,
    limpar: () => {
      db.close();
      rmSync(raiz, { recursive: true, force: true });
    },
  };
}

/** Tudo o que o índice devolve, para comparar dois índices do mesmo cofre. */
export function retrato(indice: IndiceDoCofre) {
  const arvore = indice.arvore();
  return {
    arvore,
    grafo: indice.grafo(),
    grafoSemEstrutura: indice.grafo({ estrutura: false }),
    galaxia: indice.galaxia(),
    paraRever: indice.paraRever(),
    ligacoes: Object.fromEntries(arvore.arquivos.map((a) => [a.c, indice.ligacoes(a.c)])),
    busca: indice.buscarComTotal("cora"),
  };
}
