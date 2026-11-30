// O assistente da primeira vez (prompt §11.1): sem cofre escolhido, a casca abre esta janela antes das boas-vindas.
//
// 1. Claude Code: a versão e o login (`GET /api/motor`, que roda `claude --version` e `claude auth status`, sem chamar
//    o modelo). Sem login, diz o comando; o cofre de demonstração funciona sem ele (motor simulado).
// 2. A pasta: padrão `~/lifeos`. Se já tem notas (um cofre do Obsidian), a ponte adota sem apagar nada.
// 3. Começar com: cofre vazio ou de demonstração.
// 4. Google e Gmail: opcionais, pelos conectores da conta do claude.ai (Configurações → Conectores, depois).
//
// Criar é `POST /api/instalacao` (tipo A, sem o Claude). Pronto, a página recarrega e abre as boas-vindas.

const PADRAO = '~/lifeos';

/** Abre o assistente se a ponte ainda não tem cofre. Devolve `true` quando abriu. */
export async function abrirSeFaltar(app) {
  const { ponte, esc, svg } = app;
  let inst;
  try { inst = await ponte.get('/api/instalacao'); } catch { return false; }
  if (!inst || inst.configurado) return false;
  const fixa = inst.origem === 'variavel'; // LIFEOS_COFRE manda na pasta
  const pasta = fixa ? inst.pasta : PADRAO;

  const j = app.janela(`<div class="janela-cab">${svg('home')}Primeira vez no LifeOS</div>
    <div class="janela-corpo instalacao" style="display:grid;gap:16px">
      <p class="p">O LifeOS guarda tudo numa pasta sua (o cofre): notas em Markdown, com git. O Claude Code trabalha nela quando você pede ou numa rotina.</p>
      <section><h4 style="margin:0 0 6px">1. Claude Code</h4><div id="ins-claude" class="p suave">Conferindo…</div></section>
      <section><h4 style="margin:0 0 6px">2. A pasta do cofre</h4>
        <input class="entrada" id="ins-pasta" value="${esc(pasta)}" ${fixa ? 'readonly title="Fixada pela variável LIFEOS_COFRE"' : ''} aria-label="A pasta do cofre">
        <p class="p suave" style="margin:6px 0 0">${fixa ? 'Fixada pela variável <code>LIFEOS_COFRE</code>.' : 'Se a pasta já tiver notas (um cofre do Obsidian, por exemplo), o LifeOS acrescenta só <code>CLAUDE.md</code>, <code>.claude/</code> e <code>.lifeos/</code>, sem apagar nada.'}</p>
        <p class="p suave" style="margin:6px 0 0">Ao criar, o LifeOS marca esta pasta como confiável no Claude Code (o mesmo que aceitar o aviso “Do you trust the files in this folder?” do <code>claude</code>), para ele usar as permissões do cofre.</p></section>
      <section><h4 style="margin:0 0 6px">3. Começar com</h4>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:6px"><input type="radio" name="ins-comeco" value="vazio" checked><span><b>Cofre vazio</b><br><span class="p suave">Só o modelo: as skills, as rotinas sugeridas (pausadas) e as pastas com o seu <code>CLAUDE.md</code>.</span></span></label>
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="ins-comeco" value="demonstracao" ${inst.demonstracao ? '' : 'disabled'}><span><b>Cofre de demonstração</b><br><span class="p suave">Os dados de exemplo, com as datas trazidas para hoje, e o motor simulado: nada vai ao Claude. A pasta precisa estar vazia.</span></span></label></section>
      <section><h4 style="margin:0 0 6px">4. Google Agenda e Gmail (opcional)</h4>
        <p class="p suave" style="margin:0">Vêm dos conectores da sua conta do claude.ai, não de uma senha guardada aqui. Depois, em Configurações → Conectores.</p></section>
      ${inst.git?.disponivel ? '' : `<div class="aviso perigo">${svg('info', 'st perigo')}<div>O git não foi encontrado. Instale o git e recarregue a página.</div></div>`}
      <div id="ins-erro" class="aviso perigo" hidden></div>
    </div>
    <div class="janela-pe"><button class="btn" data-fechar title="Fechar e olhar o painel sem cofre">Depois</button><span style="margin-left:auto"></span><button class="btn pri" id="ins-criar" ${inst.git?.disponivel ? '' : 'disabled'}>Criar o cofre</button></div>`, { classe: 'g' });

  ponte.get('/api/motor').then((m) => {
    const c = m?.claude, el = j.el.querySelector('#ins-claude');
    if (!el) return;
    if (!c?.versao) el.innerHTML = `${svg('info', 'st atencao')} Não achei o Claude Code. Rode <code>npm install</code> de novo na pasta do LifeOS (o pacote do SDK traz o Claude Code).`;
    else if (c.login?.presente) el.innerHTML = `${svg('check', 'st feito')} Claude Code ${esc(c.versao)}, com login${c.login.metodo ? ` (${esc(c.login.metodo)})` : ''}.`;
    else el.innerHTML = `${svg('info', 'st atencao')} Claude Code ${esc(c.versao)}, <b>sem login</b>. No terminal, rode <code>claude auth login</code> e entre com a sua conta (o passo a passo está em <code>docs/instalacao.md</code>). O cofre de demonstração funciona sem login.`;
  }, () => { const el = j.el.querySelector('#ins-claude'); if (el) el.textContent = 'Não deu para conferir o Claude Code agora. Dá para seguir e ver depois em Configurações → Servidor local.'; });

  const botao = j.el.querySelector('#ins-criar'), erro = j.el.querySelector('#ins-erro');
  botao.addEventListener('click', async () => {
    const comeco = j.el.querySelector('input[name="ins-comeco"]:checked')?.value || 'vazio';
    const p = j.el.querySelector('#ins-pasta').value.trim();
    if (!p) { erro.hidden = false; erro.textContent = 'Escolha a pasta do cofre.'; return; }
    erro.hidden = true; botao.disabled = true;
    botao.textContent = comeco === 'demonstracao' ? 'Gerando a demonstração…' : 'Criando…';
    try {
      const r = await ponte.post('/api/instalacao', { pasta: p, comeco });
      app.toast(`Cofre pronto em <code>${esc(r.pasta)}</code>. Abrindo…`, 3000);
      setTimeout(() => location.reload(), 900);
    } catch (err) {
      erro.hidden = false; erro.textContent = err.message || 'A ponte recusou.';
      botao.disabled = false; botao.textContent = 'Criar o cofre';
    }
  });
  return true;
}
