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
titulo: "Enviar a proposta revisada"
prioridade: 3            # 0 nenhuma | 1 baixa | 2 média | 3 alta
data: 2026-11-26         # ou null
hora: "15:00"            # ou null; com hora, vira bloco no calendário
duracao: 60              # minutos, ou null
repete: { freq: semanal, intervalo: 1, dias: [qui] }   # ou null
lembrete: 30             # minutos antes (0 = na hora; 1440 = um dia antes), ou null
tags: [proposta]
feita: false
feita_em: null
descartada: false
anexos: []
subtarefas:
  - { txt: "Revisar números", feita: true }
  - { txt: "Mandar para a Ana", feita: false }
skill: null              # ex.: "/rascunho" quando a tarefa é delegada ao Claude
criada: 2026-11-20
criada_por: voce         # voce | o id da execução
---

A descrição, em Markdown simples.
```

| Campo | O que é |
|---|---|
| `titulo` | o título da tarefa (obrigatório) |
| `prioridade` | um número: `0` nenhuma, `1` baixa, `2` média, `3` alta |
| `repete` | `null` ou a repetição: `freq` (`diaria`, `semanal`, `mensal`, `anual`), `intervalo` (a cada quantos), `dias` (`seg`…`dom`, no semanal), e o fim, `ate` (data) ou `vezes` |
| `lembrete` | quantos minutos antes de `data` e `hora` avisar, ou `null` |
| `subtarefas` | a lista, cada uma com `txt` e `feita` |

## Regras

- O título é o `titulo` do frontmatter.
- Concluir é `feita: true` e `feita_em`; descartar é `descartada: true`. Nada se apaga.
- Uma tarefa com `skill` pode ser rodada pelo Claude; agir fora do LifeOS a partir dela para em Aprovações.
