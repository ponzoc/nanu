import type { JornadaEnJoc, ResultatsJornada } from '../types';

/**
* Comprova si tots els partits de la jornada en curs ja tenen resultat oficial publicat.
*/
export function isJornadaFinalitzada(
  data: JornadaEnJoc | null,
  resultats: ResultatsJornada | null
): boolean {
  if (!data || !resultats) return false;
  if (resultats.dataJornada !== data.dataJornada) return false;
  if (!resultats.publicat || resultats.partits.length !== data.partits.length) return false;
  if (data.partits.length === 0) return false;

  const finishedMatchesCount = resultats.partits.filter((p) => p.signe !== '-').length;
  return finishedMatchesCount === data.partits.length;
}
