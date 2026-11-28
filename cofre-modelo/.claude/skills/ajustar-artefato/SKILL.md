---
name: ajustar-artefato
description: 'Faz a próxima versão de um artefato que já existe (vN+1), a partir do ajuste que a pessoa pediu, sem tocar nas versões anteriores. Use quando a pessoa clicar em "Pedir ajuste" num artefato ou disser no chat algo como "mostra outubro também no gráfico", "letras maiores", "tira a tabela".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Edit
  - Write
  - mcp__lifeos__entregar
---

# /ajustar-artefato

Aplica um ajuste num artefato e grava como uma versão nova. A anterior continua guardada.

## Lê

- `artefatos/CLAUDE.md`
- `artefatos/<slug>/artefato.md` (a versão atual, as notas de origem e as Anotações da pessoa)
- `artefatos/<slug>/vN.html` (a versão atual)
- as notas de origem (`de`)

## Escreve

- `artefatos/<slug>/vN+1.html` (novo)
- `artefatos/<slug>/artefato.md` (só `versao`, `atualizada` e a lista de Versões)

## Passos

1. Ache o artefato pelo slug ou pelo título citado no pedido (`$ARGUMENTS`). Se não achar ou houver mais de um,
   entregue um `problema` dizendo quais existem.
2. Leia a nota companheira, inclusive `## Anotações`: o que a pessoa escreveu ali também vale como pedido.
3. Leia `vN.html`, a versão atual, e as notas de origem.
4. Escreva `vN+1.html` com o ajuste aplicado, seguindo as regras de `artefatos/CLAUDE.md`. **Nunca edite nem apague
   `vN.html` ou outra versão anterior.** Se o artefato é um retrato (`vivo: false`), o ajuste usa os dados embutidos
   dele; não troque para vivo sem a pessoa pedir.
5. Confira nos dois temas, claro e escuro, e na largura do celular.
6. Na nota companheira, atualize `versao`, `atualizada` e acrescente no topo de `## Versões` a linha
   `- vN+1 · AAAA-MM-DD · Claude · <o ajuste em poucas palavras>`. Não mexa em `## Anotações`.
7. Termine chamando `mcp__lifeos__entregar` com `tipo: artefato`, `artefato: <slug>`, `titulo` liderando pelo
   resultado ("Ajustado: Gastos de novembro por categoria (v3)"), `resumo` com o que mudou em uma linha, um `md` curto
   (o que mudou e que a versão anterior continua guardada) e `onde` com a página do artefato (rota
   `memoria/artefatos/<slug>`).
