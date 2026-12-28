CREATE TABLE IF NOT EXISTS temporades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL COLLATE NOCASE UNIQUE,
  activa INTEGER NOT NULL DEFAULT 0 CHECK (activa IN (0,1)),
  data_creacio TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_temporades_una_activa ON temporades(activa) WHERE activa=1;

CREATE TABLE IF NOT EXISTS temporada_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  temporada_id INTEGER NOT NULL REFERENCES temporades(id) ON DELETE CASCADE,
  usuari_id INTEGER NOT NULL,
  codi_participant TEXT NOT NULL CHECK (codi_participant GLOB '[A-Z][A-Z][A-Z]'),
  actiu INTEGER NOT NULL DEFAULT 1 CHECK (actiu IN (0,1)),
  data_alta TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  data_baixa TEXT,
  UNIQUE (temporada_id, usuari_id),
  UNIQUE (temporada_id, codi_participant)
);
CREATE INDEX IF NOT EXISTS idx_temporada_participants_actius ON temporada_participants(temporada_id, actiu);

CREATE TABLE IF NOT EXISTS jornades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  temporada_id INTEGER NOT NULL REFERENCES temporades(id) ON DELETE RESTRICT,
  numero_jornada INTEGER NOT NULL CHECK (numero_jornada >= 1),
  data_jornada TEXT NOT NULL,
  data_limit_apostes TEXT NOT NULL,
  lligues_json TEXT NOT NULL,
  partits_json TEXT NOT NULL,
  estat TEXT NOT NULL DEFAULT 'oberta' CHECK (estat IN ('oberta','tancada','publicada')),
  data_creacio TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  data_publicacio TEXT,
  UNIQUE (temporada_id, numero_jornada)
);
CREATE INDEX IF NOT EXISTS idx_jornades_temporada_estat ON jornades(temporada_id, estat, numero_jornada);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jornades_una_oberta_per_temporada ON jornades(temporada_id) WHERE estat='oberta';

CREATE TABLE IF NOT EXISTS apostes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jornada_id INTEGER NOT NULL REFERENCES jornades(id) ON DELETE RESTRICT,
  usuari_id INTEGER NOT NULL,
  codi_participant TEXT NOT NULL CHECK (codi_participant GLOB '[A-Z][A-Z][A-Z]'),
  signes_json TEXT NOT NULL,
  data_creacio TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  data_actualitzacio TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (jornada_id, usuari_id)
);
CREATE INDEX IF NOT EXISTS idx_apostes_jornada ON apostes(jornada_id, codi_participant);

CREATE TABLE IF NOT EXISTS jornada_resultats (
  jornada_id INTEGER PRIMARY KEY REFERENCES jornades(id) ON DELETE RESTRICT,
  partits_json TEXT NOT NULL,
  publicat INTEGER NOT NULL DEFAULT 0 CHECK (publicat IN (0,1)),
  data_actualitzacio TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS temporada_ranquing (
  temporada_id INTEGER NOT NULL REFERENCES temporades(id) ON DELETE RESTRICT,
  usuari_id INTEGER NOT NULL,
  codi_participant TEXT NOT NULL CHECK (codi_participant GLOB '[A-Z][A-Z][A-Z]'),
  premis REAL NOT NULL DEFAULT 0 CHECK (premis >= 0),
  punts INTEGER NOT NULL DEFAULT 0 CHECK (punts >= 0),
  PRIMARY KEY (temporada_id, usuari_id)
);

CREATE TABLE IF NOT EXISTS temporada_ranquing_jornades (
  temporada_id INTEGER NOT NULL,
  usuari_id INTEGER NOT NULL,
  numero_jornada INTEGER NOT NULL CHECK (numero_jornada >= 1),
  encerts INTEGER NOT NULL DEFAULT 0 CHECK (encerts BETWEEN 0 AND 15),
  premis REAL NOT NULL DEFAULT 0 CHECK (premis >= 0),
  PRIMARY KEY (temporada_id, usuari_id, numero_jornada),
  FOREIGN KEY (temporada_id, usuari_id) REFERENCES temporada_ranquing(temporada_id, usuari_id) ON DELETE RESTRICT
);

CREATE TRIGGER IF NOT EXISTS trg_apostes_no_modificar_tancades
BEFORE INSERT ON apostes
WHEN (SELECT estat FROM jornades WHERE id=NEW.jornada_id) <> 'oberta'
  OR datetime((SELECT data_limit_apostes FROM jornades WHERE id=NEW.jornada_id)) <= CURRENT_TIMESTAMP
BEGIN
  SELECT RAISE(ABORT, 'La jornada ja no accepta apostes');
END;
CREATE TRIGGER IF NOT EXISTS trg_apostes_no_actualitzar_tancades
BEFORE UPDATE ON apostes
WHEN (SELECT estat FROM jornades WHERE id=OLD.jornada_id) <> 'oberta'
  OR datetime((SELECT data_limit_apostes FROM jornades WHERE id=OLD.jornada_id)) <= CURRENT_TIMESTAMP
BEGIN
  SELECT RAISE(ABORT, 'La jornada ja no accepta apostes');
END;
CREATE TRIGGER IF NOT EXISTS trg_apostes_no_eliminar_tancades
BEFORE DELETE ON apostes
WHEN (SELECT estat FROM jornades WHERE id=OLD.jornada_id) <> 'oberta'
BEGIN
  SELECT RAISE(ABORT, 'No es poden eliminar apostes d una jornada tancada');
END;
