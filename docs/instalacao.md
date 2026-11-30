# Instalação

Do zero até o tour completo, numa máquina sua. O resumo está no [README](../README.md); aqui vão os detalhes, o login,
os conectores, o Telegram, a voz e os problemas comuns.

## 1. Requisitos

| O quê | Para quê | Como conferir |
|---|---|---|
| **Node 22** (22.13 ou mais novo) e npm | A ponte. O SQLite é o `node:sqlite` do próprio Node, sem compilar nada. | `node --version` |
| **git** | O cofre é um repositório git: um commit por execução do Claude e um a cada 30 s de silêncio para o que você grava. | `git --version` |
| **Claude Code com login** | O motor de verdade. O `npm install` já baixa o Claude Code junto com o Agent SDK. | `claude auth status` (abaixo) |
| **O chromium do Playwright** | Só para gerar o cofre de demonstração e para os testes de navegador. | `npx playwright install chromium` |
| Conectores do claude.ai para Google Agenda e Gmail | Opcionais: a agenda e a caixa de verdade. | Configurações → Conectores, no app |

Funciona em Linux, WSL e macOS. A ponte abre o navegador com `xdg-open`, `wslview` ou `open` quando `LIFEOS_ABRIR=1`.

## 2. Instalar e subir

```bash
git clone <endereço do repositório> lifeos
cd lifeos
npm install
npx playwright install chromium
npm run dev
```

Abra **http://127.0.0.1:7730/**. Na primeira vez, o assistente pergunta a pasta do cofre (padrão `~/lifeos`) e se
você começa com o cofre vazio ou com o de demonstração. Pronto, a página recarrega com as boas-vindas; o tour completo
fica nelas e no menu do perfil → **Tour completo**.

No Linux, o chromium do Playwright pode pedir bibliotecas do sistema. Se o cofre de demonstração não gerar e o registro
da ponte falar de uma biblioteca que falta, rode `npx playwright install-deps chromium` (pede `sudo`).

Para rodar o código construído em vez do TypeScript: `npm run build` e depois `npx lifeos` (o mesmo que
`node ponte/dist/cli.js`).

## 3. O login do Claude Code

O LifeOS é de **uso pessoal**: a ponte roda o Claude Code com o login da própria pessoa, na máquina dela. A
documentação do Agent SDK diz: "Unless previously approved, Anthropic does not allow third party developers to offer
claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK"
(https://code.claude.com/docs/en/agent-sdk/overview.md, conferido em 29/11/2026). O LifeOS não é um produto oferecido
a terceiros: cada pessoa instala o próprio, com a própria conta. Para distribuir a outras pessoas, a autenticação teria
de ser por chave de API.

Se você já usa o Claude Code nesta máquina, o login dele vale (fica em `~/.claude`). Se não:

```bash
# o Claude Code que veio com o npm install (troque linux-x64 pelo seu sistema: darwin-arm64, linux-arm64…)
node_modules/@anthropic-ai/claude-agent-sdk-linux-x64/claude auth login
node_modules/@anthropic-ai/claude-agent-sdk-linux-x64/claude auth status
```

Ou instale o Claude Code pelo caminho oficial e rode `claude auth login`. O app mostra o estado em Configurações →
Servidor local (a versão e o método do login, nunca a conta).

`ANTHROPIC_API_KEY` também funciona para o motor, mas **os conectores do claude.ai só carregam com o login
claude.ai**: com a chave de API, a agenda e a caixa ficam na demonstração.

### A pasta do cofre como confiável

Na primeira vez numa pasta, o `claude` pergunta se você confia nos arquivos dela. Sem esse aceite, o Claude Code
ignora as permissões do `.claude/settings.json` do cofre (e avisa em toda execução: "Ignoring … permissions.allow
entries … this workspace has not been trusted"). Ao criar o cofre, o assistente da primeira vez grava o mesmo aceite:
`projects["<pasta do cofre>"].hasTrustDialogAccepted: true` no `~/.claude.json` (ou no `.claude.json` de
`CLAUDE_CONFIG_DIR`), sem mexer em mais nada do arquivo. Se preferir fazer à mão, rode `claude` uma vez dentro da
pasta do cofre e aceite o aviso.

## 4. Google Agenda e Gmail

A ponte **não tem OAuth próprio** e não guarda senha nem token do Google. Decisão do usuário (`docs/contrato.md` §1):
o Google fala com o LifeOS **pelo Claude**, pelos conectores da própria conta do claude.ai, que o Agent SDK carrega
quando o login é o do claude.ai. Assim não há projeto no Google Cloud, tela de consentimento nem token de
atualização que vence em 7 dias.

1. No claude.ai, em **Configurações → Conectores**, conecte o **Google Calendar** e o **Gmail** com a sua conta.
2. No LifeOS, abra **Configurações → Conectores** e clique em **Reler os conectores**. A lista vem do que o Claude
   Code vê (o `system/init`); um conector aparece como "ainda não visto pelo Claude" até a primeira execução.
3. Abra a Agenda e o E-mail. A leitura é um espelho no cofre (`agenda/espelho/`, `email/espelho/`), gravado por uma
   execução curta e barata (`/espelhar-agenda`, `/espelhar-email`, Haiku) ao abrir a tela, no máximo a cada 15 min.
4. Arrastar um evento ou arquivar um e-mail muda a tela na hora e entra numa fila; depois de ~2 s, um lote
   `/aplicar-acoes` aplica pelo conector. Se o Google recusar, a tela desfaz e avisa.

Sem conector, a Agenda usa as agendas locais (e a "Demonstração" no cofre de demonstração) e o E-mail mostra a caixa
de demonstração (`email/demonstracao.json`). Desligar um conector é em Configurações → Conectores, e vale só para o
LifeOS.

## 5. Telegram

O LifeOS não tem integração própria com o Telegram. Para falar com o seu cofre pelo celular, use o **plugin de canais
do próprio Claude Code** (https://code.claude.com/docs/en/channels.md, conferido em 29/11/2026; em research preview,
pede o [Bun](https://bun.sh) e o login claude.ai ou uma chave do Console):

1. Crie um bot no Telegram com o [BotFather](https://t.me/BotFather) (`/newbot`) e copie o token.
2. Na pasta do cofre, rode `claude` e, dentro dele, `/plugin install telegram@claude-plugins-official` (escopo do
   usuário) e `/telegram:configure <token>`.
3. Saia e suba de novo, na pasta do cofre: `claude --channels plugin:telegram@claude-plugins-official`.
4. Mande uma mensagem ao bot, pegue o código de pareamento e rode `/telegram:access pair <código>` e
   `/telegram:access policy allowlist`.

Essa sessão é do Claude Code, fora da ponte: ela lê o mesmo `CLAUDE.md` e as mesmas skills do cofre, mas não tem as
ferramentas `mcp__lifeos__…` (que vivem dentro da ponte), não aparece na Atividade e não vira entrega. O que ela
grava no cofre chega ao app pelo observador de mudanças. As mensagens só chegam enquanto a sessão está aberta.

## 6. A voz

O microfone do chat transcreve **na própria máquina**, com o Whisper do transformers.js dentro da ponte. Nada de áudio
sai do computador. No primeiro uso, a ponte baixa o modelo `onnx-community/whisper-small` (~250 MB) para
`~/.local/share/lifeos/modelos/` (a pasta de `LIFEOS_DADOS`); o botão mostra a porcentagem. Depois, funciona sem
rede. `LIFEOS_VOZ_MODELO` troca o modelo (por exemplo `onnx-community/whisper-large-v3-turbo`, ~760 MB) e
`LIFEOS_VOZ_DTYPE` a quantização. O texto transcrito entra na barra do chat para você revisar; nada é enviado sozinho.

## 7. Problemas comuns

| Sintoma | Causa e saída |
|---|---|
| `A porta 7730 já está em uso em 127.0.0.1.` | Outro LifeOS (ou outro programa) está na porta. Feche-o, ou suba com `LIFEOS_PORTA=<outra>`. Se a ocupada for a dos artefatos (7731), a ponte sobe assim mesmo e o registro avisa que os artefatos não vão aparecer: use `LIFEOS_PORTA_ARTEFATOS=<outra>`. |
| `localhost:7730` responde "Abra o LifeOS em http://127.0.0.1:7730." | De propósito: a ponte só aceita `Host: 127.0.0.1:<porta>`, contra DNS rebinding. Abra em **http://127.0.0.1:7730/**. |
| "Sessão inválida. Recarregue a página." | O token mudou (outra pasta de configuração, `LIFEOS_CONFIG`) ou a página é de antes de a ponte reiniciar. Recarregue. |
| O assistente diz "O cofre de demonstração é gerado num navegador sem janela, que ainda não foi baixado." | Rode `npx playwright install chromium` na pasta do LifeOS e clique em **Criar o cofre** de novo. |
| "O cofre de demonstração precisa de uma pasta vazia." | O gerador não mistura dados de exemplo com notas suas. Escolha uma pasta nova. |
| "O cofre não pode ficar dentro do repositório do código do LifeOS." | Escolha uma pasta fora do clone (o padrão `~/lifeos` serve). |
| O que você muda no cofre por fora (outro editor, `git pull`) não aparece no app, no WSL | O cofre está em `/mnt/c/...`: as pastas do Windows montadas no WSL não avisam mudanças (inotify). Ponha o cofre no disco do Linux (`~/lifeos`), ou recarregue a página. As mudanças feitas pelo app valem sempre. |
| O Google Agenda ou o Gmail conectado no claude.ai não aparece em Conectores | A ponte só descobre um conector quando o Claude Code o vê. Clique em **Reler os conectores** ou faça um pedido qualquer no chat; confira também que o login é o do claude.ai, e não `ANTHROPIC_API_KEY`. |
| "sem login" em Configurações → Servidor local | Rode `claude auth login` (seção 3). Enquanto isso, o motor simulado roda o cofre de demonstração. |
| As rotinas não rodaram de madrugada | O LifeOS precisa estar ligado para a rotina rodar. Ao subir, um horário perdido há menos de 12 h roda uma vez (campo `perdida: rodar`). |
| "Não deu para ler o LifeOS da ponte" ao abrir | Abra a página pela ponte (`npm run dev`), e não por outro servidor de arquivos. Um véu "fora do ar" tenta de novo a cada 3 s enquanto a ponte não responde. |
