-- As tarefas do exemplo com worker: a API cria "pendente", o worker marca "feita" (quem fez e quando).
CREATE TABLE tarefas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  texto TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 200),
  estado TEXT NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'feita')),
  criada_em TEXT NOT NULL,
  feita_por TEXT,
  feita_em TEXT
);
