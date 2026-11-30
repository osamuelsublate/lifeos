# Frentes do front (Onda 3)

Combinado comum para toda frente que liga uma área do front à ponte. Leia antes também `docs/contrato.md` e
`docs/arquitetura.md` §6–§8 e §8.2.1 (a loja ligada à ponte, escrita pela frente casca).

## O que é "ligar uma área"

1. **Dados reais no lugar dos de exemplo.** Os módulos de `front/assets/dados/<area>.js` viram **clientes**: as mesmas
   funções exportadas que as páginas já chamam (`ocorreEm`, `corDoCal`…), lendo do cache da loja. Registre o recurso
   com `loja.recurso('<nome>', { carregar(fatia, estado), aplicar({ op, id, dado }) })` num arquivo seu,
   `front/assets/clientes/<area>.js`. A fatia vem de `GET /api/estado` (veja a frente de backend da área em
   `ponte/src/api/` e `ponte/src/<modulo>/`). O que é pesado (corpo de nota, corpo de e-mail, outro mês) carrega sob
   demanda, com o estado de carregamento do design system.
2. **Ações tipo A** chamam a ponte direto, com **escrita otimista**: muda o cache na hora, chama a rota, e se a ponte
   recusar desfaz e mostra o toast de erro (`ErroDaPonte.message` já vem em português). O "Desfazer" continua.
3. **Ações B** (pedir ao Claude) abrem uma execução (`loja.criar(...)` da casca) com `origem` certa; **sugestões**
   usam `app.discutir` (abre o chat; aplicar vai com `origem: 'sugestao'`). **Nunca** transforme tipo A em chamada de
   modelo, exceto a exceção registrada das integrações (agenda/e-mail do Google vão pela fila de ações da ponte).
4. **Data real**: use `loja.hoje()` (a casca), nunca o "26/11/2026" fixo dos dados.
5. **Sem a ponte** (página aberta por um servidor de arquivos), a área continua funcionando com os dados de exemplo,
   como o protótipo.
   **Com a ponte, nenhum dado de exemplo**: os arrays de `dados/<area>.js` começam vazios (`ponte.ligada ? [] : [...]`
   ou esvaziados no fim do módulo), a lista vazia que a ponte devolve continua vazia, e o que a ponte ainda não manda
   fica vazio, com o estado vazio da tela. Os exemplos do cofre de demonstração chegam pela ponte (a semente), nunca
   do front. `tests/e2e/vazio-sem-ficticios.spec.ts` varre todas as telas num cofre vazio procurando os exemplos.
6. **Apague a simulação da área** quando ela estiver ligada (o que o prompt §3.4 item 5 manda), sem tirar do projeto o
   que o motor simulado da ponte usa.
7. **Onboarding**: o tour da tela continua com cobertura de 100% e descreve o mecanismo real (o arquivo, a rota, a
   ferramenta `mcp__lifeos__…`, a rotina). Telas novas ganham tour.
8. **Segurança no front**: todo texto que vem do cofre, do Claude ou de fora (e-mail, agenda) entra com escape (`esc`).
   Markdown sem HTML cru. Nada de `onclick="…"` nem `<script>` inline (a CSP não tem `'unsafe-inline'`).
9. **Não redesenhe**: aparência, gestos, textos e regras do protótipo ficam. Corrija os "limites e incoerências
   conhecidas" do fim do doc da área (prompt §1.2).

## Arquivos

- Seus: as páginas da área (`front/assets/paginas/<area>*.js|css`), `front/assets/dados/<area>.js`,
  `front/assets/clientes/<area>.js`, os testes `tests/e2e/<area>-*.spec.ts`, e no backend o mínimo que faltar para a
  área (uma rota nova num arquivo seu em `ponte/src/api/`, com teste vitest).
- De outras frentes (não mexa; peça no relatório): `app.js`, `loja.js`, `ponte.js`, `onboarding.*`, `ds.css`,
  `index.html` (casca); páginas de outras áreas; `ponte/src/contrato/` (mude o mínimo e diga).

## Testes

- **A bateria do protótipo** (`tests/e2e/*.spec.ts`, os 15): `npm run test:e2e -- <nome>` na raiz. Ela sobe a ponte
  com o **cofre de demonstração** gerado em 26/11/2026 e o relógio da ponte nesse dia (`tests/playwright.config.ts`),
  então as telas mostram os dados do protótipo vindos da ponte. Rode os da sua área durante o trabalho e, no fim, os
  da sua área + `tours` (o tour de todas as telas). **Não rode a bateria inteira** (25 min, e várias frentes rodam
  ao mesmo tempo nesta máquina): ela roda na integração. Use `LIFEOS_PORTA_TESTE` com uma porta da sua faixa.
- **Os seus**: novos `tests/e2e/<area>-*.spec.ts` para o que ficou real — persistência ao recarregar, ação tipo A que
  a ponte recusa (desfaz), mudança feita fora do app que aparece (onde couber). Se precisar da sua própria ponte, siga
  `tests/e2e/casca-ajuda.ts` (`subirPonte(porta)`).
- `npm test` e `npm run lint` na raiz passam inteiros.
- Sempre `http://127.0.0.1:<porta>`, nunca `localhost`.

## Portas por frente

| Frente | Portas |
|---|---|
| memória | 7860–7869 |
| agenda | 7870–7879 |
| diário e início | 7880–7889 |
| e-mail | 7890–7899 |
| entregas e aprovações | 7900–7909 |
| claude (skills, rotinas, atividade) | 7910–7919 |
| apps | 7920–7929 |
| artefatos (e a origem isolada) | 7930–7939 |
| uso, insights e configurações | 7940–7949 |

## Entrega

Commits pequenos em português com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Relatório: o que ficou
real (com os passos que você verificou no navegador), os testes (os 15 + os seus: quantos passaram, a saída do que
falhou), o que ficou de fora, os contratos e arquivos de outras frentes que você precisou mudar, a branch e o último
commit.
