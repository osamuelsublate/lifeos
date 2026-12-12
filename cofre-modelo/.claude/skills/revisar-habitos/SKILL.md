---
name: revisar-habitos
description: 'Lê os hábitos da semana, as sequências e o sono, acha os padrões e sugere no máximo dois ajustes. Use no domingo à noite ou quando a pessoa perguntar sobre um hábito ("por que eu parei de ler às quintas?", "como foram meus hábitos?") ou quando uma sequência quebrar.'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
  - mcp__lifeos__habitos_listar
  - mcp__lifeos__entregar
---

# /revisar-habitos

Faz a revisão da semana dos hábitos: o que foi feito, as sequências, os padrões e até dois ajustes.

## Lê

- `habitos/CLAUDE.md`
- os hábitos, as sequências e os check-ins das últimas 4 semanas, por `mcp__lifeos__habitos_listar` (`dias: 28`):
  eles moram no banco do LifeOS, não em notas (não leia `habitos/registro.jsonl`)
- `habitos/revisao-*.md` (a revisão anterior)
- `diario/AAAA-MM-DD.md` (as propriedades `sono` e `humor` da semana)
- `agenda/semana-AAAA-NN.md` (se existir, para entender dias cheios)

## Escreve

- `habitos/revisao-AAAA-NN.md`

## Passos

1. Leia `habitos/CLAUDE.md`, inclusive as "Regras ensinadas".
2. Chame `mcp__lifeos__habitos_listar` com `dias: 28`. Ela traz os hábitos ativos, os dias em que cada um cai, a meta,
   a sequência atual e a melhor, e um caractere por dia (`x` feito, `.` faltou, `-` não era dia), com os valores. Um
   hábito semanal conta uma vez por semana, e não por dia.
3. Para cada hábito, conte os feitos desta semana e da passada (um dia conta como feito quando o valor chega à meta;
   sem meta, qualquer valor acima de 0) e anote a sequência atual.
4. Cruze com o sono e o humor da semana, das notas do diário. Um padrão precisa de pelo menos 3 ocorrências; diga
   quais.
5. Escolha **no máximo 2 ajustes**, cada um com o motivo. Nunca proponha remover um hábito: proponha arquivar
   (`arquivado: true`) ou mudar o horário. Não cobre: mostre.
6. Grave `habitos/revisao-AAAA-NN.md` no formato de `habitos/CLAUDE.md`. Não mude os hábitos nem os check-ins (são
   da tela; ajuste é sugestão).
7. Termine chamando `mcp__lifeos__entregar` com `tipo: relatorio`, `titulo` liderando pelo resultado ("Semana 48 nos
   hábitos: água firme há 26 dias, leitura caiu às quintas"), `resumo` com os dois ajustes em uma linha, o texto da
   revisão no `md` e `onde` com "Abrir os Hábitos" (rota `agenda/habitos`) e a nota da revisão.
