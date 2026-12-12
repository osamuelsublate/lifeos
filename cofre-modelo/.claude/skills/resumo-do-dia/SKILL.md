---
name: resumo-do-dia
description: 'Junta a agenda de hoje, as tarefas com prazo, o que vence e o tempo num resumo curto do que importa hoje, publicado em Entregas. Só lê: não escreve em nota nenhuma. Use pela rotina das 07:00 ou quando a pessoa perguntar "o que tem hoje?", "como é meu dia?".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - mcp__lifeos__tarefas_listar
  - mcp__lifeos__entregar
---

# /resumo-do-dia

O que importa hoje, em no máximo oito linhas, começando pelo que tem hora marcada. O resumo vai só para Entregas: o
diário é da `/diario` e da pessoa.

## Lê

- `CLAUDE.md` e `agenda/CLAUDE.md`
- `agenda/espelho/AAAA-MM.json` (o espelho dos eventos de hoje)
- as tarefas de hoje e as atrasadas, por `mcp__lifeos__tarefas_listar` (`prazo_ate` hoje): elas moram no banco do
  LifeOS, não em notas
- `financas/contas/*.md` (o que vence hoje e amanhã, se o app Finanças existir)
- `email/triagem-AAAA-MM-DD.md` (a última triagem, se houver)
- `diario/AAAA-MM-DD.md` (ontem: o `sono`)

## Escreve

- nada no cofre: só a entrega, por `mcp__lifeos__entregar`

## Passos

1. Liste os compromissos de hoje no espelho da agenda, `agenda/espelho/AAAA-MM.json`. Numa rotina, é sempre o espelho:
   não chame o conector. Num pedido da pessoa, se o espelho estiver velho (o `atualizado` é de antes de hoje), diga
   isso no resumo.
2. Liste as tarefas de hoje e as atrasadas com `mcp__lifeos__tarefas_listar` (`prazo_ate` igual a hoje; a ferramenta
   marca as atrasadas), as contas que vencem hoje ou amanhã e o que a última triagem do e-mail
   deixou como "precisa de você".
3. Se a pessoa usa previsão do tempo (ela diz no `CLAUDE.md` onde mora) e a busca na web está liberada, procure a
   previsão de hoje para a cidade. Sem cidade ou sem busca (numa rotina, ela não é livre), pule.
4. Escreva o resumo: **no máximo 8 linhas**, começando pelo que tem hora marcada, depois o que tem prazo, depois o resto.
   Uma linha "De ontem" só se o sono ou algo de ontem muda o dia.
5. Não escreva no diário nem em outra nota: o resumo é a entrega.
6. Publique só no LifeOS. Termine chamando `mcp__lifeos__entregar` com `tipo: resumo`, `titulo` liderando pelo dia
   ("Seu resumo de quinta, 26 de novembro"), `resumo` com o essencial em uma linha ("4 compromissos, prazo da proposta
   às 15:00 e chuva à tarde"), no `md` as seções Hoje, O que importa, Tempo e De ontem, e `onde` com "Abrir a Agenda"
   (rota `agenda`).
