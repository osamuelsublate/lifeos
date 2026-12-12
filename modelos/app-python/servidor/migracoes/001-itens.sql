-- Os itens do app de exemplo: um texto curto (até 200 caracteres) e quando foi criado.
CREATE TABLE itens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  texto TEXT NOT NULL CHECK (length(texto) BETWEEN 1 AND 200),
  criado_em TEXT NOT NULL
);
