ALTER TABLE jornades
ADD COLUMN estat_cicle TEXT NOT NULL DEFAULT 'creada'
CHECK (estat_cicle IN ('creada','publicada','en_joc','finalitzada'));

UPDATE jornades
SET estat_cicle = CASE
  WHEN estat = 'publicada' THEN 'publicada'
  WHEN estat = 'tancada' THEN 'publicada'
  ELSE 'creada'
END;

UPDATE jornades
SET data_publicacio = COALESCE(data_publicacio, CURRENT_TIMESTAMP)
WHERE estat_cicle = 'publicada' AND data_publicacio IS NULL;
