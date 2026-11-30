import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const API_BASE_URL = 'https://v3.football.api-sports.io/fixtures';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
const RESULTATS_PATH = resolve('public/data/resultats.json');

const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN']);
const STOP_WORDS = new Set([
  'fc', 'cf', 'cd', 'ud', 'rcd', 'rc', 'sd', 'ca', 'ad',
  'club', 'deportivo', 'balompie', 'futbol', 'de', 'del', 'la', 'los', 'las',
]);

function sanitizeText(value, maxLength = 60) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

function parseDateUTC(dataJornada) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataJornada);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatDateISO(date, offsetDays = 0) {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + offsetDays);
  return copy.toISOString().slice(0, 10);
}

function tokenizeTeamName(name) {
  if (typeof name !== 'string') return [];
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

function teamsMatch(expectedName, apiTeamName) {
  const targetTokens = tokenizeTeamName(expectedName);
  const candidateTokens = tokenizeTeamName(apiTeamName);

  if (targetTokens.length === 0 || candidateTokens.length === 0) return false;

  const targetInsideCandidate = targetTokens.every((t) => candidateTokens.includes(t));
  const candidateInsideTarget = candidateTokens.every((t) => targetTokens.includes(t));

  return targetInsideCandidate || candidateInsideTarget;
}

function hasApiErrors(errorsField) {
  if (!errorsField) return false;
  if (Array.isArray(errorsField)) return errorsField.length > 0;
  if (typeof errorsField === 'object') return Object.keys(errorsField).length > 0;
  return true;
}

function computeSigne(numeroPartit, homeGoals, awayGoals) {
  if (numeroPartit === 15) {
    return `${homeGoals}-${awayGoals}`;
  }
  if (homeGoals > awayGoals) return '1';
  if (homeGoals < awayGoals) return '2';
  return 'X';
}

async function fetchFixturesByDate(dateISO, apiKey) {
  const url = new URL(API_BASE_URL);
  url.searchParams.set('date', dateISO);

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: {
      'x-apisports-key': apiKey,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} en consultar API-Football (${dateISO}).`);
  }

  const payload = await response.json();

  if (hasApiErrors(payload?.errors)) {
    throw new Error(`API-Football ha retornat un error: ${JSON.stringify(payload.errors)}`);
  }

  return Array.isArray(payload?.response) ? payload.response : [];
}

async function main() {
  const apiKey = process.env.API_FOOTBALL_KEY?.trim();
  if (!apiKey) {
    throw new Error('Falta la variable d’entorn API_FOOTBALL_KEY.');
  }

  const jornadaRaw = JSON.parse(await readFile(JORNADA_PATH, 'utf8'));
  const dataJornada = typeof jornadaRaw.dataJornada === 'string' ? jornadaRaw.dataJornada.trim() : '';
  const baseDate = parseDateUTC(dataJornada);

  if (!baseDate || !Array.isArray(jornadaRaw.partits) || jornadaRaw.partits.length !== 15) {
    throw new Error('El fitxer jornadaEnJoc.json no té una data o llista de 15 partits vàlida.');
  }

  // Consulta 4 dies (divendres a dilluns): 4 peticions en total
  const datesToQuery = [-2, -1, 0, 1].map((offset) => formatDateISO(baseDate, offset));
  console.log(`Consultant API-Football per a les dates: ${datesToQuery.join(', ')}...`);

  const allFixtures = [];
  for (const dateISO of datesToQuery) {
    const dayFixtures = await fetchFixturesByDate(dateISO, apiKey);
    allFixtures.push(...dayFixtures);
  }

  // Prioritza competicions d'Espanya (Primera i Segona Divisió) per evitar col·lisions de noms
  const spanishFixtures = allFixtures.filter((f) => f?.league?.country === 'Spain');
  const candidateFixtures = spanishFixtures.length > 0 ? spanishFixtures : allFixtures;

  console.log(`Partits totals rebuts: ${allFixtures.length} (Espanya: ${spanishFixtures.length})`);

  let finishedCount = 0;

  const partits = jornadaRaw.partits.map((p, idx) => {
    const numero = typeof p.numero === 'number' ? p.numero : idx + 1;
    const local = sanitizeText(p.local, 60);
    const visitant = sanitizeText(p.visitant, 60);

    const matched = candidateFixtures.find(
      (f) => teamsMatch(local, f?.teams?.home?.name) && teamsMatch(visitant, f?.teams?.away?.name)
    );

    const statusShort = matched?.fixture?.status?.short;
    // A La Quiniela compta el resultat dels 90 minuts reglamentaris (fulltime)
    const homeGoals = matched?.score?.fulltime?.home ?? matched?.goals?.home;
    const awayGoals = matched?.score?.fulltime?.away ?? matched?.goals?.away;

    const isFinished =
      typeof statusShort === 'string' &&
      FINISHED_STATUSES.has(statusShort) &&
      typeof homeGoals === 'number' &&
      Number.isInteger(homeGoals) &&
      homeGoals >= 0 &&
      typeof awayGoals === 'number' &&
      Number.isInteger(awayGoals) &&
      awayGoals >= 0;

    if (!isFinished) {
      return { numero, local, visitant, signe: '-' };
    }

    finishedCount += 1;
    return {
      numero,
      local,
      visitant,
      signe: computeSigne(numero, homeGoals, awayGoals),
    };
  });

  const output = {
    publicat: finishedCount > 0,
    dataJornada,
    dataActualitzacio: new Date().toISOString(),
    partits,
  };

  await writeFile(RESULTATS_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Resultats desats: ${finishedCount}/15 partits finalitzats trobats.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
