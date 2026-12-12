# Agenda

Os planos da semana e as regras de horário da pessoa. Os eventos em si moram no calendário dela (o Google Agenda, ou a
agenda local); arrastar e editar um evento na tela é tipo A e não passa por aqui.

- **Dona:** a skill `/planejar-semana` (os planos da semana) e `/espelhar-agenda` (o espelho). Os eventos locais
  (`agenda/eventos/`) são da tela da Agenda (tipo A). `/agendar` cria eventos pelo conector e não escreve aqui.
- **Gaveta:** Registros. Na Memória, as notas abrem só para leitura.

## Arquivos

| Arquivo | O que é |
|---|---|
| `agenda/semana-AAAA-NN.md` | o plano da semana NN (semana ISO) |
| `agenda/espelho/AAAA-MM.json` | o espelho dos eventos do mês (cache) |
| `agenda/eventos/<id>.md` | um evento da agenda local (sem conector, ou a agenda "Demonstração") |

## Formato de um evento

O mesmo para um evento local (`agenda/eventos/<id>.md`) e para cada evento do espelho (lá, em JSON, com
`origem: google` e o `externo_id`):

```markdown
---
tipo: evento
id: ev-0042
agenda: pessoal
titulo: "Daily do time"
inicio: 2026-11-26T09:00:00-03:00
fim: 2026-11-26T09:15:00-03:00
dia_todo: false          # true: inicio e fim são datas (AAAA-MM-DD), e fim é o dia seguinte
repete: { freq: semanal, intervalo: 1, dias: [seg, ter, qua, qui, sex] }   # ou null
rrule: null              # ou a regra do Google como texto ("FREQ=WEEKLY;BYDAY=MO"), quando não cabe em repete
pessoas: []
local: null
link: null
anexos: []
origem: local            # local | google | demonstracao
externo_id: null         # o id no Google, num evento do espelho
proposto: false          # true: um evento que o Claude propôs e a pessoa ainda não aceitou (tracejado na Agenda)
---

A descrição, se houver.
```

O Claude não escreve eventos aqui. Para sugerir um evento sem criar, proponha com `mcp__lifeos__propor`
(`tipo: evento`): ele aparece tracejado na Agenda, e aceitar cria o evento.

## O espelho (`agenda/espelho/`)

O espelho é um **cache** dos eventos do Google Agenda, escrito só por `/espelhar-agenda` (o formato está na skill). A
pessoa não edita esses arquivos, e nenhuma outra skill escreve neles. Ele serve para ler sem chamar o conector: a
fonte da verdade dos eventos continua sendo o calendário. Para mudar um evento, use o conector; o espelho se atualiza
na próxima rodada.

## Formato do plano da semana

```markdown
---
tipo: plano-semana
semana: 2026-48
de: 2026-11-23
ate: 2026-11-29
---

## Em uma frase

## Blocos de foco

| Dia | Hora | Para quê | Estado |
|---|---|---|---|
| qui 26 | 09:00–11:00 | Proposta do cliente | proposto |

## Conflitos

## Ficou de fora
```

O `Estado` de um bloco é `proposto`, `criado` ou `recusado`.

## Regras

- Criar ou mover um evento age fora do LifeOS: numa rotina, para em Aprovações. Apagar evento: nunca.
- Tarefas, hábitos e foco não moram aqui: estão no banco do LifeOS. Leia por `mcp__lifeos__tarefas_listar`,
  `mcp__lifeos__habitos_listar` e `mcp__lifeos__foco_listar`.

## Regras ensinadas

<!-- Ex.: "nada de reunião antes das 10 h", "manhãs livres para consultas: terça e quinta". Uma por linha, com a data.
     Entram pela ponte (`mcp__lifeos__regra_ensinar`), depois do sim da pessoa; o Claude não edita este arquivo. -->
