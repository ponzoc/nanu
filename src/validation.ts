import type {
  ApostaPersona,
  JornadaEnJoc,
  Partit,
  ParticipantRanquing,
  RanquingData,
  ResultatPartit,
  ResultatsJornada,
  ValidationResult,
} from './types';

const SIGNES_VALIDS = new Set(['1', 'X', '2']);
const PLENO_15_REGEX = /^\d{1,2}-\d{1,2}$/;
const PLENO_15_OFICIAL_REGEX = /^(?:\d{1,2}|M)-(?:\d{1,2}|M)$/;
const DATE_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const MAX_TEXT_LENGTH = 120;
const EXPECTED_PARTITS = 15;
const EXPECTED_PARTICIPANTS = 12;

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

export function sanitizeOfficialUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.origin !== ALLOWED_RESULT_ORIGIN) return null;
    return parsed.toString();
  } catch {
    return null;
  }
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
    partits.push({ numero, local, visitant });
  }

  partits.sort((a, b) => a.numero - b.numero);

  if (!Array.isArray(raw.apostes) || raw.apostes.length !== EXPECTED_PARTICIPANTS) {
    return { ok: false, error: `Cal definir exactament ${EXPECTED_PARTICIPANTS} apostes.` };
  }

  const apostes: ApostaPersona[] = [];
  for (const item of raw.apostes) {
    if (!isRecord(item)) {
      return { ok: false, error: 'Una de les apostes té un format incorrecte.' };
    }
    const nom = sanitizeText(item.nom, 40);
    if (!nom) {
      return { ok: false, error: 'Cada aposta ha de tenir un nom de participant vàlid.' };
    }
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

      if (i < 14) {
        if (!SIGNES_VALIDS.has(normalized)) {
          return {
            ok: false,
            error: `Signe invàlid de ${nom} al partit ${i + 1}: només s'admet 1, X o 2.`,
          };
        }
      } else {
        if (!PLENO_15_REGEX.test(normalized)) {
          return {
            ok: false,
            error: `Signe invàlid de ${nom} al partit 15: cal indicar gols exactes (ex. 2-4).`,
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
        numero < EXPECTED_PARTITS
          ? SIGNES_VALIDS.has(signe)
          : PLENO_15_OFICIAL_REGEX.test(signe);

      if (!validSigne) continue;

      seenNumbers.add(numero);
      partits.push({ numero, local, visitant, signe });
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
      dataJornada,
      dataActualitzacio,
      partits,
    },
  };
}

export function validateRanquing(raw: unknown): ValidationResult<RanquingData> {
  if (!isRecord(raw) || !Array.isArray(raw.participants)) {
    return { ok: false, error: 'El fitxer ranquing.json ha de contenir una llista "participants".' };
  }

  const participants: ParticipantRanquing[] = [];
  for (const item of raw.participants) {
    if (!isRecord(item)) {
      return { ok: false, error: 'Format incorrecte en un participant del rànquing.' };
    }
    const nom = sanitizeText(item.nom, 40);
    if (!nom) {
      return { ok: false, error: 'Un participant del rànquing no té un nom vàlid.' };
    }

    const premis = item.premis;
    if (typeof premis !== 'number' || !Number.isFinite(premis) || premis < 0) {
      return { ok: false, error: `L'import de premis de ${nom} no és vàlid.` };
    }

    const jornades: Record<string, number> = {};
    if (isRecord(item.jornades)) {
      for (const [key, val] of Object.entries(item.jornades)) {
        if (/^J[1-9]\d*$/.test(key) && typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 15) {
          jornades[key] = val;
        }
      }
    }

    participants.push({ nom, premis, jornades });
  }

  return { ok: true, data: { participants } };
}
