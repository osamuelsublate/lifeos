# Treino

O plano da semana, o treino de cada dia e a evolução das cargas. O Claude ajusta o volume pelo sono e pela agenda; a
pessoa treina e marca.

- **Dona:** a skill `/treino` (o plano, o treino do dia, os recordes). Marcar um exercício como feito é da pessoa (na
  nota, ou pedindo no chat), e a linha entra em `registro.csv`.
- **Gaveta:** Registros. São notas comuns (não há app de Treino); quem quiser uma tela converte esta pasta num app
  plugin com `npm run converter-app -w ponte` (docs/08-apps.md).

## O plano (exemplo do cofre de demonstração)

- Força 3 vezes por semana (A: inferiores, B: superiores, C: corpo todo) e corrida 2 vezes.
- Meta de sono: 7 h 30.

## Arquivos

| Arquivo | O que é | Quem escreve |
|---|---|---|
| `treino/plano.md` | o plano da semana | `/treino` |
| `treino/AAAA-MM-DD.md` | o treino de um dia | `/treino` monta; a pessoa marca `feito` |
| `treino/registro.csv` | cada série feita | a pessoa (ou o `/treino`, a pedido) |
| `treino/recordes.md` | as marcas pessoais (a tabela e a lista `marcas` no frontmatter) | `/treino` |
| `treino/recuperacao.md` | a recuperação e o sono dos últimos 7 dias, lidos do diário | `/treino` |
| `treino/sessoes.csv` | o volume de cada dia treinado (0–100), para o gráfico do ano | `/treino` |

## Formato do plano (`plano.md`)

```markdown
---
tipo: treino-plano
semana: 2026-48
de: 2026-11-23
ate: 2026-11-29
dias:
  - { dia: seg, nome: "Força A", detalhe: "inferiores · 52 min" }
  - { dia: dom, nome: "Descanso", detalhe: "" }
---

Por que o plano está assim, em duas ou três linhas.
```

## Formato do treino do dia (`AAAA-MM-DD.md`)

```markdown
---
tipo: treino
data: 2026-11-26
nome: "Força C"
estado: hoje          # a-fazer | hoje | feito | descanso
ajuste: "Volume reduzido: noites curtas na terça e na quarta. Tirei uma série; as cargas ficam iguais."
exercicios:
  - { id: agach, nome: "Agachamento livre", series: 3, reps: 8, carga_kg: 60, antes: "4 × 8", feito: false }
---
```

`antes` só aparece quando o Claude mudou o exercício; diz como era.

## Formato do registro (`registro.csv`)

```csv
data,exercicio,series,reps,carga_kg
2026-11-23,Agachamento livre,4,8,60
```

## Formato dos recordes (`recordes.md`)

```markdown
---
tipo: treino-recordes
marcas:
  - { exercicio: Agachamento livre, data: 2026-11-16, marca: "62,5 kg × 8" }
---

| Exercício | Data | Marca |
|---|---|---|
| Agachamento livre | 2026-11-16 | 62,5 kg × 8 |
```

## Formato da recuperação (`recuperacao.md`)

```markdown
---
tipo: treino-recuperacao
data: 2026-11-26
recuperacao: 0.64            # 0 a 1
recuperacao_nota: "moderada: 2 noites curtas"
sono_media: 6.88             # horas, nos últimos 7 dias
meta_sono: 7.5
noites:
  - { data: 2026-11-20, dia: sex, horas: 6.8, treinou: true }
---
```

O sono vem do diário por aqui: quem lê `treino/` acha tudo nesta pasta.

## Formato das sessões (`sessoes.csv`)

```csv
data,volume
2026-11-23,72
```

## Regras

- Dormiu menos de 6 h (o `sono` da nota do dia em `diario/`): reduza o volume em 20%; mantenha a carga.
- Suba a carga só depois de 2 treinos completos na mesma carga.
- Dor relatada no diário: troque o exercício, não insista.
- Nunca apague um registro.

## Regras ensinadas

<!-- Uma por linha, com a data, pela ponte (`mcp__lifeos__regra_ensinar`). -->
