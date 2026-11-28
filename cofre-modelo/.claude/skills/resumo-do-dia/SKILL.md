---
name: resumo-do-dia
description: 'Junta a agenda de hoje, as tarefas com prazo, o que vence e o tempo num resumo curto do que importa hoje, publicado em Entregas e na nota do dia. Use pela rotina das 07:00 ou quando a pessoa perguntar "o que tem hoje?", "como é meu dia?".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Edit
  - Write
  - mcp__lifeos__entregar
---

# /resumo-do-dia

O que importa hoje, em no máximo oito linhas, começando pelo que tem hora marcada.

## Lê

- `CLAUDE.md` e `agenda/CLAUDE.md`
- `agenda/espelho/AAAA-MM.json` (o espelho dos eventos de hoje)
- `tarefas/` (as de hoje e as atrasadas)
- `financas/contas/*.md` (o que vence hoje e amanhã, se o app Finanças existir)
- `email/triagem-AAAA-MM-DD.md` (a última triagem, se houver)
- `diario/AAAA-MM-DD.md` (ontem: o `sono`)

## Escreve

- `diario/AAAA-MM-DD.md` (só a seção "O dia", com o resumo; nunca a Reflexão nem as Anotações)

## Passos

1. Liste os compromissos de hoje. Use o conector do Google Agenda para listar os eventos de hoje; sem conector, use o
   espelho em `agenda/espelho/`.
2. Liste as tarefas de hoje e as atrasadas, as contas que vencem hoje ou amanhã e o que a última triagem do e-mail
   deixou como "precisa de você".
3. Se a pessoa usa previsão do tempo (ela diz no `CLAUDE.md` onde mora), procure a previsão de hoje para a cidade. Sem
   cidade, pule.
4. Escreva o resumo: **no máximo 8 linhas**, começando pelo que tem hora marcada, depois o que tem prazo, depois o resto.
   Uma linha "De ontem" só se o sono ou algo de ontem muda o dia.
5. Na nota de hoje do diário (crie só com o frontmatter, se não existir), acrescente o resumo em "O dia". Não toque na
   Reflexão nem nas Anotações.
6. Publique só no LifeOS. Termine chamando `mcp__lifeos__entregar` com `tipo: resumo`, `titulo` liderando pelo dia
   ("Seu resumo de quinta, 26 de novembro"), `resumo` com o essencial em uma linha ("4 compromissos, prazo da proposta
   às 15:00 e chuva à tarde"), no `md` as seções Hoje, O que importa, Tempo e De ontem, e `onde` com "Abrir a Agenda"
   (rota `agenda`) e a nota de hoje.
