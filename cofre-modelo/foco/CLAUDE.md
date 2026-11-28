# Foco

O registro das sessões de foco (Pomo e cronômetro) da Agenda › Foco.

- **Dona:** a tela do Foco (tipo A). A sessão entra no registro quando a pessoa para (com 1 minuto ou mais) ou quando o
  Pomo chega a zero. **Nenhuma skill escreve aqui**; as skills só leem (por exemplo, para planejar a semana).
- **Gaveta:** Registros.

## Arquivos

| Arquivo | O que é |
|---|---|
| `foco/registro.jsonl` | uma sessão por linha |

## Formato

```json
{"tipo": "foco", "inicio": "2026-11-26T09:02:00-03:00", "fim": "2026-11-26T09:27:00-03:00", "modo": "pomo", "tarefa": "tarefas/trabalho/t-0142.md"}
```

| Campo | O que é |
|---|---|
| `inicio`, `fim` | data e hora, com fuso |
| `modo` | `pomo` (25 minutos) ou `cronometro` |
| `tarefa` | o caminho da tarefa em foco, ou `null` |
