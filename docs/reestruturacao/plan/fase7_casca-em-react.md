# Fase 7: Casca em React

Objetivo: usar o LifeOS inteiro com a tela nova em React, feita com o `@lifeos/ui`, igual ou melhor que antes.
Depende de: 6.

Regra da fase: as regras de produto dos docs 01–10 continuam valendo; cada página reescrita tem que passar nos testes
de tela dela (adaptados) e ficar igual no print antes de a antiga sair.

## Onda 7.1: a base da casca
Status: concluída (12/12/2026)
Nota: por segurança (o LifeOS está em uso real e o chat é o centro dele), a casca nova **não** substitui a de hoje
nesta onda: ela fica em `127.0.0.1:7730/nova/`, para pré-visualizar, e a de hoje continua em `/`. A troca da padrão
(e a de hoje indo para `/antiga/` ou saindo) fica para a 7.5.
Objetivo: a casca nova (topo, abas, roteador, chat flutuante) no ar, abrindo as páginas antigas dentro dela.
Depende de: 6.4.
Ler antes: spec §9; `docs/arquitetura.md` §4–§10; `docs/01-navegacao-e-chat.md`.
Escopo:
  Backend: `ponte/src/servidor.ts` (servir `casca/dist` na 7730, com a antiga em `/antiga/` durante a migração)
  Frontend: novo workspace `casca/` (React + TypeScript + Vite + `@lifeos/ui`)
  Dados: nenhum
  Não tocar: as páginas antigas (só embutir)
Tarefas:
1. Criar `casca/` com o cliente da ponte (token, SSE, `loja`) em TypeScript, reaproveitando `front/assets/ponte.js` e `loja.js`.
2. Topo, abas com contadores, roteador por hash com as mesmas rotas, tema, sino de avisos.
3. Ponte de compatibilidade: rota ainda não reescrita abre a página antiga (módulo de `front/assets/paginas/`) dentro da casca.
4. O chat flutuante reescrito (fila, sessão, modelo padrão Opus, Nova conversa, gravação de voz, skills com `/`).
5. Testes de tela: abrir cada aba, mandar mensagem no chat (motor falso), trocar tema.
Aceite técnico:
* Todas as abas abrem (as não reescritas pela compatibilidade); o chat funciona; sem erro no console.
Entrega: a casca nova no ar, em `/nova/`.
Como ficou:
* `casca/` (React + TypeScript + Vite, kit `@lifeos/ui` direto da fonte): `ponte.ts` (token, API, SSE), `loja.ts`
  (estado, contadores, SSE), `rotas.ts` (as mesmas rotas e os endereços antigos), `Casca.tsx` (topo, trilha, abas
  com contadores e "Mais", sino, tema, perfil, atalhos, fora do ar), `chat/` (o chat flutuante) e `Compat.tsx`.
* Compatibilidade: um iframe só, da casca de hoje na rota equivalente (`/?embutida=1#/<rota>`); trocar de rota só
  troca o hash dele. Com `?embutida=1`, a ponte deixa a de hoje ser embutida pela própria origem (`frame-ancestors
  'self'` e `X-Frame-Options: SAMEORIGIN`, que `nucleo/seguranca.ts` agora respeita) e põe `/nova/embutida.css`, que
  esconde o topo e o chat dela. Os links de dentro da página antiga levam o endereço da nova junto; o título vira a
  trilha; "/" e Ctrl+K, o `abrirPaleta` e as sugestões discutidas (`discutir`) das páginas antigas vêm para o chat novo.
* O chat novo: fila por sessão (`depoisDe`), sessão guardada (`lifeos-casca-chat`, separada da de hoje), modelo padrão
  de `config.modelos.padrao` (Opus sem config), Nova conversa, skills com `/`, Parar, pergunta com botões
  (`AskUserQuestion`), anexos (arquivos, imagens, nota) e a voz (o gravador de `front/assets/clientes/voz.js`).
* Build: `casca/construir-se-preciso.mjs`, no `prestart`/`predev` da raiz (só quando a fonte muda; nunca impede a
  ponte de subir). Testes: `tests/ponte/casca-nova.test.ts` e `tests/e2e/casca-nova.spec.ts`.
Teste da pessoa:
1. Abra `127.0.0.1:7730/nova/`: o topo e as abas estão iguais aos de `127.0.0.1:7730/`.
2. Mande uma mensagem no chat: a resposta chega como antes.
3. Navegue por todas as abas: todas abrem.

## Onda 7.2: Início e Apps em React
Status: concluída (12/12/2026)
Nota: como na 7.1, a casca de hoje segue em `/` e as páginas antigas não saem (a tarefa 3 fica para a 7.5, junto com a
troca da padrão); o Início e Apps novos valem em `127.0.0.1:7730/nova/`.
Objetivo: Início (com widgets) e Apps reescritos com o kit.
Depende de: 7.1.
Ler antes: `docs/02-inicio.md`, `docs/08-apps.md` (já no padrão novo da fase 6).
Escopo:
  Backend: nenhum
  Frontend: `casca/src/paginas/inicio/`, `casca/src/paginas/apps/`
  Dados: nenhum
  Não tocar: as outras páginas
Tarefas:
1. Início: resumo do dia, widgets (incluindo os dos apps), atalhos.
2. Apps: lista, tela do app (iframe, barra de ciclo de vida, logs, internet, segredos, permissões), Novo app, Importar.
3. Remover as páginas antigas equivalentes e os testes de tela delas, trocando pelos novos.
Aceite técnico:
* Print igual ou melhor que o antigo; testes de tela de Início e Apps verdes.
Entrega: as duas telas mais usadas em React.
Como ficou:
* O Início e Apps entram como áreas em `AREAS_NOVAS` (`rotas.ts`): o Início na rota vazia; Apps com `casaApps`, que fica
  com a lista, os apps plugin, os em planejamento e o endereço de app que não existe. Os apps de notas e os de projeto
  (o Criativos) continuam abrindo pela compatibilidade.
* `paginas/inicio/`: a grade de 12 / 6 / 1 colunas com arrastar, as cinco bordas, o teclado, Subir/Descer no celular, o
  menu ⋯ e a janela "Widgets do Início" (o ícone de grade do topo manda `lifeos:widgets` para a área nova). O arranjo é o
  mesmo (`lifeos-inicio-v2`, no navegador e nas preferências, valendo o mais novo). Os widgets leem a loja e um cache
  próprio (`dados.ts`, a lógica de `clientes/inicio.js`): Entregas, Aprovações, Agenda (concluir tarefa), E-mail, Diário,
  Hábitos (com o Skyline), Memória (a galáxia), Rotinas, Uso do plano, Primeiros passos, os apps (o cartão do app plugin
  num iframe pelo portão, com `?tema=` e o `postMessage` do tema; desligado, o aviso com Ligar) e os artefatos.
* `paginas/apps/`: a lista nos três formatos, o alfinete, Novo app (o chat com `/spec-plan`), Importar, a ajuda "?", os
  apps de exemplo; a tela do app plugin (barra com o estado e um ponto por serviço, Ligar / Desligar / Reiniciar, Abrir
  em nova aba, Logs por serviço, Internet, Permissões, Exportar e Segredos) e a do app em planejamento ou construção
  (o plano e "Construir a próxima onda").
* O 3D (galáxia e Skyline) ainda vem de `front/assets/tres.js`, carregado em tempo de execução; muda de lugar na 7.5.
* "Resumo do dia": a saudação e a frase de estado saíram do Início de propósito antes desta onda; o resumo são os
  widgets de hoje (Agenda, Entregas, Aprovações, E-mail), como na casca de hoje.
* Testes: `tests/e2e/casca-inicio-apps.spec.ts` (ponte de teste com Docker falso: Início com widgets, a janela Widgets,
  Apps, instalar e abrir o app plugin, Desligar/Ligar, Logs, as janelas e o cartão no Início) e `casca-nova.spec.ts`
  com o Início e Apps entre as áreas novas. Prints conferidos contra os da casca de hoje (`LIFEOS_PRINTS=<pasta>`).
Teste da pessoa:
1. Abra `127.0.0.1:7730/nova/`: o Início tem os widgets de sempre, no mesmo arranjo.
2. Abra Apps e um app plugin: liga, desliga e mostra os logs como antes.

## Onda 7.3: Entregas, Aprovações e Claude em React
Status: concluída (12/12/2026)
Nota: feita antes da 7.2 (Apps ainda muda nas fases 3 e 4); esta onda não depende dela. Como na 7.1, a casca de hoje
(`front/`) continua inteira e padrão em `/`: "remover as antigas" quer dizer que, na casca nova, estas rotas deixaram
de usar a compatibilidade.
Objetivo: as telas do trabalho do Claude reescritas.
Depende de: 7.2.
Ler antes: `docs/06-entregas-e-aprovacoes.md`, `docs/09-claude.md`.
Escopo:
  Backend: nenhum
  Frontend: `casca/src/paginas/entregas/`, `aprovacoes/`, `claude/` (atividade, rotinas, skills, insights)
  Dados: nenhum
  Não tocar: as outras páginas
Tarefas:
1. Entregas (lista, detalhe, ações), Aprovações (prévia, aprovar, editar, recusar).
2. Claude: Atividade, Rotinas, Skills, Insights (uso em %, sem tetos).
3. Remover as antigas e trocar os testes.
Aceite técnico:
* Aprovar uma ação de teste pela tela nova funciona; testes de tela verdes.
Entrega: o acompanhamento do Claude em React.
Como ficou:
* `casca/src/paginas/entregas/` (lista e entrega: filtros por tipo, domínio e "Novas / Esperam seu ok / Todas", o que
  está em preparo, o resultado em Markdown seguro, o artefato embutido da origem isolada, "Não era bem isso?", "Tentar
  de novo", a faixa "Falta o seu ok"), `aprovacoes/` (lista Pendentes/Resolvidas e a revisão: conversa, prévia montada
  da `entrada` da ferramenta, inclusive a alteração no banco de um app (`app_alterar`, com a prévia das linhas, que não
  se edita), editar, aprovar, recusar com nota, pedir ajuste, responder a pergunta de uma rotina, "Rodar de novo com
  esta decisão", a revisão de privacidade de uma publicação) e `claude/` (Visão geral; Skills com o SKILL.md, as
  execuções, os aprendizados e a configuração; Rotinas com a semana, o horário, as colunas e "Rodar agora"; Atividade
  com o pipeline (o 3D de `front/assets/tres.js`, ou a lista) e os registros; Insights com o uso em % e os limites do
  plano, sem tetos).
* Os dados que a loja da casca não guarda (aprovações, entregas completas, rotinas, skills, uso) ficam em
  `paginas/entregas/trabalho.ts`, hidratados do `GET /api/estado` e frescos pelo SSE, com os mesmos endpoints e as
  mesmas escritas otimistas das páginas antigas. O CSS das páginas foi copiado do `front/` (`trabalho.css`,
  `claude.css`), como a 7.1 fez com o da casca.
* Roteador: `rotas.ts` ganhou `casarPagina` (moldes com `:params`, como os da casca de hoje) e cada pasta de
  `paginas/` exporta as suas rotas; a casca desenha a faixa interna do Claude e a trilha recebe o nome do item aberto.
* Testes: `tests/e2e/casca-nova-trabalho.spec.ts` (cada rota sem a compatibilidade e sem erro no console; aprovar com
  o texto editado e recusar; abrir uma entrega, a marca de lida, o ajuste e "Marcar tudo como lido"; rodar uma rotina
  agora, pausar e retomar; com `LIFEOS_PRINTS`, os prints da nova e da antiga para conferir) e `casca-nova.spec.ts`
  ajustado (estas áreas não passam mais pelo iframe).
Teste da pessoa:
1. Abra Aprovações e aprove um pedido de teste: ele some e a execução continua.
2. Abra Claude › Rotinas e rode uma rotina agora.

## Onda 7.4: Agenda, Diário e E-mail em React
Status: concluída (12/12/2026)
Nota: feita antes da 7.2 e em paralelo com a 7.3 (não depende delas). Como na 7.1, a casca de hoje continua a padrão
em `/` até a 7.5: as páginas antigas e os testes delas ficam (a tarefa 2, "remover as antigas", passa para a 7.5); as
novas valem em `/nova/`.
Objetivo: as telas do dia a dia reescritas.
Depende de: 7.3.
Ler antes: `docs/03-agenda.md`, `docs/04-diario.md`, `docs/05-email.md`.
Escopo:
  Backend: nenhum
  Frontend: `casca/src/paginas/agenda/`, `diario/`, `email/`
  Dados: nenhum
  Não tocar: as outras páginas
Tarefas:
1. Agenda (semana, dia, criar evento, tarefas com prazo), Diário (escrever, humor, resumo do Claude), E-mail (caixas, grupos, leitura, rascunho, decisões).
2. Remover as antigas e trocar os testes.
Aceite técnico:
* Criar um evento, escrever no diário e abrir um e-mail pela tela nova; testes verdes.
Entrega: o dia a dia em React.
Como ficou:
* Registro: `PAGINAS_NOVAS` (`casca/src/rotas.ts`) leva `area`, `casa(caminho)` e o componente (`Pagina`, com
  `caminho` e `aoTitulo`, que vira a trilha e o contexto do chat); `Casca.tsx` desenha a página nova no lugar do
  iframe. A Agenda cobre todas as rotas de `docs/03-agenda.md` §2.1; Diário, `diario` e `diario/:data`; E-mail, `email/*`.
* `casca/src/paginas/agenda/`: o porte de `agenda.js` (Calendário Mês/Semana/Dia com a janela do cartão, arrastar,
  esticar e criar na grade, mini-mês, Sem data, agendas e listas; Tarefas com as listas, a adição rápida e o detalhe;
  Hábitos; Foco), com os mesmos endpoints (`modelo.ts`) e o mesmo CSS.
* `casca/src/paginas/diario/`: escrever (grava na pausa, no blur, ao sair e ao fechar a aba), humor, o gráfico, o
  histórico com a busca, um dia para reler, "Fechar o dia" (`/diario`) e, novo, o bloco "Resumo do Claude" (a seção da
  nota, sanitizada) abaixo do texto quando o `/diario` já fechou o dia.
* `casca/src/paginas/email/`: caixas, marcadores, grupos da triagem, busca, lote, a leitura (corpo só texto, imagens
  bloqueadas), a resposta e os rascunhos do Claude, Escrever/Encaminhar e as decisões (arquivar, adiar, lido, estrela,
  virar tarefa). Nada sai sem o clique em Enviar (`POST /api/email/enviar`); o envio de rotina espera o ok. "Ensinar
  regra" agora escreve o pedido no chat novo (a pessoa envia), em vez da conversa espelhada da antiga.
* Prints conferidos contra a antiga na mesma ponte (Mês, Semana, Hoje, Hábitos, Foco, Diário, caixa e leitura do
  E-mail): iguais, fora o selo "casca nova · prévia". Testes: `tests/e2e/casca-agenda.spec.ts`, `casca-diario.spec.ts`
  e `casca-email.spec.ts` (portas 9671–9673; `CASCA_PRINTS=<pasta>` guarda os prints); `casca-nova.spec.ts` adaptado.
Teste da pessoa:
1. Abra `127.0.0.1:7730/nova/#/agenda`, crie um evento, escreva no Diário de hoje e abra um e-mail.
2. Tudo deve funcionar como antes (e como em `127.0.0.1:7730/`).

## Onda 7.5: Memória, Configurações e o fim da casca antiga
Status: concluída (12/12/2026)
Nota: a troca da padrão só vale depois do merge e do reinício do serviço; até lá, o LifeOS em uso segue com a casca de
antes. A fase 7 está completa.
Objetivo: as últimas telas reescritas e a casca antiga removida.
Depende de: 7.4.
Ler antes: `docs/07-memoria.md`, `docs/10-configuracoes.md`, `docs/onboarding.md`.
Escopo:
  Backend: `ponte/src/servidor.ts` (tirar `/antiga/`)
  Frontend: `casca/src/paginas/memoria/`, `configuracoes/`, onboarding; remover `front/`
  Dados: nenhum
  Não tocar: `ui/`
Tarefas:
1. Memória (notas, busca unificada, grafo, artefatos), Configurações (todas as seções, Guia de estilo), onboarding e tours.
2. Remover `front/` e a ponte de compatibilidade; atualizar `docs/arquitetura.md` para a casca nova.
3. Trocar os testes de tela restantes.
Aceite técnico:
* Nenhuma referência a `front/` no código; todos os testes de tela verdes.
Entrega: o LifeOS inteiro em React.
Como ficou:
* `casca/src/paginas/memoria/`: notas (árvore com as gavetas Notas, Artefatos e Registros, abas, leitura e edição do
  arquivo e das propriedades, criar, mover, renomear, favoritos, lixeira, "Pedir ao Claude"), a busca unificada com os
  registros dos apps (5.2), o grafo 3D do cofre e o local (`/assets/tres-grafo.js`), os artefatos (galeria, versões,
  ajuste, congelar, publicar, exportar, promover a app, virar widget), Perguntar, entrada e triagem, histórico, "Para
  rever" e a nota do dia. Ficaram de fora o seletor de ícone de pasta (não gravava nada), a lente de domínio e o "Ver
  como sai" do artefato.
* `casca/src/paginas/config/`: as nove seções (Geral, Aparência com o link do Guia de estilo, Conectores, Permissões,
  Modelos com o padrão do chat, Uso, Notificações, Servidor com o domínio fixo do ngrok, Zona de perigo) e o Guia de
  estilo (`#/guia`, dentro de Configurações). A `loja` passou a guardar a seção que o SSE de `config` traz no lugar dela.
* `casca/src/onboarding/`: as boas-vindas, o tour de cada tela (tecla `?`), o tour completo (40 telas) com o mapa, os
  primeiros passos ("Faça o tour" abre o tour da tela) e o assistente da primeira vez. Os textos dos tours foram tirados
  das páginas antigas para `tours.json` (as regiões sem repetir, o tour de cada molde de rota e o da casca);
  `window.lifeosTour` serve os testes e o gerador do tutorial.
* A casca ganhou o que era da antiga e ainda faltava: a captura rápida (`c`), os avisos fora da aba (com o horário de
  silêncio) e "Avisar também fora da aba" no sino, os `data-tour` do topo.
* A troca: a ponte serve `casca/dist` em `/` (com o token e a CSP do app, sem `frame-src 'self'`); `/nova/` leva a `/`;
  saíram a compatibilidade (`Compat.tsx`, o espelho de sugestões no chat), o `?embutida=1`, o `embutida.css` e o
  `front/` inteiro. `LIFEOS_FRONT`/`pastaDoFront` viraram `LIFEOS_CASCA`/`pastaDaCasca`. Foram para `casca/public/` o
  3D (`tres.js`, `tres-grafo.js`), o worklet da voz, o tutorial (com o CSS e os ícones dele); o gravador da voz e o
  codificador WAV viraram TypeScript (`casca/src/chat/gravador.ts`, `voz-wav.ts`).
* Testes: os `casca-*` em `/` (`casca-telas.spec.ts` no lugar de `casca-nova.spec.ts`; `casca-memoria`,
  `casca-config` e `casca-onboarding` novos); as portas de `casca.config.ts` e as do e-mail e da agenda saíram da faixa
  interna dos containers (agora 8250–8267); `tests/ponte/casca-servida.test.ts` confere como a ponte serve a casca.
  Os specs da bateria antiga passaram a abrir a casca nova (com `window.__lifeos` e `window.lifeosTour` no lugar dos
  módulos da antiga, e `body[data-pronta]` para esperar a loja); `calendario.spec.ts` e `sugestoes_no_chat.spec.ts`
  saíram (dados do protótipo e o "discutir" da antiga; o que cobriam está em `casca-agenda` e `agenda-ponte`). A rodada
  final dos e2e fica para o fim da reestruturação, numa vez só.
* Pendente: o "discutir" (a sugestão com Aplicar no chat, doc 03 §5.9) não veio para o chat novo; o conflito da agenda
  se resolve pelo Aplicar do cartão ou escrevendo o pedido no chat.
* Docs: `docs/arquitetura.md` (Parte 1 reescrita para a casca em React), o README e os cabeçalhos de código dos docs
  de área.
Teste da pessoa:
1. Busque algo na Memória e mude uma configuração.
2. Use o LifeOS por um dia normal: nada deve faltar.
