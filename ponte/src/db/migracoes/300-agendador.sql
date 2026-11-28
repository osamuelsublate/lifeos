-- agendador: o estado de cada rotina (para achar o horário perdido) e as execuções que ele abriu
CREATE TABLE IF NOT EXISTS rotinas_estado (
  rotina TEXT PRIMARY KEY,
  -- desde quando a rotina está ligada (horário anterior a isto não conta como perdido)
  ligada_desde INTEGER,
  -- o último horário do cron que o agendador atendeu (disparou, ou decidiu pular)
  ultima_prevista INTEGER,
  -- a última vez que uma execução foi aberta (no horário, perdida ou "rodar agora")
  ultima_execucao INTEGER
);

CREATE TABLE IF NOT EXISTS rotinas_execucoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rotina TEXT NOT NULL,
  -- o id da execução aberta; nulo quando não deu para abrir (ver `erro`)
  execucao TEXT,
  quando INTEGER NOT NULL,
  -- horario | perdida | agora
  motivo TEXT NOT NULL,
  erro TEXT
);
CREATE INDEX IF NOT EXISTS rotinas_execucoes_por_rotina ON rotinas_execucoes (rotina, quando DESC);

-- lembretes de tarefa já avisados (um por tarefa e horário-alvo)
CREATE TABLE IF NOT EXISTS lembretes_disparados (
  tarefa TEXT NOT NULL,
  alvo INTEGER NOT NULL,
  quando INTEGER NOT NULL,
  PRIMARY KEY (tarefa, alvo)
);
