---
name: treino
description: 'Monta o treino do dia e ajusta o plano da semana a partir do plano, das últimas cargas e do sono, e lê a evolução e os recordes. Use antes de treinar ("qual o treino de hoje?", "/treino só 30 minutos hoje"), quando a pessoa clicar em "Ajustar o plano" no app Treino, ou quando ela quiser saber como está a evolução.'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Edit
  - Write
  - mcp__lifeos__entregar
---

# /treino

Monta o treino de hoje (ou ajusta o plano), com o volume certo para o sono e a agenda, e explica o porquê.

## Lê

- `treino/CLAUDE.md`
- `treino/plano.md`
- `treino/registro.csv` (as últimas 8 semanas)
- `treino/recordes.md`
- `treino/AAAA-MM-DD.md` (os últimos treinos)
- `diario/AAAA-MM-DD.md` (o `sono` das últimas noites e se a pessoa relatou dor)
- `agenda/semana-AAAA-NN.md` (se existir, para os dias cheios)

## Escreve

- `treino/AAAA-MM-DD.md` (o treino do dia)
- `treino/plano.md` (só quando o pedido é ajustar o plano)
- `treino/recordes.md`

## Passos

1. Leia `treino/CLAUDE.md`, inclusive as "Regras ensinadas". Se a pasta `treino/` não existe, o app Treino não está
   instalado: entregue um `problema` dizendo isso e pare.
2. Leia o plano e ache o treino de hoje. O pedido (`$ARGUMENTS`) pode mudar algo ("só 30 minutos", "sem corrida").
3. Leia as últimas cargas de cada exercício no `registro.csv`. Suba a carga só depois de 2 treinos completos na mesma.
4. Leia o sono das últimas duas noites nas notas do diário. Abaixo de 6 h: reduza o volume em 20% (tire séries) e
   mantenha a carga. Dor relatada no diário: troque o exercício, não insista.
5. Grave `treino/AAAA-MM-DD.md` no formato de `treino/CLAUDE.md`, com `estado: hoje`, o `ajuste` explicando em uma ou
   duas frases o que mudou e por quê, e `antes` em cada exercício que mudou. Não mude `feito` de nenhum exercício: isso
   é da pessoa.
6. **Se o pedido é ajustar o plano** ("Ajustar o plano", "quero correr mais"), reescreva `treino/plano.md` para a
   semana, levando em conta o sono, a agenda e as cargas, e diga o que mudou.
7. Se uma linha nova do registro bate a melhor marca de um exercício, acrescente o recorde em `treino/recordes.md`.
8. Termine chamando `mcp__lifeos__entregar` com `tipo: plano`, `titulo` liderando pelo resultado ("Treino de hoje:
   Força C, 5 exercícios em 48 min" ou "Plano da semana 49 ajustado: mais uma corrida"), `resumo` com o ajuste em uma
   linha ("volume reduzido: você dormiu 5 h 40"), no `md` a lista de exercícios (séries × repetições · carga) e o
   porquê, e `onde` com "Abrir o Treino" (rota `apps/treino`) e a nota do dia.
