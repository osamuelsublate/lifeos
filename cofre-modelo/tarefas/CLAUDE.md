# Tarefas

Uma nota por tarefa, numa pasta por lista. As listas são os domínios do LifeOS (Trabalho, Casa, Saúde…).

- **Dona:** a tela da Agenda › Tarefas (tipo A). O Claude cria e muda tarefas **só pelas ferramentas
  `mcp__lifeos__tarefas_criar` e `mcp__lifeos__tarefas_atualizar`**, que validam o formato. Não edite estes arquivos
  com `Edit` ou `Write`.
- **Gaveta:** Registros. Na Memória, as notas abrem só para leitura.

## Arquivos

| Arquivo | O que é |
|---|---|
| `tarefas/<lista>/_lista.md` | a definição da lista |
| `tarefas/<lista>/<id>.md` | uma tarefa |
| `tarefas/caixa-de-entrada/<id>.md` | uma tarefa sem lista |

## Formato da lista

```markdown
---
tipo: lista
nome: Trabalho
cor: azul        # azul | verde | amarelo | roxo | laranja | vermelho | rosa | agua | cinza
icone: laptop
ordem: 1
arquivada: false
---
```

## Formato da tarefa

```markdown
---
tipo: tarefa
id: t-0142
lista: trabalho          # o nome da pasta; "caixa-de-entrada" quando não tem lista
prioridade: alta         # alta | media | baixa | null
data: 2026-11-26         # ou null
hora: "15:00"            # ou null; com hora, vira bloco no calendário
duracao: 60              # minutos
repete: null             # null | dia | uteis | semana
lembrete: null           # null | na-hora | 5min | 30min | 1dia
tags: [proposta]
feita: false
feita_em: null
descartada: false
anexos: []
subtarefas:
  - { texto: "Revisar números", feita: true }
skill: null              # ex.: "/rascunho" quando a tarefa é delegada ao Claude
criada: 2026-11-20
criada_por: voce         # voce | o id da execução
---

A descrição, em Markdown simples.
```

## Regras

- O título é a primeira linha `# …` do corpo; se não houver, o nome do arquivo.
- Concluir é `feita: true` e `feita_em`; descartar é `descartada: true`. Nada se apaga.
- Uma tarefa com `skill` pode ser rodada pelo Claude; agir fora do LifeOS a partir dela para em Aprovações.
