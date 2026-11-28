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
tipo_entrega: plano      # plano | resumo | achado | relatorio | rascunho | resposta | criado | problema
titulo: "Seu plano da semana 48 está pronto"
resumo: "3 blocos de foco, quinta mais leve e 3 conflitos com sugestão"
execucao: "1041"         # o id da execução na Atividade (texto)
onde:                    # pares [rótulo, rota]; o primeiro é o destino principal
  - ["Abrir na Agenda", "agenda/semana"]
  - ["agenda/semana-2026-48.md", "memoria/agenda/semana-2026-48.md"]
decisao: null            # null, ou { tipo: aprovado | recusado, quando, editado, nota } quando houve uma aprovação
artefato: null           # opcional: o slug de um artefato embutido (um artefato pronto é tipo_entrega: criado)
criada: 2026-11-26T07:02:00-03:00
---

O texto da entrega, em Markdown simples.
```

> No frontmatter, `tipo: entrega` é o tipo da nota; o tipo da entrega (o `tipo` da ferramenta `entregar`) fica em
> `tipo_entrega`, que é um dos oito acima e nada mais.

Uma entrega que passou por Aprovações leva a decisão assim:

```markdown
---
tipo: entrega
tipo_entrega: rascunho
titulo: "Resposta para a imobiliária enviada"
resumo: "Você aprovou com uma edição no segundo parágrafo"
execucao: "1057"
onde:
  - ["Abrir o e-mail", "email/18cfe"]
decisao: { tipo: aprovado, quando: "2026-11-26T10:12:00-03:00", editado: true }
criada: 2026-11-26T10:12:00-03:00
---
```

## Regras

- A manchete lidera pelo resultado, nunca pelo fato técnico.
- Uma execução com erro vira entrega do tipo `problema`, com o motivo e o que fazer.
