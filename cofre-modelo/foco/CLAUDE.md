# Foco

As sessões de foco (Pomodoro e cronômetro) da Agenda › Foco moram no **banco do LifeOS**, e não mais em notas (desde a
onda 6.4).

- **Dona:** a tela do Foco (tipo A). A sessão entra quando a pessoa para (com 1 minuto ou mais) ou quando o Pomodoro
  chega a zero. **Nenhuma skill grava sessão**; as skills só leem, por `mcp__lifeos__foco_listar` (as sessões e os
  totais de um período), por exemplo para planejar a semana.
- **Gaveta:** Registros.

## Arquivos

| Arquivo | O que é |
|---|---|
| `foco/registro.jsonl` | as sessões de antes do banco (já importadas; não mudam mais) |
| `foco/exportados/*.md` | o "Exportar para nota" da tela: um retrato das sessões do banco |

## Os campos da sessão

```json
{"inicio": "2026-11-26T09:02:00-03:00", "fim": "2026-11-26T09:27:00-03:00", "modo": "pomodoro", "tarefa": "tarefas/trabalho/t-0142.md"}
```

| Campo | O que é |
|---|---|
| `inicio`, `fim` | data e hora, com fuso |
| `modo` | `pomodoro` (25 minutos) ou `cronometro` |
| `tarefa` | o caminho da tarefa em foco, ou `null` |
