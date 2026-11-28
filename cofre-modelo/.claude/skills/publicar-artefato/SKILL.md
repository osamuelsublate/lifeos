---
name: publicar-artefato
description: 'Prepara a publicação de um artefato por link: faz o retrato congelado, a revisão de privacidade (o que o retrato mostra de pessoal: nomes, valores, endereços, caminhos de notas) e pede a publicação, que sempre para em Aprovações com a prévia exata. Use quando a pessoa clicar em "Publicar" num artefato ou disser "compartilha este artefato com …".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
  - Edit
  - mcp__lifeos__entregar
---

# /publicar-artefato

Faz o retrato revisado de um artefato e pede para publicar. Nada sai do LifeOS sem a pessoa olhar a prévia.

## Lê

- `artefatos/CLAUDE.md`
- `artefatos/<slug>/artefato.md`
- `artefatos/<slug>/vN.html` (a versão atual)
- `CLAUDE.md` e `pessoas/` (para reconhecer nomes de terceiros)

## Escreve

- `artefatos/<slug>/publico-vN.html` (o retrato revisado: o que vai sair)
- `artefatos/<slug>/artefato.md` (só `## Compartilhado`)

## Passos

1. Ache o artefato pelo slug ou pelo título (`$ARGUMENTS`), e leia para quem (`para`, vazio é "quem tiver o link") e
   por quanto tempo (`validade`: 7 dias, 30 dias ou sem prazo; padrão 30 dias).
2. Leia a versão atual. Faça o **retrato**: uma cópia com os dados embutidos, que não lê mais nenhuma nota.
3. **Revisão de privacidade.** Liste tudo o que o retrato mostra de pessoal: nomes de terceiros que não são o assunto,
   valores e preços, endereços, telefones, e-mails, documentos, caminhos e nomes de notas, datas que localizam a
   pessoa. Tire ou generalize o que não é o assunto ("R$ 742,00" → "o condomínio"; "[[pessoas/ana.md]]" → "uma
   amiga"). O que é o assunto fica, e a revisão diz que ficou.
4. Grave o retrato revisado em `artefatos/<slug>/publico-vN.html`. Ele segue as regras de `artefatos/CLAUDE.md` e não
   traz nada de fora.
5. Na nota companheira, escreva em `## Compartilhado`: "Esperando o seu ok para publicar a vN para <quem>."
6. Peça a publicação com `mcp__lifeos__publicar_artefato` (o slug, a versão, o arquivo do retrato, `para`, `validade` e
   a lista da revisão). Ela **sempre** para em Aprovações, mesmo num pedido da pessoa, com a prévia exata; aprovada,
   publica como gist secreto e devolve o link. **Nunca publique de outro jeito: nada de `Bash`, `git`, `curl` ou outro
   conector.** Se for recusada, nada saiu: diga isso.
7. Com a resposta da aprovação, atualize `## Compartilhado` (o link, com quem, desde quando, validade; ou "publicação
   recusada por você: nada saiu") e `publicado` na nota companheira.
8. Termine chamando `mcp__lifeos__entregar` com `tipo: artefato`, `artefato: <slug>`, `titulo` liderando pelo
   resultado ("Pronto para publicar: Gastos de novembro, esperando o seu ok" ou "Publicado: Gastos de novembro, para
   quem tiver o link"), `resumo` com o que a revisão tirou em uma linha, no `md` a lista da revisão (o que saiu, o que
   ficou e por quê), e `onde` com a página do artefato (rota `memoria/artefatos/<slug>`).
