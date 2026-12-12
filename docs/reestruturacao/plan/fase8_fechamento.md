# Fase 8: Fechamento

Objetivo: usar tudo no computador e no celular, com mensagens de erro claras em toda ação que pode falhar, segurança
conferida e sem sobras do jeito antigo.
Depende de: 7.

## Onda 8.1: telas no computador e no celular
Status: concluída (12/12/2026)
Feito:
- Prints de cada tela da casca (40 rotas, com as de detalhe) em 1440, 1024 e 390 px, claro e escuro, contra uma ponte de
  teste (motor simulado, cofre de demonstração), e da tela do modelo e do app de exemplo (com dados, vazio, erro e o
  widget), com uma sonda de rolagem lateral, de elemento passando da tela e de texto cortado. Os testes de tela (e2e)
  ficam para a rodada única do fim, como a pessoa pediu.
- Celular: o topo mostra só o último pedaço da trilha (a aba acesa já diz a área); o chat parado sem o selo do
  contexto e com a frase curta ("Pergunte ao Claude…"), para caber; os avisos acima do chat, na largura da tela; com
  uma janela aberta o chat sai da frente (cobria o pé da janela). Corrigidos: a rolagem lateral do E-mail (a classe
  `some-m`, perdida na migração, e as abas que encolhiam e se sobrepunham, também em 1024), o seletor do Foco passando
  da tela, o cabeçalho dos Hábitos desalinhado, o ≡ do Diário em cima da data, o título da Triagem espremido, as
  gavetas da Memória passando da tela e os cartões de Apps numa coluna só. No kit: o título do item quebra palavra longa
  (estourava o app de exemplo no celular), o pé da janela quebra linha e os avisos ocupam a largura no celular.
- Teclado: o Tab fica dentro da janela do kit (não escapa para a página por baixo) e toda parada do Tab nas telas
  principais tem contorno visível (o campo de hora das Configurações ganhou o dele).
- Erros (a tarefa 4): o resumo da importação mostra os `perigos` de um app recusado, um por linha, com o que fazer, e o
  "Instalar" fica desligado; a recusa do "Instalar" aparece no resumo, não num aviso que some. O cartão do app (em
  Apps, nos cartões e na lista, e no Início) mostra o erro inteiro; ligado em parte, o de cada serviço que caiu. A faixa
  do Docker ausente, parado ou sem permissão mostra o que houve, o "como", o comando à parte para copiar e o "Conferir
  de novo"; a tela do app usa o mesmo.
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
4. (veio da 8.2) Revisar as mensagens de erro na casca nova: a ponte já diz o que aconteceu e o que fazer (8.2); falta
   a casca mostrar bem (o resumo da importação com os `perigos` de um app recusado, o card do app com o erro inteiro,
   a faixa do Docker parado ou sem permissão, com o "como").
Aceite técnico:
* Nenhuma tela com rolagem lateral nem texto cortado em 390 px.
Entrega: o LifeOS bom de usar no celular.
Teste da pessoa:
1. Abra o LifeOS no celular (pelo endereço da rede da sua casa, se configurado) ou no modo celular do navegador.
2. Navegue pelas abas e abra um app: tudo cabe na tela.

## Onda 8.2: erros claros e segurança
Status: a parte da ponte e do padrão de apps concluída (12/12/2026), adiantada (não depende da 8.1). A revisão das
mensagens na casca nova ficou com a 8.1 (tarefa 4 de lá).
Feito na ponte:
- Mensagens de instalar, subir, importar, internet, segredos, permissões e Docker ausente, parado ou sem permissão (novo:
  "ponha seu usuário no grupo docker") revistas: cada uma diz o que aconteceu e o que fazer, sem vazar segredo.
- `ponte/src/apps/seguranca-infra.ts`: o `infra/` escrito à mão (`"infra": "manual"`, ou sem a marca) passa, antes de
  cada subida, por `docker compose config` (só a estrutura: sem `environment`, sem `args`, sem abrir `env_file`; o erro
  sai sem os valores das variáveis) e é recusado (422 `infra_perigosa`, com o motivo) se pede `privileged`, `cap_add`
  fora das padrão, `pid`/`ipc`/`network_mode: host`, `devices`, proteção desligada, o socket do Docker, `/`, `$HOME`,
  pastas do sistema, o cofre, as pastas do LifeOS ou de outro app, a raiz da pasta de dados do app (segredos e chaves),
  porta fora de `127.0.0.1`, rede ou volume `external`, rede de fora do projeto, build com pasta de fora do app. A
  importação usa a mesma conferência: o resumo traz `perigos` (e o aviso) e o "Instalar" recusa.
- O contrato inválido dá 422 `contrato_invalido` antes de qualquer chamada ao Docker; a porta do portão (artefatos)
  igual à do LifeOS é recusada na configuração (`conferirPortaDoPortao`).
- O "app de teste perigoso" fica em `tests/fixtures/app-perigoso/` (lê o cofre, monta o socket, publica em 0.0.0.0) e
  os testes em `tests/ponte/apps-seguranca.test.ts` (um bloco por item de segurança, inclusive zip slip, segredos e a
  API dos apps só na rede do Docker).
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
1. Importe o "app de teste perigoso" (`tests/fixtures/app-perigoso`, como pasta): deve ser recusado, dizendo por quê.
2. Desligue o Docker e abra Apps: deve aparecer o que fazer.

## Onda 8.3: limpeza e documentação
Status: concluída (12/12/2026), adiantada junto com a 8.1 (a 8.3 não mexeu em `casca/`, `ui/` nem `modelos/*/tela`,
que são da 8.1). Os testes de tela ficam para a rodada única do fim da fase.
Feito:
- Ponte sem as sobras do jeito antigo: saiu a leitura dos manifestos `.lifeos/apps/*/app.yaml` (`appsDoCofre`,
  `donoApp`, `appsEm` e a trava das notas e pastas de app no `cofre.ts`, na Memória, na caixa de entrada e nas
  propostas; o `mesmoAssim` das rotas de nota e o `donoApp` das respostas); o componente "app" do índice (os
  manifestos não fazem mais a pasta virar Registros nem aparecem na galáxia; `VERSAO_DO_INDICE` 2, a ponte reindexa
  sozinha ao ligar); o `tunel.ts` sem as partes por app (o
  `GerenteDeTuneis` de várias chaves virou o `GerenteDoNgrok`, um processo só, usado pelo `TunelUnico`); o
  `juntarFontes` do portão (das fontes de projeto e plugin); exports órfãos (`htmlDaPrevia`, `mesesDe`, `semCaixa`,
  `PASTA_ANEXOS`, `RecursoDeAcao` e tipos sem uso) e variáveis sem leitura. O conversor dos apps de notas
  (`converter-notas.ts`) fica: ele é o caminho de quem ainda tem um app de notas antigo.
- Testes: o helper `apps-projeto-ajuda.ts` virou `apps-ajuda.ts`, sem o servidor e o dorminhoco dos apps de projeto;
  saíram os testes das notas de app só de leitura (achado 9), trocados por um que confere que um manifesto antigo não
  trava mais nada.
- Docs: README (o LifeOS novo), `arquitetura.md` (§20, §20.1, §21, §25 e a §27 nova, os apps plugin), `contrato.md`
  (as decisões de 12/12, as portas e a §2.1 com a API dos apps), `integracao-com-o-claude.md` (a casca, os apps e as
  ferramentas `lixeira` e `espelho_agenda_gravar` na tabela), `skills.md` (as três skills dos apps, sem `criar-app`) e
  as referências ao `front/` e à trava das notas de app que restavam nos docs das áreas. Nenhum link relativo quebrado
  nos docs.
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
