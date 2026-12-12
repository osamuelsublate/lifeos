# Etapa 3: Telas e ações da primeira versão

Leia spec/visao.md e spec/usuarios.md.

Objetivo: fechar a lista de telas da primeira versão e o que se faz em cada uma.

INFORMAÇÕES NECESSÁRIAS

1. Lista de telas.
2. Para cada tela: o que a pessoa vê e o que pode fazer.
3. O que acontece na primeira vez que abre o app.
4. Se o app avisa a pessoa de algo dentro do app (lembretes, alertas) ou ela sempre vai olhar.
5. Se a pessoa corrige e apaga coisas.
6. O que o app não pode deixar acontecer: as regras que barram uma ação.
7. Como ela saberia, depois de uma semana, que o app valeu a pena.

CONDUÇÃO

Não pergunte "que telas você imagina". Derive as telas das funções essenciais de spec/visao.md e dos tipos de usuário de spec/usuarios.md, e proponha.

Abra com a proposta: "Pelo que já temos, o app teria estas telas: [lista com uma linha por tela dizendo o que a pessoa faz nela]. Falta alguma? Sobra alguma?"

* Pessoa clara: ela ajusta a lista. Depois, numa mensagem só: avisos, correção e apagar, e as regras que você deriva das telas ("O app não deixa [X] nem [Y]. Confere?"). Por último, o critério de uma semana.
* Pessoa vaga: confirme a lista tela por tela se necessário, com opções de ação em cada uma ("Na tela de produtos: ver a lista, adicionar produto, mudar a quantidade. Precisa de mais alguma coisa?"). Depois avisos, correção e regras como perguntas fechadas ("O app deve impedir [regra derivada]?").

Se surgir algo novo, pergunte apenas: "primeira versão ou depois?"

Limite: 5 trocas.

ENCERRAMENTO

Grave spec/telas.md com:

* Telas da primeira versão: nome, objetivo, quem acessa, o que mostra, ações disponíveis
* Fluxo de primeiro acesso
* Fluxo de uso diário por tipo de usuário
* Funções da primeira versão (lista fechada) e funções adiadas
* Regras de negócio: o que o app impede, em qual tela e em qual ação
* Critério de sucesso
* Implicações técnicas: para cada ação, a operação que o backend expõe na API (em linguagem de produto: "listar produtos", "ajustar quantidade"); quais operações têm regra de negócio verificada no backend; avisos dentro do app e o que dispara cada um, e se exigem processamento agendado; se existe upload de arquivos ou fotos; se alguma tela exige atualização em tempo real.
