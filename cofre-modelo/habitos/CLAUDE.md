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
meta: 10              # um número, na unidade abaixo (opcional)
unidade: min
lista: saude          # o id de uma lista de tarefas/ (o domínio)
dias: [seg, qua, qui, sab]   # os dias em que o hábito cai; sem `dias`, todo dia
semanal: false        # true: o hábito conta uma vez por semana (ex.: "Revisão da semana"), e não por dia
inicio: "07:00"       # opcional: com horário, aparece no calendário
fim: "07:15"
arquivado: false      # true: saiu da lista, com o histórico guardado
criada: 2026-11-01
---

Uma nota do Claude sobre o hábito, se houver.
```

| Campo | O que é |
|---|---|
| `meta` e `unidade` | a meta do dia, como número e unidade (`10` e `min`; `2` e `litros`; `20` e `páginas`) |
| `dias` | `seg`…`dom`: os dias em que cai. Sem `dias`, todo dia |
| `semanal` | `true` para um hábito da semana, que conta uma vez por semana |
| `arquivado` | `true` tira o hábito da lista sem apagar nada |

## Formato do registro

Uma linha JSON por check-in, com o `valor` feito (sem meta, `1`). Para cada hábito e data, vale a última linha.
Desfazer um check-in acrescenta uma linha com `"valor": 0` (nada se apaga).

```json
{"habito": "meditar", "data": "2026-11-26", "valor": 10, "em": "2026-11-26T07:14:00-03:00"}
{"habito": "meditar", "data": "2026-11-26", "valor": 0, "em": "2026-11-26T07:20:00-03:00"}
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
- Nunca remova um hábito: proponha arquivar (`arquivado: true`) ou mudar o horário.
- Não cobre: mostre o padrão.

## Regras ensinadas

<!-- Uma por linha, com a data, pela ponte (`mcp__lifeos__regra_ensinar`). -->
