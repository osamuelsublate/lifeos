---
name: triagem
description: 'Relê as notas da pessoa (a gaveta Notas, com ideias/ e entrada/) e propõe ligações entre notas, notas permanentes a partir dos rabiscos, duplicatas para juntar e notas soltas, além do que vale rever ou continuar. Nada muda sem aceite. Use pela rotina de domingo, quando a pessoa clicar em "Rodar a triagem agora" ou pedir algo como "liga minhas notas sobre sono".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - mcp__lifeos__propor
  - mcp__lifeos__entregar
---

# /triagem

Cuida das notas da pessoa ao modo Zettelkasten: propõe, uma a uma, o que ela aceita ou dispensa na Triagem.

## Lê

- `CLAUDE.md`
- `ideias/CLAUDE.md` (as regras do Zettelkasten da pessoa, se existir)
- `ideias/`, `entrada/`, `leituras/`, `pessoas/`, `casa/`, `trabalho/`, `viagens/` e as outras pastas da gaveta Notas
- `diario/` (só para achar de onde um rabisco veio; nunca é alvo de proposta)

## Escreve

- nada nos arquivos: só propostas, por `mcp__lifeos__propor`

## Passos

1. Leia `CLAUDE.md` e, se existir, `ideias/CLAUDE.md`. As regras dali valem acima destes passos.
2. Releia os rabiscos (`estagio: rabisco`) e as notas mudadas desde a última triagem (a mais recente entrega de
   triagem em `entregas/` diz a data).
3. **Ligações** (`tipo: ligar`): duas notas que falam da mesma coisa e não se citam. Só proponha quando uma **explica,
   contradiz ou exemplifica** a outra; palavra em comum não basta. O motivo é a frase que justifica. A ligação é sempre
   escrita numa nota de Notas; um registro só pode ser apontado.
4. **Notas novas** (`tipo: nota_nova`): quando dois ou mais rabiscos sustentam uma ideia. Título que é uma afirmação,
   uma ideia por nota, escrito com as palavras da pessoa e não as do livro, com `nasceu_de` (de onde saiu) e
   `liga_com` (com o que liga). Destino: `ideias/`, `estagio: permanente`.
5. **Duplicatas** (`tipo: duplicada`): duas notas que dizem o mesmo; diga qual fica (a mais completa ou a mais citada).
6. **Soltas** (`tipo: solta`): notas sem ligação nenhuma, nem de ida nem de volta, com a nota que mais parece ter a
   ver. No máximo cinco por rodada.
7. Escolha também até seis notas para **continuar de onde parou** e até cinco para **rever hoje**, cada uma com o
   motivo, e mande como propostas do mesmo jeito (`tipo: continuar` e `tipo: rever`).
8. Não proponha o que a pessoa já dispensou (a ferramenta devolve as dispensadas). Nunca proponha apagar.
9. Termine chamando `mcp__lifeos__entregar` com `tipo: relatorio`, `titulo` liderando pelo resultado ("Triagem da
   semana: 4 ligações e 2 notas novas sugeridas"), `resumo` com as contagens dos quatro grupos em uma linha, no `md` a
   lista das propostas com o motivo de cada uma, e `onde` com "Abrir a triagem" (rota `memoria/triagem`).

## Regras

- Tudo é proposta: nenhuma nota muda nesta skill.
- As notas de Registros ficam de fora.
