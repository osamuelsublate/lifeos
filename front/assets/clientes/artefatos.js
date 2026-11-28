// O cliente dos artefatos: liga `dados/artefatos.js` à ponte.
//
// - `GET /api/estado` traz a fatia `artefatos` (`{ origem, itens }`): a galeria lida de `artefatos/<slug>/artefato.md` e
//   das versões `vN.html` do cofre, sem o corpo das notas companheiras (vem sob demanda, `GET /api/artefatos/:slug`).
// - Cada `muda` com `recurso: "artefatos"` (`id` = slug) troca aquele artefato no cache: uma versão nova que o Claude
//   escreveu, uma publicação que entrou em Aprovações, um fixar feito em outra aba.
// - `origem` é a origem isolada (`http://127.0.0.1:<portaArtefatos>`), de onde cada versão roda num
//   `<iframe sandbox="allow-scripts">` sem `allow-same-origin`.
import { loja } from '../loja.js';
import { daPonte } from '../dados/artefatos.js';

loja.recurso('artefatos', {
  carregar(fatia) { daPonte.carregar(fatia); },
  aplicar(m) { daPonte.aplicar(m); },
});
