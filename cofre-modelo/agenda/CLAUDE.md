# Agenda

Os planos da semana e as regras de horário da pessoa. Os eventos em si moram no calendário dela (o Google Agenda, ou a
agenda local); arrastar e editar um evento na tela é tipo A e não passa por aqui.

- **Dona:** a skill `/planejar-semana` (os planos da semana) e `/agendar` (as propostas de horário).
- **Gaveta:** Registros. Na Memória, as notas abrem só para leitura.

## Arquivos

| Arquivo | O que é |
|---|---|
| `agenda/semana-AAAA-NN.md` | o plano da semana NN (semana ISO) |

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
- Tarefas não moram aqui: estão em `tarefas/`. Hábitos, em `habitos/`.

## Regras ensinadas

<!-- Ex.: "nada de reunião antes das 10 h", "manhãs livres para consultas: terça e quinta". Uma por linha, com a data. -->
