import type { JornadaEnJoc, ResultatsJornada } from '../types';
import acronimsDict from '../../public/data/acronims.json';

/**
* Comprova si tots els partits de la jornada en curs ja tenen resultat oficial publicat.
*/
export function isJornadaFinalitzada(
  data: JornadaEnJoc | null,
  resultats: ResultatsJornada | null
): boolean {
  if (!data || !resultats) return false;
  if (resultats.dataJornada !== data.dataJornada) return false;
  if (resultats.finalitzada === true) return true;
  if (!resultats.publicat || resultats.partits.length !== data.partits.length) return false;
  if (data.partits.length === 0) return false;

  const finishedMatchesCount = resultats.partits.filter((p) => p.signe !== '-').length;
  return finishedMatchesCount === data.partits.length;
}

/**
* Reemplaça part del nom dels equips per escurçar la seva visualització. Per exemple: "Atlético" -> "Atl."
*/
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ACRONIMS_ENTRIES = Object.entries(acronimsDict as Record<string, string>)
  .filter(([clau]) => clau.trim().length > 0)
  .sort(([a], [b]) => b.length - a.length);

const ACRONIMS_MAP = new Map<string, string>(
  ACRONIMS_ENTRIES.map(([clau, valor]) => [clau.toLowerCase(), valor])
);

const ACRONIMS_REGEX =
  ACRONIMS_ENTRIES.length > 0
    ? new RegExp(
        `(?<![\\p{L}\\p{N}])(${ACRONIMS_ENTRIES.map(([k]) => escapeRegExp(k)).join('|')})(?![\\p{L}\\p{N}])`,
        'giu'
      )
    : null;

export function abreujarNomEquip(nom: string): string {
  if (!ACRONIMS_REGEX || !nom) return nom;
  return nom.replace(ACRONIMS_REGEX, (match) => ACRONIMS_MAP.get(match.toLowerCase()) ?? match);
}

/** Final d'acronims */
