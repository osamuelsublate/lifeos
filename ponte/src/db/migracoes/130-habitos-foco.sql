-- hábitos e foco no banco (reestruturação, onda 6.4): saem de `habitos/<slug>.md`, `habitos/registro.jsonl` e
-- `foco/registro.jsonl`. Os arquivos de antes ficam no cofre como estavam (a importação só lê); `origem` diz de onde
-- veio cada linha. O livro da importação é o da 6.3 (`importacao_origens`, `importacoes_cofre`).
CREATE TABLE IF NOT EXISTS habitos (
  id TEXT PRIMARY KEY,                  -- o slug (o nome do arquivo de antes)
  caminho TEXT NOT NULL,                -- `habitos/<slug>.md`, como a API mostrava
  nome TEXT,
  icone TEXT,
  cor TEXT,
  repete TEXT,                          -- dia | uteis | semana
  dias TEXT,                            -- JSON: ["seg", "qua"]
  inicio TEXT,                          -- HH:MM
  fim TEXT,
  lista TEXT,                           -- o domínio (uma lista de tarefas)
  meta REAL,                            -- a meta em número; em texto, vai em `extras`
  unidade TEXT,
  descricao TEXT,
  semanal INTEGER,
  arquivado INTEGER,
  pausado INTEGER,
  nota TEXT,
  criada TEXT,
  tags TEXT,                            -- JSON
  corpo TEXT NOT NULL DEFAULT '',
  extras TEXT NOT NULL DEFAULT '{}',    -- JSON: as propriedades livres da nota
  origem TEXT UNIQUE,                   -- a nota de onde veio; NULL para o hábito criado já no banco
  atualizada INTEGER NOT NULL
);

-- um check-in por linha, como no registro.jsonl: para cada hábito e data vale a última (maior seq); valor 0 desfaz
CREATE TABLE IF NOT EXISTS habitos_registros (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  habito TEXT NOT NULL,
  data TEXT NOT NULL,                   -- AAAA-MM-DD
  valor REAL NOT NULL,
  em TEXT NOT NULL,                     -- quando foi marcado, com fuso
  origem TEXT UNIQUE                    -- `habitos/registro.jsonl#<hash da linha>#<n>`; NULL para o marcado já no banco
);
CREATE INDEX IF NOT EXISTS habitos_registros_habito ON habitos_registros (habito, data);

-- uma sessão de foco terminada por linha
CREATE TABLE IF NOT EXISTS foco_sessoes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  inicio TEXT NOT NULL,                 -- data e hora com fuso
  fim TEXT NOT NULL,
  modo TEXT NOT NULL,                   -- pomodoro | cronometro
  tarefa TEXT,                          -- o caminho ou o id da tarefa em foco
  origem TEXT UNIQUE                    -- `foco/registro.jsonl#<hash da linha>#<n>`; NULL para a sessão gravada já no banco
);
CREATE INDEX IF NOT EXISTS foco_sessoes_inicio ON foco_sessoes (inicio);
