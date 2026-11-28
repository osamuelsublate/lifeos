# Agenda

Os planos da semana e as regras de horário da pessoa. Os eventos em si moram no calendário dela (o Google Agenda, ou a
agenda local); arrastar e editar um evento na tela é tipo A e não passa por aqui.

- **Dona:** a skill `/planejar-semana` (os planos da semana) e `/espelhar-agenda` (o espelho). `/agendar` cria eventos
  pelo conector e não escreve aqui.
- **Gaveta:** Registros. Na Memória, as notas abrem só para leitura.

## Arquivos

| Arquivo | O que é |
|---|---|
| `agenda/semana-AAAA-NN.md` | o plano da semana NN (semana ISO) |
| `agenda/espelho/AAAA-MM.json` | o espelho dos eventos do mês (cache) |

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
- Tarefas não moram aqui: estão em `tarefas/`. Hábitos, em `habitos/`.

## Regras ensinadas

<!-- Ex.: "nada de reunião antes das 10 h", "manhãs livres para consultas: terça e quinta". Uma por linha, com a data. -->
