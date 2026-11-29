-- O token da prévia de cada aprovação de publicar um artefato (frente artefatos). A origem isolada serve o `html` da
-- entrada em /previa/aprovacao/<token>; o id `ap-N` é fácil de adivinhar, o token (24 bytes aleatórios) não.
CREATE TABLE IF NOT EXISTS artefatos_previas (
  aprovacao TEXT PRIMARY KEY,            -- o id da aprovação (aprovacoes.id)
  token     TEXT NOT NULL UNIQUE,
  criada    INTEGER NOT NULL               -- ms desde a época
);
