-- Os gists que a ponte criou ao publicar um artefato (revisão de 28/11). Despublicar apaga só um gist desta tabela,
-- nunca o que a nota companheira indicar: a nota pode ter sido editada à mão ou por uma execução.
CREATE TABLE IF NOT EXISTS publicacoes (
  gist      TEXT PRIMARY KEY,           -- o id do gist (o último pedaço do link)
  slug      TEXT NOT NULL,              -- o artefato
  url       TEXT NOT NULL,
  versao    INTEGER NOT NULL,
  criada    INTEGER NOT NULL,           -- ms desde a época
  removida  INTEGER                     -- quando foi despublicado (NULL = no ar)
);
CREATE INDEX IF NOT EXISTS publicacoes_slug ON publicacoes (slug, removida);
