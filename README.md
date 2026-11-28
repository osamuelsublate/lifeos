# LifeOS

Um painel local para a sua vida, operado pelo Claude Code. As notas são arquivos numa pasta com git (o cofre), os
pedidos rodam no Claude Agent SDK, as rotinas rodam num agendador, e o app é a vista de tudo isso.

> Em construção. O README completo chega na Fase 9.

## Rodar

```bash
npm install
npm run dev
```

Abra **http://127.0.0.1:7730/**. A ponte escuta só em `127.0.0.1` e recusa `localhost` de propósito.

| Variável | Padrão | Para quê |
|---|---|---|
| `LIFEOS_PORTA` | `7730` | Porta do app |
| `LIFEOS_PORTA_ARTEFATOS` | `7731` | Origem isolada dos artefatos |
| `LIFEOS_COFRE` | `~/lifeos` | A pasta do cofre |
| `LIFEOS_DADOS` | `~/.local/share/lifeos` | O SQLite operacional |
| `LIFEOS_CONFIG` | `~/.config/lifeos` | Token e segredos (fora do cofre) |
| `LIFEOS_MOTOR` | `claude` | `claude` ou `simulado` |

## Licença

MIT.
