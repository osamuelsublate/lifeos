-- integrações pelo Claude (contrato/acoes.ts): a fila de ações, os e-mails adiados e o estado dos espelhos

CREATE TABLE IF NOT EXISTS acoes_integracao (
  id TEXT PRIMARY KEY,
  op TEXT NOT NULL,
  recurso TEXT NOT NULL,          -- evento | email | agenda
  alvo TEXT NOT NULL,
  externo_id TEXT,
  dados TEXT NOT NULL DEFAULT '{}',
  antes TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL,           -- pendente | enviada | aplicada | falhou | desfeita
  criada INTEGER NOT NULL,
  atualizada INTEGER NOT NULL,
  execucao TEXT,
  erro TEXT
);
CREATE INDEX IF NOT EXISTS acoes_integracao_estado ON acoes_integracao (estado);
CREATE INDEX IF NOT EXISTS acoes_integracao_alvo ON acoes_integracao (alvo, estado);
CREATE INDEX IF NOT EXISTS acoes_integracao_execucao ON acoes_integracao (execucao);

-- Adiar não existe no Gmail: a ponte arquiva agora e devolve ao INBOX na hora marcada.
CREATE TABLE IF NOT EXISTS email_adiados (
  email TEXT NOT NULL,
  modo TEXT NOT NULL,             -- espelho | demonstracao
  externo_id TEXT,
  volta INTEGER NOT NULL,
  rotulo TEXT NOT NULL,
  -- o cabeçalho do e-mail (arquivado no Gmail, ele some do espelho até voltar)
  cabecalho TEXT,
  criado INTEGER NOT NULL,
  PRIMARY KEY (email, modo)
);
CREATE INDEX IF NOT EXISTS email_adiados_volta ON email_adiados (volta);

-- O que a tela já mudou e o espelho ainda não mostra (aplicado por cima do espelho até ele se atualizar).
CREATE TABLE IF NOT EXISTS email_local (
  email TEXT PRIMARY KEY,
  campos TEXT NOT NULL DEFAULT '{}',
  cabecalho TEXT,
  atualizada INTEGER NOT NULL
);

-- Os envios feitos pela tela (a pasta Enviados mostra até o espelho trazer).
CREATE TABLE IF NOT EXISTS email_envios (
  id TEXT PRIMARY KEY,
  acao TEXT,
  modo TEXT NOT NULL,
  para TEXT NOT NULL,
  assunto TEXT NOT NULL,
  trecho TEXT NOT NULL,
  em_resposta_a TEXT,
  estado TEXT NOT NULL,           -- enviando | enviado | falhou
  erro TEXT,
  criado INTEGER NOT NULL
);

-- Que e-mail já virou tarefa (não cria duas).
CREATE TABLE IF NOT EXISTS email_tarefas (
  email TEXT PRIMARY KEY,
  tarefa TEXT NOT NULL,
  criada INTEGER NOT NULL
);

-- Quando cada espelho foi atualizado por último (o intervalo mínimo sobrevive a reinícios).
CREATE TABLE IF NOT EXISTS espelhos (
  recurso TEXT PRIMARY KEY,       -- agenda | email
  ultima INTEGER,
  execucao TEXT,
  estado TEXT,
  erro TEXT
);
