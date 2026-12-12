-- Os registros dos apps plugin na busca da Memória (docs/reestruturacao/spec.md §6.2, onda 5.2): o que o `memoria`
-- do `lifeos-app.json` declara, lido do banco do app em modo leitura por `apps/memoria-app.ts`. É cache, como o
-- índice das notas: refeito a cada 5 minutos, ao instalar o app e quando ele avisa. Nada aqui é conteúdo do usuário.
CREATE TABLE IF NOT EXISTS indice_apps (
  id INTEGER PRIMARY KEY,               -- o mesmo rowid em indice_apps_fts
  app TEXT NOT NULL,                    -- o slug do app
  app_nome TEXT NOT NULL,               -- o nome do app (o selo na busca)
  tabela TEXT NOT NULL,
  registro TEXT NOT NULL,               -- o id do registro na tabela (em texto)
  titulo TEXT NOT NULL,
  resumo TEXT NOT NULL,                 -- o começo das colunas de texto
  rota TEXT NOT NULL,                   -- a tela do LifeOS que abre o registro: apps/<slug>?id=<id>
  link TEXT,                            -- a rota da tela do app (o `link` do contrato, com o id), ou NULL
  assinatura TEXT NOT NULL,             -- o hash do que foi indexado: só regrava o que mudou
  UNIQUE (app, tabela, registro)
);
CREATE INDEX IF NOT EXISTS indice_apps_app ON indice_apps (app);

-- busca: o título e as colunas de texto; sem acento e sem maiúscula; prefixos de 2 a 4 letras (como indice_fts)
CREATE VIRTUAL TABLE IF NOT EXISTS indice_apps_fts USING fts5(
  titulo, texto,
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);
