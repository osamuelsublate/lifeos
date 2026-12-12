# Matriz de cobertura

Conferida em 12/12/2026. Cada item da spec aparece em exatamente uma onda como criação (e, se for o caso, em ondas
posteriores como refinamento).

## Funções essenciais (spec §1)
| Função | Criada em | Refinada em |
|---|---|---|
| E1 instalar e rodar um app pelo contrato | 1.1 | 2.3, 3.1, 4.3 |
| E2 banco por app | 1.2 | 3.1 (Postgres) |
| E3 ciclo de vida na tela | 1.3 | 3.1 (por serviço), 7.2 |
| E4 guarda-chuva e internet por rotas públicas | 3.1 (guarda-chuva), 3.3 (internet) | 3.2, 3.4 |
| E5 criar app pelo chat com as três skills | 4.1 (`/spec-plan`), 4.2 (`/construir-app`), 4.3 (`/subir-app`) | 6.1 |
| E6 importar e exportar | 4.4 | 8.2 (zip slip) |
| E7 Claude lendo e consultando apps | 5.1 | — |
| E8 busca unificada | 5.2 | 7.5 |
| E9 guia de estilo e kit | 2.1 (tokens), 2.2 (componentes), 2.3 (template) | 2.4, 8.1 |
| E10 migrar o que existe | 6.1 (Criativos), 6.2 (apps de notas), 6.3 (tarefas), 6.4 (hábitos e foco) | — |
| E11 casca em React | 7.1 | 7.2–7.5 |

## Telas e partes da tela
| Tela | Criada em | Refinada em |
|---|---|---|
| Apps › app plugin (iframe pelo portão) | 1.1 | 1.3, 2.3, 7.2 |
| Barra do app (ligar, desligar, reiniciar, logs) | 1.3 | 3.1, 7.2 |
| Painel Internet único | 3.3 | 7.2 |
| Segredos do app | 3.4 | 7.2 |
| Permissões do app | 5.3 | 7.2 |
| Novo app (entrevista) | 4.1 | 7.2 |
| Botão "Construir a próxima onda" | 4.2 | 7.2 |
| Importar / Exportar | 4.4 | 7.2 |
| Guia de estilo | 2.1 | 2.2, 7.5 |
| Widget de app no Início | 2.4 | 7.2 |
| Memória com registros de apps | 5.2 | 7.5 |
| Aprovação de alteração de banco | 5.1 | 7.3 |
| Casca: topo, abas, chat | 7.1 | 8.1 |
| Início, Apps | 7.2 | 8.1 |
| Entregas, Aprovações, Claude | 7.3 | 8.1 |
| Agenda, Diário, E-mail | 7.4 | 8.1 |
| Memória, Configurações, onboarding | 7.5 | 8.1 |

## API (spec §10)
| Operação | Onda |
|---|---|
| `GET /api/apps`, `GET /api/apps/:slug` (plugin, estado do Docker) | 1.1 |
| `POST /api/apps/:slug/instalar` | 1.1 |
| `POST /api/apps/:slug/reconstruir` | 1.2 |
| `POST /api/apps/:slug/ligar`, `/desligar`, `/reiniciar`, `GET /:slug/logs`, SSE `app` | 1.3 |
| `POST /api/apps/internet` | 3.3 |
| `GET/PUT /api/apps/:slug/segredos` | 3.4 |
| `POST /api/apps/importar`, `GET /api/apps/:slug/exportar` | 4.4 |
| `GET/PUT /api/apps/:slug/permissoes` | 5.3 |
| API dos apps `/_lifeos/v1/notas`, `/agenda`, `/email`, `/claude`, `/avisos` | 5.3 |

## Ferramentas do Claude
| Ferramenta | Onda |
|---|---|
| `app_novo` | 4.1 |
| `app_ver` (apps plugin) | 4.2 |
| `app_subir`, `app_logs` | 4.3 |
| `app_tunel` (túnel único) | 3.3 |
| `app_esquema`, `app_consultar`, `app_alterar` | 5.1 |

## Dados
| Entidade | Criada em |
|---|---|
| Contrato `lifeos-app.json` | 1.1 |
| Banco do app (SQLite/TinyDB) e `_migracoes` | 1.2 |
| `estado.json` dos apps ligados | 1.3 |
| Banco Postgres do app (guarda-chuva) | 3.1 |
| Chave pública e `segredos.env` | 3.3 (chave), 3.4 (segredos) |
| Registros de app no índice (`lifeos.db`) | 5.2 |
| `permissoes.json` do app | 5.3 |
| `tarefas` no `lifeos.db` | 6.3 |
| `habitos`, `habitos_registros`, `foco_sessoes` no `lifeos.db` | 6.4 |

## Skills
| Skill | Onda |
|---|---|
| `/spec-plan` no cofre | 4.1 |
| `/construir-app` | 4.2 |
| `/subir-app` | 4.3 (conversão de projeto existente: 6.1) |
| `criar-app` antiga sai | 6.2 |

## Templates e pacotes
| Item | Onda |
|---|---|
| `modelos/app-exemplo/` | 1.1 (refeito em 2.3) |
| `ui/` (`@lifeos/ui`: tokens) | 2.1 |
| `ui/` (componentes, CSS puro) | 2.2 |
| `modelos/app-react/` | 2.3 |
| `docs/guia-de-estilo.md`, `GUIA.md` do template | 2.4 |
| `modelos/app-python/` | 3.1 |
| `modelos/app-guarda-chuva/` (teste) | 3.1 |
| `casca/` | 7.1 |

## Segurança (spec §10)
| Item | Onda |
|---|---|
| Portão só na 7731 | 1.1 (conferido em 8.2) |
| Rede por app, portas só em 127.0.0.1 | 1.1, 3.1 |
| Rotas públicas só pelo túnel, com chave | 3.3 |
| Segredos fora do código e dos logs | 3.4 |
| Contrato validado, zip slip | 1.1, 4.4 |
| API dos apps só na rede do Docker, por permissão | 5.3 |
| Containers sem `privileged`, sem socket, sem cofre | 8.2 |

## Fora do plano (adiado na spec §1)
LifeOS inteiro em container; criptografia dos bancos em repouso; loja de apps; várias pessoas; hospedagem na nuvem.
Nenhum deles aparece em onda.
