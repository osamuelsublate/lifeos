# Fase 8: Fechamento

Objetivo: usar tudo no computador e no celular, com mensagens de erro claras em toda ação que pode falhar, segurança
conferida e sem sobras do jeito antigo.
Depende de: 7.

## Onda 8.1: telas no computador e no celular
Status: pendente
Objetivo: todas as telas da casca e do template de app revisadas no computador e no modo celular do navegador.
Depende de: 7.5.
Ler antes: spec §8, §9; `docs/guia-de-estilo.md`.
Escopo:
  Backend: nenhum
  Frontend: `casca/`, `ui/`, `modelos/app-react/`
  Dados: nenhum
  Não tocar: a ponte
Tarefas:
1. Print de cada tela em 1440 px, 1024 px e 390 px (celular), claro e escuro; corrigir quebras.
2. O template de app e o app de exemplo também no celular.
3. Teclado e foco em todas as ações principais.
Aceite técnico:
* Nenhuma tela com rolagem lateral nem texto cortado em 390 px.
Entrega: o LifeOS bom de usar no celular.
Teste da pessoa:
1. Abra o LifeOS no celular (pelo endereço da rede da sua casa, se configurado) ou no modo celular do navegador.
2. Navegue pelas abas e abra um app: tudo cabe na tela.

## Onda 8.2: erros claros e segurança
Status: pendente
Objetivo: toda ação que pode falhar diz o que aconteceu e o que fazer, e a segurança do padrão de apps conferida.
Depende de: 8.1.
Ler antes: spec §10 (segurança), §4.3, §6.3.
Escopo:
  Backend: `ponte/src/apps/`, `ponte/src/api/`
  Frontend: `casca/`
  Dados: nenhum
  Não tocar: as regras de aprovação do Claude
Tarefas:
1. Revisar as mensagens de erro de instalar, subir, importar, internet, segredos, permissões e Docker ausente.
2. Segurança: nenhum container `privileged`, sem socket do Docker montado, sem o cofre montado; rede por app; portas só em 127.0.0.1; o portão nunca na 7730; segredos fora do código e dos logs; contrato validado antes de subir; zip slip na importação; API dos apps só na rede do Docker.
3. Testes automáticos para cada item de segurança acima.
Aceite técnico:
* Os testes de segurança verdes; um app malicioso de teste (tenta ler o cofre, montar o socket, publicar em 0.0.0.0) é recusado com o motivo.
Entrega: o padrão de apps seguro e claro.
Teste da pessoa:
1. Importe o "app de teste perigoso" (vem nos modelos de teste): deve ser recusado, dizendo por quê.
2. Desligue o Docker e abra Apps: deve aparecer o que fazer.

## Onda 8.3: limpeza e documentação
Status: pendente
Objetivo: sem código morto, docs atualizados, e o plano marcado como concluído.
Depende de: 8.2.
Ler antes: spec inteira; `docs/` inteiro.
Escopo:
  Backend: `ponte/src/` (código morto)
  Frontend: `casca/`, `ui/`
  Dados: nenhum
  Não tocar: o cofre real
Tarefas:
1. Procurar e remover código, testes e arquivos sem uso (incluindo o que restou de `processos.ts`, `tunel.ts` por app, blocos e vistas).
2. Atualizar README, `docs/arquitetura.md`, `docs/contrato.md` (portas e API), `docs/integracao-com-o-claude.md` (ferramentas novas) e `docs/skills.md`.
3. Marcar todas as fases como concluídas no `indice.md`.
Aceite técnico:
* `npm test`, `npm run lint -w ponte` e os testes de tela verdes; nenhum link quebrado nos docs.
Entrega: a reestruturação concluída.
Teste da pessoa:
1. Abra o README no GitHub: ele descreve o LifeOS novo (apps como plugins, Docker, React).
2. Crie um app novo do zero pelo chat, do "Novo app" até ele no ar.
