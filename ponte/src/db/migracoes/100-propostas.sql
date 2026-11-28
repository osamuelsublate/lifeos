-- cofre: as propostas do Claude para as notas (caixa de entrada e triagem). Nenhuma nota muda sem o aceite.
CREATE TABLE IF NOT EXISTS propostas (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('destino', 'ligar', 'nota_nova', 'duplicada', 'solta', 'continuar', 'rever', 'evento')),
  alvo TEXT,
  motivo TEXT NOT NULL DEFAULT '',
  dados TEXT NOT NULL DEFAULT '{}',
  execucao TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'aceita', 'recusada')),
  criada INTEGER NOT NULL,
  resolvida INTEGER,
  resultado TEXT
);
CREATE INDEX IF NOT EXISTS propostas_estado ON propostas (estado, criada);
CREATE INDEX IF NOT EXISTS propostas_alvo ON propostas (alvo);
