---
name: diario
description: 'Fecha o dia no diário sem tocar no que a pessoa escreveu. Lê a reflexão e o humor de hoje, escreve o "Resumo do Claude" e "O dia" na nota de hoje, procura padrões nas últimas entradas e prepara a pergunta aberta de amanhã. Use toda noite (a rotina das 22:30 dispara) ou quando a pessoa pedir para fechar ou registrar o dia ("/diario", "/diario hoje foi puxado").'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Edit
  - Write
  - mcp__lifeos__tarefas_listar
  - mcp__lifeos__habitos_listar
  - mcp__lifeos__entregar
---

# /diario

Fecha o dia: resume o que a pessoa escreveu, sem reescrever nada, mantém "O dia" em dia e acha padrões.

## Lê

- `diario/CLAUDE.md`
- `diario/AAAA-MM-DD.md` (hoje e as últimas 7 entradas)
- `diario/padroes.md`
- `entrada/` (as capturas de hoje)
- `entregas/` (as entregas de hoje)
- as tarefas concluídas hoje, por `mcp__lifeos__tarefas_listar` (`estado: feitas`, `feitas_desde` hoje)
- os check-ins de hoje, por `mcp__lifeos__habitos_listar` (`dias: 1`)

Tarefas e hábitos moram no banco do LifeOS, não em notas: não leia `tarefas/` nem `habitos/registro.jsonl`.

## Escreve

- `diario/AAAA-MM-DD.md` (só as seções "Resumo do Claude" e "O dia", e a `pergunta` de amanhã)
- `diario/AAAA-MM-DD.md`, seção "Reflexão": só quando o pedido traz um texto da pessoa ("/diario hoje foi puxado"),
  e só para **acrescentar** esse texto no fim, como veio, com a hora. Nunca mude o que já estava lá
- `diario/padroes.md`

## Passos

1. Leia `diario/CLAUDE.md`, inclusive as "Regras ensinadas". O que estiver ali vale acima destes passos.
2. Abra a nota de hoje. Se ela não existe, crie-a no formato de `diario/CLAUDE.md`, com `respondido: false` e as
   seções vazias. Nunca invente uma reflexão.
3. Leia a **Reflexão** e o `humor`. Se o pedido trouxe um texto ("/diario hoje foi puxado"), ele é da pessoa: acrescente-o
   no fim da Reflexão, exatamente como veio, com a hora (`*(22:31)*`). É a única escrita na Reflexão: só acrescentar,
   nunca mudar, e nunca numa rotina (lá não há texto da pessoa).
4. Escreva ou substitua só a seção **Resumo do Claude**: três ou quatro linhas, citando as palavras da pessoa entre
   aspas. Se a Reflexão está em branco, escreva "Hoje ficou em branco." e nada mais. **Não mude uma vírgula da
   Reflexão nem das Anotações.** Se precisar editar a nota, use `Edit` só nas suas seções.
5. Atualize **O dia**: as capturas, as entregas e o que foi feito hoje (as tarefas concluídas e os hábitos marcados,
   pelas duas ferramentas), em listas curtas, com `[[ligações]]`.
6. Releia as últimas 7 entradas. Um padrão que já apareceu 3 vezes (com as datas) entra em `diario/padroes.md`, com
   uma linha de evidência. Menos que isso, não.
7. Escreva a `pergunta` de amanhã: uma só, aberta, que saia do dia de hoje. Grave-a na nota de amanhã (crie a nota só
   com o frontmatter, se ainda não existir).
8. Termine chamando `mcp__lifeos__entregar` com `tipo: resumo`, `titulo` liderando pelo dia ("Seu dia de quinta, 26
   de novembro, está fechado"), `resumo` com o essencial em uma linha (o humor, um padrão novo, se houver), o resumo no
   `md` e `onde` apontando para `diario/AAAA-MM-DD` (rota `diario/AAAA-MM-DD`) e para a nota
   (`memoria/diario/AAAA-MM-DD.md`).

## Regras

- O diário não sai do computador: nenhum conector, nenhuma busca na web.
- Não marque humor. Não dê conselho que a pessoa não pediu.
