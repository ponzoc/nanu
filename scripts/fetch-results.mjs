import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { format } from 'node:util';

const API_BASE_URL = 'https://v3.football.api-sports.io/fixtures';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
const RESULTATS_PATH = resolve('public/data/resultats.json');
const LOG_DIR = resolve('log');

const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN']);
const VALID_SIGNES_1_14 = new Set(['1', 'X', '2']);
const PLENO_15_REGEX = /^\d{1,2}-\d{1,2}$/;

const STOP_WORDS = new Set([
  'fc', 'cf', 'cd', 'ud', 'rcd', 'rc', 'sd', 'ca', 'ad', 'm',
  'club', 'deportivo', 'balompie', 'futbol', 'de', 'del', 'la', 'los', 'las',
]);

const TOKEN_ALIASES = {
  at: 'atletico',
  ath: 'athletic',
  r: 'real',
  dep: 'deportivo',
  sp: 'sporting',
};

function pad2(num) {
  return String(num).padStart(2, '0');
}

function formatLogDate(date = new Date()) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}${month}${day}`;
}

function formatLogTimestamp(date = new Date()) {
  const datePart = formatLogDate(date);
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());
  return `[${datePart} ${hours}:${minutes}:${seconds}]`;
}

const originalConsoleLog = console.log.bind(console);
const originalConsoleWarn = console.warn.bind(console);
let logWriteChain = Promise.resolve();
let logDirReady = false;

function enqueueLogWrite(levelPrefix, args) {
  const now = new Date();
  const filePath = resolve(LOG_DIR, `${formatLogDate(now)}.log`);
  const timestamp = formatLogTimestamp(now);
  const formattedMessage = format(...args);
  const lines = formattedMessage
    .split(/\r?\n/)
    .map((line) => `${timestamp} ${levelPrefix}${line}\n`)
    .join('');

  logWriteChain = logWriteChain
    .then(async () => {
      if (!logDirReady) {
        await mkdir(LOG_DIR, { recursive: true });
        logDirReady = true;
      }
      await appendFile(filePath, lines, 'utf8');
    })
    .catch((err) => {
      originalConsoleWarn(`No s'ha pogut escriure al fitxer de log (${filePath}): ${err.message}`);
    });
}

console.log = (...args) => {
  originalConsoleLog(...args);
  enqueueLogWrite('', args);
};

console.warn = (...args) => {
  originalConsoleWarn(...args);
  enqueueLogWrite('[WARN] ', args);
};

function flushLogs() {
  return logWriteChain;
}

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

function parseLeagueIds(jornadaRaw) {
  if (!Array.isArray(jornadaRaw?.lligues)) return [];
  const uniqueIds = new Set();
  for (const id of jornadaRaw.lligues) {
    if (typeof id === 'number' && Number.isInteger(id) && id > 0) {
      uniqueIds.add(id);
    }
  }
  return [...uniqueIds];
}

function resolveSeasonYear(jornadaRaw, baseDate) {
  if (
    typeof jornadaRaw?.temporada === 'number' &&
    Number.isInteger(jornadaRaw.temporada) &&
    jornadaRaw.temporada >= 2000 &&
    jornadaRaw.temporada <= 2100
  ) {
    return jornadaRaw.temporada;
  }
  // Temporades europees: de juliol (mes 6) a desembre és l'any en curs; de gener a juny és l'any anterior
  return baseDate.getUTCMonth() >= 6
    ? baseDate.getUTCFullYear()
    : baseDate.getUTCFullYear() - 1;
}

function tokenizeTeamName(name) {
  if (typeof name !== 'string') return [];
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((word) => TOKEN_ALIASES[word] ?? word)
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

function isValidSavedSigne(numero, signe) {
  if (typeof signe !== 'string') return false;
  return numero < 15 ? VALID_SIGNES_1_14.has(signe) : PLENO_15_REGEX.test(signe);
}

async function loadPreviousSignes(dataJornada) {
  const saved = new Map();
  try {
    const raw = JSON.parse(await readFile(RESULTATS_PATH, 'utf8'));
    if (raw?.dataJornada !== dataJornada || !Array.isArray(raw?.partits)) {
      return saved;
    }
    for (const item of raw.partits) {
      const numero = item?.numero;
      const signe = typeof item?.signe === 'string' ? item.signe.trim().toUpperCase() : '';
      if (typeof numero === 'number' && isValidSavedSigne(numero, signe)) {
        saved.set(numero, signe);
      }
    }
  } catch {
    // Si encara no existeix resultats.json o no és llegible, comencem des de zero
  }
  return saved;
}

function computeSigne(numeroPartit, homeGoals, awayGoals) {
  if (numeroPartit === 15) {
    return `${homeGoals}-${awayGoals}`;
  }
  if (homeGoals > awayGoals) return '1';
  if (homeGoals < awayGoals) return '2';
  return 'X';
}

async function fetchFixtures({ dateISO, leagueId, season, apiKey }) {
  const url = new URL(API_BASE_URL);
  url.searchParams.set('date', dateISO);
  if (leagueId !== null) {
    url.searchParams.set('league', String(leagueId));
    url.searchParams.set('season', String(season));
  }

  const label = leagueId !== null ? `${dateISO}, lliga ${leagueId}, temp. ${season}` : dateISO;

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: {
      'x-apisports-key': apiKey,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} en consultar API-Football (${label}).`);
  }

  const payload = await response.json();

  if (hasApiErrors(payload?.errors)) {
    if (
      typeof payload.errors === 'object' &&
      !Array.isArray(payload.errors) &&
      Object.keys(payload.errors).length === 1 &&
      typeof payload.errors.plan === 'string'
    ) {
      console.warn(`Avís del pla gratuït per a (${label}): ${payload.errors.plan}`);
      return [];
    }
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

  const previousSignes = await loadPreviousSignes(dataJornada);
  if (previousSignes.size === 15) {
    console.log('Els 15 partits de la jornada ja estan finalitzats. No es fan peticions a l’API.');
    return;
  }

  const leagueIds = parseLeagueIds(jornadaRaw);
  const season = resolveSeasonYear(jornadaRaw, baseDate);

  const now = new Date();
  const todayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todayISO = formatDateISO(todayUTC, 0);
  const yesterdayISO = formatDateISO(todayUTC, -1);

  const jornadaDates = [-2, -1, 0, 1].map((offset) => formatDateISO(baseDate, offset));
  const jornadaDatesSet = new Set(jornadaDates);

  // Opció 2: avui per defecte + repesca d'ahir només entre 00:00 i 02:30 UTC o en execució manual/push
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const isCatchUpWindowUTC = utcMinutes <= 150;
  const eventName = process.env.GITHUB_EVENT_NAME ?? '';
  const isManualOrPush = eventName === 'workflow_dispatch' || eventName === 'push';

  const datesToQuery = [];
  if (jornadaDatesSet.has(yesterdayISO) && (isCatchUpWindowUTC || isManualOrPush)) {
    datesToQuery.push(yesterdayISO);
  }
  if (jornadaDatesSet.has(todayISO)) {
    datesToQuery.push(todayISO);
  }

  console.log(`Dates de la jornada: ${jornadaDates.join(', ')}`);
  console.log(
    `Lligues configurades: ${leagueIds.length > 0 ? `${leagueIds.join(', ')} (temporada ${season})` : 'cap filtre de lliga'}`
  );
  console.log(
    `Dates a consultar ara: ${datesToQuery.length > 0 ? datesToQuery.join(', ') : 'cap (fora de finestra de joc)'}`
  );

  const seenFixtureIds = new Set();
  const candidateFixtures = [];
  let apiCallsCount = 0;

  for (const dateISO of datesToQuery) {
    const targetLeagues = leagueIds.length > 0 ? leagueIds : [null];
    for (const leagueId of targetLeagues) {
      apiCallsCount += 1;
      const fixtures = await fetchFixtures({ dateISO, leagueId, season, apiKey });
      for (const f of fixtures) {
        const fixtureId = f?.fixture?.id;
        if (typeof fixtureId === 'number' && seenFixtureIds.has(fixtureId)) continue;
        if (typeof fixtureId === 'number') seenFixtureIds.add(fixtureId);
        candidateFixtures.push(f);
      }
    }
  }

  console.log(`Peticions realitzades a l’API: ${apiCallsCount} · Partits rebuts: ${candidateFixtures.length}`);
  for (const f of candidateFixtures) {
    console.log(
      `  [API] [${f?.league?.id} · ${f?.league?.name}] ${f?.teams?.home?.name} vs ${f?.teams?.away?.name} (${f?.fixture?.status?.short}: ${f?.score?.fulltime?.home}-${f?.score?.fulltime?.away})`
    );
  }

  let finishedCount = 0;

  const partits = jornadaRaw.partits.map((p, idx) => {
    const numero = typeof p.numero === 'number' ? p.numero : idx + 1;
    const local = sanitizeText(p.local, 60);
    const visitant = sanitizeText(p.visitant, 60);

    const matched = candidateFixtures.find(
      (f) => teamsMatch(local, f?.teams?.home?.name) && teamsMatch(visitant, f?.teams?.away?.name)
    );

    const statusShort = matched?.fixture?.status?.short;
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

    if (isFinished) {
      finishedCount += 1;
      return {
        numero,
        local,
        visitant,
        signe: computeSigne(numero, homeGoals, awayGoals),
      };
    }

    const savedSigne = previousSignes.get(numero);
    if (savedSigne) {
      finishedCount += 1;
      return { numero, local, visitant, signe: savedSigne };
    }

    return { numero, local, visitant, signe: '-' };
  });

  const output = {
    publicat: finishedCount > 0,
    dataJornada,
    dataActualitzacio: new Date().toISOString(),
    partits,
  };

  await writeFile(RESULTATS_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Resultats desats: ${finishedCount}/15 partits finalitzats.`);
}

main()
  .catch(async (err) => {
    console.error(err.message);
    await flushLogs();
    process.exit(1);
  })
  .finally(() => flushLogs());
