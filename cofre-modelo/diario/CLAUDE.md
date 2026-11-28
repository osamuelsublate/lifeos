# Diário

Uma nota por dia, e só uma. Ela é o diário e o ponto de encontro do dia.

- **Dona:** a skill `/diario` (o "Resumo do Claude", "O dia", a `pergunta` e os padrões). A **reflexão** e o **humor**
  são da pessoa, escritos pela tela do Diário (tipo A). Nenhuma outra skill escreve aqui (o `/resumo-do-dia` só entrega).
- **A exceção da Reflexão:** quando a pessoa pede `/diario` com um texto ("/diario hoje foi puxado"), o texto é dela, e a
  `/diario` o **acrescenta** no fim da Reflexão, como veio, com a hora. Só acrescentar: nunca mudar o que já estava lá.
- **Linhas `## ` da pessoa:** dentro da Reflexão, uma linha do texto dela que começa com `## ` vai escapada, `\## …`
  (senão viraria uma seção). A tela escapa e desfaz o escape ao mostrar; ao acrescentar, faça o mesmo.
- **Gaveta:** Registros. Na Memória, as notas abrem só para leitura.

## Arquivos

| Arquivo | O que é |
|---|---|
| `diario/AAAA-MM-DD.md` | a nota do dia |
| `diario/padroes.md` | os padrões que se repetiram pelo menos 3 vezes nas entradas |

## Formato da nota do dia

```markdown
---
tipo: diario
data: 2026-11-26
humor: 4            # 1 a 5, marcado pela pessoa (1 difícil, 2 cansado, 3 neutro, 4 bom, 5 ótimo); vazio se não marcou
pergunta: "Como tem sido o seu dia até agora?"
respondido: true    # a tela põe true quando grava a reflexão
sono: "6 h 40"      # opcional
treinou: false      # opcional
---

## Reflexão

O texto da pessoa, exatamente como ela escreveu.

## Resumo do Claude

> Três ou quatro linhas sobre o dia, com as palavras da pessoa citadas entre aspas.

## O dia

- **Capturas:** …
- **Entregas:** …
- **Feito:** …

## Anotações

O espaço livre da pessoa.
```

`tipo`, `data` e `pergunta` são obrigatórios. `humor`, `sono` e `treinou` podem faltar.

## Regras

- **Nunca reescreva, corrija ou resuma por cima da Reflexão nem das Anotações.** Elas são da pessoa. O que é seu fica
  em "Resumo do Claude" e em "O dia". (A única escrita na Reflexão é a exceção acima: acrescentar o texto do pedido.)
- Não marque humor: você só lê o que a pessoa marcou.
- Uma pergunta por dia, aberta. Nenhuma genérica: ela sai do dia da pessoa. Não dirija a escrita.
- Um padrão só entra em `padroes.md` depois de aparecer 3 vezes. Cite as datas.
- O diário não sai do computador: nenhum conector, nenhuma citação em e-mail ou mensagem.

## Regras ensinadas

<!-- O que a pessoa ensinar sobre o diário entra aqui, uma linha por regra, com a data, pela ponte (`mcp__lifeos__regra_ensinar`). -->
