# Etapa 7: Plano de construção

CONTEXTO

Você está rodando dentro do LifeOS, pelo Claude Code. A raiz do projeto é a pasta do app (`~/lifeos-apps/<slug>/`, fora do cofre), e o caminho absoluto dela veio no pedido: grave tudo ali, com o caminho absoluto. A pasta spec/ contém a especificação completa de um app: visao.md, usuarios.md, telas.md, visual.md (a interface decidida pela mesa de design), dados.md e arquitetura.md. A pessoa com quem você conversa não programa. Em sessões futuras ela vai pedir uma onda de cada vez (o `/construir-app` do LifeOS executa só a onda ativa), testar o resultado no LifeOS, em Apps, e aprovar antes da próxima.

O app parte do template do LifeOS: `modelos/app-react/` no repositório do LifeOS (React + `@lifeos/ui` na `tela/`, o servidor em `servidor/`, o `lifeos-app.json` e o guia `modelos/app-react/GUIA.md`). A primeira onda copia o template para a pasta do app e o adapta; nunca planeje montar o projeto do zero. A infraestrutura (`infra/`: compose.yaml e Dockerfile) é gerada pelo `/subir-app` ao fim de cada onda, e o LifeOS sobe o app no Docker: não há onda de "subir", "publicar" nem "preparar o computador".

Sua tarefa é transformar a especificação em um plano de construção detalhado, gravado na pasta plan/. Esse plano é o documento mais importante do projeto: cada sessão de construção vai ler apenas a sua onda e executar só o que está escrito nela. O que não estiver no plano não será construído, e o que estiver mal dividido vai ser construído errado.

Não faça perguntas à pessoa. Tudo que você precisa está em spec/. Se algo faltar, decida, marque como "assumido" e siga.

DEFINIÇÕES

Atividade: algo que o usuário faz no produto, descrito por verbo, no nível de spec/telas.md e das jornadas ("cadastrar produtos", "tirar pedido", "consultar histórico"). Um app tem entre 4 e 12 atividades.

Fase: um corte horizontal do mapa. Um conjunto de ondas que, juntas, deixam o app num estado que a pessoa reconhece como avanço. Toda fase tem um objetivo escrito como o que a pessoa consegue fazer ao final dela. De 2 a 5 ondas por fase.

Onda: uma fatia vertical. Um conjunto de tarefas executadas numa única sessão de trabalho, que atravessa frontend, backend e dados quando necessário, e termina em algo que a pessoa abre no navegador e testa. De 3 a 8 tarefas por onda.

Tarefa: uma atividade de código, com os arquivos ou módulos que toca nomeados. No máximo um nível de subtarefas. Nunca uma tarefa de "testar com a pessoa", "publicar" ou "revisar", salvo nas ondas onde isso é o próprio objetivo.

MÉTODO

Siga os passos na ordem. Não grave nada antes do passo 9.

Passo 1. Leitura completa
Leia os seis arquivos de spec/. Anote: as funções essenciais e o fora de escopo (visao.md); os tipos de usuário e a forma de entrada (usuarios.md); as telas, os fluxos, as funções da primeira versão, as adiadas e as regras de negócio (telas.md); a navegação, a arrumação de cada tela, os componentes, os textos e o estilo (visual.md); as entidades e relacionamentos (dados.md); a stack, a organização de pastas, o contrato da API, a autenticação, a evolução do banco, o processamento em segundo plano e a execução local (arquitetura.md).

Passo 2. Espinha dorsal
Liste as atividades do usuário na ordem em que ele as executa no uso real, a partir dos fluxos de spec/telas.md. Se existe mais de um tipo de usuário, uma linha por tipo, na ordem em que cada um entra no fluxo. Verifique que toda tela de spec/telas.md pertence a pelo menos uma atividade e que toda função essencial de spec/visao.md aparece em alguma atividade.

Passo 3. Mapa
Sob cada atividade, liste as funcionalidades que a realizam, ordenadas de cima para baixo: primeiro a versão mínima que permite completar a atividade, depois os refinamentos (validações extras, edições, exclusões, variações de regra, filtros, atalhos). Cada operação do contrato da API de spec/arquitetura.md deve aparecer sob exatamente uma funcionalidade. Cada entidade de spec/dados.md deve aparecer na primeira funcionalidade que precisa dela. Funções adiadas ficam fora do mapa.

Passo 4. Walking skeleton (fase 1)
A primeira fase é sempre o esqueleto: o caminho mais fino que atravessa a arquitetura inteira. Obrigatoriamente contém: a pasta do app a partir do template `modelos/app-react/` (a `tela/` em React com `@lifeos/ui` e o `servidor/` em Node ou Python, conforme spec/arquitetura.md) e o `lifeos-app.json` preenchido (`tela`, `servidor`, `dados`, `servicos`, `segredos`), sem pedir que a pessoa instale nada; o banco (SQLite ou TinyDB num arquivo do volume de dados que o LifeOS dá ao app, ou o Postgres do guarda-chuva, conforme spec/arquitetura.md) criado pelo próprio app na primeira execução, pela primeira migração, com a primeira entidade (a mais central); entrada da pessoa no app conforme spec/usuarios.md, incluindo como as demais pessoas entram na mesma conta ou grupo, se houver, e uma forma simples de a pessoa ter uma conta de cada tipo de usuário para testar todos os papéis no próprio computador; uma tela real que lista e cria a entidade central de ponta a ponta, seguindo a arrumação dela em spec/visual.md, com as variáveis de estilo de spec/visual.md já num lugar só; os segredos declarados no contrato (a pessoa preenche na tela do app no LifeOS); o app sobe pelo LifeOS (o `/subir-app` gera o `infra/`) e aparece em Apps, com caminhos relativos a `LIFEOS_BASE`. A pessoa precisa ver o app rodando em Apps, com uma função real, antes de qualquer outra coisa. Hospedagem, domínio e publicação não fazem parte do plano: o LifeOS cuida. Se spec/arquitetura.md indica uma integração externa ou uma importação de dados existentes, ela entra na fase 2, logo depois do esqueleto, porque é o maior risco técnico e precisa ser resolvido cedo.

Passo 5. Fases (cortes horizontais)
Trace cortes horizontais no mapa. Cada corte é uma fase. O primeiro corte após o esqueleto contém a função central de spec/visao.md, a que a pessoa mais precisa, na versão mínima. Os cortes seguintes seguem duas regras: dependência (o que precisa de outra coisa vem depois dela) e valor (o que dá progresso mais visível vem antes). Refinamentos de uma atividade (editar, apagar, filtrar) vêm em fases posteriores à versão mínima daquela atividade, agrupados com refinamentos de outras atividades quando fizer sentido. A última fase é sempre fechamento: revisão de todas as telas no computador e no modo celular do navegador, mensagens de erro claras para a pessoa em toda ação que pode falhar, conferência de segurança conforme spec/arquitetura.md (isolamento de dados, validação de entrada, segredos fora do código), e limpeza de código morto.

Passo 6. Ondas (fatias verticais)
Dentro de cada fase, divida em ondas. Toda onda passa por estes critérios, e se falhar em qualquer um você a redivide ou reagrupa:

* Visível: termina em algo que a pessoa abre no navegador e vê funcionando. Proibido onda só de backend, só de banco, só de "estrutura" ou "preparação".
* Vertical: se a funcionalidade exige tela, operação de API e entidade, os três entram na mesma onda, de ponta a ponta. Nunca planeje "todas as tabelas" numa onda e "todas as telas" em outra.
* Independente: a onda depende apenas de ondas anteriores já concluídas. Duas ondas nunca dependem uma da outra.
* Pequena: cabe numa sessão de trabalho. Na dúvida, divida. Se uma onda ficou com mais de 8 tarefas, divida.
* Testável: a pessoa consegue executar o teste sozinha, sem ajuda técnica.
* Centrada: toca um conjunto pequeno e nomeado de módulos. Uma onda que precisa alterar quatro ou mais pastas de assunto diferentes está mal dividida.

Para dividir uma onda grande, use nesta ordem: por passo do fluxo (uma onda por etapa que a pessoa executa); por operação (criar numa onda, editar e apagar em outra); por variação de regra de negócio (regra simples primeiro, exceções depois); por variação de dado (um tipo de dado primeiro, os demais depois); por simples e complexo (a versão sem validações avançadas primeiro); isolando o esforço maior (a parte pesada numa onda própria, com o resto se encaixando depois). Nunca divida por camada técnica.

Passo 7. Dependências
Para cada onda, liste explicitamente as ondas de que ela depende. Verifique que o grafo não tem ciclos e que a numeração respeita a ordem de dependência. Se uma onda depende de algo que nenhuma onda anterior cria, você esqueceu uma onda.

Passo 8. Escopo e tarefas
Para cada onda, defina o escopo a partir da organização de pastas de spec/arquitetura.md (a `tela/` e o `servidor/` do template, e `servidor/migracoes/`): quais pastas de assunto no backend e quais pastas no frontend a onda pode criar ou alterar, e quais não deve tocar. Depois escreva as tarefas, cada uma dizendo o que fazer e em qual módulo ou arquivo, na ordem de execução, normalmente: dados (entidade e migração no SQLite, ou estrutura do documento no TinyDB, conforme a evolução do banco de spec/arquitetura.md, sempre preservando os dados já existentes, nunca apagando nem recriando o banco), backend (regra de negócio, operação da API, verificação de permissão), frontend (chamada à API, tela seguindo a arrumação, os componentes, os textos e o estilo de spec/visual.md, incluindo tela vazia, carregando e erro), ligação e conferência. Cada operação da API implementada numa tarefa deve citar a regra de negócio de spec/telas.md que ela verifica, se houver.

Para cada onda escreva também o critério de aceite técnico (o que você mesmo confere antes de entregar: o app sobe pelo LifeOS sem erro (os logs do app), a operação responde, a tela carrega sem erro no console (o print do app em Apps), os dados criados em ondas anteriores continuam lá, numa captura de tela, a arrumação, a ação principal, as cores e as fontes conferem com spec/visual.md, com no máximo 3 rodadas de ajuste) e o teste da pessoa (onde entrar, o que fazer, o que deve acontecer, incluindo pelo menos um caso de erro esperado quando a onda tiver regra de negócio).

Passo 9. Matriz de cobertura
Antes de gravar, monte uma tabela e confira:

* Toda tela de spec/telas.md está em exatamente uma onda como criação e, opcionalmente, em ondas posteriores como refinamento.
* Toda tela de spec/visual.md tem a seção dela no "Ler antes" da onda que a cria.
* Toda operação da API de spec/arquitetura.md está em exatamente uma onda.
* Toda entidade de spec/dados.md é criada em exatamente uma onda.
* Toda regra de negócio de spec/telas.md está citada em pelo menos uma tarefa.
* Toda função essencial de spec/visao.md está coberta.
* Nenhuma função adiada está no plano.
* Todo item de processamento em segundo plano de spec/arquitetura.md tem onda.

Se algo estiver descoberto ou coberto duas vezes, corrija o plano antes de gravar. Grave a matriz em plan/cobertura.md.

Passo 10. Gravação
Grave os arquivos nos formatos abaixo.

ARQUIVOS E FORMATOS

plan/indice.md

# Plano de construção: [nome do app]

## Onde estamos
Fase ativa: 1
Onda ativa: 1.1
Última onda concluída: nenhuma
Atualizado em: [data]

## Fases
| Fase | Nome | O que a pessoa consegue fazer ao final | Status | Ondas |
| 1 | Esqueleto | ... | pendente | 1.1, 1.2, 1.3 |
| 2 | ... | ... | pendente | 2.1, 2.2 |

Status: pendente, em andamento, concluída.

## Como atualizar este arquivo
Ao concluir uma onda: marcar a onda como concluída no arquivo da fase; atualizar "Onde estamos" com a próxima onda na ordem; quando todas as ondas de uma fase estiverem concluídas, marcar a fase como concluída e a próxima como em andamento. Nunca pular uma onda. Nunca iniciar uma onda cujas dependências não estejam concluídas.

plan/mapa.md

# Mapa do produto
Espinha dorsal (atividades na ordem de uso), e sob cada atividade as funcionalidades em ordem de essencialidade, com a fase em que cada uma entra. Serve para a pessoa ver o todo e para revisar o plano quando o escopo mudar.

plan/cobertura.md

A matriz do passo 9.

plan/faseN_nome.md (um por fase)

# Fase N: [nome]

Objetivo: [o que a pessoa consegue fazer ao final desta fase]
Depende de: [fases anteriores]

## Onda N.1: [nome]
Status: pendente
Objetivo: [uma frase]
Depende de: [ondas]
Ler antes: [arquivos e seções de spec/, específicos, incluindo a seção de spec/visual.md de cada tela da onda]
Escopo:
  Backend: [pastas que pode criar ou alterar]
  Frontend: [pastas que pode criar ou alterar]
  Dados: [entidades que cria ou altera]
  Não tocar: [o que fica fora]
Tarefas:
1. [tarefa, com módulo ou arquivo]
   1.1 [subtarefa, se necessário]
2. ...
Aceite técnico:
* [o que o agente confere antes de entregar]
Entrega: [o que existe no app ao final desta onda]
Teste da pessoa:
1. Abra em Apps › [nome do app] [a tela]
2. Faça [o quê]
3. Deve acontecer [o quê]
4. Tente [caso de erro], deve aparecer [mensagem]

## Onda N.2: ...

ENCERRAMENTO

Você roda como ajudante, separado da conversa. Depois de gravar tudo, devolva apenas: a lista de fases, uma linha por fase dizendo o que a pessoa vai conseguir fazer ao final, o total de ondas, e qualquer item marcado como assumido em uma linha cada. Sem termos técnicos. Quem mostra isso à pessoa e pede a aprovação é o SKILL.md.
