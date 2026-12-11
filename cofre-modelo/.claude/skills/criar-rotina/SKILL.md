---
name: criar-rotina
description: 'Cria uma rotina do LifeOS a partir de uma frase ("todo dia às 7 me manda o resumo do dia"): escolhe a skill, o horário, o modelo, o teto e as colunas de permissão, e cria a rotina pausada pela ferramenta do LifeOS. Use quando a pessoa clicar em "Nova rotina" ou pedir no chat para algo rodar sozinho num horário (ou "só quando eu pedir").'
allowed-tools:
  - Read
  - Grep
  - Glob
  - mcp__lifeos__rotina_criar
  - mcp__lifeos__entregar
---

# /criar-rotina

Transforma uma frase numa rotina, que nasce pausada.

## Lê

- `CLAUDE.md`
- `.lifeos/rotinas/*.yaml` (as rotinas que já existem e os horários)
- `.claude/skills/*/SKILL.md` (as skills disponíveis e o que cada uma faz)
- `.claude/settings.json`
- os `CLAUDE.md` das pastas que a skill escreve (para saber a pasta dona)

## Escreve

- a rotina nova, só por `mcp__lifeos__rotina_criar`. A ponte grava `.lifeos/rotinas/<id>.yaml`, deriva o `cron`, força
  `ligada: false` e confere as colunas; você não escreve em `.lifeos/` direto

## Passos

1. Entenda a frase (`$ARGUMENTS`): o que deve acontecer e quando.
2. Ache a **skill** que faz isso. Se nenhuma faz, não invente: entregue um `problema` sugerindo criar a skill antes
   (`/criar-skill`), com a frase pronta.
3. Escolha o **horário**, o campo `quando`:
   - `frequencia`: `diaria`, `dias_uteis`, `semanal`, `mensal`, `horas` ou `manual`;
   - `hora` (`HH:MM`), menos em `horas` e `manual`;
   - `semanal`: `dias`, com `seg`, `ter`, `qua`, `qui`, `sex`, `sab`, `dom`;
   - `mensal`: `dia_do_mes`, de 1 a 31 (ou `dias`, a lista, quando são vários dias do mês). Num mês sem aquele dia
     (31 em novembro), a rotina não roda: diga isso na entrega e sugira um dia até 28;
   - `horas`: `cada` (1, 2, 3, 4, 6, 8 ou 12) e, se quiser, `inicio` (a primeira hora do dia);
   - `manual` ("Só quando eu pedir"): a rotina **sem agendamento**, só `{ frequencia: manual }`. Roda pelo "Rodar
     agora" da tela, com as colunas e o teto dela.

   Evite cair no mesmo minuto de outra rotina; se cair, desloque 5 ou 10 minutos e diga. Exemplos: "todo dia às 7" é
   `{ frequencia: diaria, hora: "07:00" }`; "dias úteis às 8h30", `{ frequencia: dias_uteis, hora: "08:30" }`; "toda
   sexta às 18h", `{ frequencia: semanal, dias: [sex], hora: "18:00" }`; "todo dia 5 às 9h",
   `{ frequencia: mensal, dia_do_mes: 5, hora: "09:00" }`. O `cron` a ponte deriva: não mande.
4. Escolha o **modelo** da rotina (a skill não tem modelo): `haiku` para triagem e listas, `sonnet` para resumos e
   revisões, `opus` para planejamento e escrita longa. Se a pessoa pediu um, use o dela.
5. Escolha o **teto** por execução (`teto_usd`), pelo tamanho do trabalho: entre 0.05 e 0.50; nunca acima de 1.00 sem
   a pessoa pedir.
6. Preencha as três colunas com nomes de ferramentas:
   - `livre`: ler o cofre e publicar em Entregas (`Read`, `Grep`, `Glob`, `mcp__lifeos__entregar`,
     `mcp__lifeos__propor`…). Escrever, só na pasta de que a skill é dona, **com o caminho**: `Edit(/diario/**)` e
     `Write(/diario/**)`, nunca `Edit` ou `Write` sozinhos. Uma skill que só lê numa rotina lê o espelho
     (`agenda/espelho/`, `email/espelho/`), e não o conector;
   - `aprovacao`: tudo o que age fora do LifeOS (enviar, pagar, criar evento). Na rotina, isso para em Aprovações;
   - `nunca`: o que não pode acontecer (apagar, transferir, publicar artefato; `mcp__claude_ai_*` numa rotina que não
     sai do computador). `Bash` não entra em coluna nenhuma (a ponte recusa): numa rotina, o terminal sempre para em
     Aprovações.
7. Crie a rotina com `mcp__lifeos__rotina_criar`, com: `nome`, `skill` (o prompt, ex. `/resumo-do-dia`), `quando`,
   `modelo`, `teto_usd`, `livre`, `aprovacao`, `nunca`, `avisa` (lista com `entrega`, `aprovacao` e/ou `problema`),
   **`ligada: false`** e `perdida: rodar` (ou `pular`, se a pessoa disse que não vale rodar atrasado, ou se rodar
   atrasado não faz sentido, como fechar o dia de manhã). A ponte devolve o `id` (sai do nome) e o `cron`. Se ela
   recusar, corrija pelo motivo que vier.
8. Termine chamando `mcp__lifeos__entregar` com `tipo: criado`, `titulo` liderando pelo resultado ("Rotina nova
   pronta: Resumo do dia, todo dia às 07:00"), `resumo` "começa pausada: ligue quando quiser" com o modelo e o teto,
   no `md` a frase do horário (ou "só quando você pedir"), o que faz livre, o que pede o seu ok e o aviso de que o
   LifeOS precisa estar ligado para ela rodar, e `onde` com "Abrir a rotina" (rota `rotinas/<id>`).
