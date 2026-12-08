import type { JornadaEnJoc, ResultatsJornada } from '../types';

/**
* Converteix una data en format ISO a "DD/MM/AAAA HH:MMh".
* Retorna null si la data no existeix o no és vàlida.
*/
export function formatDataActualitzacio(isoDate?: string): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;

  const dia = String(date.getDate()).padStart(2, '0');
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const any = date.getFullYear();
  const hores = String(date.getHours()).padStart(2, '0');
  const minuts = String(date.getMinutes()).padStart(2, '0');

  return `${dia}/${mes}/${any} ${hores}:${minuts}h`;
}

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
