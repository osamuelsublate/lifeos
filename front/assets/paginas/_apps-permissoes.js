// As permissões de um app plugin (docs/reestruturacao/spec.md §6.3, onda 5.3): a janela que a tela do app abre pelo
// botão Permissões. Mostra o que o app pediu no contrato (`permissoes` do lifeos-app.json), cada uma com o estado
// ("pedido" ou "concedida") e a chave de ligar e desligar. `GET|PUT /api/apps/:slug/permissoes`. O app só usa a API do
// LifeOS no que está concedido; o resto ele recebe como 403, com o motivo.
import { ponte } from '../ponte.js';

const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const rota = (slug) => `/api/apps/${encodeURIComponent(slug)}/permissoes`;

/** Abre a janela das permissões do app `slug`. */
export function abrirPermissoes(app, slug, nome = slug) {
  const { svg, esc } = app;
  const j = app.janela(`<div class="janela-cab">${svg('shield')}Permissões de ${esc(nome)}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo" data-perm><p class="p suave">${svg('giro', 'st gira')} Lendo…</p></div>
    <div class="janela-pe"><button class="btn" data-fechar>Fechar</button></div>`, { classe: 'perm-app' });
  const corpo = j.el.querySelector('[data-perm]');
  let d = null, gravando = null;

  function desenhar() {
    if (!d) return;
    if (!d.permissoes.length) {
      corpo.innerHTML = `<p class="p">${esc(d.nome)} não pediu nada ao LifeOS.</p>
        <p class="p suave">Um app pede o que precisa em <code>permissoes</code> no <code>lifeos-app.json</code> (ler uma pasta de notas, a agenda, o e-mail, usar o Claude, mandar avisos); o pedido aparece aqui para você conceder.</p>`;
      return;
    }
    const linhas = d.permissoes.map((p) => `
      <li class="perm-linha" style="display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--borda)">
        <div style="flex:1;min-width:0"><b>${esc(p.nome)}</b>: <span class="${p.concedida ? 'ok' : 'suave'}" data-perm-estado="${atr(p.permissao)}">${p.concedida ? 'concedida' : 'pedido'}</span>
          <div class="p suave">${esc(p.descricao)}</div></div>
        <button type="button" class="cfg-chave ${p.concedida ? 'on' : ''}" role="switch" aria-checked="${p.concedida}" data-perm-chave="${atr(p.permissao)}"
          title="${p.concedida ? 'Tirar a permissão' : 'Conceder'}: ${atr(p.nome)}"${gravando ? ' disabled' : ''}${gravando === p.permissao ? ' aria-busy="true"' : ''}><i></i></button>
      </li>`).join('');
    const aviso = d.api && !d.api.escutando && d.api.erro
      ? `<p class="p suave" style="margin-top:10px">${svg('flag', 'st perigo')} A API do LifeOS para os apps está fora do ar agora: ${esc(d.api.erro)}</p>` : '';
    corpo.innerHTML = `<p class="p suave">O que ${esc(d.nome)} pediu ao LifeOS. Sem a sua permissão, o app recebe um "sem permissão" e nada acontece.</p>
      <ul style="list-style:none;margin:8px 0 0;padding:0">${linhas}</ul>${aviso}`;
  }

  async function carregar() {
    try { d = await ponte.get(rota(slug)); desenhar(); }
    catch (e) { corpo.innerHTML = `<p class="p">${svg('flag', 'st perigo')} Não deu para ler as permissões: ${esc(e.message)}</p>`; }
  }

  corpo.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-perm-chave]');
    if (!b || gravando || !d) return;
    const permissao = b.dataset.permChave, p = d.permissoes.find((x) => x.permissao === permissao);
    if (!p) return;
    gravando = permissao; desenhar();
    try {
      d = await ponte.put(rota(slug), { permissao, concedida: !p.concedida });
      app.toast(!p.concedida ? `Concedido: ${esc(p.nome)}` : `Permissão tirada: ${esc(p.nome)}`);
    } catch (e) { app.toast(`Não deu para mudar a permissão: ${esc(e.message)}`, 6000, { erro: true }); }
    finally { gravando = null; desenhar(); }
  });

  carregar();
  return j;
}
