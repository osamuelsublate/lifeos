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

## Regras

- Cada ajuste é uma versão nova. Nunca reescreva uma `vN.html` existente.
- `## Anotações` é da pessoa: não mexa.
- Nada de dado de terceiros, caminho de nota ou preço que não seja o assunto: isso pesa na revisão de privacidade.
