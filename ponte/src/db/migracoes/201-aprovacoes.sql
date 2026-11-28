-- aprovações: o que uma rotina (ou tarefa, ou a publicação de um artefato) parou para você decidir
CREATE TABLE IF NOT EXISTS aprovacoes (
  id TEXT PRIMARY KEY,
  num INTEGER NOT NULL,
  execucao TEXT NOT NULL REFERENCES execucoes (id) ON DELETE CASCADE,
  -- acao | pergunta | publicar
  tipo TEXT NOT NULL,
  ferramenta TEXT NOT NULL,
  acao TEXT NOT NULL,
  entrada TEXT NOT NULL,
  rascunho TEXT,
  -- pendente | aprovada | recusada | cancelada
  estado TEXT NOT NULL,
  criada INTEGER NOT NULL,
  decidida INTEGER,
  entrada_editada TEXT,
  nota TEXT,
  resposta TEXT,
  editado INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS aprovacoes_estado ON aprovacoes (estado);
CREATE INDEX IF NOT EXISTS aprovacoes_execucao ON aprovacoes (execucao);
