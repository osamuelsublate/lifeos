-- notificações do sino: { txt (HTML), quando, lida, rota }, como em loja.js
CREATE TABLE IF NOT EXISTS notificacoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  txt TEXT NOT NULL,
  rota TEXT,
  tipo TEXT,
  quando INTEGER NOT NULL,
  lida INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS notificacoes_quando ON notificacoes (quando DESC);
