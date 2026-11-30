-- as leituras do uso do plano (o mesmo do /usage do Claude Code, pelo método experimental do Agent SDK, sem chamar o
-- modelo): uma linha por tentativa. `ok = 1` traz as janelas em `dado` (sessão de 5 h, semana, por modelo, cada uma com
-- a utilização de 0 a 100 e quando reinicia); `ok = 0` diz o porquê (`tipo`: sem_plano, sem_metodo, prazo, erro). A
-- tela usa a última boa; uma falha não apaga a anterior.
CREATE TABLE IF NOT EXISTS uso_plano (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quando INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  motivo TEXT,
  assinatura TEXT,
  sessao REAL,
  semana REAL,
  dado TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS uso_plano_quando ON uso_plano (quando);

-- quanto cada execução usou do plano, em pontos percentuais: a diferença da semana (e da sessão de 5 h) entre a
-- leitura antes e a depois dela. Aproximado: outras sessões do Claude no mesmo período contam junto. Nulo = não medido.
ALTER TABLE uso_execucao ADD COLUMN pct_semana REAL;
ALTER TABLE uso_execucao ADD COLUMN pct_sessao REAL;
