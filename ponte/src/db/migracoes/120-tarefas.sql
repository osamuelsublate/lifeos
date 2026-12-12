-- tarefas no banco (reestruturação, onda 6.3): as tarefas saem das notas de `tarefas/` e passam a morar aqui.
-- As notas antigas ficam no cofre como estavam (a importação só lê); `origem` diz de qual nota veio cada linha.
-- As listas continuam notas (`tarefas/<lista>/_lista.md`).
CREATE TABLE IF NOT EXISTS tarefas (
  chave INTEGER PRIMARY KEY,
  id TEXT NOT NULL,                     -- o id público ("5", "t-0142"); duas notas antigas com o mesmo id viram duas linhas
  lista TEXT NOT NULL DEFAULT 'caixa-de-entrada',
  caminho TEXT NOT NULL,                -- o caminho que a API mostra (`tarefas/<lista>/<id>.md`); o foco liga tarefa por ele
  titulo TEXT NOT NULL,
  prioridade INTEGER,
  data TEXT,                            -- AAAA-MM-DD (o prazo)
  hora TEXT,                            -- HH:MM
  duracao INTEGER,                      -- minutos
  repete TEXT,                          -- JSON: { freq, intervalo, dias, ate, vezes }
  lembrete INTEGER,                     -- minutos antes
  feita INTEGER,
  feita_em TEXT,
  descartada INTEGER,
  quando TEXT,                          -- agora | depois
  ordem REAL,
  skill TEXT,                           -- quando é delegada ao Claude
  tags TEXT,                            -- JSON
  subtarefas TEXT,                      -- JSON: [{ txt, feita }]
  anexos TEXT,                          -- JSON: caminhos em tarefas/anexos/
  descricao TEXT NOT NULL DEFAULT '',   -- o corpo da nota (as ligações [[...]] vão aqui)
  criada TEXT,
  por TEXT,
  extras TEXT NOT NULL DEFAULT '{}',    -- JSON: as propriedades livres da nota (nasceu_de, origem, criada_por…)
  origem TEXT UNIQUE,                   -- a nota de onde veio; NULL para a tarefa criada já no banco
  atualizada INTEGER NOT NULL,          -- ms
  excluida INTEGER                      -- ms; a tarefa excluída fica guardada, fora das listas
);
CREATE INDEX IF NOT EXISTS tarefas_id ON tarefas (id);
CREATE INDEX IF NOT EXISTS tarefas_lista ON tarefas (lista);
CREATE INDEX IF NOT EXISTS tarefas_data ON tarefas (data);

-- o que a importação já viu no cofre (não relê nem duplica) e o relatório de cada importação
CREATE TABLE IF NOT EXISTS importacao_origens (
  origem TEXT PRIMARY KEY,              -- o caminho da nota ou `arquivo:<caminho>` de um .jsonl
  recurso TEXT NOT NULL,                -- tarefas | habitos | habitos_registros | foco
  estado TEXT NOT NULL,                 -- importada | repetida | ignorada | lido (para .jsonl: o hash do conteúdo em `motivo`)
  motivo TEXT,
  vista INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS importacoes_cofre (
  recurso TEXT PRIMARY KEY,
  feita INTEGER NOT NULL,
  relatorio TEXT NOT NULL               -- JSON: contagens, o que ficou de fora e a conferência
);
