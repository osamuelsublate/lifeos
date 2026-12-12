"""Gera o material do tutorial.html a partir do próprio app: para cada tela do tour completo, o print inteiro nos dois
temas e a caixa de cada região do tour (os mesmos textos do botão "?"). O roteiro e os tours vêm da própria casca
(`window.lifeosTour`, casca/src/onboarding/), então o tutorial tem sempre as mesmas telas do tour completo.

Rode contra uma ponte com o cofre de demonstração (nunca o seu cofre: os prints vão para o repositório), por exemplo a
de um teste de tela, e passe a URL:

  uv run --with playwright python casca/public/tutorial/gerar.py http://127.0.0.1:<porta>/index.html

Saída: tutorial/dados.json + tutorial/<tema>/<tela>.jpg
"""
import json, os, pathlib, re, sys
from playwright.sync_api import sync_playwright

AQUI = pathlib.Path(__file__).resolve().parent
BASE = next((a for a in sys.argv[1:] if a.startswith('http')), os.environ.get('LIFEOS_URL', ''))
if not BASE:
    sys.exit('passe a URL de uma ponte com o cofre de demonstração (ou LIFEOS_URL)')
CHROME = os.environ.get('LIFEOS_CHROME')
LARG = 1280
JS_CAIXAS = """(sels) => sels.map((s) => {
  let el = null; try { el = document.querySelector(s); } catch { el = null; }
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return null;
  return [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)];
})"""
JS_TOUR = "(casca) => (casca ? window.lifeosTour.casca() : window.lifeosTour.pagina())"


def main():
    telas, avisos = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], **({'executable_path': CHROME} if CHROME else {}))
        paginas = {}
        for tema in ('escuro', 'claro'):
            pg = b.new_page(viewport={'width': LARG, 'height': 800})
            pg.add_init_script(f"try {{ localStorage.setItem('lifeos-tema', '{tema}') }} catch (e) {{}}")
            pg.on('pageerror', lambda e: avisos.append('erro na página: ' + str(e)[:160]))
            pg.goto(BASE + '?semtour#/')
            pg.wait_for_selector('#conteudo > *', timeout=60000)
            pg.wait_for_timeout(2500)
            paginas[tema] = pg
        roteiro = paginas['escuro'].evaluate("window.lifeosTour.roteiro()")
        for cap in roteiro:
            tela = {'id': cap['id'], 'grupo': cap['grupo'], 'rota': cap['rota'], 'nome': cap['nome'], 'resumo': '', 'regioes': []}
            tour = None
            for tema, pg in paginas.items():
                pg.evaluate("r => { location.hash = '#/' + r }", cap['rota'])
                pg.wait_for_timeout(2600)
                pg.evaluate("document.getElementById('conteudo')?.scrollTo(0, 0)")
                tour = pg.evaluate(JS_TOUR, cap['id'] == 'casca')
                if not tour:
                    break
                caixas = pg.evaluate(JS_CAIXAS, [r['sel'] for r in tour['regioes']])
                (AQUI / tema).mkdir(exist_ok=True)
                pg.screenshot(path=str(AQUI / tema / f"{cap['id']}.jpg"), full_page=True, type='jpeg', quality=72, timeout=180000)
                tela.setdefault('alt', {})[tema] = pg.evaluate('document.documentElement.scrollHeight')
                tela.setdefault('caixas', {})[tema] = caixas
            if not tour:
                avisos.append(f"sem tour: {cap['id']} ({cap['rota'] or 'início'})")
                continue
            tela['resumo'] = tour.get('resumo', '')
            for n, r in enumerate(tour['regioes']):
                cx = {t: tela['caixas'][t][n] for t in tela['caixas']}
                if not all(cx.values()):
                    continue  # região que não estava na tela nesta rota
                tela['regioes'].append({k: r.get(k) for k in ('titulo', 'tipo', 'voce', 'claude', 'como', 'experimente')} | {'caixa': cx})
            del tela['caixas']
            telas.append(tela)
            print('ok', cap['id'], len(tela['regioes']), 'regiões', flush=True)
        b.close()
    (AQUI / 'dados.json').write_text(json.dumps({'larg': LARG, 'telas': telas}, ensure_ascii=False, indent=1))
    print(len(telas), 'telas,', sum(len(t['regioes']) for t in telas), 'regiões')
    for a in sorted(set(avisos)):
        print('aviso:', a)
    return 1 if any(a.startswith('erro') for a in avisos) else 0


if __name__ == '__main__':
    sys.exit(main())
