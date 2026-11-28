-- entregas: o conteúdo mora no cofre (entregas/AAAA-MM-DD-<slug>.md); aqui ficam o índice, a cópia do texto e o "lida"
CREATE TABLE IF NOT EXISTS entregas (
  id TEXT PRIMARY KEY,
  execucao TEXT NOT NULL,
  tipo TEXT NOT NULL,
  titulo TEXT NOT NULL,
  resumo TEXT NOT NULL,
  md TEXT NOT NULL,
  onde TEXT NOT NULL DEFAULT '[]',
  caminho TEXT NOT NULL,
  dominio TEXT,
  artefato TEXT,
  quando INTEGER NOT NULL,
  lida INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS entregas_execucao ON entregas (execucao);
CREATE INDEX IF NOT EXISTS entregas_quando ON entregas (quando DESC);
