# Etapa 2: Quem usa

Leia spec/visao.md. Use o perfil e o vocabulário registrados lá.

Objetivo: registrar os tipos de pessoa que usam o app, o que cada uma faz e vê, e como entram.

INFORMAÇÕES NECESSÁRIAS

1. Tipos de pessoa que usam (um só tipo é resposta válida).
2. Para cada tipo: o que faz no app e o que não pode ver ou fazer.
3. Quem administra (organiza, corrige, remove pessoas).
4. Se alguém usa sem se identificar.
5. Como entram: email e senha, ou sem login (só quando uma pessoa usa sozinha).
6. Quantas pessoas ao todo (ordem de grandeza) e se usam mais celular ou computador.

CONDUÇÃO

Se spec/visao.md já responde o item 1 (ex: "só eu"), não pergunte de novo. Vá direto para os itens que faltam.

Abra com uma proposta baseada no que já existe: "Pelo que você contou, quem usa é [X]. Tem mais alguém, tipo [opções plausíveis para esse app]?"

* Pessoa clara: proponha os tipos e o que cada um faz, peça confirmação. Depois, numa mensagem só: quem administra, como entram e celular ou computador.
* Pessoa vaga: uma pergunta fechada por vez, com opções, na ordem: tipos, o que o segundo tipo não pode ver, como entram, dispositivo.

Se só existe um tipo de pessoa, a etapa fecha em 2 trocas: como entra e dispositivo.

Limite: 5 trocas.

ENCERRAMENTO

Grave spec/usuarios.md com:

* Tipos de usuário, cada um com contexto curto, familiaridade com tecnologia, o que faz no app
* Regras de visibilidade entre tipos (quem vê o quê)
* Quem administra
* Forma de entrada
* Escala e dispositivo principal
* Implicações técnicas: se precisa de autenticação e de que tipo; se precisa de autorização por papel e a matriz papel x ação; se existe acesso anônimo e o que enxerga; se os dados são isolados por usuário ou compartilhados por grupo, e qual é a unidade de agrupamento; o que a escala implica quando o app for publicado, fora da primeira versão.
