import type {
  ApostaPersona,
  JornadaEnJoc,
  Partit,
  RanquingParticipant,
  RanquingData,
  ResultatPartit,
  ResultatsJornada,
  ValidationResult,
} from './types';

const SIGNES_VALIDS = new Set(['1', 'X', '2']);
const PLENO_15_REGEX = /^\d{1,2}-\d{1,2}$/;
const DATE_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const MAX_TEXT_LENGTH = 120;
const EXPECTED_PARTITS = 15;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeText(value: unknown, maxLength = MAX_TEXT_LENGTH): string | null {
  if (typeof value !== 'string') return null;
  // Elimina caràcters de control i normalitza espais
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned || cleaned.length > maxLength) return null;
  return cleaned;
}

export function isValidDateDDMMYYYY(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_REGEX.exec(value.trim());
  if (!match) return false;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validateJornadaEnJoc(raw: unknown): ValidationResult<JornadaEnJoc> {
  if (!isRecord(raw)) {
    return { ok: false, error: 'El fitxer jornadaEnJoc.json no té un format JSON vàlid.' };
  }

  const numeroJornada = raw.numeroJornada;
  if (typeof numeroJornada !== 'number' || !Number.isInteger(numeroJornada) || numeroJornada < 1) {
    return { ok: false, error: 'numeroJornada ha de ser un enter igual o superior a 1.' };
  }

  if (!isValidDateDDMMYYYY(raw.dataJornada)) {
    return { ok: false, error: 'dataJornada ha de tenir el format vàlid DD/MM/YYYY.' };
  }

  let lligues: number[] | undefined;
  if (raw.lligues !== undefined) {
    if (!Array.isArray(raw.lligues) || raw.lligues.length === 0) {
      return {
        ok: false,
        error: 'El camp lligues ha de ser una llista no buida d’identificadors.',
      };
    }
    const parsedLligues: number[] = [];
    for (const id of raw.lligues) {
      if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) {
        return { ok: false, error: 'Cada identificador de lliga ha de ser un enter positiu.' };
      }
      parsedLligues.push(id);
    }
    lligues = parsedLligues;
  }

  let temporada: string | undefined;
  if (raw.temporada !== undefined) {
    temporada = sanitizeText(raw.temporada, 80) ?? undefined;
    if (!temporada) {
      return { ok: false, error: 'El camp temporada ha de contenir un nom vàlid.' };
    }
  }

  let temporadaId: number | undefined;
  if (raw.temporadaId !== undefined) {
    if (typeof raw.temporadaId !== 'number' || !Number.isSafeInteger(raw.temporadaId) || raw.temporadaId < 1) {
      return { ok: false, error: 'temporadaId ha de ser un identificador enter positiu.' };
    }
    temporadaId = raw.temporadaId;
  }

  let dataLimitApostes: string | undefined;
  if (raw.dataLimitApostes !== undefined) {
    if (typeof raw.dataLimitApostes !== 'string' || Number.isNaN(Date.parse(raw.dataLimitApostes))) {
      return { ok: false, error: 'dataLimitApostes ha de ser una data i hora ISO vàlida.' };
    }
    dataLimitApostes = raw.dataLimitApostes;
  }

  let estat: JornadaEnJoc['estat'];
  if (raw.estat !== undefined) {
    if (!['creada', 'publicada', 'en_joc', 'finalitzada'].includes(String(raw.estat))) {
      return { ok: false, error: 'L’estat de la jornada no és vàlid.' };
    }
    estat = raw.estat as JornadaEnJoc['estat'];
  }

  if (!Array.isArray(raw.partits) || raw.partits.length !== EXPECTED_PARTITS) {
    return { ok: false, error: `Cal definir exactament ${EXPECTED_PARTITS} partits.` };
  }

  const seenNumbers = new Set<number>();
  const partits: Partit[] = [];

  for (const item of raw.partits) {
    if (!isRecord(item)) {
      return { ok: false, error: 'Un dels partits té un format incorrecte.' };
    }
    const numero = item.numero;
    const local = sanitizeText(item.local, 60);
    const visitant = sanitizeText(item.visitant, 60);
    const idLeague =
      typeof item.idLeague === 'number' && Number.isSafeInteger(item.idLeague) && item.idLeague > 0
        ? item.idLeague
        : undefined;
    if (item.idLeague !== undefined && idLeague === undefined) {
      return { ok: false, error: `La lliga del partit ${numero} no és vàlida.` };
    }

    if (
      typeof numero !== 'number' ||
      !Number.isInteger(numero) ||
      numero < 1 ||
      numero > EXPECTED_PARTITS ||
      seenNumbers.has(numero)
    ) {
      return { ok: false, error: 'Els números de partit han de ser únics del 1 al 15.' };
    }
    if (!local || !visitant) {
      return { ok: false, error: `El partit ${numero} no té noms d'equip vàlids.` };
    }

    seenNumbers.add(numero);
    partits.push({ numero, local, visitant, ...(idLeague !== undefined ? { idLeague } : {}) });
  }

  partits.sort((a, b) => a.numero - b.numero);

  if (!Array.isArray(raw.apostes)) {
    return { ok: false, error: 'El camp apostes ha de ser una llista.' };
  }

  const apostes: ApostaPersona[] = [];
  const seenParticipants = new Set<string>();
  for (const item of raw.apostes) {
    if (!isRecord(item)) {
      return { ok: false, error: 'Una de les apostes té un format incorrecte.' };
    }
    const nom = sanitizeText(item.nom, 40);
    if (!nom) {
      return { ok: false, error: 'Cada aposta ha de tenir un codi de participant vàlid.' };
    }
    const clauParticipant = nom.toUpperCase();
    if (seenParticipants.has(clauParticipant)) {
      return { ok: false, error: `El participant ${nom} apareix més d'una vegada a les apostes.` };
    }
    seenParticipants.add(clauParticipant);
    if (!Array.isArray(item.signes) || item.signes.length !== EXPECTED_PARTITS) {
      return { ok: false, error: `L'aposta de ${nom} ha de contenir exactament 15 signes.` };
    }

    const signes: string[] = [];
    for (let i = 0; i < EXPECTED_PARTITS; i++) {
      const rawSigne = item.signes[i];
      if (typeof rawSigne !== 'string') {
        return { ok: false, error: `Signe invàlid de ${nom} al partit ${i + 1}.` };
      }
      const normalized = rawSigne.trim().toUpperCase();

      if (normalized !== '?') {
        if (i < 14) {
          if (!SIGNES_VALIDS.has(normalized)) {
            return {
              ok: false,
              error: `Signe invàlid de ${nom} al partit ${i + 1}: només s'admet 1, X, 2 o ?.`,
            };
          }
        } else if (!PLENO_15_REGEX.test(normalized)) {
          return {
            ok: false,
            error: `Signe invàlid de ${nom} al partit 15: cal indicar gols exactes (ex. 2-4) o ?.`,
          };
        }
      }
      signes.push(normalized);
    }

    apostes.push({ nom, signes });
  }

  return {
    ok: true,
    data: {
      numeroJornada,
      dataJornada: raw.dataJornada.trim(),
      ...(lligues ? { lligues } : {}),
      ...(temporada ? { temporada } : {}),
      ...(temporadaId !== undefined ? { temporadaId } : {}),
      ...(dataLimitApostes ? { dataLimitApostes } : {}),
      ...(estat ? { estat } : {}),
      partits,
      apostes,
    },
  };
}

export function validateResultats(raw: unknown): ValidationResult<ResultatsJornada> {
  if (!isRecord(raw)) {
    return { ok: false, error: 'El fitxer resultats.json no és vàlid.' };
  }

  const publicat = Boolean(raw.publicat);
  const dataJornada = isValidDateDDMMYYYY(raw.dataJornada) ? raw.dataJornada.trim() : '';
  const dataActualitzacio = sanitizeText(raw.dataActualitzacio, 60) ?? '';

  const seenNumbers = new Set<number>();
  const partits: ResultatPartit[] = [];

  if (Array.isArray(raw.partits)) {
    for (const item of raw.partits) {
      if (!isRecord(item)) continue;
      const numero = item.numero;
      const local = sanitizeText(item.local, 60);
      const visitant = sanitizeText(item.visitant, 60);
      const signe = sanitizeText(item.signe, 10)?.toUpperCase() ?? '';

      if (
        typeof numero !== 'number' ||
        !Number.isInteger(numero) ||
        numero < 1 ||
        numero > EXPECTED_PARTITS ||
        seenNumbers.has(numero) ||
        !local ||
        !visitant
      ) {
        continue;
      }

      const validSigne =
        signe === '-' ||
        (numero < EXPECTED_PARTITS
          ? SIGNES_VALIDS.has(signe)
          : PLENO_15_REGEX.test(signe));

      if (!validSigne) continue;

      const fixtureId =
        typeof item.fixtureId === 'number' &&
        Number.isInteger(item.fixtureId) &&
        item.fixtureId > 0
          ? item.fixtureId
          : undefined;

      const rawDataInici = sanitizeText(item.dataInici, 40);
      const dataInici =
        rawDataInici && !Number.isNaN(Date.parse(rawDataInici))
          ? rawDataInici
          : undefined;

      const localCode = sanitizeText(item.localCode, 5)?.toUpperCase() ?? undefined;
      const visitantCode = sanitizeText(item.visitantCode, 5)?.toUpperCase() ?? undefined;

      const strStatus = sanitizeText(item.strStatus, 15)?.toUpperCase() ?? undefined;
      const intHomeScore =
        typeof item.intHomeScore === 'number' &&
        Number.isInteger(item.intHomeScore) &&
        item.intHomeScore >= 0
          ? item.intHomeScore
          : undefined;
      const intAwayScore =
        typeof item.intAwayScore === 'number' &&
        Number.isInteger(item.intAwayScore) &&
        item.intAwayScore >= 0
          ? item.intAwayScore
          : undefined;

      seenNumbers.add(numero);
      partits.push({
        numero,
        local,
        visitant,
        ...(localCode !== undefined ? { localCode } : {}),
        ...(visitantCode !== undefined ? { visitantCode } : {}),
        signe,
        ...(fixtureId !== undefined ? { fixtureId } : {}),
        ...(dataInici !== undefined ? { dataInici } : {}),
        ...(strStatus !== undefined ? { strStatus } : {}),
        ...(intHomeScore !== undefined ? { intHomeScore } : {}),
        ...(intAwayScore !== undefined ? { intAwayScore } : {}),
      });
    }
  }

  partits.sort((a, b) => a.numero - b.numero);

  if (publicat && partits.length !== EXPECTED_PARTITS) {
    return {
      ok: false,
      error: 'Els resultats publicats no contenen els 15 partits vàlids.',
    };
  }

  return {
    ok: true,
    data: {
      publicat,
      finalitzada: raw.finalitzada === true,
      dataJornada,
      dataActualitzacio,
      partits,
    },
  };
}

export function validateRanquing(raw: unknown): ValidationResult<RanquingData> {
  if (!isRecord(raw) || !Array.isArray(raw.participants)) {
    return { ok: false, error: 'El fitxer ranquing.json no és vàlid.' };
  }

  const participants: RanquingParticipant[] = [];
  let expectedRoundsCount: number | null = null;

  for (const item of raw.participants) {
    if (!isRecord(item)) {
      return { ok: false, error: 'Format de participant invàlid al rànquing.' };
    }

    const nom = sanitizeText(item.nom, 40);
    const premis = item.premis;

    if (!nom || typeof premis !== 'number' || !Number.isFinite(premis) || premis < 0) {
      return {
        ok: false,
        error: 'Cada participant ha de tenir un nom i un import de premis vàlid.',
      };
    }

    if (!Array.isArray(item.jornades)) {
      return {
        ok: false,
        error: `El participant ${nom} ha de tenir l'array jornades.`,
      };
    }

    const jornades: number[] = [];
    for (const val of item.jornades) {
      if (typeof val !== 'number' || !Number.isInteger(val) || val < 0 || val > EXPECTED_PARTITS) {
        return {
          ok: false,
          error: `Puntuació invàlida per a ${nom} (ha de ser un enter entre 0 i 15).`,
        };
      }
      jornades.push(val);
    }

    if (expectedRoundsCount === null) {
      expectedRoundsCount = jornades.length;
    } else if (jornades.length !== expectedRoundsCount) {
      return {
        ok: false,
        error: 'Tots els participants han de tenir el mateix nombre de jornades a ranquing.json.',
      };
    }

    const punts = jornades.reduce((acc, n) => acc + n, 0);
    participants.push({ nom, premis, jornades, punts });
  }

  const temporadaId = typeof raw.temporadaId === "number" && Number.isSafeInteger(raw.temporadaId) && raw.temporadaId > 0 ? raw.temporadaId : undefined;
  const temporada = raw.temporada === undefined ? undefined : sanitizeText(raw.temporada, 80) ?? undefined;
  const numeroJornada = typeof raw.numeroJornada === "number" && Number.isSafeInteger(raw.numeroJornada) && raw.numeroJornada >= 0 ? raw.numeroJornada : undefined;
  const dataActualitzacio = sanitizeText(raw.dataActualitzacio, 60) ?? undefined;
  return { ok: true, data: { ...(temporadaId !== undefined ? { temporadaId } : {}), ...(temporada ? { temporada } : {}), ...(numeroJornada !== undefined ? { numeroJornada } : {}), ...(dataActualitzacio ? { dataActualitzacio } : {}), participants } };
}
