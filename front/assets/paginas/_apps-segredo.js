// Os segredos de um app plugin (docs/reestruturacao/spec.md §3.2, §4.3, onda 3.4): a janela que a tela do app abre pelo
// botão Segredos. Mostra o que o app pediu no contrato (`segredos` do lifeos-app.json), cada um com a descrição, o
// estado ("preenchido" ou "falta") e um campo de senha. `GET|PUT /api/apps/:slug/segredos`. O valor só vai: a ponte
// nunca o devolve, e o campo volta vazio depois de salvar. Salvar com o app ligado reinicia o app.
import { ponte } from '../ponte.js';

const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const rota = (slug) => `/api/apps/${encodeURIComponent(slug)}/segredos`;

/** Abre a janela dos segredos do app `slug`. */
export function abrirSegredos(app, slug, nome = slug) {
  const { svg, esc } = app;
  const j = app.janela(`<div class="janela-cab">${svg('hex')}Segredos de ${esc(nome)}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <form data-seg-form autocomplete="off">
      <div class="janela-corpo" data-seg style="max-height:70vh;overflow:auto"><p class="p suave">${svg('giro', 'st gira')} Lendo…</p></div>
      <div class="janela-pe"><button type="button" class="btn" data-fechar>Fechar</button><button type="submit" class="btn pri" data-seg-salvar hidden>Salvar</button></div>
    </form>`, { classe: 'seg-app' });
  const form = j.el.querySelector('[data-seg-form]');
  const corpo = j.el.querySelector('[data-seg]');
  const salvar = j.el.querySelector('[data-seg-salvar]');
  let d = null, gravando = false;

  function desenhar() {
    if (!d) return;
    salvar.hidden = !d.segredos.length;
    salvar.disabled = gravando;
    salvar.toggleAttribute('aria-busy', gravando);
    if (!d.segredos.length) {
      corpo.innerHTML = `<p class="p">${esc(d.nome)} não precisa de nenhum segredo.</p>
        <p class="p suave">Um app que usa a chave de um serviço de fora declara o nome dela em <code>segredos</code> no <code>lifeos-app.json</code>; o pedido aparece aqui para você preencher. O valor fica só neste computador, fora do código, e o Claude nunca vê.</p>`;
      return;
    }
    const linhas = d.segredos.map((s) => `
      <li style="padding:10px 0;border-top:1px solid var(--borda)">
        <label style="display:block"><b><code>${esc(s.nome)}</code></b>: <span class="pot ${s.preenchido ? 'sucesso' : 'perigo'}" data-seg-estado="${atr(s.nome)}">${s.preenchido ? 'preenchido' : 'falta'}</span>
          ${s.descricao ? `<div class="p suave">${esc(s.descricao)}</div>` : ''}
          <input type="password" class="entrada mono" style="width:100%;margin-top:6px" data-seg-campo="${atr(s.nome)}" autocomplete="new-password" spellcheck="false"
            placeholder="${s.preenchido ? 'Deixe vazio para manter; escreva para trocar' : 'Cole aqui o valor'}"${gravando ? ' disabled' : ''}></label>
        ${s.preenchido ? `<button type="button" class="btn nu" style="margin-top:4px" data-seg-apagar="${atr(s.nome)}"${gravando ? ' disabled' : ''}>${svg('trash')}Apagar</button>` : ''}
      </li>`).join('');
    const falta = d.faltam.length
      ? `<p class="p" style="margin-top:10px">${svg('flag', 'st perigo')} Falta preencher ${esc(d.faltam.join(', '))}: o app só liga com todos preenchidos.</p>` : '';
    corpo.innerHTML = `<p class="p suave">As chaves que ${esc(nome)} usa para falar com serviços de fora. O valor fica só neste computador (fora do código e do cofre), vai para o app como variável e nunca aparece de novo aqui nem para o Claude. Salvar com o app ligado reinicia o app.</p>
      <ul style="list-style:none;margin:8px 0 0;padding:0">${linhas}</ul>${falta}`;
  }

  async function carregar() {
    try { d = await ponte.get(rota(slug)); desenhar(); }
    catch (e) { corpo.innerHTML = `<p class="p">${svg('flag', 'st perigo')} Não deu para ler os segredos: ${esc(e.message)}</p>`; }
  }

  async function mandar(valores) {
    if (gravando || !Object.keys(valores).length) return;
    gravando = true; desenhar();
    try {
      d = await ponte.put(rota(slug), { valores });
      const n = d.mudaram?.length ?? 0;
      if (!n) app.toast('Nada mudou.');
      else if (d.reiniciado) app.toast(`Salvo. ${esc(nome)} está reiniciando com o segredo novo.`);
      else if (d.aviso) app.toast(`Salvo. ${esc(d.aviso)}`, 6000);
      else app.toast(n > 1 ? 'Segredos salvos.' : 'Segredo salvo.');
    } catch (e) { app.toast(`Não deu para salvar: ${esc(e.message)}`, 6000, { erro: true }); }
    finally { gravando = false; desenhar(); }
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const valores = {};
    for (const c of corpo.querySelectorAll('[data-seg-campo]')) if (c.value.trim()) valores[c.dataset.segCampo] = c.value;
    if (!Object.keys(valores).length) return void app.toast('Escreva o valor de um segredo para salvar.');
    mandar(valores);
  });

  corpo.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-seg-apagar]');
    if (b) mandar({ [b.dataset.segApagar]: '' });
  });

  carregar();
  return j;
}
