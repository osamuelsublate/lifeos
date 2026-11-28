---
name: criar-rotina
description: 'Cria uma rotina do LifeOS a partir de uma frase ("todo dia às 7 me manda o resumo do dia"): escolhe a skill, o horário e o cron, o modelo, o teto e as colunas de permissão, e grava .lifeos/rotinas/<id>.yaml pausada. Use quando a pessoa clicar em "Nova rotina" ou pedir no chat para algo rodar sozinho num horário.'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
  - mcp__lifeos__entregar
---

# /criar-rotina

Transforma uma frase numa rotina agendada, que nasce pausada.

## Lê

- `CLAUDE.md`
- `.lifeos/rotinas/*.yaml` (as rotinas que já existem e os horários)
- `.claude/skills/*/SKILL.md` (as skills disponíveis e o que cada uma faz)
- `.claude/settings.json`

## Escreve

- `.lifeos/rotinas/<id>.yaml`

## Passos

1. Entenda a frase (`$ARGUMENTS`): o que deve acontecer e quando.
2. Ache a **skill** que faz isso. Se nenhuma faz, não invente: entregue um `problema` sugerindo criar a skill antes
   (`/criar-skill`), com a frase pronta.
3. Escolha o **horário**: `frequencia` (`diaria`, `dias_uteis`, `semanal` ou `mensal`), `dias` (`seg`, `ter`, `qua`,
   `qui`, `sex`, `sab`, `dom`) e `hora` (`HH:MM`). Evite cair no mesmo minuto de outra rotina; se cair, desloque 5 ou 10
   minutos e diga.
4. Derive o **cron** de 5 campos (minuto, hora, dia do mês, mês, dia da semana, com domingo = 0): todo dia às 07:00 é
   `0 7 * * *`; dias úteis às 08:30, `30 8 * * 1-5`; toda sexta às 18:00, `0 18 * * 5`; mensal no dia 1 às 09:00,
   `0 9 1 * *`.
5. Escolha o **modelo** da rotina (a skill não tem modelo): `haiku` para triagem e listas, `sonnet` para resumos e
   revisões, `opus` para planejamento e escrita longa. Se a pessoa pediu um, use o dela.
6. Escolha o **teto** por execução (`teto_usd`), pelo tamanho do trabalho: entre 0.05 e 0.50; nunca acima de 1.00 sem
   a pessoa pedir.
7. Preencha as três colunas com nomes de ferramentas:
   - `livre`: ler e escrever no cofre e publicar em Entregas (`Read`, `Grep`, `Glob`, `Edit`, `Write`,
     `mcp__lifeos__entregar`, `mcp__lifeos__propor`…);
   - `aprovacao`: tudo o que age fora do LifeOS (enviar, pagar, criar evento). Na rotina, isso para em Aprovações;
   - `nunca`: o que não pode acontecer (`Bash`, apagar, transferir, publicar artefato).
8. Grave `.lifeos/rotinas/<id>.yaml` com um comentário na primeira linha explicando os campos e: `nome`, `skill` (o
   prompt, ex. `/resumo-do-dia`), `quando`, `cron`, `modelo`, `teto_usd`, `livre`, `aprovacao`, `nunca`, `avisa`
   (lista com `entrega`, `aprovacao` e/ou `problema`), **`ligada: false`** e `perdida: rodar` (ou `pular`, se a pessoa
   disse que não vale rodar atrasado). O `id` sai do nome, em minúsculas, sem acento, com hífens.
9. Termine chamando `mcp__lifeos__entregar` com `tipo: criado`, `titulo` liderando pelo resultado ("Rotina nova
   pronta: Resumo do dia, todo dia às 07:00"), `resumo` "começa pausada: ligue quando quiser" com o modelo e o teto,
   no `md` a frase do horário, o cron, o que faz livre, o que pede o seu ok e o aviso de que o LifeOS precisa estar
   ligado para ela rodar, e `onde` com "Abrir a rotina" (rota `rotinas/<id>`).
