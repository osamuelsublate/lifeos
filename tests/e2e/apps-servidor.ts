/**
 * A ponte dos testes de navegador da frente apps: a ponte de verdade (`criarServidor`), com o motor simulado e um
 * acréscimo só para o teste: `/criar-app <assunto>` faz a entrevista do "Novo app" com perguntas de verdade (eventos
 * `pergunta`, no formato do `AskUserQuestion` e com as convenções da skill `/criar-app`), espera cada resposta pelo
 * `POST /api/execucoes/:id/responder` e, no "Criar o app", registra o manifesto e entrega "App novo pronto", como a skill
 * faz com o Claude. O roteiro de sugestões por assunto (o do protótipo) mora aqui: é o "Claude" do teste.
 *
 * Rodado por `apps-ajuda.ts` com `tsx`, com as variáveis LIFEOS_* de uma ponte isolada.
 */
import "../../ponte/src/nucleo/relogio.ts";
import type { EventoDoMotor, ExecucaoEmCurso, Motor, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import type { ServicoCofre, ServicoEntregas } from "../../ponte/src/contrato/servicos.ts";
import type { ServicoApps } from "../../ponte/src/apps/servico.ts";
import { HOST, lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const config = lerConfig();
const { app, ctx } = await criarServidor({ config });
const simulado = ctx.servicos.get("motor:simulado") as Motor;

const NADA = "Nada por enquanto: só guardar";
const FONTES_COMUNS = ["Eu mesmo escrevo", "O que eu capturar na caixa de entrada", "Meus e-mails", "Minha agenda"];
const TELAS = ["Lista com filtros", "Quadro por status", "Calendário", "Galeria", "Números e gráfico no topo"];
interface Perfil { nome: string; ic: string; categoria: string; item: string; props: string[]; fontes: string[]; tela: string; autos: string[]; aprova?: string }
const PERFIS: Array<Perfil & { re: RegExp }> = [
  { re: /leitur|livro|\bler\b/i, nome: "Leituras", ic: "book", categoria: "Estudos", item: "um livro", props: ["autor", "status (fila, lendo, lido)", "nota de 1 a 5", "quando terminei", "trechos marcados"],
    fontes: ["Os livros que cito no diário"], tela: "Quadro por status", autos: ["Sugerir o próximo livro", "Resumir os trechos quando eu terminar um livro", "Avisar se um livro ficar parado 2 semanas"] },
  { re: /viage|passag|roteiro/i, nome: "Viagens", ic: "plane", categoria: "Lazer", item: "uma viagem", props: ["destino", "datas", "orçamento", "reservas", "documentos"],
    fontes: ["A Vigia de passagens", "E-mails de reserva"], tela: "Calendário", autos: ["Acompanhar o preço das passagens", "Montar o roteiro dia a dia", "Lembrar documentos e prazos"] },
  { re: /\bcasa\b|condom|aluguel|manuten|compras/i, nome: "Casa", ic: "home", categoria: "Casa", item: "uma conta, um conserto ou uma compra", props: ["tipo", "valor", "vencimento", "status", "quem resolve"],
    fontes: ["E-mails do condomínio e da imobiliária", "As contas fixas de Finanças"], tela: "Lista com filtros", autos: ["Avisar o que vence na semana", "Montar a lista de compras do mês", "Lembrar as manutenções periódicas"] },
  { re: /imag|v[ií]deo|est[uú]dio|foto/i, nome: "Estúdio", ic: "image", categoria: "Lazer", item: "uma criação (imagem ou vídeo)", props: ["pedido", "tipo (imagem, vídeo)", "variações", "a escolhida", "custo"],
    fontes: ["Os pedidos que eu fizer no chat", "Imagens que eu anexar"], tela: "Galeria", autos: ["Escrever o prompt a partir do meu pedido", "Gerar variações lado a lado"], aprova: "Gerar custa por peça: cada geração passa pelo seu ok." },
];
const slugDe = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "novo";
function perfilDe(ideia: string): Perfil {
  const p = PERFIS.find((x) => x.re.test(ideia));
  if (p) return p;
  const nome = (ideia.includes(":") ? ideia.split(":")[0]! : ideia.split(/\s+/).slice(0, 2).join(" ")).trim().replace(/^./, (m) => m.toUpperCase()).slice(0, 28) || "Novo app";
  return { nome, ic: "apps", categoria: "Pessoal", item: "um item", props: ["título", "status", "data", "responsável", "observações"], fontes: [], tela: "Lista com filtros",
    autos: ["Resumir o que mudou na semana", "Avisar o que está parado", "Organizar o que eu capturar sobre isso"] };
}

type Resp = string | string[];
interface Pergunta { header: string; question: string; multiSelect: boolean; options: Array<{ label: string; description: string }> }
const op = (label: string, sugestao = false) => ({ label, description: sugestao ? "Sugestão do Claude" : "" });
const lista = (v: Resp | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

async function contarNotas(pasta: string): Promise<number> {
  const c = ctx.servicos.get("cofre") as ServicoCofre;
  try {
    if (!(await c.existe(pasta))) return 0;
    return (await c.listar(pasta, { recursivo: true })).filter((x) => x.endsWith(".md") && !x.endsWith("CLAUDE.md")).length;
  } catch {
    return 0;
  }
}

async function* entrevista(em: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncIterable<EventoDoMotor> {
  const ideia = em.pedido.pedido.replace(/^\/criar-app\s*/, "").trim();
  const P = perfilDe(ideia);
  const jaTem = await contarNotas(slugDe(P.nome));
  const etapas = [{ id: "entrevista", nome: "Entrevistar você", deps: [] as string[] }, { id: "cria", nome: "Criar o app", deps: ["entrevista"] }];
  yield { tipo: "inicio", sessao: `apps-${em.execucao.id}`, etapas };
  yield { tipo: "etapa_abriu", etapa: etapas[0]! };
  const r: Record<string, Resp> = {};
  const ordem = ["Guarda", "Fontes", "Tela", "Sozinho", "Frequência", "Ok", "Nome", "Resumo"];
  const autos = () => lista(r.Sozinho).filter((x) => x !== NADA);
  const nomeFinal = () => String(r.Nome || P.nome).trim().slice(0, 28);
  const perguntas = (): Pergunta[] => {
    const notasJa = jaTem ? [`As ${jaTem} notas que já estão em ${slugDe(P.nome)}/`] : [];
    const qs: Pergunta[] = [
      { header: "Guarda", multiSelect: true, question: `Certo, um app de **${P.nome}**. Vou fazer algumas perguntas rápidas para montar do seu jeito.\nCada nota do app vai ser ${P.item}. O que ela guarda? Desmarque o que não serve e escreva o que faltar.`, options: P.props.map((p) => op(p, true)) },
      { header: "Fontes", multiSelect: true, question: "De onde vêm essas informações?", options: [...notasJa.map((x) => op(x, true)), ...P.fontes.map((x, k) => op(x, k === 0)), ...FONTES_COMUNS.map((x) => op(x, x === "Eu mesmo escrevo"))] },
      { header: "Tela", multiSelect: false, question: "O que você quer ver primeiro ao abrir o app?", options: TELAS.map((x) => op(x, x === P.tela)) },
      { header: "Sozinho", multiSelect: true, question: "O que eu devo fazer sozinho por esse app?", options: [...P.autos.map((x, k) => op(x, k < 2)), op(NADA)] },
      ...(r.Sozinho === undefined || autos().length ? [{ header: "Frequência", multiSelect: false, question: "E com que frequência isso roda?", options: ["Só quando eu pedir", "Todo dia, às 08:00", "Toda semana, domingo às 18:00", "Quando chegar algo novo"].map((x) => op(x, x.startsWith("Toda semana"))) }] : []),
      { header: "Ok", multiSelect: false, question: `O que precisa do seu ok antes de eu fazer?${P.aprova ? ` ${P.aprova}` : ""}`, options: ["Só o que sair do LifeOS (e-mail, compra, mensagem)", "Também qualquer mudança nas minhas notas"].map((x, k) => op(x, k === 0)) },
      { header: "Nome", multiSelect: false, question: "Última: como chamamos o app?", options: [op(P.nome, true), op(`Meu ${P.nome}`)] },
    ];
    const slug = slugDe(nomeFinal());
    const quando = autos().length ? String(r["Frequência"] ?? "Só quando eu pedir") : "Só quando você pedir";
    qs.push({
      header: "Resumo",
      multiSelect: false,
      question: [
        "Pronto, já tenho o que preciso. Confira o que eu vou criar:",
        `Pasta de notas: \`${slug}/\` — cada nota é ${P.item}, com ${lista(r.Guarda).join(", ") || "título e texto"}`,
        `De onde vem: ${lista(r.Fontes).join("; ") || "Você escreve"}`,
        `Tela: ${r.Tela ?? P.tela}, em Apps`,
        `Skill: \`/${slug}\` — ${autos().length ? autos().join("; ").toLowerCase() : "mantém as notas em dia quando você pedir"}`,
        `Quando roda: ${quando}`,
        `Pede o seu ok: ${r.Ok ?? ""}`,
        "Início: O app ganha um widget.",
      ].join("\n"),
      options: [op("Criar o app", true), op("Voltar e corrigir")],
    });
    return qs;
  };
  for (;;) {
    const q = perguntas().find((x) => !(x.header in r));
    if (!q) break;
    const resposta = (await servicos.perguntar({ questions: [q] }, sinal)) as { answers?: Record<string, Resp>; response?: string };
    const v = resposta?.answers?.[q.question];
    const volta = typeof v === "string" ? /^Voltar: (.+)$/.exec(v) : null;
    if (volta) {
      // a pessoa voltou e corrigiu uma resposta: vale a nova, e as depois dela caem
      const alvo = volta[1]!, nova = /mudou a resposta para: ([\s\S]*?)\. As respostas depois/.exec(resposta.response ?? "")?.[1] ?? "";
      const k = ordem.indexOf(alvo);
      for (const h of ordem.slice(k + 1)) delete r[h];
      const antes = perguntas().find((x) => x.header === alvo);
      r[alvo] = antes?.multiSelect ? nova.split(", ").filter(Boolean) : nova;
      continue;
    }
    if (q.header === "Resumo") {
      if (v !== "Criar o app") { delete r.Nome; continue; }
      r.Resumo = v;
      break;
    }
    r[q.header] = v ?? "";
  }
  yield { tipo: "etapa_fechou", etapa: "entrevista", estado: "feito" };
  yield { tipo: "etapa_abriu", etapa: etapas[1]! };
  // como no uso real (29/11/2026): na construção, o LifeOS recusa uma rotina que consulta a web sem ok, e o Claude
  // pergunta de novo, depois da entrevista. "Clima" faz isso (com uma pausa, para o teste fechar a janela antes)
  if (/^clima/i.test(ideia)) {
    yield { tipo: "etapa_linha", etapa: "cria", linha: "LifeOS · skill gravar" };
    yield { tipo: "etapa_linha", etapa: "cria", linha: "falhou: Rotina recusada: em livre, WebSearch fora da lista do que fica livre" };
    await new Promise((ok) => setTimeout(ok, 2500));
    const q = { header: "Ok", multiSelect: false, question: "O LifeOS recusou deixar a rotina consultar a web sem o seu ok. Como ficam as atualizações?", options: [op("Rotinas pedindo ok", true), op("Só quando eu pedir")] };
    const extra = (await servicos.perguntar({ questions: [q] }, sinal)) as { answers?: Record<string, Resp> };
    r.Construcao = extra?.answers?.[q.question] ?? "";
    yield { tipo: "etapa_linha", etapa: "cria", linha: `LifeOS · rotina criar (${String(r.Construcao)})` };
  }

  // cria como a skill faz: o manifesto (com o CLAUDE.md da pasta) pela ponte, e a entrega
  const apps = ctx.servicos.get("apps") as ServicoApps;
  const nome = nomeFinal();
  let slug = slugDe(nome);
  const existentes = new Set((await apps.listar()).apps.map((a) => a.slug));
  for (let k = 2; existentes.has(slug); k++) slug = `${slugDe(nome)}-${k}`;
  const descricao = ideia.replace(/^[^:]{1,30}:\s*/, "").replace(/^./, (m) => m.toUpperCase()).slice(0, 280);
  const quando = autos().length ? String(r["Frequência"]) : "Só quando você pedir";
  const combinado = { nota: P.item, guarda: lista(r.Guarda), fontes: lista(r.Fontes), tela: String(r.Tela), sozinho: autos().length ? autos() : ["nada por enquanto"], quando, ok: String(r.Ok) };
  const manifesto = {
    nome, slug, icone: P.ic, categoria: P.categoria, descricao, pasta: `${slug}/`, skill: `/${slug}`, rotinas: autos().length ? [slug] : [], widget: { largura: 3, altura: 3 }, combinado,
    tela: [
      { bloco: "cartoes-numero", id: "numeros", cartoes: [{ rotulo: "Notas", consulta: { contar: true } }] },
      { bloco: "tabela-notas", id: "notas", consulta: { ordenar: "-_mtime" } },
      ...(autos().length ? [{ bloco: "botao-skill", id: "rodar", rotulo: autos()[0]!.slice(0, 60), skill: `/${slug}` }] : []),
    ],
  };
  await apps.registrar(manifesto, `# ${nome}\n\nCada nota é ${P.item}, com: ${combinado.guarda.join(", ")}.\n\n- **Dona:** a skill \`/${slug}\`.\n- **Fontes:** ${combinado.fontes.join("; ")}.\n- **Pede o ok:** ${combinado.ok}.\n`, { tipo: "execucao", id: em.execucao.id, titulo: em.execucao.titulo });
  yield { tipo: "arquivo", caminho: `.lifeos/apps/${slug}/app.yaml`, op: "criou" };
  const entregas = ctx.servicos.get("entregas") as ServicoEntregas;
  const md = `## O que eu criei\n- **A pasta** \`${slug}/\`, com o CLAUDE.md dela: o que guardar e como.\n- **A tela**, em Apps.\n- **A skill** \`/${slug}\`, que mantém as notas em dia.\n\n## O que ficou combinado\n- **Cada nota** é ${P.item}, com: ${combinado.guarda.join(", ")}.\n- **De onde vem:** ${combinado.fontes.join("; ")}.\n- **A tela** abre em: ${combinado.tela.toLowerCase()}.\n- **O que eu faço sozinho:** ${autos().length ? autos().join("; ").toLowerCase() : "nada por enquanto"}.\n- **Quando roda:** ${quando.toLowerCase()}.\n- **Peço o seu ok:** ${combinado.ok}.\n\n## No Início\nO app ganhou um **widget** no topo do Início. Arraste para onde quiser e puxe as bordas para mudar o tamanho.`;
  const e = await entregas.criar({ execucao: em.execucao.id, tipo: "criado", titulo: `App novo pronto: ${nome}`, resumo: "a pasta, a tela e a skill · ganhou um widget no Início", md, onde: [["Abrir o app", `apps/${slug}`], ["Ver no Início", "inicio"]] });
  yield { tipo: "entrega", entrega: e.id };
  yield { tipo: "etapa_fechou", etapa: "cria", estado: "feito" };
  yield { tipo: "fim", ok: true, subtipo: "success", sessao: `apps-${em.execucao.id}`, texto: `App novo pronto: ${nome}` };
}

const deTeste: Motor = {
  nome: "simulado",
  async *executar(em, sinal, servicos) {
    if (/^\/criar-app\s+\S/.test(em.pedido.pedido.trim())) yield* entrevista(em, sinal, servicos);
    else yield* simulado.executar(em, sinal, servicos);
  },
};
ctx.servicos.set("motor:simulado", deTeste);

await app.listen({ host: HOST, port: config.porta });
console.log(`pronta em http://${HOST}:${config.porta}`);
const fechar = async () => {
  await app.close();
  process.exit(0);
};
process.on("SIGTERM", fechar);
process.on("SIGINT", fechar);
