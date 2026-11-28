---
name: revisar-habitos
description: 'Lê os hábitos da semana, as sequências e o sono, acha os padrões e sugere no máximo dois ajustes. Use no domingo à noite ou quando a pessoa perguntar sobre um hábito ("por que eu parei de ler às quintas?", "como foram meus hábitos?") ou quando uma sequência quebrar.'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
  - mcp__lifeos__entregar
---

# /revisar-habitos

Faz a revisão da semana dos hábitos: o que foi feito, as sequências, os padrões e até dois ajustes.

## Lê

- `habitos/CLAUDE.md`
- `habitos/<slug>.md` (as definições)
- `habitos/registro.jsonl` (os check-ins das últimas 4 semanas)
- `habitos/revisao-*.md` (a revisão anterior)
- `diario/AAAA-MM-DD.md` (as propriedades `sono` e `humor` da semana)
- `agenda/semana-AAAA-NN.md` (se existir, para entender dias cheios)

## Escreve

- `habitos/revisao-AAAA-NN.md`

## Passos

1. Leia `habitos/CLAUDE.md`, inclusive as "Regras ensinadas".
2. Liste os hábitos ativos (`pausado: false`) e, para cada um, os dias em que ele caía na semana (pelo `repete` e pelos
   `dias`).
3. Leia o registro. Para cada linha, a última linha do mesmo hábito e da mesma data vale (um desfazer é uma linha com
   `"feito": false`). Conte os feitos, a sequência atual e a da semana passada.
4. Cruze com o sono e o humor da semana, das notas do diário. Um padrão precisa de pelo menos 3 ocorrências; diga
   quais.
5. Escolha **no máximo 2 ajustes**, cada um com o motivo. Nunca proponha remover um hábito: proponha pausar ou mudar o
   horário. Não cobre: mostre.
6. Grave `habitos/revisao-AAAA-NN.md` no formato de `habitos/CLAUDE.md`. Não mude as definições dos hábitos nem o
   registro.
7. Termine chamando `mcp__lifeos__entregar` com `tipo: relatorio`, `titulo` liderando pelo resultado ("Semana 48 nos
   hábitos: água firme há 26 dias, leitura caiu às quintas"), `resumo` com os dois ajustes em uma linha, o texto da
   revisão no `md` e `onde` com "Abrir os Hábitos" (rota `agenda/habitos`) e a nota da revisão.
