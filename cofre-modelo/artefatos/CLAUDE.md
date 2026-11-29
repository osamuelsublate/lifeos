# Artefatos

Objetos prontos feitos das notas: uma página, um gráfico, uma calculadora, uma linha do tempo, um 3D. O artefato nunca é
a fonte de nada: o dado continua nas notas. É o **único** objeto do LifeOS que pode sair dele, e só com o ok da pessoa.

- **Dona:** as skills `/artefato` (cria) e `/ajustar-artefato` (faz uma versão nova). Publicar por link é da
  `/publicar-artefato`, que só prepara o retrato e a revisão de privacidade e **não escreve aqui**: o
  `publico-vN.html`, o `## Compartilhado` e o `publicado:` são gravados pela ponte, no handler de
  `mcp__lifeos__publicar_artefato`, depois da aprovação.
- **Gaveta:** Artefatos.

## Arquivos

| Arquivo | O que é |
|---|---|
| `artefatos/<slug>/artefato.md` | a nota companheira |
| `artefatos/<slug>/v1.html`, `v2.html`, … | cada versão; as antigas nunca são apagadas nem reescritas |
| `artefatos/<slug>/publico-vN.html` | o retrato revisado que foi publicado (gravado pela ponte) |
| `artefatos/<slug>/retrato.json` | as notas de origem como estavam ao **Congelar** (gravado pela ponte; o retrato lê daqui) |

## Formato da nota companheira

```markdown
---
tipo: artefato
titulo: "Gastos de novembro por categoria"
formato: grafico        # pagina | grafico | calculadora | linha-do-tempo | 3d | imagem
vivo: true              # true: lê as notas ao abrir; false: retrato congelado
retrato_de: null        # a data, quando vivo: false
versao: 2               # a versão atual
de:                     # as notas de origem
  - "[[financas/2026-11.md]]"
publicado: false        # false | o link, quando publicado e aprovado (a ponte grava)
feito_por: "/artefato"  # a skill, a rotina ou "pedido seu"
dominio: financas
tags: [artefato]
criada: 2026-11-20
atualizada: 2026-11-26
---

## Feito de
- [[financas/2026-11.md]]

## Versões
- v2 · 2026-11-26 · Claude · mostrar outubro também
- v1 · 2026-11-20 · Claude · primeira versão

## Compartilhado
Não sai do LifeOS.

## Anotações
O espaço da pessoa. O que ela escrever aqui vale como pedido para as próximas versões.
```

## Formato de uma versão (`vN.html`)

- Um arquivo HTML **completo e sozinho**: CSS e JavaScript dentro dele, **nada de fora** (sem CDN, sem fonte remota, sem
  `fetch`). Ele roda num `iframe` com `sandbox`, numa origem separada.
- Acompanha o tema claro e escuro (`prefers-color-scheme`) e funciona na largura de um celular.
- Um artefato vivo recebe os dados das notas de origem pela ponte; um retrato traz os dados embutidos.
- Na primeira linha, um comentário: `<!-- artefato: <slug> · vN · <data> · <o que mudou> -->`.

## Ler as notas de origem (`window.lifeos`)

A ponte serve cada versão numa origem separada e põe, antes dos seus scripts, uma API só de leitura com o conteúdo das
notas listadas em `de` (lido na hora em que o artefato abre). Ela não alcança nenhuma outra nota: qualquer outro
caminho devolve `null`. Não há `fetch` para a ponte.

```js
const todas = await lifeos.notas();                        // [{ caminho, fm, corpo }] (um .csv/.json vem como { caminho, texto })
const nov = await lifeos.notas('financas/2026-11.md');     // uma nota (ou null); `[[financas/2026-11.md]]` também vale
const [a, b] = await lifeos.notas(['a.md', 'b.md']);       // várias, na ordem
const dias = await lifeos.notas('diario/');                // uma fonte que é pasta (`de: ["[[diario/]]"]`): as notas de dentro
lifeos.vivo; lifeos.versao; lifeos.faltam;                 // o modo, a versão e as fontes que não deu para ler
```

Escreva o artefato para funcionar também sem `window.lifeos` (o arquivo exportado e o publicado trazem os dados
embutidos): `const notas = window.lifeos ? await lifeos.notas() : DADOS_EMBUTIDOS;`.

## Regras

- Cada ajuste é uma versão nova. Nunca reescreva uma `vN.html` existente.
- `## Anotações` é da pessoa: não mexa.
- Nada de dado de terceiros, caminho de nota ou preço que não seja o assunto: isso pesa na revisão de privacidade.
