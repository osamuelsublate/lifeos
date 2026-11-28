-- execuções: o objeto inteiro (a forma da loja) em `dados`, e as colunas que a busca e a fila usam
CREATE TABLE IF NOT EXISTS execucoes (
  id TEXT PRIMARY KEY,
  num INTEGER NOT NULL,
  titulo TEXT NOT NULL,
  fluxo TEXT NOT NULL,
  origem TEXT NOT NULL,
  estado TEXT NOT NULL,
  inicio INTEGER NOT NULL,
  fim INTEGER,
  rotina TEXT,
  de TEXT,
  -- o PedidoDeExecucao e o `extra` de abrir(), para rodar de novo igual
  pedido TEXT NOT NULL,
  extra TEXT NOT NULL DEFAULT '{}',
  dados TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS execucoes_estado ON execucoes (estado);
CREATE INDEX IF NOT EXISTS execucoes_num ON execucoes (num DESC);
CREATE INDEX IF NOT EXISTS execucoes_fluxo ON execucoes (fluxo);

-- cada evento do motor (e da ponte) de uma execução, para quem abre depois ver o passo a passo inteiro
CREATE TABLE IF NOT EXISTS eventos_execucao (
  execucao TEXT NOT NULL REFERENCES execucoes (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  quando INTEGER NOT NULL,
  dado TEXT NOT NULL,
  PRIMARY KEY (execucao, seq)
);
