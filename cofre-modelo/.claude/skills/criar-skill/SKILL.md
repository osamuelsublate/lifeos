---
name: criar-skill
description: 'Cria uma skill nova do LifeOS (ou ajusta uma que existe) a partir de uma frase ou de uma conversa, escrevendo o SKILL.md em .claude/skills/<nome>/ no formato do LifeOS, sem modelo. Use quando a pessoa clicar em "Nova skill", "Editar com o Claude" numa skill, aceitar uma sugestão de skill, ou disser "transforma isso numa skill".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
  - Edit
  - mcp__lifeos__entregar
---

# /criar-skill

Escreve o `SKILL.md` de uma skill nova (ou a versão nova de uma existente), testa sem agir fora do LifeOS e mostra.

## Lê

- `CLAUDE.md`
- `.claude/skills/*/SKILL.md` (as skills que já existem: nomes, formato, para não duplicar)
- `.claude/settings.json` (o que é livre e o que é negado)
- os `CLAUDE.md` das pastas que a skill vai ler ou escrever

## Escreve

- `.claude/skills/<nome>/SKILL.md`

## Passos

1. Entenda o pedido (`$ARGUMENTS` e a conversa): o que a skill faz, quando usar, o que lê, o que escreve, o que faz
   fora do LifeOS. Se for ajuste, leia a skill atual inteira antes.
2. Se já existe uma skill que faz quase o mesmo, prefira ajustar a dela e diga isso.
3. Escolha o **nome**: o comando, em minúsculas, sem acento, com hífens (`/compras-do-mes`). É também o nome da pasta.
4. Escreva o `SKILL.md`:
   - frontmatter com `name` (igual ao nome da pasta), `description` (o que faz **e quando usar**, com exemplos de
     pedido: é o que faz o modelo escolher a skill) e `allowed-tools` **só com o que é livre**: `Read`, `Grep`,
     `Glob`, `Edit`/`Write` quando escreve no cofre, `mcp__lifeos__entregar`, `mcp__lifeos__propor`,
     `mcp__lifeos__notificar`, `mcp__lifeos__tarefas_criar`, `mcp__lifeos__tarefas_atualizar`;
   - **nunca `model` nem `effort`** no frontmatter, mesmo que a pessoa peça um modelo: o modelo é de quem dispara (o
     chat ou a rotina). Se ela pedir, diga isso na entrega e sugira criar uma rotina com aquele modelo;
   - **nunca** em `allowed-tools` o que age fora do LifeOS (enviar, pagar, comprar, criar ou mover evento, publicar)
     nem `Bash`: essas ações ficam de fora para cair na aprovação;
   - o corpo: uma linha do que faz, `## Lê` (lista de caminhos), `## Escreve` (lista de caminhos), `## Passos`
     numerados, `## Regras` se houver, e o último passo chamando `mcp__lifeos__entregar` com o tipo certo e um resumo
     de duas linhas que lidera pelo resultado.
5. Escrever em `.claude/skills/` pede o ok da pessoa ao Claude Code (é uma pasta protegida); num pedido dela, a ponte já
   libera. Num ajuste, mude só o que foi pedido; o histórico do git guarda a versão anterior.
6. **Rodada de teste**: releia a skill como se fosse rodá-la com um exemplo do pedido, sem agir fora do LifeOS e sem
   gravar nada além do `SKILL.md`. Anote o que ela leria e escreveria. Se algum passo depender de uma ferramenta que
   não existe, diga.
7. Termine chamando `mcp__lifeos__entregar` com `tipo: criado`, `titulo` liderando pelo resultado ("Skill nova
   pronta: /compras-do-mes"), `resumo` com o que ela faz e o que pede o ok em uma linha, no `md` o que a skill faz,
   quando usar, o que lê e escreve, o resultado da rodada de teste e "ela só entra em uso depois que você olhar", e
   `onde` com "Abrir a skill" (rota `skills/<nome>`).
