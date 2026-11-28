---
name: planejar-semana
description: 'Monta o plano da semana a partir da agenda, das tarefas abertas e dos hábitos, propõe de dois a quatro blocos de foco, aponta os conflitos com uma sugestão para cada um e cria os blocos no calendário. Use no domingo à noite ou na segunda cedo, no botão "Planejar a semana" do Início, ou quando a pessoa disser "organiza minha semana" ou a semana mudar muito.'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
  - mcp__lifeos__tarefas_atualizar
  - mcp__lifeos__propor
  - mcp__lifeos__entregar
---

# /planejar-semana

Faz o plano da semana: o que é fixo, onde cabe o foco, o que conflita e o que fica para depois.

## Lê

- `CLAUDE.md` e `agenda/CLAUDE.md` (as regras de horário e as regras ensinadas)
- `agenda/espelho/AAAA-MM.json` (o espelho dos eventos; o conector é a fonte quando o espelho estiver velho)
- `agenda/semana-AAAA-NN.md` (a semana anterior, para ver o que funcionou)
- `tarefas/` (as abertas com data nesta semana e as atrasadas)
- `habitos/` e `habitos/registro.jsonl` (os hábitos com horário)
- `diario/AAAA-MM-DD.md` (o `sono` dos últimos dias)
- `foco/registro.jsonl` (quanto foco rendeu na semana passada)

## Escreve

- `agenda/semana-AAAA-NN.md`
- os blocos de foco no calendário, pelo conector do Google Agenda (num pedido da pessoa) ou como eventos propostos,
  por `mcp__lifeos__propor` com `tipo: evento` (numa rotina)
- tarefas, só por `mcp__lifeos__tarefas_atualizar` (quando um bloco reserva a hora de uma tarefa)

## Passos

1. Leia `agenda/CLAUDE.md`, inclusive as "Regras ensinadas" (ex.: "nada de reunião antes das 10 h"). Elas valem acima
   destes passos.
2. Liste os compromissos da semana. Use o conector do Google Agenda para listar os eventos de segunda a domingo; sem
   conector, use o espelho em `agenda/espelho/`.
3. Liste as tarefas abertas da semana e as atrasadas, os hábitos com horário e o sono recente.
4. Escolha a prioridade da semana em uma frase. Proponha de 2 a 4 **blocos de foco** nos horários livres, respeitando as
   regras de horário. Dormiu pouco nos últimos dias: deixe o dia seguinte mais leve.
5. Ache os **conflitos** (dois compromissos na mesma hora, uma tarefa com prazo sem tempo livre) e dê uma sugestão para
   cada um. Não mova nenhum evento que a pessoa marcou: sugira.
6. Grave `agenda/semana-AAAA-NN.md` no formato de `agenda/CLAUDE.md`, com os blocos em `Estado: proposto`.
7. Num pedido da pessoa, crie os blocos no calendário com o conector do Google Agenda (um evento por bloco, com "Foco:
   <para quê>" no título); o pedido é o ok. Numa rotina, não crie: proponha cada bloco com `mcp__lifeos__propor`
   (`tipo: evento`, com `titulo`, `inicio`, `fim` e o motivo). Ele aparece tracejado na Agenda, e aceitar cria o
   evento. Depois, mude o `Estado` de cada bloco para `criado` (ou deixe `proposto`). Nunca apague um evento.
8. Termine chamando `mcp__lifeos__entregar` com `tipo: plano`, `titulo` liderando pelo resultado ("Seu plano da semana
   48 está pronto"), `resumo` com os blocos e os conflitos em uma linha ("3 blocos de foco, quinta mais leve e 3
   conflitos com sugestão"), no `md` as seções Em uma frase, Blocos de foco, Conflitos que achei, Ajustes pelos seus
   hábitos e Ficou de fora, e `onde` com "Abrir na Agenda" (rota `agenda/semana`) e a nota da semana.
