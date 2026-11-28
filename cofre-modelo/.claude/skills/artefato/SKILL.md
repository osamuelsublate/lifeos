---
name: artefato
description: 'Cria um artefato a partir das notas da pessoa (uma página, um gráfico, uma calculadora, uma linha do tempo ou um 3D) como um arquivo HTML sozinho em artefatos/<slug>/, com a nota companheira. Use quando a pessoa pedir pela janela "Novo artefato", "Transformar em artefato" numa nota, "Virar gráfico" numa tabela, ou no chat algo como "faz um gráfico dos meus gastos de novembro".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
  - mcp__lifeos__entregar
---

# /artefato

Monta um artefato novo das notas: escolhe a forma, escreve o `v1.html` e a nota companheira.

## Lê

- `CLAUDE.md`
- `artefatos/CLAUDE.md`
- as notas de origem citadas no pedido (ou as que servirem, se nenhuma foi citada)
- `artefatos/*/artefato.md` (para não repetir um slug)

## Escreve

- `artefatos/<slug>/artefato.md`
- `artefatos/<slug>/v1.html`

## Passos

1. Leia `artefatos/CLAUDE.md`. O pedido é `$ARGUMENTS`: o que a pessoa quer ver, a forma (se escolheu) e as notas de
   origem (se vieram).
2. Sem notas de origem, procure as que servem e use só elas. Não invente dado: se faltar, o artefato diz que falta.
3. Escolha a **forma** quando o pedido não diz: "gráfico", "evolução", "por categoria" → `grafico`; "calcular",
   "simular" → `calculadora`; "roteiro", "linha do tempo", datas em sequência → `linha-do-tempo`; "3D" → `3d`; sem
   pista → `pagina`.
4. O **slug** sai das sete primeiras palavras do pedido (ou do nome da nota): minúsculas, sem acento, com hífens. Se já
   existe, acrescente `-2`, `-3`…
5. Escreva `artefatos/<slug>/v1.html` seguindo as regras de `artefatos/CLAUDE.md`: um arquivo só, sem nada de fora, nos
   dois temas, legível no celular. Um gráfico tem também a vista em tabela.
6. Escreva `artefatos/<slug>/artefato.md` com `tipo: artefato`, `vivo: true`, `versao: 1`, `de` (as notas de origem
   como `[[…]]`), `publicado: false`, `feito_por: "/artefato"`, e o corpo: Feito de, Versões, Compartilhado
   ("Não sai do LifeOS."), Anotações vazia.
7. Confira o HTML: abre sem erro, não busca nada fora, as cores servem nos dois temas.
8. Termine chamando `mcp__lifeos__entregar` com `tipo: artefato`, `artefato: <slug>`, `titulo` liderando pelo
   resultado ("Pronto: Gastos de novembro por categoria"), `resumo` com a forma e de quantas notas foi feito, um `md`
   curto (o que o artefato mostra e de onde vêm os dados) e `onde` com a página do artefato (rota
   `memoria/artefatos/<slug>`).

## Regras

- O artefato não age fora do LifeOS. Publicar é outra skill, sempre com a revisão de privacidade.
- Nunca gere um artefato que leia notas fora das de origem.
