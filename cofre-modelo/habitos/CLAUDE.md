# Hábitos

A definição de cada hábito e o registro dos check-ins.

- **Dona:** a tela da Agenda › Hábitos (criar hábito e fazer check-in são tipo A) e a skill `/revisar-habitos` (só as
  revisões, `habitos/revisao-*.md`). Nenhuma skill faz check-in pela pessoa.
- **Gaveta:** Registros. Na Memória, as notas abrem só para leitura.

## Arquivos

| Arquivo | O que é |
|---|---|
| `habitos/<slug>.md` | a definição de um hábito |
| `habitos/registro.jsonl` | os check-ins, um por linha |
| `habitos/revisao-AAAA-NN.md` | a revisão da semana NN, escrita por `/revisar-habitos` |

## Formato da definição

```markdown
---
tipo: habito
id: meditar
nome: Meditar
icone: lotus
meta: "10 min pela manhã"
lista: saude          # o id de uma lista de tarefas/ (o domínio)
repete: dia           # dia | uteis | semana
dias: [seg, qua, qui, sab]   # só quando repete: semana
inicio: "07:00"       # opcional: com horário, aparece no calendário
fim: "07:15"
pausado: false
criada: 2026-11-01
---

Uma nota do Claude sobre o hábito, se houver.
```

## Formato do registro

Uma linha JSON por check-in. Desfazer um check-in acrescenta uma linha com `"feito": false` (nada se apaga).

```json
{"habito": "meditar", "data": "2026-11-26", "feito": true, "em": "2026-11-26T07:14:00-03:00"}
```

## Formato da revisão

```markdown
---
tipo: revisao-habitos
semana: 2026-48
de: 2026-11-23
ate: 2026-11-29
---

## A semana
| Hábito | Feitos | Sequência | Contra a semana passada |
|---|---|---|---|

## Padrões

## Até 2 ajustes sugeridos
```

## Regras

- Sugira no máximo 2 ajustes por revisão.
- Nunca remova um hábito: proponha pausa.
- Não cobre: mostre o padrão.

## Regras ensinadas

<!-- Uma por linha, com a data. -->
