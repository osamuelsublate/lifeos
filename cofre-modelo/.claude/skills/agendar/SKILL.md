---
name: agendar
description: 'Encontra um horário livre na agenda para um compromisso ou uma tarefa e cria o evento, com lembrete. Use quando a pessoa disser "marca…", "acha um horário para…", clicar em "Achar um horário na agenda" numa tarefa, ou quando uma tarefa tiver cara de compromisso (dentista, reunião, revisão do carro).'
allowed-tools:
  - Read
  - Grep
  - Glob
  - mcp__lifeos__tarefas_listar
  - mcp__lifeos__tarefas_atualizar
  - mcp__lifeos__entregar
---

# /agendar

Acha o melhor horário e marca o evento.

## Lê

- `CLAUDE.md` e `agenda/CLAUDE.md` (as regras de horário e as regras ensinadas)
- `agenda/espelho/AAAA-MM.json` (o espelho dos eventos)
- a tarefa de origem, se o pedido veio de uma tarefa, por `mcp__lifeos__tarefas_listar` (pelo `texto` do título): as
  tarefas moram no banco do LifeOS, não em notas

## Escreve

- o evento no calendário, pelo conector do Google Agenda
- a tarefa de origem, só por `mcp__lifeos__tarefas_atualizar` (data e hora do evento)

## Passos

1. Entenda o pedido (`$ARGUMENTS`): o quê, quanto tempo (padrão: 1 hora), até quando, com quem, onde.
2. Leia as regras de `agenda/CLAUDE.md` (ex.: "manhãs livres para consultas: terça e quinta"). Elas valem acima destes
   passos.
3. Ache os horários livres. Use o conector do Google Agenda para consultar a disponibilidade nos próximos 14 dias (ou
   até o prazo); sem conector, use o espelho em `agenda/espelho/`.
4. Escolha o melhor horário e dois alternativos, cada um com o porquê.
5. Crie o evento no melhor horário com o conector do Google Agenda, com lembrete de 1 hora. Criar evento age fora do
   LifeOS: num pedido da pessoa, vale na hora; numa rotina ou numa tarefa delegada, a ponte para em Aprovações. Nunca
   apague nem mova outro evento para abrir espaço: sugira.
6. Se veio de uma tarefa, atualize a data e a hora dela com `mcp__lifeos__tarefas_atualizar`.
7. Termine chamando `mcp__lifeos__entregar` com `tipo: achado`, `titulo` liderando pelo resultado ("Dentista marcado:
   terça, 1º de dezembro, às 09:00"), `resumo` com o porquê e as alternativas em uma linha, no `md` o horário, as duas
   alternativas e o lembrete, e `onde` com "Ver na Agenda" (rota `agenda/semana`).
