# Dados de exemplo

O protótipo não tem servidor. Tudo o que aparece nas telas (notas, tarefas, eventos, e-mails, execuções) é **dado de exemplo**, montado no navegador a cada carga. Este documento diz o que é exemplo, onde mora e como trocar.

A documentação das funcionalidades ([README](../README.md)) descreve só o que é padrão do app. Nomes de pessoas, valores, títulos de notas e textos de e-mail que aparecem nas telas são exemplos e não fazem parte de nenhuma regra.

## Duas camadas

| Camada | O que é | Onde |
|---|---|---|
| **Escrita à mão** | As últimas semanas, com histórias que batem entre as telas: o mesmo boleto aparece em Finanças, em Aprovações e no e-mail. | `assets/dados/*.js` e `assets/loja.js` |
| **Volume gerado** | Cerca de dois anos de uso, gerados por código, para as telas serem vistas cheias. | `assets/dados/_volume.js` |

A data "de hoje" do exemplo é fixa: **quinta-feira, 26 de novembro de 2026**. A semana do calendário começa na segunda, 23.

## Onde mora cada coisa

| Dado | Arquivo | Como é montado |
|---|---|---|
| Execuções, entregas, notificações | `assets/loja.js` | Lista escrita à mão, mais o histórico gerado |
| Tarefas | `assets/loja.js` (`tarefas`) | Lista escrita à mão, mais as geradas |
| Skills e rotinas | `assets/loja.js` e `assets/dados/skills.js` | As escritas à mão têm tudo preenchido; as geradas recebem os valores padrão |
| Uso do plano | `assets/loja.js` (`uso`, `plano`) | Números fixos |
| Notas da Memória | `assets/dados/memoria.js` | A árvore (`ARVORE`), o texto (`TXT`) e as propriedades (`META`) |
| Caixa de entrada, triagem, "Para rever" | `assets/dados/cofre.js` | Propostas escritas à mão sobre as notas |
| Diário | `assets/dados/diario.js` | Uma linha por dia; a Memória cria a nota de cada dia a partir daqui |
| Eventos, agendas, hábitos, conflitos | `assets/dados/agenda.js` | Lista escrita à mão, mais os eventos gerados |
| Listas de tarefas (domínios) | `assets/dados/dominios.js` | Sete listas, com cor |
| E-mails | `assets/dados/email.js` | A caixa de hoje escrita à mão, mais os antigos gerados |
| Artefatos | `assets/dados/artefatos.js` e `artefatos-docs.js` | Oito escritos à mão (com a página de cada um), mais os gerados |
| Apps | nenhum | Desde a onda 6.2, a lista de Apps só tem apps plugin e em planejamento, que vêm da ponte (`GET /api/apps`); Finanças e Treino deixaram de ser apps de exemplo |
| Tipos de entrega | `assets/dados/entregas.js` | Regra do app, e não exemplo |

## O volume gerado (`assets/dados/_volume.js`)

O arquivo não importa nada dos outros: só devolve listas. Cada módulo de dados chama a função que lhe cabe e junta o resultado ao que foi escrito à mão.

| Função | Gera | Quantidade | Quem chama |
|---|---|---|---|
| `diarioGerado(antes)` | Entradas do diário para os dias antes da mais antiga | 700 | `dados/diario.js` |
| `notasGeradas()` | Notas (ideias, leituras, pessoas, trabalho, casa, viagens) e registros (triagens de e-mail, rascunhos, gastos, fechamentos, treinos, semanas, entregas) | cerca de 4.300 | `dados/memoria.js` |
| `skillsGeradas(n, jaTem)` | Skills no formato `/verbo-objeto` | 720 | `dados/skills.js` |
| `rotinasGeradas(n, skills)` | Rotinas ligadas a essas skills; a maioria pausada | 431 | `dados/skills.js` |
| `artefatosGerados(n, notas)` | Artefatos feitos de uma nota | 392 | `dados/artefatos.js` |
| `tarefasGeradas(n, id0, isoDoDia)` | Tarefas antigas (95% concluídas) e algumas abertas | 1.350 | `loja.js` |
| `eventosGerados(livre0, livre1)` | Compromissos em dois anos, fora das semanas escritas à mão | cerca de 1.100 | `dados/agenda.js` |
| `emailsGerados(n)` | E-mails antigos, já lidos | 1.300 | `dados/email.js` |
| `execucoesGeradas(n, fluxos)` | Histórico de execuções, com a entrega já lida | 450 | `loja.js` |

Totais depois da carga: 5.946 notas, 735 skills, 440 rotinas, 400 artefatos, 1.378 tarefas, 1.133 eventos, 1.326 e-mails, 714 dias de diário e 464 execuções.

**Semente fixa.** Cada função usa um gerador de números com semente própria (`sorte(101)`, `sorte(202)`…). A cada carga saem os mesmos dados, na mesma ordem. Isso mantém os testes estáveis.

**O que o volume não toca.** As semanas escritas à mão (de 21 dias antes a 14 dias depois de 23 de novembro) não recebem eventos gerados. A caixa de entrada do e-mail, as aprovações pendentes e as capturas sem destino continuam só as escritas à mão: os e-mails gerados já vêm lidos e as execuções geradas já vêm com a entrega lida.

## Como mudar

| Quero… | Faça |
|---|---|
| Ver o app só com os dados escritos à mão | Tire as chamadas a `_volume.js` (procure por `Gerad` em `assets/dados/` e `assets/loja.js`) |
| Mais ou menos volume | Mude o número passado a cada função |
| Outros nomes e frases | Edite as listas de vocabulário no topo de `_volume.js` |
| Outros dados, com a mesma estrutura | Edite o arquivo da área (tabela acima) |
| Dados de verdade | Troque o módulo de dados por chamadas à ponte: ver [integracao-com-o-claude.md](integracao-com-o-claude.md), seção 14 |

## O que fica guardado no navegador

Os dados de exemplo são recriados a cada carga. O que **você** muda tem dois destinos:

- **`localStorage`**: preferências e arranjos, como o tema, o arranjo dos widgets, o formato da lista de apps, os apps fixados, a visão do calendário, as larguras dos painéis da Memória e o progresso do tour. A lista completa das chaves está em [arquitetura.md](arquitetura.md).
- **Memória da página**: o que você cria ou edita nos dados (um evento novo, uma tarefa concluída, uma nota movida). Isso vale até recarregar.

Para voltar ao estado inicial, limpe os dados do site no navegador e recarregue.
