# Entregas

Cada entrega é o resultado de uma execução do Claude, escrito para a pessoa ler no LifeOS.

- **Dona:** a ponte do LifeOS. As entregas nascem da ferramenta `mcp__lifeos__entregar`; **nenhuma skill escreve
  nesta pasta com `Edit` ou `Write`**. Para corrigir uma entrega, faça outra.
- **Gaveta:** Registros. Na Memória, as notas abrem só para leitura.

## Arquivos

| Arquivo | O que é |
|---|---|
| `entregas/AAAA-MM-DD-<slug>.md` | uma entrega |

## Formato

```markdown
---
tipo: entrega
tipo_entrega: plano      # plano | resumo | achado | relatorio | rascunho | resposta | criado | problema | artefato
titulo: "Seu plano da semana 48 está pronto"
resumo: "3 blocos de foco, quinta mais leve e 3 conflitos com sugestão"
execucao: 1041           # o id da execução na Atividade
onde:
  - { rotulo: "Abrir na Agenda", rota: "agenda/semana" }
  - { rotulo: "agenda/semana-2026-48.md", rota: "memoria/agenda/semana-2026-48.md" }
decisao: null            # null | aprovado | recusado (quando houve uma aprovação)
artefato: null           # opcional: o slug de um artefato embutido
criada: 2026-11-26T07:02:00-03:00
---

O texto da entrega, em Markdown simples.
```

> No frontmatter, `tipo: entrega` é o tipo da nota; o tipo da entrega (o `tipo` da ferramenta `entregar`) fica em
> `tipo_entrega`.

## Regras

- A manchete lidera pelo resultado, nunca pelo fato técnico.
- Uma execução com erro vira entrega do tipo `problema`, com o motivo e o que fazer.
