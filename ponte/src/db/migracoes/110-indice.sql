-- índice do cofre: cache, refeito do zero por `lifeos reindexar` (prompt §3.3). Nada aqui é conteúdo do usuário.

-- uma linha por arquivo do cofre que vira nota (.md e .csv, fora das pastas ocultas)
CREATE TABLE IF NOT EXISTS indice_notas (
  id INTEGER PRIMARY KEY,               -- o mesmo rowid em indice_fts
  caminho TEXT NOT NULL UNIQUE,         -- relativo à raiz, com "/"
  chave TEXT NOT NULL,                  -- caminho sem ".md", em minúsculas (resolve ligações)
  nome TEXT NOT NULL,                   -- último pedaço da chave (resolve [[nome]])
  pasta TEXT NOT NULL,                  -- a pasta de primeiro nível ("" na raiz)
  gaveta TEXT NOT NULL,                 -- notas | artefatos | registros | raiz (arquivo solto na raiz)
  tipo TEXT NOT NULL,                   -- o `tipo:` do frontmatter (sem ele, "nota")
  titulo TEXT NOT NULL,
  propriedades TEXT NOT NULL,           -- o frontmatter normalizado, em JSON
  tags TEXT NOT NULL,                   -- JSON: as de `tags` e as #tags do corpo
  dominio TEXT,
  data TEXT,                            -- AAAA-MM-DD para os filtros de/ate (data, criada, inicio ou o mtime)
  resumo TEXT NOT NULL,                 -- a primeira frase de verdade do corpo (a galáxia e as dicas)
  mtime INTEGER NOT NULL,               -- ms
  bytes INTEGER NOT NULL,
  linhas INTEGER NOT NULL,
  valida INTEGER NOT NULL,              -- 1 ou 0
  motivos TEXT NOT NULL                 -- JSON: por que entrou em "Para rever"
);
CREATE INDEX IF NOT EXISTS indice_notas_nome ON indice_notas (nome);
CREATE INDEX IF NOT EXISTS indice_notas_pasta ON indice_notas (pasta);
CREATE INDEX IF NOT EXISTS indice_notas_tipo ON indice_notas (tipo);
CREATE INDEX IF NOT EXISTS indice_notas_data ON indice_notas (data);

CREATE TABLE IF NOT EXISTS indice_tags (
  caminho TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (caminho, tag)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS indice_tags_tag ON indice_tags (tag);

-- uma linha por [[ligação]] distinta de uma nota (no corpo ou numa propriedade)
CREATE TABLE IF NOT EXISTS indice_ligacoes (
  de TEXT NOT NULL,                     -- o caminho de quem liga
  alvo TEXT NOT NULL,                   -- como está escrito: "ana", "pessoas/ana.md", "../ideias/x"
  chave TEXT NOT NULL,                  -- o alvo normalizado (minúsculas, sem ".md", relativo resolvido)
  ultimo TEXT NOT NULL,                 -- último pedaço da chave: quem pode mudar a resolução
  para TEXT,                            -- o caminho resolvido; NULL = ligação quebrada
  origem TEXT NOT NULL,                 -- corpo | propriedade
  linha TEXT NOT NULL,                  -- a linha onde aparece (para as ligações de volta)
  ordem INTEGER NOT NULL,               -- a ordem em que aparece na nota
  PRIMARY KEY (de, alvo)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS indice_ligacoes_para ON indice_ligacoes (para);
CREATE INDEX IF NOT EXISTS indice_ligacoes_ultimo ON indice_ligacoes (ultimo);

-- busca: título (+ caminho), propriedades e corpo; sem acento e sem maiúscula; prefixos de 2 a 4 letras
CREATE VIRTUAL TABLE IF NOT EXISTS indice_fts USING fts5(
  titulo, propriedades, corpo,
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

-- o que a galáxia desenha além das notas: skills, rotinas, apps e artefatos
CREATE TABLE IF NOT EXISTS indice_componentes (
  caminho TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,                   -- skill | rotina | app (os artefatos são notas: artefatos/<slug>/artefato.md)
  slug TEXT NOT NULL,
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL,
  dados TEXT NOT NULL                   -- JSON com o resto (quando, pastas, tipo_artefato…)
);
