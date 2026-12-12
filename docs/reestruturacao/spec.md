# Reestruturação do LifeOS: apps como plugins, dados em banco, front em React

Decidido em conversa em 12/12/2026. Esta é a especificação. O plano de construção, em fases e ondas, está em
`plan/`, nesta mesma pasta. As seções são numeradas para as ondas citarem no "Ler antes" (ex.: "spec §3.2").

## §1 Visão

O LifeOS deixa de tratar app como "uma pasta de notas com uma tela" ou "um projeto que eu rodo do jeito dele". Agora
um app é um **plugin**: tem o código que faz o app (tela e servidor), segue um **contrato** do LifeOS, e quem coloca
no ar (servidor, rede, banco, endereço, internet) é o **próprio LifeOS**. Se o app segue o padrão, dá para copiar a
pasta do app de um amigo para o seu LifeOS, e ele funciona.

O que muda, em uma linha cada:

1. **Apps são plugins portáteis** com contrato (`lifeos-app.json`), tela e servidor (§3).
2. **O LifeOS comanda o Docker da máquina**: cada app é um projeto do Docker Compose (o "guarda-chuva" dele), com
   rede própria. App simples = um container com SQLite ou TinyDB; app grande = vários serviços (§4).
3. **Dados de app vão para o banco do app**, não para notas. Notas ficam só para o que é nota (§5).
4. **A memória do Claude enxerga tudo**: notas, banco, código, spec, plan e logs de cada app, e uma busca só (§6).
5. **Três skills para fazer um app**: `/spec-plan` (entrevista, spec e plano), `/construir-app` (executa as ondas)
   e `/subir-app` (avalia, monta a infraestrutura e sobe) (§7).
6. **Guia de estilo e kit React** (`@lifeos/ui`), usados pelos apps e pela casca do LifeOS (§8).
7. **A casca do LifeOS passa para React**, por partes (§9).

Funções essenciais: (E1) instalar e rodar um app pelo contrato; (E2) banco por app; (E3) ciclo de vida na tela
(ligar, desligar, reiniciar, logs, religar sozinho); (E4) guarda-chuva de serviços e internet por rotas públicas;
(E5) criar app pelo chat com as três skills; (E6) importar e exportar app; (E7) Claude lendo e consultando apps;
(E8) busca unificada; (E9) guia de estilo e kit; (E10) migrar o que existe; (E11) casca em React.

**Fora de escopo** (adiado): o LifeOS inteiro dentro de um container (Docker in Docker de verdade); criptografia dos
bancos em repouso; loja/marketplace de apps; mais de uma pessoa usando o mesmo LifeOS; publicar app fora do túnel
(hospedagem na nuvem).

## §2 Quem usa

Uma pessoa só, dona do LifeOS, que não programa. Ela pede no chat, testa no navegador e aprova. O Claude do chat
(dentro do LifeOS) entrevista, constrói, sobe e conserta. "O amigo" é outra pessoa com o próprio LifeOS, de quem se
copia ou para quem se manda um app.

## §3 O app como plugin

### §3.1 A pasta do app

Os apps moram em `~/lifeos-apps/<slug>/` (fora do cofre; `LIFEOS_APPS_PASTA`). Cada app é um repositório git próprio
(o LifeOS faz commit a cada mudança do Claude, como no cofre).

```
<slug>/
  lifeos-app.json     o contrato (§3.2)
  spec/  plan/        a especificação e o plano (do /spec-plan); opcionais num app importado
  tela/               o front (React com @lifeos/ui por padrão; qualquer coisa que gere arquivos estáticos)
  servidor/           o back (Node: exporta um tratador; Python: um app ASGI, como FastAPI)
  servidor/migracoes/ NNN-nome.sql (SQLite) ou o equivalente do banco declarado
  infra/              gerado pelo /subir-app: compose.yaml e Dockerfile(s); pode ser editado à mão
  README.md
```

Nada de caminho absoluto, porta ou comando de máquina no contrato. O que não segue isso é recusado na importação com o
motivo.

### §3.2 O contrato (`lifeos-app.json`)

Campos (versão 1): `contrato: 1`, `slug`, `nome`, `descricao`, `icone`, `versao`; `tela` (pasta e comando de build
padrão do template, ou `estatico`); `servidor` (`runtime`: `node` | `python` | `nenhum`; `entrada`); `dados`
(`banco`: `sqlite` | `tinydb` | `postgres` | `nenhum`; `arquivos`: bool); `servicos` extras (§4.2); `rotas`
(`publicas`: caminhos que podem sair pelo túnel); `widget` (rota que desenha o cartão do Início); `memoria` (§6.2);
`permissoes` (§6.3); `segredos` (nomes das variáveis que a pessoa preenche; nunca o valor). O validador mora na ponte
e é o mesmo para instalar, importar e o Claude conferir.

### §3.3 Endereço

Todo app fica atrás do portão, na origem isolada `127.0.0.1:7731` (nunca na 7730, onde está o token do LifeOS):
`/apps/<slug>/` = a tela; `/apps/<slug>/api/` = o servidor; `/apps/<slug>/<servico>/` = outro serviço que declarou
rota. O app recebe `LIFEOS_BASE` e usa caminhos relativos ao prefixo (o template já vem assim). O portão atual
(`ponte/src/apps/portao.ts`) é reaproveitado, mudando o destino de "porta de um processo" para "porta publicada de um
container".

### §3.4 Importar e exportar

Exportar gera um `.zip` da pasta do app (sem `node_modules`, `.venv`, dados). "Exportar com dados" junta o banco e
os arquivos. Importar aceita `.zip`, pasta ou endereço git, valida o contrato, mostra o que o app pede (permissões,
internet, segredos) e só sobe depois do ok da pessoa.

## §4 Infraestrutura: o LifeOS comanda o Docker da máquina

### §4.1 Um projeto Compose por app

O LifeOS fala com o Docker da máquina (o `docker` e o `docker compose` do WSL; Docker 29.9 e Compose 5.6 hoje). Cada
app vira o projeto `lifeos-<slug>`, com rede própria (`lifeos-<slug>-rede`), sem acesso aos outros apps. Os
containers publicam portas só em `127.0.0.1`, escolhidas pelo LifeOS e nunca mostradas à pessoa; o portão encaminha.
Reinício automático pelo Docker (`restart: unless-stopped`), e o LifeOS sobe os apps ligados quando liga.

### §4.2 Simples ou guarda-chuva

O `/subir-app` avalia o app e escolhe:
- **Simples**: um container (tela estática servida pelo servidor do app, ou por um servidor estático padrão do LifeOS)
  com SQLite ou TinyDB num volume.
- **Guarda-chuva**: vários serviços (ex.: `api`, `worker` de vídeo, `postgres`, `redis`), cada um com a sua imagem, na
  rede do app. Só os serviços com rota declarada passam pelo portão.

Imagens base padrão do LifeOS: `node` (22) e `python` (3.12, com `uv`), com ferramentas comuns opcionais (ffmpeg).

### §4.3 Dados, segredos, limites

Volumes em `~/.local/share/lifeos/apps/<slug>/` (`dados/` com o banco, `arquivos/`). Segredos em
`~/.local/share/lifeos/apps/<slug>/segredos.env` (permissão 600), preenchidos pela tela; o LifeOS gera sozinho a
chave de API das rotas públicas. Limite padrão de memória e CPU por app, ajustável.

### §4.4 Internet

Um túnel só do ngrok, para o portão. Pela internet passam apenas as `rotas.publicas` dos apps com internet ligada; o
resto dá 404. O domínio fixo da conta grátis serve todos os apps: `https://<dominio>/apps/<slug>/<rota>`.

## §5 Dados: notas onde é nota, banco onde é app

- **Notas** (Markdown no cofre `~/lifeos`): o que é escrito por você ou para você (diário, ideias, pessoas,
  leituras, memória, rascunhos, entregas).
- **Banco do app**: dado estruturado de app (criativos, lançamentos, treinos...). Um banco por app; um app não vê o
  de outro nem o do LifeOS.
- **Domínios estruturados nativos** (tarefas, hábitos, foco), hoje em notas: passam para o SQLite do LifeOS, com
  exportação para nota quando a pessoa pedir. *(assumido; é a última migração e pode ser adiada)*
- O ganho de privacidade vem do isolamento (cada app só vê o seu, o Claude só acessa o que pedir); criptografia em
  repouso fica para depois (§1, fora de escopo).

## §6 Memória e acesso do Claude

### §6.1 Ferramentas do Claude sobre apps

`app_esquema` (tabelas e colunas), `app_consultar` (SQL só de leitura, com limite de linhas), `app_alterar` (escrita;
para em Aprovações fora de um pedido seu), `app_logs`, e leitura livre da pasta do app (código, spec, plan). Valem as
travas de conector de hoje (o que leu e-mail ou agenda não escreve sem aprovação).

### §6.2 Busca unificada

No contrato, `memoria` lista o que entra na busca (tabela, colunas de texto, título, link para a tela do app). O
LifeOS indexa junto com as notas (o índice FTS que já existe), e a Memória e o `/perguntar-memoria` citam "nota" ou
"registro do app X" com link.

### §6.3 Permissões do app

O app pede no contrato o que quer do LifeOS (ler uma pasta de notas, agenda, e-mail, usar o Claude, mandar aviso). O
LifeOS dá ao app uma API própria (`LIFEOS_API` + chave do app) que só responde ao que foi concedido. A pessoa vê e
muda as permissões na tela do app.

## §7 As três skills

- **`/spec-plan`** (`osamuelsublate/spec-plan`, já instalada no Claude Code da pessoa): vira skill do cofre. A etapa 6
  (arquitetura) fica fixa no contrato do LifeOS (React + `@lifeos/ui`, servidor Node ou Python, SQLite/TinyDB ou
  guarda-chuva). Grava `spec/` e `plan/` na pasta do app. É a porta de entrada do "Novo app" e de "quero um app...".
- **`/construir-app`**: lê `plan/indice.md`, executa só a onda ativa, confere pelo print e pelos logs, atualiza o
  plano e para para a pessoa testar.
- **`/subir-app`**: avalia o app (contrato, dependências, spec de arquitetura), gera `infra/`, sobe pelo LifeOS,
  confere a saúde e entrega o endereço. Também serve para o app importado.

A skill `criar-app` atual (apps de notas e apps de projeto) sai.

## §8 Guia de estilo e kit

- **Tokens** a partir do `ds.css` de hoje (fundos, bordas, texto, marca brasa, semânticas, sombras, tipografia,
  raios; claro e escuro), num pacote só: `ui/` (workspace `@lifeos/ui`), exportados como variáveis CSS e TypeScript.
- **Componentes React** (botão, campo, seletor, cartão, lista, tabela, abas, janela, aviso, vazio, carregando, erro,
  cabeçalho de página) e **padrões de tela** (lista + detalhe, formulário, painel).
- **Página "Guia de estilo"** no LifeOS, com tokens, componentes vivos e exemplos; e `docs/guia-de-estilo.md` com as
  regras (textos em pt-BR, estados obrigatórios, nada de cor fixa).
- **Para quem não usa React**: `@lifeos/ui/css` com os mesmos tokens e classes.
- O tema do app segue o do LifeOS (o iframe recebe `claro`/`escuro` por `postMessage`).
- Os apps recebem o kit pelo template (`modelos/app-react/`) e pela dependência `@lifeos/ui`, servida pelo LifeOS em
  `/apps/_kit/` e empacotada no build do app.

## §9 A casca em React

React + TypeScript + Vite, no workspace `casca/`, usando `@lifeos/ui`. Convive com as páginas atuais durante a
migração (uma página antiga abre dentro da casca nova até ser reescrita). Ordem: base (roteador, topo, abas, chat
flutuante), depois as páginas em grupos. O build sai em `casca/dist`, servido pela ponte na 7730. As regras de
produto de hoje (docs 01–10) continuam valendo.

## §10 Arquitetura e execução local

- **Ponte** (Node 22, TypeScript, Fastify, `node:sqlite`) continua o centro. Módulos novos em `ponte/src/apps/`:
  `contrato.ts`, `docker.ts`, `infra.ts`, `dados-app.ts`, `memoria-app.ts`, `permissoes-app.ts`, `pacote.ts`
  (importar/exportar). Os de hoje que saem no fim: `processos.ts`, `projetos.ts`, `tunel.ts` (vira túnel único),
  `blocos.ts`, `resolver.ts`, `consulta.ts`, `vista*.ts`.
- **Workspaces novos**: `ui/` (`@lifeos/ui`), `casca/` (a casca React), `modelos/app-react/` e
  `modelos/app-python/` (templates).
- **API nova** (prefixo `/api/apps`): `GET /` e `GET /:slug` (estado vindo do Docker), `POST /:slug/instalar`,
  `/ligar`, `/desligar`, `/reiniciar`, `/reconstruir`, `GET /:slug/logs`, `GET|PUT /:slug/segredos` (só os nomes e se
  estão preenchidos), `GET|PUT /:slug/permissoes`, `POST /importar`, `GET /:slug/exportar`, `POST /internet`
  (túnel único). Eventos SSE `app` com a mudança de estado.
- **API para os apps** (só pela rede do Docker, com a chave do app): `/_lifeos/v1/notas`, `/agenda`, `/email`,
  `/claude`, `/avisos`, conforme as permissões.
- **Segurança**: o portão nunca serve na 7730; containers sem `privileged`, sem montar o socket do Docker, sem
  acesso ao cofre (só os volumes do app); rede por app; segredos fora do código; contrato validado antes de subir.
- **Execução local**: o LifeOS confere o Docker ao ligar e diz como resolver se faltar. Testes nunca usam o Docker da
  pessoa com nomes de projeto reais (prefixo `lifeos-teste-`), nem `~/lifeos`, nem `~/.local/share/lifeos`.
- **Regras de sempre**: 127.0.0.1, nunca localhost; pt-BR; sem teto de uso; repo público sem dados pessoais.
