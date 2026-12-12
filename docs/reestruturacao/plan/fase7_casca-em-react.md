# Fase 7: Casca em React

Objetivo: usar o LifeOS inteiro com a tela nova em React, feita com o `@lifeos/ui`, igual ou melhor que antes.
Depende de: 6.

Regra da fase: as regras de produto dos docs 01–10 continuam valendo; cada página reescrita tem que passar nos testes
de tela dela (adaptados) e ficar igual no print antes de a antiga sair.

## Onda 7.1: a base da casca
Status: pendente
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
Entrega: a casca nova no ar.
Teste da pessoa:
1. Abra o LifeOS: o topo e as abas estão iguais.
2. Mande uma mensagem no chat: a resposta chega como antes.
3. Navegue por todas as abas: todas abrem.

## Onda 7.2: Início e Apps em React
Status: pendente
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
Teste da pessoa:
1. Abra o Início: os widgets estão lá.
2. Abra Apps e um app: liga, desliga e mostra os logs como antes.

## Onda 7.3: Entregas, Aprovações e Claude em React
Status: pendente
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
Teste da pessoa:
1. Abra Aprovações e aprove um pedido de teste: ele some e a execução continua.
2. Abra Claude › Rotinas e rode uma rotina agora.

## Onda 7.4: Agenda, Diário e E-mail em React
Status: pendente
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
Teste da pessoa:
1. Crie um evento na Agenda, escreva no Diário de hoje e abra um e-mail.
2. Tudo deve funcionar como antes.

## Onda 7.5: Memória, Configurações e o fim da casca antiga
Status: pendente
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
Teste da pessoa:
1. Busque algo na Memória e mude uma configuração.
2. Use o LifeOS por um dia normal: nada deve faltar.
