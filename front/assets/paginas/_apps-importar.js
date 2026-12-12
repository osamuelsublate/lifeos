// Importar e exportar um app plugin (docs/reestruturacao/spec.md §3.4; onda 4.4; `ponte/src/apps/pacote.ts`).
//
// Exportar (o botão Exportar da barra do app): "Exportar" baixa `<slug>.zip` (o código, sem node_modules nem dados);
// "Exportar com dados" baixa `<slug>-com-dados.zip`, com o banco e os arquivos (nunca as chaves, os segredos nem as
// permissões). `GET /api/apps/:slug/exportar[?dados=1]`, com o token no cabeçalho, salvo pelo navegador.
//
// Importar (o botão Importar da lista de Apps): a janela pede um .zip, uma pasta da máquina ou um endereço git
// (https://), manda para `POST /api/apps/importar` e mostra o resumo (o que o app faz, simples ou guarda-chuva, as
// permissões que pede, a internet, os segredos, os dados). Nada é instalado antes de "Instalar"
// (`POST /api/apps/importar/:id/instalar`): aí o app entra em `~/lifeos-apps/<slug>/` (com " 2" no nome se já existe),
// as permissões começam desligadas e ele sobe. Fechar sem instalar descarta (`DELETE /api/apps/importar/:id`).
import { ponte } from '../ponte.js';

const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tamanho = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const BANCOS = { sqlite: 'SQLite', tinydb: 'TinyDB', postgres: 'Postgres', nenhum: 'sem banco' };

// ====================================================================================================== exportar

/** Baixa o zip do app (o token vai no cabeçalho, então o download passa por um `fetch` e um link temporário). */
async function baixar(app, slug, comDados) {
  const token = document.querySelector('meta[name="lifeos-token"]')?.content || '';
  const r = await fetch(`/api/apps/${encodeURIComponent(slug)}/exportar${comDados ? '?dados=1' : ''}`, { headers: { 'X-LifeOS-Token': token } });
  if (!r.ok) {
    const d = await r.json().catch(() => null);
    throw new Error(d?.erro?.mensagem || `Erro ${r.status}.`);
  }
  const nome = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || `${slug}.zip`;
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return nome;
}

/** O menu do botão Exportar da barra do app: com ou sem os dados. */
export function abrirExportar(app, slug, nome, ancora) {
  const { svg, esc } = app;
  const m = app.menu(ancora, `<button data-exportar="">${svg('box')}Exportar<span class="p suave" style="display:block">o app, sem os dados</span></button>
    <button data-exportar="dados">${svg('database')}Exportar com dados<span class="p suave" style="display:block">o app, o banco e os arquivos</span></button>`);
  m?.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-exportar]'); if (!b) return;
    const comDados = b.dataset.exportar === 'dados';
    try {
      const arquivo = await baixar(app, slug, comDados);
      app.toast(`${esc(nome)} exportado: <b>${esc(arquivo)}</b>.${comDados ? ' Vai com os dados; as chaves, os segredos e as permissões ficam.' : ''}`);
    } catch (e) { app.toast(`Não deu para exportar ${esc(nome)}: ${esc(e.message)}`, 7000, { erro: true }); }
  });
}

// ====================================================================================================== importar

/** A janela "Importar um app". */
export function abrirImportar(app) {
  const { svg, esc } = app;
  let fonte = 'zip', arquivo = null, resumo = null, pedindo = false, instalado = false;
  const j = app.janela(`<div class="janela-cab">${svg('fileup')}Importar um app<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha" data-imp></div>
    <div class="janela-pe" data-imp-pe></div>`, { classe: 'imp-app' });
  const corpo = j.el.querySelector('[data-imp]'), pe = j.el.querySelector('[data-imp-pe]');
  // Cancelar sem instalar: a pasta temporária é apagada já (fechada de outro jeito, ela vence em uma hora)
  j.el.parentElement.addEventListener('click', (e) => { if (e.target.closest('[data-fechar]') && resumo && !instalado) ponte.del(`/api/apps/importar/${resumo.id}`).catch(() => {}); }, true);

  function desenharEscolha(erro = '') {
    resumo = null;
    const seg = [['zip', 'Arquivo .zip'], ['pasta', 'Pasta'], ['git', 'Endereço git']]
      .map(([k, n]) => `<button type="button" data-imp-fonte="${k}" class="${fonte === k ? 'on' : ''}" aria-pressed="${fonte === k}">${n}</button>`).join('');
    const campo = fonte === 'zip'
      ? `<label class="imp-soltar" data-imp-soltar style="display:flex;flex-direction:column;align-items:center;gap:6px;padding:22px;border:1.5px dashed var(--borda);border-radius:12px;cursor:pointer;text-align:center">
          ${svg('fileup')}<b data-imp-nome>${arquivo ? esc(arquivo.name) : 'Escolha o .zip do app'}</b><span class="p suave">${arquivo ? tamanho(arquivo.size) : 'ou solte o arquivo aqui'}</span>
          <input type="file" accept=".zip,application/zip,application/x-zip-compressed" data-imp-arquivo hidden></label>`
      : fonte === 'pasta'
        ? `<div><label class="p" for="imp-texto">O caminho inteiro da pasta</label><div class="campo" style="margin-top:6px">${svg('pasta')}<input type="text" id="imp-texto" data-imp-texto placeholder="/home/voce/projetos/plantas" spellcheck="false" autocomplete="off"></div></div>`
        : `<div><label class="p" for="imp-texto">O endereço do repositório (só https://)</label><div class="campo" style="margin-top:6px">${svg('branch')}<input type="url" id="imp-texto" data-imp-texto placeholder="https://github.com/fulano/plantas" spellcheck="false" autocomplete="off"></div></div>`;
    corpo.innerHTML = `<p class="p suave">Traga o app de um amigo: o .zip que ele exportou de outro LifeOS, uma pasta do seu computador ou um repositório git. Nada é instalado antes de você ver o que o app pede.</p>
      <div class="seg" role="group" aria-label="De onde vem o app">${seg}</div>
      ${campo}
      ${erro ? `<div class="aviso perigo" role="alert" data-imp-erro>${svg('info', 'st perigo')}<div style="white-space:pre-line">${esc(erro)}</div></div>` : ''}`;
    pe.innerHTML = `<button class="btn" data-fechar>Cancelar</button><button class="btn pri" data-imp-ver${pedindo ? ' disabled aria-busy="true"' : ''}>${pedindo ? svg('giro', 'st gira') : svg('search')}Ver o que o app pede</button>`;
    corpo.querySelector('[data-imp-texto]')?.focus();
  }

  const linha = (titulo, html) => `<div style="display:flex;gap:12px;padding:9px 0;border-top:1px solid var(--borda)"><b style="flex:0 0 108px">${titulo}</b><div style="flex:1;min-width:0">${html}</div></div>`;

  function desenharResumo() {
    const r = resumo, outro = r.instalarComo.slug !== r.slug;
    const tipo = r.tipo === 'guarda-chuva'
      ? `Guarda-chuva: ${r.servicos.length} serviços (${r.servicos.map((s) => `<code>${esc(s.nome)}</code>${s.descricao ? ` ${esc(s.descricao)}` : ''}`).join(', ')})`
      : 'Simples: um container';
    const perms = r.permissoes.length
      ? `<ul style="margin:0;padding-left:18px">${r.permissoes.map((p) => `<li><b>${esc(p.nome)}</b><div class="p suave">${esc(p.descricao)}</div></li>`).join('')}</ul><p class="p suave" style="margin:6px 0 0">Começam todas desligadas: você liga cada uma em Permissões, na tela do app, se quiser.</p>`
      : '<span class="suave">Não pede nada ao LifeOS.</span>';
    const internet = r.internet.length
      ? `Pode receber pedidos da internet em ${r.internet.map((x) => `<code>${esc(x)}</code>`).join(', ')}, só se você ligar a internet do app.`
      : '<span class="suave">Não usa a internet.</span>';
    const segredos = r.segredos.length
      ? `${r.segredos.map((x) => `<code>${esc(x)}</code>`).join(', ')}<div class="p suave">Você preenche os valores depois, na tela do app.</div>`
      : '<span class="suave">Nenhum.</span>';
    const dados = r.dados.vem ? `Vem com dados: ${r.dados.arquivos} ${r.dados.arquivos === 1 ? 'arquivo' : 'arquivos'} (${tamanho(r.dados.tamanho)}).` : '<span class="suave">Sem dados: o app começa vazio.</span>';
    corpo.innerHTML = `<div data-imp-resumo><h3 style="display:flex;align-items:center;gap:8px;margin:0">${svg(r.icone || 'apps')}${esc(r.nome)} <span class="p suave">${esc(r.versao)}</span></h3>
        <p class="p" style="margin:6px 0 0">${esc(r.descricao || 'Sem descrição.')}</p></div>
      ${outro ? `<div class="aviso atencao" data-imp-outro>${svg('info', 'st atencao')}<div>Você já tem um app com esse nome: este entra como <b>${esc(r.instalarComo.nome)}</b>.</div></div>` : ''}
      <div>
        ${linha('Tipo', tipo)}
        ${linha('Banco', esc(BANCOS[r.banco] || r.banco))}
        ${linha('Permissões', perms)}
        ${linha('Internet', internet)}
        ${linha('Segredos', segredos)}
        ${linha('Dados', dados)}
        ${linha('Tamanho', `${r.arquivos} ${r.arquivos === 1 ? 'arquivo' : 'arquivos'} (${tamanho(r.tamanho)})`)}
      </div>
      ${r.avisos.map((a) => `<div class="aviso atencao">${svg('flag', 'st atencao')}<div>${esc(a)}</div></div>`).join('')}`;
    pe.innerHTML = `<button class="btn" data-imp-voltar${pedindo ? ' disabled' : ''}>${svg('arrowleft')}Voltar</button><button class="btn" data-fechar>Cancelar</button>
      <button class="btn pri" data-imp-instalar${pedindo ? ' disabled aria-busy="true"' : ''}>${pedindo ? svg('giro', 'st gira') : svg('plus')}Instalar</button>`;
    pe.querySelector('[data-imp-instalar]')?.focus();
  }

  async function ver() {
    if (pedindo) return;
    let corpoDoPedido;
    if (fonte === 'zip') {
      if (!arquivo) return desenharEscolha('Escolha o .zip do app.');
      corpoDoPedido = arquivo.type ? arquivo : new Blob([arquivo], { type: 'application/zip' });
    } else {
      const v = corpo.querySelector('[data-imp-texto]')?.value.trim();
      if (!v) return desenharEscolha(fonte === 'pasta' ? 'Diga o caminho da pasta.' : 'Diga o endereço https:// do repositório.');
      corpoDoPedido = fonte === 'pasta' ? { pasta: v } : { git: v };
    }
    const texto = fonte !== 'zip' ? corpo.querySelector('[data-imp-texto]').value : '';
    pedindo = true; desenharEscolha();
    if (texto) corpo.querySelector('[data-imp-texto]').value = texto;
    try { resumo = await ponte.post('/api/apps/importar', corpoDoPedido); pedindo = false; desenharResumo(); }
    catch (e) { pedindo = false; desenharEscolha(e.message); if (texto) corpo.querySelector('[data-imp-texto]').value = texto; }
  }

  async function instalar() {
    if (pedindo || !resumo) return;
    pedindo = true; desenharResumo();
    try {
      const r = await ponte.post(`/api/apps/importar/${resumo.id}/instalar`);
      instalado = true; j.fechar();
      if (r.erro) app.toast(`${esc(r.nome)} foi instalado, mas não subiu: ${esc(r.erro)}`, 9000, { erro: true });
      else app.toast(`Instalando ${esc(r.nome)}: ele fica <b>Ligado</b> em alguns segundos.`);
      import('../clientes/apps.js').then((c) => c.recarregarApps?.()).catch(() => {});
      app.ir(`apps/${r.slug}`);
    } catch (e) {
      pedindo = false;
      // a importação expirou (404): volta para a escolha
      if (e.status === 404) { desenharEscolha(e.message); return; }
      desenharResumo();
      app.toast(`Não deu para instalar: ${esc(e.message)}`, 8000, { erro: true });
    }
  }

  j.el.addEventListener('click', (ev) => {
    const f = ev.target.closest('[data-imp-fonte]');
    if (f) { fonte = f.dataset.impFonte; return desenharEscolha(); }
    if (ev.target.closest('[data-imp-ver]')) return void ver();
    if (ev.target.closest('[data-imp-instalar]')) return void instalar();
    if (ev.target.closest('[data-imp-voltar]')) { if (resumo) ponte.del(`/api/apps/importar/${resumo.id}`).catch(() => {}); return desenharEscolha(); }
  });
  j.el.addEventListener('change', (ev) => {
    const i = ev.target.closest('[data-imp-arquivo]'); if (!i) return;
    arquivo = i.files?.[0] || null; desenharEscolha();
  });
  j.el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.closest('[data-imp-texto]')) { ev.preventDefault(); ver(); } });
  j.el.addEventListener('dragover', (ev) => { if (fonte === 'zip') { ev.preventDefault(); j.el.querySelector('[data-imp-soltar]')?.classList.add('on'); } });
  j.el.addEventListener('dragleave', () => j.el.querySelector('[data-imp-soltar]')?.classList.remove('on'));
  j.el.addEventListener('drop', (ev) => {
    if (fonte !== 'zip') return;
    ev.preventDefault();
    const f = ev.dataTransfer?.files?.[0]; if (f) { arquivo = f; desenharEscolha(); }
  });

  desenharEscolha();
  return j;
}
