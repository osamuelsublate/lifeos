// O cliente da seção Claude (Skills, Rotinas, Atividade): as skills e as rotinas vêm do cofre pela ponte, e o que é
// pesado (o SKILL.md inteiro, os aprendizados, o histórico de uma rotina, o comando equivalente) carrega sob demanda.
//
// - `loja.recurso('skills' | 'rotinas')`: a fatia de `GET /api/estado` e as mudanças do SSE (`muda`), na forma que as
//   páginas do protótipo já leem (`loja.skills`, `loja.rotinas`).
// - Escritas tipo A (gravar o SKILL.md, mudar o horário, o modelo, as colunas, ligar e pausar) são otimistas:
//   mudam o cache na hora e, se a ponte recusar, voltam ao que eram e sai o toast de erro (`loja.avisar('erro')`).
// - "Rodar agora" (tipo C, `origem: rotina`) é `POST /api/rotinas/:id/rodar`.
// - Sem a ponte, nada disto roda: as páginas seguem com os dados de exemplo (`dados/skills.js`).
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { usoDaExecucao, usoDoCusto } from './uso.js';

export const LIGADA = ponte.ligada;

// ------------------------------------------------------------------ manutenção (não é trabalho seu: fica recolhida)
// as mesmas de `SKILLS_DE_MANUTENCAO` na ponte (contrato/execucao.ts): o lote das ações e os espelhos
const MANUTENCAO = /^\/(aplicar-acoes|espelhar-[a-z0-9-]+)$/;
export const ehManutencao = (r) => MANUTENCAO.test(String(r?.fluxo || '').trim()) || MANUTENCAO.test(String(r?.titulo || '').trim().split(/\s+/)[0]);

// ------------------------------------------------------------------ o uso: em % da semana do plano (o US$ é secundário)
/** "US$ 0,03": a estimativa do Claude Code (`total_cost_usd`), não uma cobrança. Só como dado secundário (no título). */
export function usdTxt(v) {
  const n = Number(v) || 0;
  if (n <= 0) return 'US$ 0';
  if (n < 0.01) return '<US$ 0,01';
  return 'US$ ' + n.toFixed(n < 100 ? 2 : 0).replace('.', ',');
}
export const TITULO_DO_CUSTO = 'em % da semana do seu plano do Claude (o mesmo que o /usage), aproximado';
/** Um valor em US$ (soma, média) com a ponte: ≈% da semana pela média do histórico; sem ela, a % do protótipo. */
export const custo = (app, v) => (LIGADA ? usoDoCusto(v).txt : app.usd(v));
/** O título de um valor em US$ convertido: de onde vem a % e o US$ (secundário). */
export const tituloDoCusto = (v) => (LIGADA ? usoDoCusto(v).titulo : 'do limite da semana');
/** O uso de uma execução: com a ponte, o ≈% medido (ou convertido do custo); sem ela, a % do protótipo. */
export const usoTxt = (app, r) => (LIGADA ? usoDaExecucao(r).txt : app.usd(r?.custo || 0));
export const tituloDoUso = (r) => (LIGADA ? usoDaExecucao(r).titulo : 'do limite da semana');
export const tokensTxt = (n) => `${((Number(n) || 0) / 1000).toFixed(1).replace('.', ',')}K`;

// ------------------------------------------------------------------ as ferramentas, em português (igual a skills/skills.ts da ponte)
const ACOES = {
  Read: 'Ler as notas', Grep: 'Buscar nas notas', Glob: 'Achar arquivos nas notas', Edit: 'Editar notas', Write: 'Escrever notas',
  Bash: 'Rodar comandos no terminal', WebFetch: 'Abrir páginas da web', WebSearch: 'Pesquisar na web', TodoWrite: 'Anotar os passos',
  mcp__lifeos__entregar: 'Publicar o resultado em Entregas', mcp__lifeos__notificar: 'Notificar você', mcp__lifeos__propor: 'Propor mudanças nas notas',
  mcp__lifeos__publicar_artefato: 'Publicar um artefato', mcp__lifeos__acao_resultado: 'Confirmar uma ação na agenda ou no e-mail', mcp__lifeos__tarefas_criar: 'Criar tarefas',
};
const CONECTORES = { google_calendar: 'Google Agenda', 'google-calendar': 'Google Agenda', gcal: 'Google Agenda', gmail: 'Gmail', telegram: 'Telegram', playwright: 'Navegador', navegador: 'Navegador', browser: 'Navegador', 'claude-in-chrome': 'Navegador' };
export function acaoDaFerramenta(f) {
  const nome = String(f).replace(/\(.*\)$/, '');
  if (ACOES[f]) return ACOES[f];
  if (ACOES[nome]) return f === nome ? ACOES[nome] : `${ACOES[nome]}: ${f.slice(nome.length + 1, -1)}`;
  const m = /^mcp__.+?__(.+)$/.exec(f);
  if (m) return m[1].replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  return f;
}
export function conectorDaFerramenta(f) {
  const m = /^mcp__(.+?)(?:__.*)?$/.exec(f);
  if (!m) return 'Memória';
  const s = m[1].replace(/^claude_ai_/, '');
  if (s === 'lifeos') return 'Memória';
  return CONECTORES[s.toLowerCase()] || s.replace(/[_-]+/g, ' ').trim();
}
/** `allowed-tools` vem como lista YAML ou como texto ("Read, Grep, Bash(git log *)"). */
export function ferramentasDe(v) {
  if (Array.isArray(v)) return v.flatMap(ferramentasDe);
  if (typeof v !== 'string') return [];
  const saida = []; let atual = '', fundo = 0;
  for (const c of v) {
    if (c === '(') fundo++;
    if (c === ')') fundo = Math.max(0, fundo - 1);
    if (fundo === 0 && (c === ',' || /\s/.test(c))) { if (atual.trim()) saida.push(atual.trim()); atual = ''; continue; }
    atual += c;
  }
  if (atual.trim()) saida.push(atual.trim());
  return saida;
}
const PARECE_FERRAMENTA = /^(mcp__[\w-]+(__[\w*-]+)?|[A-Z][A-Za-z]+(\(.*\))?)$/;
export const pareceFerramenta = (t) => PARECE_FERRAMENTA.test(String(t).trim());

// ------------------------------------------------------------------ o frontmatter do SKILL.md (trocar uma chave de lista sem mexer no resto)
/** Troca (ou tira, com lista vazia) a chave `chave:` do cabeçalho por uma lista YAML; o resto do arquivo fica igual. */
export function trocarListaNoCabecalho(texto, chave, lista) {
  const linhas = texto.split('\n');
  if (linhas[0].trim() !== '---') return texto;
  const fim = linhas.findIndex((l, k) => k > 0 && l.trim() === '---');
  if (fim < 0) return texto;
  const cab = linhas.slice(1, fim);
  const ini = cab.findIndex((l) => new RegExp(`^${chave}\\s*:`).test(l));
  const bloco = lista.length ? [`${chave}:`, ...lista.map((x) => `  - ${x}`)] : [];
  if (ini < 0) cab.push(...bloco);
  else {
    let k = ini + 1;
    while (k < cab.length && (/^\s+\S/.test(cab[k]) || /^\s*-\s/.test(cab[k]))) k++;
    cab.splice(ini, k - ini, ...bloco);
  }
  return ['---', ...cab, ...linhas.slice(fim)].join('\n');
}

// ------------------------------------------------------------------ um diff unificado (git) aplicado de volta: "Desfazer" um aprendizado
/** As linhas `-`/`+` do diff de um arquivo, em blocos (`@@`). */
export function blocosDoDiff(diff, caminho) {
  const partes = String(diff || '').split(/^diff --git /m);
  const doArq = partes.find((p) => p.startsWith(`a/${caminho} `) || p.includes(` b/${caminho}\n`));
  if (!doArq) return { novo: false, blocos: [] };
  const novo = /^new file mode|^--- \/dev\/null/m.test(doArq);
  const blocos = [];
  let atual = null;
  for (const l of doArq.split('\n')) {
    if (l.startsWith('@@')) { atual = { antes: [], depois: [] }; blocos.push(atual); continue; }
    if (!atual || l.startsWith('\\')) continue;
    if (l.startsWith('-')) atual.antes.push(l.slice(1));
    else if (l.startsWith('+')) atual.depois.push(l.slice(1));
    else if (l.startsWith(' ')) { atual.antes.push(l.slice(1)); atual.depois.push(l.slice(1)); }
  }
  return { novo, blocos };
}
/** Aplica os blocos (de `de` para `para`) no texto; `null` se algum bloco não casa mais (o arquivo mudou depois). */
export function aplicarBlocos(texto, blocos, de, para) {
  let saida = texto;
  for (const b of blocos) {
    const a = b[de].join('\n'), d = b[para].join('\n');
    if (!a) return null;
    const k = saida.indexOf(a);
    if (k < 0 || saida.indexOf(a, k + 1) >= 0) return null; // não acha, ou acha em dois lugares: não arrisca
    saida = saida.slice(0, k) + d + saida.slice(k + a.length);
  }
  return saida;
}

// ------------------------------------------------------------------ cache: troca o conteúdo sem trocar o array (as páginas guardam a referência)
function trocar(arr, novos) { arr.length = 0; for (const x of novos) arr.push(x); }
/** Troca a lista mantendo os mesmos objetos para as chaves que continuam (uma página aberta guarda a referência). */
function mesclar(arr, novos, chave) {
  const ja = new Map(arr.map((x) => [x[chave], x]));
  trocar(arr, novos.map((n) => { const v = ja.get(n[chave]); if (!v) return n; restaurar(v, n); return v; }));
}
const copia = (o) => { try { return structuredClone(o); } catch { return JSON.parse(JSON.stringify(o)); } };
function restaurar(obj, antes) { for (const k of Object.keys(obj)) if (!(k in antes)) delete obj[k]; Object.assign(obj, antes); }
const falhou = (mensagem, e) => loja.avisar('erro', { mensagem: `${mensagem}: ${e?.message || 'a ponte recusou.'}`, erro: e });

/** A skill da ponte, com os campos que as páginas leem garantidos. */
function normalSkill(s) {
  s.slug ??= String(s.nome || '').replace(/^\//, '');
  for (const k of ['conectores', 'le', 'escreve', 'rotinas', 'regras', 'exemplos', 'perms', 'ferramentas', 'semanas', 'aprendizados']) if (!Array.isArray(s[k])) s[k] = [];
  if (!s.semanas.length) s.semanas = Array(12).fill(0);
  s.usos ??= 0; s.custoMedio ??= 0; s.desc ??= ''; s.fluxo ??= s.nome;
  return s;
}
/** A rotina da ponte, idem. */
function normalRotina(r) {
  for (const k of ['livre', 'aprova', 'nunca', 'hist']) if (!Array.isArray(r[k])) r[k] = [];
  r.colunas ??= { livre: [], aprovacao: [], nunca: [] };
  r.ag ??= { freq: 'dia', hora: '09:00' };
  r.modelo ||= 'Sonnet'; r.custoMes ??= 0; r.desc ??= ''; r.tipo ||= 'ativa';
  return r;
}

const PAGINAS = new Map(); // slug → Promise<página da skill>
const HISTORICOS = new Map(); // id da rotina → Promise<historico>
const COMANDOS = new Map(); // id da execução → Promise<{ comando, teto, maxTurnos, modelo }> (teto e maxTurnos só nos lotes internos)
let aviso = 'O LifeOS precisa estar ligado para a rotina rodar.';

async function recarregar(nome) {
  try {
    if (nome === 'skills') mesclar(loja.skills, (await ponte.get('/api/skills')).skills.map(normalSkill), 'nome');
    else { const r = await ponte.get('/api/rotinas'); if (r.aviso) aviso = r.aviso; mesclar(loja.rotinas, r.rotinas.map(normalRotina), 'id'); }
    loja.avisar('muda', { recurso: nome, op: 'recarregar' });
  } catch (err) { console.warn('[claude] recarregar', nome, err); }
}
function upsert(arr, chave, dado) {
  const k = arr.findIndex((x) => x[chave] === dado[chave]);
  if (k >= 0) Object.assign(arr[k], dado); else arr.push(dado);
  return k >= 0 ? arr[k] : dado;
}

if (LIGADA) {
  loja.recurso('skills', {
    lote: true,
    carregar(lista) { if (Array.isArray(lista)) mesclar(loja.skills, lista.map(normalSkill), 'nome'); },
    aplicar({ op, id, dado }) {
      if (op === 'recarregar') return void recarregar('skills');
      const slug = String(id || dado?.slug || dado?.nome || '').replace(/^\//, '');
      PAGINAS.delete(slug);
      if (op === 'removeu') { const k = loja.skills.findIndex((s) => s.slug === slug); if (k >= 0) loja.skills.splice(k, 1); return; }
      if (dado?.nome) upsert(loja.skills, 'nome', normalSkill(dado));
    },
  });
  loja.recurso('rotinas', {
    lote: true,
    carregar(lista) { if (Array.isArray(lista)) mesclar(loja.rotinas, lista.map(normalRotina), 'id'); },
    aplicar({ op, id, dado }) {
      if (op === 'recarregar') return void recarregar('rotinas');
      HISTORICOS.delete(id);
      if (op === 'removeu') { const k = loja.rotinas.findIndex((x) => x.id === id); if (k >= 0) loja.rotinas.splice(k, 1); return; }
      if (dado?.id) upsert(loja.rotinas, 'id', normalRotina(dado));
    },
  });
  // uma execução nova de uma skill ou rotina muda as listas da página dela (Execuções, Histórico)
  loja.em('muda', (e) => {
    const m = e.detail; if (m?.recurso !== 'execucoes' || m.op !== 'criou') return;
    const r = loja.exec(m.id); if (!r) return;
    PAGINAS.delete(String(r.fluxo || '').replace(/^\//, ''));
    if (r.rotina) HISTORICOS.delete(r.rotina);
  });
}

// ------------------------------------------------------------------ skills
/** A página da skill (`GET /api/skills/:nome`): o SKILL.md inteiro, as execuções, os aprendizados, as rotinas. */
export function lerSkill(slug, { forcar = false } = {}) {
  if (!LIGADA) return Promise.resolve(null);
  if (forcar) PAGINAS.delete(slug);
  if (!PAGINAS.has(slug)) {
    const p = ponte.get(`/api/skills/${encodeURIComponent(slug)}`).catch((e) => { PAGINAS.delete(slug); throw e; });
    PAGINAS.set(slug, p);
  }
  return PAGINAS.get(slug);
}

/**
 * Grava o SKILL.md (tipo A, `PUT /api/skills/:nome`). Otimista: a página (`pagina`) e a linha da lista mudam na
 * hora; se a ponte recusar (cabeçalho com `model`, YAML inválido…), voltam ao que eram e a promessa rejeita com o erro.
 */
export async function gravarSkill(slug, texto, pagina) {
  const s = loja.skills.find((x) => x.slug === slug);
  const antes = pagina ? copia(pagina) : null;
  if (pagina) pagina.texto = texto;
  loja.avisar();
  try {
    const nova = await ponte.put(`/api/skills/${encodeURIComponent(slug)}`, { texto });
    PAGINAS.set(slug, Promise.resolve(nova));
    if (pagina) restaurar(pagina, nova);
    const { texto: _t, corpo: _c, fm: _f, aprendizados: _a, execucoes: _e, rotinasQueUsam: _r, linhas: _l, bytes: _b, ...resumo } = nova;
    if (s) Object.assign(s, normalSkill(resumo)); else loja.skills.push(normalSkill(resumo));
    loja.avisar();
    return nova;
  } catch (e) {
    if (pagina && antes) restaurar(pagina, antes);
    loja.avisar();
    throw e;
  }
}

/** O diff de um commit (`GET /api/historico/:commit`), só a parte do SKILL.md. */
const DIFFS = new Map();
export function diffDoAprendizado(commit, caminho) {
  if (!DIFFS.has(commit)) DIFFS.set(commit, ponte.get(`/api/historico/${encodeURIComponent(commit)}`).then((r) => blocosDoDiff(r.diff, caminho)).catch((e) => { DIFFS.delete(commit); throw e; }));
  return DIFFS.get(commit);
}

// ------------------------------------------------------------------ rotinas
export const avisoDasRotinas = () => aviso;
/** Lê de novo a lista (traz o aviso honesto da ponte). */
export function lerRotinas() { return LIGADA ? recarregar('rotinas') : Promise.resolve(); }

/** As últimas passagens da rotina (`GET /api/rotinas/:id` → `historico`). */
export function historicoDaRotina(id, { forcar = false } = {}) {
  if (!LIGADA) return Promise.resolve(null);
  if (forcar) HISTORICOS.delete(id);
  if (!HISTORICOS.has(id)) {
    HISTORICOS.set(id, ponte.get(`/api/rotinas/${encodeURIComponent(id)}`).then((r) => { if (r.aviso) aviso = r.aviso; return r.historico || []; }).catch((e) => { HISTORICOS.delete(id); throw e; }));
  }
  return HISTORICOS.get(id);
}

/**
 * Uma escrita tipo A numa rotina: `mudar(r)` aplica na hora, `chamada()` vai à ponte e devolve a rotina da ponte
 * (`RotinaNaTela`), que substitui a do cache. Se a ponte recusar, a rotina volta ao que era e sai o toast de erro.
 */
async function escreverRotina(r, mudar, chamada, mensagem) {
  const antes = copia(r);
  mudar(r); loja.avisar();
  try {
    const nova = await chamada();
    if (nova?.id) restaurar(r, normalRotina(nova));
    loja.avisar();
    return r;
  } catch (e) {
    restaurar(r, antes); loja.avisar(); falhou(mensagem, e);
    return null;
  }
}
/** `PUT /api/rotinas/:id` com os campos da tela (`ag`, `modelo`, `livre`, `aprovacao`, `nunca`). */
export function salvarRotina(r, campos, mudar = () => {}) {
  if (!LIGADA) { mudar(r); loja.avisar(); return Promise.resolve(r); }
  return escreverRotina(r, mudar, () => ponte.put(`/api/rotinas/${encodeURIComponent(r.id)}`, campos), 'A rotina não foi salva');
}
export function ligarRotina(r, ligada) {
  const mudar = (x) => { x.ligada = ligada; };
  if (!LIGADA) { mudar(r); loja.avisar(); return Promise.resolve(r); }
  return escreverRotina(r, mudar, () => ponte.post(`/api/rotinas/${encodeURIComponent(r.id)}/${ligada ? 'ligar' : 'pausar'}`), ligada ? 'A rotina não foi ligada' : 'A rotina não foi pausada');
}
/** "Rodar agora" (tipo C): `POST /api/rotinas/:id/rodar`, uma execução com `origem: rotina`. Devolve a execução da loja. */
export async function rodarRotina(r) {
  try {
    const { execucao, rotina } = await ponte.post(`/api/rotinas/${encodeURIComponent(r.id)}/rodar`);
    if (rotina?.id) restaurar(r, normalRotina(rotina));
    HISTORICOS.delete(r.id);
    await loja.atualizar(execucao.id);
    loja.avisar();
    return loja.exec(execucao.id) || execucao;
  } catch (e) { falhou(`${r.nome} não rodou`, e); return null; }
}

// ------------------------------------------------------------------ excluir (vai para a lixeira, restaurável)
/** As três skills de manutenção (`SKILLS_DE_MANUTENCAO` na ponte): a agenda e o e-mail dependem delas, não se excluem. */
export const SKILLS_DE_MANUTENCAO = new Set(['/aplicar-acoes', '/espelhar-agenda', '/espelhar-email']);
export const skillDeManutencao = (s) => SKILLS_DE_MANUTENCAO.has('/' + String(s?.slug || s?.nome || '').replace(/^\//, ''));

/**
 * Tira um item de uma lista do cache na hora (escrita otimista) e chama a ponte. Se a ponte recusar, o item volta para
 * o mesmo lugar e a promessa rejeita com o erro (a página mostra o toast com a mensagem da ponte).
 */
async function excluirDaLista(arr, item, chamada) {
  const k = arr.indexOf(item);
  if (k >= 0) arr.splice(k, 1);
  loja.avisar();
  try {
    return await chamada();
  } catch (e) {
    if (k >= 0 && !arr.includes(item)) arr.splice(Math.min(k, arr.length), 0, item);
    loja.avisar();
    throw e;
  }
}
/** `DELETE /api/rotinas/:id`: o YAML vai para a lixeira e o agendador esquece a rotina. Resolve com `{ idLixeira }`. */
export function excluirRotina(r) {
  if (!LIGADA) return excluirDaLista(loja.rotinas, r, async () => ({ idLixeira: null }));
  return excluirDaLista(loja.rotinas, r, async () => {
    const x = await ponte.del(`/api/rotinas/${encodeURIComponent(r.id)}`);
    HISTORICOS.delete(r.id);
    return x;
  });
}
/** `DELETE /api/skills/:nome`: a pasta da skill vai para a lixeira. As de manutenção a ponte recusa (403). */
export function excluirSkill(s) {
  if (!LIGADA) return excluirDaLista(loja.skills, s, async () => ({ idLixeira: null }));
  return excluirDaLista(loja.skills, s, async () => {
    const x = await ponte.del(`/api/skills/${encodeURIComponent(s.slug)}`);
    PAGINAS.delete(s.slug);
    return x;
  });
}
/** "Desfazer" no aviso: `POST /api/restaurar` traz o item de volta do mesmo jeito que Memória › Lixeira. */
export async function restaurarDaLixeira(id) {
  const r = await ponte.post('/api/restaurar', { id });
  await Promise.all([recarregar('skills'), recarregar('rotinas')]);
  return r;
}
if (LIGADA) {
  // restaurar pela Lixeira (aqui ou em Memória) devolve uma skill ou uma rotina: a ponte só avisa a lixeira, então as
  // duas listas se releem (a das rotinas o agendador também avisa, quando vê o arquivo de volta)
  let espera = null;
  ponte.em('muda', (m) => {
    if (m?.recurso !== 'lixeira' || m.op !== 'removeu') return;
    clearTimeout(espera);
    espera = setTimeout(() => { recarregar('skills'); recarregar('rotinas'); }, 150);
  });
}
/**
 * O aviso de "foi para a lixeira", com "Desfazer" (quando há o item da lixeira). O aviso vive em `#toasts`, fora da
 * página (que já saiu): o clique é ouvido no próprio aviso.
 */
export function avisarExcluido(app, html, idLixeira, nome) {
  app.toast(`${html}${idLixeira ? ` <a href="#" data-desfazer-lixeira="${app.esc(idLixeira)}">Desfazer</a>` : ''}`, 8000);
  const t = document.querySelector('#toasts .toast:last-child');
  t?.addEventListener('click', (e) => {
    const a = e.target.closest('[data-desfazer-lixeira]'); if (!a) return;
    e.preventDefault();
    t.remove();
    restaurarDaLixeira(a.dataset.desfazerLixeira).then(
      () => app.toast(`<b>${app.esc(nome)}</b> voltou da lixeira.`),
      (err) => app.toast(`${app.esc(nome)} não voltou da lixeira: ${app.esc(err?.message || 'a ponte recusou.')}`, 6000, { erro: true }),
    );
  });
}

// ------------------------------------------------------------------ execuções
/** O "comando equivalente" (`GET /api/execucoes/:id/comando`): o pedido com o modelo (limite de custo e de turnos só nos lotes internos). */
export function comandoDaExecucao(id) {
  if (!LIGADA) return Promise.resolve(null);
  if (!COMANDOS.has(id)) COMANDOS.set(id, ponte.get(`/api/execucoes/${encodeURIComponent(id)}/comando`).catch((e) => { COMANDOS.delete(id); throw e; }));
  return COMANDOS.get(id);
}
/** Busca na ponte uma execução que o cache não tem (ou só tem pela entrega); resolve com ela, ou `null`. */
export async function buscarExecucao(id) {
  if (!LIGADA) return loja.exec(id) || null;
  // o cache traz as 100 últimas: com menos que isso, ou com um número no meio delas, o que não está lá não existe
  // (e não vale um 404 no console); só busca a mais antiga que o cache, a que só veio pela entrega, ou uma recém-criada
  const ja = loja.exec(id);
  const nums = loja.execucoes.filter((x) => !x.provisoria && !x.parcial).map((x) => Number(x.id)).filter(Number.isFinite);
  const n = Number(id);
  if (!ja && Number.isFinite(n) && nums.length && (nums.length < 100 || n >= Math.min(...nums)) && n <= Math.max(...nums)) return null;
  await loja.atualizar(id);
  const r = loja.exec(id);
  return r && !r.parcial ? r : r || null;
}
/** As execuções da ponte com os filtros da Atividade (`GET /api/execucoes?skill=&rotina=&estado=&q=`), além do cache. */
export async function buscarExecucoes({ skill, rotina, estado, q } = {}) {
  if (!LIGADA) return [];
  const p = new URLSearchParams({ limite: '200' });
  if (skill) p.set('skill', skill);
  if (rotina) p.set('rotina', rotina);
  if (estado) p.set('estado', estado);
  if (q) p.set('q', q);
  const lista = await ponte.get(`/api/execucoes?${p}`);
  return (Array.isArray(lista) ? lista : []).map((x) => {
    x.id = String(x.id); x.etapas = Array.isArray(x.etapas) ? x.etapas : []; x.arquivos = x.arquivos || [];
    for (const e of x.etapas) { e.deps ||= []; e.linhas ||= []; }
    return x;
  });
}
