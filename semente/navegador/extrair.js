// Roda dentro da página do Playwright: importa os módulos congelados do protótipo (semente/fonte/) e devolve o estado
// inteiro como dados simples (sem funções, sem Date, sem getters), prontos para JSON.stringify.
// O relógio da página está parado em 26/11/2026 (o "hoje" do protótipo): tudo o que é relativo a Date.now() fica fixo.

const limpo = (v) => JSON.parse(JSON.stringify(v ?? null));

export async function extrair() {
  const { loja } = await import('/loja.js');
  const dominios = await import('/dados/dominios.js');
  const entregas = await import('/dados/entregas.js');
  const diario = await import('/dados/diario.js');
  const memoria = await import('/dados/memoria.js');
  const agenda = await import('/dados/agenda.js');
  await import('/dados/skills.js');
  const cofre = await import('/dados/cofre.js');
  const artefatos = await import('/dados/artefatos.js');
  const email = await import('/dados/email.js');
  const vida = await import('/dados/apps-vida.js');
  const apps = await import('/dados/apps.js');

  cofre.sincronizarEntregas(); // as notas de entregas/ de toda execução que já tem resultado

  // ---------------------------------------------------------------- as notas (o texto "vivo" de cada uma, como a Memória mostra)
  const arquivos = memoria.ARQUIVOS.map((a) => ({
    c: a.c, txt: memoria.conteudo(a, loja), props: limpo(a.props), quando: a.quando, autor: a.autor, via: a.via || '', exec: a.exec || null, msg: a.msg || '',
  }));

  // ---------------------------------------------------------------- entregas (uma por execução que tem resultado)
  const execucoes = loja.execucoes.map((r) => ({
    id: r.id, titulo: r.titulo, fluxo: r.fluxo, gatilho: r.gatilho, modelo: r.modelo, esforco: r.esforco, estado: r.estado, inicio: r.inicio, fim: r.fim,
    custo: r.custo, custoAlvo: r.custoAlvo, tokens: r.tokens, arquivos: limpo(r.arquivos), nota: r.nota || null, rascunho: r.rascunho || null,
    decisao: limpo(r.decisao), gerada: !!r.gerada, dominio: loja.dominioDe(r),
    etapas: r.etapas.map((e) => ({ id: e.id, nome: e.nome, dur: e.dur, deps: limpo(e.deps), estado: e.estado, t: e.t, linhas: limpo(e.linhas), ...(e.aprova ? { aprova: e.aprova } : {}), ...(e.falha ? { falha: true } : {}) })),
    entrega: r.entrega ? { tipo: r.entrega.tipo, titulo: r.entrega.titulo, resumo: r.entrega.resumo, md: r.entrega.md, onde: limpo(r.entrega.onde || []), quando: r.entrega.quando, lida: !!r.entrega.lida, artefato: r.entrega.artefato || null } : null,
    notaCofre: r.entrega ? cofre.caminhoDaEntrega(r) : null,
  }));

  // ---------------------------------------------------------------- tarefas e listas
  const tarefas = loja.tarefas.map((t) => ({ ...limpo(t), extra: limpo(agenda.EXTRA[t.id] || null) }));
  const listas = dominios.DOMINIOS.map((d) => ({ id: d.id, nome: d.nome, ic: d.ic, cor: d.cor }));

  // ---------------------------------------------------------------- hábitos e foco
  const habitos = agenda.HABITOS.map((h) => limpo(h));

  // ---------------------------------------------------------------- agenda: eventos, agendas, conflitos
  const eventos = agenda.eventos.map((x) => ({ ...limpo(x), proposta: agenda.estadoProposta(x) }));

  // ---------------------------------------------------------------- artefatos: a nota companheira e o HTML de cada versão
  const arts = artefatos.ARTEFATOS.map((a) => {
    const n = memoria.arquivo(a.nota);
    return {
      id: a.id, titulo: a.titulo, tipo: a.tipo, dominio: a.dominio, feito: a.feito, fixado: !!a.fixado, modo: a.modo, retratoEm: a.retratoEm || null,
      descricao: a.descricao, fontes: limpo(a.fontes), versoes: a.versoes.map((v) => ({ n: v.n, quando: v.quando, autor: v.autor, nota: v.nota })),
      compartilhado: limpo(a.compartilhado || null), historico: limpo(a.historico || []), livre: a.livre || '', nota: a.nota, criado: a.criado,
      gerado: String(a.id).startsWith('g-'),
      notaTxt: n ? memoria.conteudo(n, loja) : '', notaProps: limpo(n?.props || []),
      html: a.versoes.map((v) => artefatos.docDe(a, { versao: v.n })),
    };
  });

  // ---------------------------------------------------------------- skills e rotinas (só as escritas à mão; o volume não vira arquivo)
  const skills = loja.skills.filter((s) => !s.gerada).map((s) => limpo({ ...s, semanas: undefined }));
  const rotinas = loja.rotinas.filter((r) => !r.gerada).map((r) => limpo(r));

  return {
    hoje: memoria.HOJE,
    agora: Date.now(),
    arquivos,
    capturas: limpo(memoria.CAPTURAS),
    gavetas: limpo(memoria.GAVETAS),
    pastas: limpo(memoria.PASTAS),
    diario: { entradas: limpo(diario.entradas), pergunta: diario.PERGUNTA, hoje: limpo(diario.diarioHoje), padroes: limpo(diario.padroes) },
    execucoes,
    notificacoes: limpo(loja.notificacoes),
    uso: limpo(loja.uso),
    plano: { nome: loja.plano.nome, sessao: limpo(loja.plano.sessao), semana: { pct: loja.plano.semana.pct, reinicia: loja.plano.semana.reinicia }, opus: limpo(loja.plano.opus) },
    tiposEntrega: Object.keys(entregas.TIPOS_ENTREGA),
    tarefas, listas, cores: limpo(dominios.CORES),
    habitos, habitosAno: limpo(loja.habitos),
    foco: { log: limpo(agenda.FOCO_LOG), total: limpo(agenda.FOCO_TOTAL), hoje: limpo(agenda.FOCO) },
    eventos, calendarios: limpo(agenda.CALENDARIOS), conflitos: limpo(agenda.conflitos), dia0: agenda.isoDe(0),
    artefatos: arts,
    email: { grupos: limpo(email.GRUPOS), emails: limpo(email.emails) },
    financas: { fin: limpo(vida.fin), lancamentos: limpo(vida.lancamentos) },
    treino: { ...limpo(vida.treino), volume: limpo(vida.volume) },
    apps: limpo(apps.INSTALADOS),
    skills, rotinas,
  };
}
