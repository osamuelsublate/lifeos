-- uso por execução: o que o `result` do SDK trouxe além do custo e dos tokens (que ficam na execução), já na proporção
-- da execução (numa sessão retomada o `modelUsage` é o acumulado da sessão)
CREATE TABLE IF NOT EXISTS uso_execucao (
  execucao TEXT PRIMARY KEY,
  -- { "<modelo>": { custo, entrada, saida, cacheLeitura, cacheCriacao } }
  por_modelo TEXT NOT NULL DEFAULT '{}',
  entrada INTEGER NOT NULL DEFAULT 0,
  saida INTEGER NOT NULL DEFAULT 0,
  cache_leitura INTEGER NOT NULL DEFAULT 0,
  cache_criacao INTEGER NOT NULL DEFAULT 0,
  subtipo TEXT
);

-- o último SDKRateLimitEvent de cada janela (five_hour, seven_day, seven_day_opus…): os percentuais do plano só
-- aparecem quando um destes chegou
CREATE TABLE IF NOT EXISTS uso_limite (
  janela TEXT PRIMARY KEY,
  status TEXT,
  utilizacao REAL,
  reinicia INTEGER,
  quando INTEGER NOT NULL,
  dado TEXT NOT NULL
);

-- os avisos de teto já mandados (um por teto e período): "avisa uma vez só"
CREATE TABLE IF NOT EXISTS uso_avisos (
  chave TEXT PRIMARY KEY,
  quando INTEGER NOT NULL
);
