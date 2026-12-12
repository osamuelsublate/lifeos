# Etapa 5: O que o app guarda

Leia spec/visao.md, spec/usuarios.md, spec/telas.md e spec/visual.md.

Objetivo: registrar tudo que o app anota e mostra de volta.

INFORMAÇÕES NECESSÁRIAS

1. As "coisas" que o app acompanha (produto, cliente, pedido, treino...), no vocabulário da pessoa.
2. Para cada coisa: o que se anota dela.
3. O que é anotado repetidamente ao longo do tempo e a qual coisa pertence.
4. Se guarda fotos ou arquivos.
5. O que é privado.
6. Se precisa saber o que mudou e quando, ou só o estado atual.

CONDUÇÃO

Não pergunte "o que o app guarda". Derive as coisas de spec/telas.md e da arrumação de cada tela em spec/visual.md (tudo que aparece numa tela vem de algum lugar) e proponha.

Abra com: "O app precisa guardar [lista das coisas derivadas]. De cada [coisa principal], o que você anota hoje?" Se a pessoa controla em planilha, pergunte direto: "Quais são as colunas da sua planilha de [coisa]?"

* Pessoa clara: proponha os campos de cada coisa a partir das telas e peça ajuste. Depois, numa mensagem só: fotos, privado, histórico.
* Pessoa vaga: uma coisa por vez, com opções de campos plausíveis para aquele tipo de app. Depois fotos, privado e histórico como perguntas fechadas.

Peça um exemplo preenchido apenas se os campos ficarem ambíguos.

Limite: 5 trocas.

ENCERRAMENTO

Grave spec/dados.md com:

* Entidades com atributos (nome, tipo de informação, obrigatório ou opcional)
* Relacionamentos (um para um, um para muitos, muitos para muitos)
* Um exemplo preenchido por entidade
* Dados sensíveis
* Dados com arquivos ou imagens
* Implicações técnicas: qual entidade define o dono de cada dado e como o isolamento se aplica a cada uma; proteção adicional para dados sensíveis; armazenamento de arquivos e volume estimado; entidades que exigem histórico; entidades que exigem exclusão lógica em vez de física; dados com backup obrigatório.
