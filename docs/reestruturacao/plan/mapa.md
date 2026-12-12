# Mapa do produto

Espinha dorsal: as atividades na ordem em que a pessoa vive um app no LifeOS. Embaixo de cada uma, as funcionalidades,
da versão mínima aos refinamentos, com a fase (e a onda) em que entram.

| 1. Pedir e planejar um app | 2. Construir | 3. Subir e rodar | 4. Usar o app | 5. Abrir para a internet | 6. Perguntar e buscar | 7. Levar e trazer apps | 8. Usar o LifeOS |
|---|---|---|---|---|---|---|---|
| Entrevista e plano com `/spec-plan` no chat (4.1) | `/construir-app` executa a onda ativa (4.2) | LifeOS instala e sobe um app pelo contrato, em container (1.1) | Tela do app em Apps, pelo portão (1.1) | Rotas públicas pelo túnel único (3.3) | Claude vê esquema, consulta e altera o banco do app (5.1) | Exportar app em zip, com ou sem dados (4.4) | Guia de estilo dentro do LifeOS (2.1, 2.2) |
| "Novo app" abre a entrevista (4.1) | Template React com o kit (2.3) | Banco do app num volume, com migrações (1.2) | Dados guardados no banco do app (1.2) | Chave de API gerada pelo LifeOS (3.3) | Busca unificada: notas e registros de apps (5.2) | Importar zip, pasta ou git, com o ok da pessoa (4.4) | Casca nova: topo, abas, chat (7.1) |
| | Template Python (3.1) | Ligar, desligar, reiniciar, logs, religar sozinho (1.3) | Cara do LifeOS, claro e escuro (2.3) | Painel Internet único (3.3) | App pede permissões e usa a API do LifeOS (5.3) | | Páginas em React (7.2–7.5) |
| | | `/subir-app` avalia e gera a infra (4.3) | Widget no Início (2.4) | | | | Celular, erros claros, segurança (8.1, 8.2) |
| | | Guarda-chuva de serviços (3.1, 3.2) | Segredos preenchidos pela tela (3.4) | | | | Sem sobras do jeito antigo (6.2, 8.3) |
| | | | | | | | Criativos e apps de notas migrados (6.1, 6.2) |
| | | | | | | | Tarefas, hábitos e foco no banco (6.3, 6.4) |

Fora do mapa (adiado, spec §1): LifeOS inteiro em container; criptografia dos bancos; loja de apps; várias pessoas;
hospedagem na nuvem.
