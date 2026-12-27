ALTER TABLE invitacions ADD COLUMN tipus TEXT NOT NULL DEFAULT 'alta' CHECK (tipus IN ('alta','restabliment'));
ALTER TABLE invitacions ADD COLUMN usuari_id INTEGER REFERENCES usuaris(id) ON DELETE CASCADE;
DROP INDEX IF EXISTS idx_socis_codi_actiu;
CREATE UNIQUE INDEX IF NOT EXISTS idx_socis_codi_reservat ON socis(codi) WHERE codi IS NOT NULL;
DROP TRIGGER IF EXISTS trg_invitacions_codi_insert;
DROP TRIGGER IF EXISTS trg_invitacions_codi_update;
DROP TRIGGER IF EXISTS trg_socis_codi_insert;
DROP TRIGGER IF EXISTS trg_socis_codi_update;
CREATE TRIGGER trg_invitacions_codi_insert
BEFORE INSERT ON invitacions
WHEN NEW.rol_id = (SELECT id FROM rols WHERE nom = 'soci')
BEGIN
  SELECT CASE WHEN NEW.codi_participant IS NULL OR NEW.codi_participant NOT GLOB '[A-Z][A-Z][A-Z]' THEN RAISE(ABORT, 'Codi de participant invalid') END;
  SELECT CASE WHEN NEW.tipus = 'alta' AND NEW.usuari_id IS NOT NULL THEN RAISE(ABORT, 'Invitacio d alta no valida') END;
  SELECT CASE WHEN NEW.tipus = 'restabliment' AND (NEW.usuari_id IS NULL OR NOT EXISTS (SELECT 1 FROM usuaris u JOIN socis s ON s.id=u.soci_id WHERE u.id=NEW.usuari_id AND u.correu_electronic=NEW.correu_electronic COLLATE NOCASE AND s.codi=NEW.codi_participant)) THEN RAISE(ABORT, 'Restabliment no coincideix amb el compte') END;
  SELECT CASE WHEN NEW.tipus = 'alta' AND EXISTS (SELECT 1 FROM socis WHERE codi=NEW.codi_participant) THEN RAISE(ABORT, 'Codi reservat per un compte existent') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM invitacions i JOIN rols r ON r.id=i.rol_id WHERE r.nom='soci' AND i.codi_participant=NEW.codi_participant AND i.data_utilitzacio IS NULL AND datetime(i.data_expiracio)>CURRENT_TIMESTAMP) THEN RAISE(ABORT, 'Codi reservat per una altra invitacio') END;
END;
CREATE TRIGGER trg_invitacions_codi_update
BEFORE UPDATE OF codi_participant, data_utilitzacio, data_expiracio, tipus, usuari_id, correu_electronic ON invitacions
WHEN NEW.rol_id = (SELECT id FROM rols WHERE nom = 'soci')
BEGIN
  SELECT CASE WHEN NEW.data_utilitzacio IS NULL AND (NEW.codi_participant IS NULL OR NEW.codi_participant NOT GLOB '[A-Z][A-Z][A-Z]') THEN RAISE(ABORT, 'Codi de participant invalid') END;
  SELECT CASE WHEN NEW.data_utilitzacio IS NULL AND NEW.tipus='alta' AND NEW.usuari_id IS NOT NULL THEN RAISE(ABORT, 'Invitacio d alta no valida') END;
  SELECT CASE WHEN NEW.data_utilitzacio IS NULL AND NEW.tipus='restabliment' AND (NEW.usuari_id IS NULL OR NOT EXISTS (SELECT 1 FROM usuaris u JOIN socis s ON s.id=u.soci_id WHERE u.id=NEW.usuari_id AND u.correu_electronic=NEW.correu_electronic COLLATE NOCASE AND s.codi=NEW.codi_participant)) THEN RAISE(ABORT, 'Restabliment no coincideix amb el compte') END;
  SELECT CASE WHEN NEW.data_utilitzacio IS NULL AND NEW.tipus='alta' AND EXISTS (SELECT 1 FROM socis WHERE codi=NEW.codi_participant) THEN RAISE(ABORT, 'Codi reservat per un compte existent') END;
  SELECT CASE WHEN NEW.data_utilitzacio IS NULL AND EXISTS (SELECT 1 FROM invitacions i JOIN rols r ON r.id=i.rol_id WHERE r.nom='soci' AND i.id<>NEW.id AND i.codi_participant=NEW.codi_participant AND i.data_utilitzacio IS NULL AND datetime(i.data_expiracio)>CURRENT_TIMESTAMP) THEN RAISE(ABORT, 'Codi reservat per una altra invitacio') END;
END;
CREATE TRIGGER trg_socis_codi_insert
BEFORE INSERT ON socis
BEGIN
  SELECT CASE WHEN NEW.codi IS NULL OR NEW.codi NOT GLOB '[A-Z][A-Z][A-Z]' THEN RAISE(ABORT, 'Codi de participant invalid') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM invitacions i JOIN rols r ON r.id=i.rol_id WHERE r.nom='soci' AND i.tipus='alta' AND i.codi_participant=NEW.codi AND i.data_utilitzacio IS NULL AND datetime(i.data_expiracio)>CURRENT_TIMESTAMP) THEN RAISE(ABORT, 'Codi reservat per una invitacio pendent') END;
END;
CREATE TRIGGER trg_socis_codi_update
BEFORE UPDATE OF codi, estat ON socis
BEGIN
  SELECT CASE WHEN NEW.codi IS NULL OR NEW.codi NOT GLOB '[A-Z][A-Z][A-Z]' THEN RAISE(ABORT, 'Codi de participant invalid') END;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM invitacions i JOIN rols r ON r.id=i.rol_id WHERE r.nom='soci' AND i.tipus='alta' AND i.codi_participant=NEW.codi AND i.data_utilitzacio IS NULL AND datetime(i.data_expiracio)>CURRENT_TIMESTAMP) THEN RAISE(ABORT, 'Codi reservat per una invitacio pendent') END;
END;