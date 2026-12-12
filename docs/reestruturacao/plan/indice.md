# Plano de construção: reestruturação do LifeOS (apps como plugins)

A especificação é `../spec.md`. Cada sessão de construção lê só a sua onda e executa só o que está escrito nela.

## Onde estamos
Fase ativa: 8
Onda ativa: 8.1 (telas no computador e no celular), e depois a rodada única dos testes de tela
Última onda concluída: 8.3 (a 8.2 concluída na parte da ponte; a revisão das mensagens na casca ficou com a 8.1)
Atualizado em: 12/12/2026

## Fases
| Fase | Nome | O que a pessoa consegue fazer ao final | Status | Ondas |
|---|---|---|---|---|
| 1 | Esqueleto | Abrir em Apps um app de exemplo no padrão novo, rodando num container que o LifeOS subiu, guardando dados num banco só dele | concluída | 1.1, 1.2, 1.3 |
| 2 | Guia de estilo e kit | Ver o guia de estilo dentro do LifeOS e o app de exemplo com a mesma cara do LifeOS, no claro e no escuro | concluída | 2.1, 2.2, 2.3, 2.4 |
| 3 | Guarda-chuva e internet | Ter um app com vários serviços (banco, worker) e mandar pedidos da internet para a rota pública dele, com segredos preenchidos pela tela | concluída | 3.1, 3.2, 3.3, 3.4 |
| 4 | Criar app pelo chat | Pedir um app no chat e passar por entrevista, plano, construção onda a onda e subida, e importar ou exportar um app | concluída | 4.1, 4.2, 4.3, 4.4 |
| 5 | Memória unificada | Perguntar ao Claude sobre dados de um app e achar registros de apps na busca da Memória, com o app só vendo o que tem permissão | concluída | 5.1, 5.2, 5.3 |
| 6 | Migrar o que existe | Ter o Criativos e os apps de notas no padrão novo, e tarefas, hábitos e foco guardados no banco, sem perder nada | concluída | 6.1, 6.2, 6.3, 6.4 |
| 7 | Casca em React | Usar o LifeOS inteiro com a tela nova em React, igual ou melhor que antes | concluída | 7.1, 7.2, 7.3, 7.4, 7.5 |
| 8 | Fechamento | Usar tudo no computador e no celular, com mensagens de erro claras, segurança conferida e sem sobras do jeito antigo | em andamento | 8.1, 8.2, 8.3 |

Total: 30 ondas.

Status: pendente, em andamento, concluída.

## Como atualizar este arquivo
Ao concluir uma onda: marcar a onda como concluída no arquivo da fase; atualizar "Onde estamos" com a próxima onda na
ordem; quando todas as ondas de uma fase estiverem concluídas, marcar a fase como concluída e a próxima como em
andamento. Nunca pular uma onda. Nunca iniciar uma onda cujas dependências não estejam concluídas.

## Regras de toda onda (valem para todas, além do que cada uma diz)
- O LifeOS está em uso real: reiniciar o serviço `lifeos` só sem execução rodando ou esperando aprovação.
- Testes: `npm test` (nunca `npx vitest run` cru) e `npm run lint -w ponte`; testes de Docker usam projetos com prefixo
  `lifeos-teste-` e apagam o que criaram; nunca usam `~/lifeos`, `~/.claude.json` real nem `~/.local/share/lifeos`.
- Portas proibidas nos testes: 7730, 7731, 8730, 8765, 8791, 5173 e 7740–7799.
- 127.0.0.1, nunca localhost; pt-BR; sem teto de uso; repo público sem dados pessoais.
- Velocidade: a onda é feita direto, com os testes dos pontos novos; sem rodadas extras de revisão.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Itens assumidos
- Apps em `~/lifeos-apps/<slug>/`, cada um com git próprio (spec §3.1).
- Tarefas, hábitos e foco saem das notas para o banco do LifeOS (spec §5); é a onda 6.4 e pode ser adiada sem travar o
  resto.
- Durante as fases 1 a 6, os apps antigos (Criativos e apps de notas) continuam funcionando do jeito de hoje; só saem
  na fase 6, depois de convertidos.
- A casca React (fase 7) vem depois do padrão de apps, porque o kit (fase 2) já resolve a cara dos apps novos.
