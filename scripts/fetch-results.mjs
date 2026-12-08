import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const API_FIXTURES_URL = 'https://v3.football.api-sports.io/fixtures';
const API_TEAMS_URL = 'https://v3.football.api-sports.io/teams';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
const RESULTATS_PATH = resolve('public/data/resultats.json');
const INFO_LLIGUES_PATH = resolve('public/data/infoLligues.json');
const RANQUING_PATH = resolve('public/data/ranquing.json');

const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN']);
const VALID_SIGNES_1_14 = new Set(['1', 'X', '2']);
const PLENO_15_REGEX = /^\d{1,2}-\d{1,2}$/;
const KICKOFF_FINISH_OFFSET_MS = 2 * 60 * 60 * 1000; // 2 hores després de l'inici del partit

const MIN_REQUEST_INTERVAL_MS = 10000; // 10000 ms = 10 segons = 6 peticions/minut (límit pla gratuït: 10/minut)
let lastRequestTimestampMs = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const STOP_WORDS = new Set([
  'fc', 'cf', 'cd', 'ud', 'rcd', 'rc', 'sd', 'ca', 'ad', 'm',
  'club', 'balompie', 'futbol', 'de', 'del', 'la', 'los', 'las',
]);

const TOKEN_ALIASES = {
  at: 'atletico',
  ath: 'athletic',
  r: 'real',
  dep: 'deportivo',
  sp: 'sporting',
};

function sanitizeText(value, maxLength = 60) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

function sanitizeUrl(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

function sanitizeTeamCode(value) {
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, 5);
  return cleaned.length > 0 ? cleaned : undefined;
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

function deriveFallbackTeamCode(name) {
  const tokens = tokenizeTeamName(name);
  const base =
    tokens.length > 0
      ? tokens.join('')
      : sanitizeText(name, 20).replace(/[^a-zA-Z0-9]/g, '');
  const code = base.slice(0, 3).toUpperCase();
  return code.length > 0 ? code : undefined;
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

/**
 * Carrega public/data/infoLligues.json. Si no existeix, retorna { leagues: [] }.
 */
async function loadInfoLligues() {
  try {
    const raw = JSON.parse(await readFile(INFO_LLIGUES_PATH, 'utf8'));
    if (raw && Array.isArray(raw.leagues)) {
      return raw;
    }
  } catch {
    // Si encara no existeix infoLligues.json o no és llegible, comencem des de zero
  }
  return { leagues: [] };
}

/**
 * Carrega public/data/ranquing.json. Si no existeix, retorna { participants: [] }.
 */
async function loadRanquing() {
  try {
    const raw = JSON.parse(await readFile(RANQUING_PATH, 'utf8'));
    if (raw && Array.isArray(raw.participants)) {
      return raw;
    }
  } catch {
    // Si encara no existeix ranquing.json o no és llegible, comencem des de zero
  }
  return { participants: [] };
}

/**
 * Busca el codi d'un equip dins de infoLligues.json pel seu ID.
 */
function findTeamCodeInInfoLligues(infoLligues, teamId) {
  if (typeof teamId !== 'number') return undefined;
  for (const league of infoLligues.leagues) {
    if (!Array.isArray(league.teams)) continue;
    const found = league.teams.find((t) => t.id === teamId);
    const code = sanitizeTeamCode(found?.code);
    if (code) return code;
  }
  return undefined;
}

/**
 * Afegeix la lliga (id + season) i els equips (home/away) d'un partit a infoLligues
 * si encara no existeixen. Retorna true si s'ha modificat alguna dada.
 */
function upsertLeagueAndTeamsFromFixture(infoLligues, fixture) {
  const apiLeague = fixture?.league;
  if (typeof apiLeague?.id !== 'number' || typeof apiLeague?.season !== 'number') {
    return false;
  }

  let changed = false;

  let leagueEntry = infoLligues.leagues.find(
    (l) => l.id === apiLeague.id && l.season === apiLeague.season
  );

  if (!leagueEntry) {
    leagueEntry = {
      id: apiLeague.id,
      name: sanitizeText(apiLeague.name, 80),
      country: sanitizeText(apiLeague.country, 60),
      logo: sanitizeUrl(apiLeague.logo),
      flag: sanitizeUrl(apiLeague.flag),
      season: apiLeague.season,
      teams: [],
    };
    infoLligues.leagues.push(leagueEntry);
    changed = true;
  }

  if (!Array.isArray(leagueEntry.teams)) {
    leagueEntry.teams = [];
    changed = true;
  }

  const fixtureTeams = [fixture?.teams?.home, fixture?.teams?.away];
  for (const apiTeam of fixtureTeams) {
    if (typeof apiTeam?.id !== 'number') continue;

    const exists = leagueEntry.teams.some((t) => t.id === apiTeam.id);
    if (!exists) {
      leagueEntry.teams.push({
        id: apiTeam.id,
        name: sanitizeText(apiTeam.name, 80),
        code: '',
        country: leagueEntry.country,
        logo: sanitizeUrl(apiTeam.logo),
      });
      changed = true;
    }
  }

  return changed;
}

/**
 * Completa el codi (i el país, si cal) d'un equip a infoLligues.json sense sobreescriure
 * mai un codi que ja existeixi.
 */
function updateTeamDetailsInInfoLligues(infoLligues, teamId, { code, country }) {
  let changed = false;
  for (const league of infoLligues.leagues) {
    if (!Array.isArray(league.teams)) continue;
    const team = league.teams.find((t) => t.id === teamId);
    if (!team) continue;

    if (!sanitizeTeamCode(team.code) && code) {
      team.code = code;
      changed = true;
    }
    if (!team.country && country) {
      team.country = country;
      changed = true;
    }
  }
  return changed;
}

async function loadPreviousState(dataJornada, expectedPartits) {
  const saved = new Map();
  let rawPrevious = null;

  try {
    rawPrevious = JSON.parse(await readFile(RESULTATS_PATH, 'utf8'));
    if (rawPrevious?.dataJornada !== dataJornada || !Array.isArray(rawPrevious?.partits)) {
      return { saved, rawPrevious };
    }

    const expectedByNum = new Map(
      expectedPartits.map((p, idx) => [
        typeof p.numero === 'number' ? p.numero : idx + 1,
        { local: sanitizeText(p.local, 60), visitant: sanitizeText(p.visitant, 60) },
      ])
    );

    for (const item of rawPrevious.partits) {
      const numero = item?.numero;
      if (typeof numero !== 'number') continue;

      const expected = expectedByNum.get(numero);
      if (!expected) continue;

      const savedLocal = sanitizeText(item?.local, 60);
      const savedVisitant = sanitizeText(item?.visitant, 60);
      if (savedLocal !== expected.local || savedVisitant !== expected.visitant) {
        continue;
      }

      const rawSigne = typeof item?.signe === 'string' ? item.signe.trim().toUpperCase() : '-';
      const signe = isValidSavedSigne(numero, rawSigne) ? rawSigne : null;

      const fixtureId =
        typeof item?.fixtureId === 'number' && Number.isInteger(item.fixtureId) && item.fixtureId > 0
          ? item.fixtureId
          : undefined;

      const rawDataInici = sanitizeText(item?.dataInici, 40);
      const dataInici =
        rawDataInici && !Number.isNaN(Date.parse(rawDataInici)) ? rawDataInici : undefined;

      const localCode = sanitizeTeamCode(item?.localCode);
      const visitantCode = sanitizeTeamCode(item?.visitantCode);

      saved.set(numero, {
        signe,
        ...(fixtureId !== undefined ? { fixtureId } : {}),
        ...(dataInici !== undefined ? { dataInici } : {}),
        ...(localCode !== undefined ? { localCode } : {}),
        ...(visitantCode !== undefined ? { visitantCode } : {}),
      });
    }
  } catch {
    // Si encara no existeix resultats.json o no és llegible, comencem des de zero
  }

  return { saved, rawPrevious };
}

function computeSigne(numeroPartit, homeGoals, awayGoals) {
  if (numeroPartit === 15) {
    return `${homeGoals}-${awayGoals}`;
  }
  if (homeGoals > awayGoals) return '1';
  if (homeGoals < awayGoals) return '2';
  return 'X';
}

async function fetchApiRequest({ baseUrl, params, label, apiKey }) {
  const elapsedMs = Date.now() - lastRequestTimestampMs;
  if (lastRequestTimestampMs > 0 && elapsedMs < MIN_REQUEST_INTERVAL_MS) {
    await sleep(MIN_REQUEST_INTERVAL_MS - elapsedMs);
  }
  lastRequestTimestampMs = Date.now();

  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  console.log(`[API GET] ${url.toString()}`);

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: {
      'x-apisports-key': apiKey,
      Accept: 'application/json',
    },
  });

  if (response.status === 429) {
    console.warn(`Límit de peticions per minut assolit (HTTP 429) a (${label}). S'ajorna la resta.`);
    return [];
  }

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} en consultar API-Football (${label}).`);
  }

  const payload = await response.json();

  if (hasApiErrors(payload?.errors)) {
    if (
      typeof payload.errors === 'object' &&
      !Array.isArray(payload.errors) &&
      typeof payload.errors.rateLimit === 'string'
    ) {
      console.warn(`Avís de límit per minut a (${label}): ${payload.errors.rateLimit}`);
      return [];
    }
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

function hasMeaningfulChanges(rawPrevious, nextOutput) {
  if (!rawPrevious || typeof rawPrevious !== 'object') return true;
  if (Boolean(rawPrevious.publicat) !== nextOutput.publicat) return true;
  if (rawPrevious.dataJornada !== nextOutput.dataJornada) return true;
  if (!Array.isArray(rawPrevious.partits) || rawPrevious.partits.length !== nextOutput.partits.length) {
    return true;
  }

  for (let i = 0; i < nextOutput.partits.length; i++) {
    const prev = rawPrevious.partits[i];
    const curr = nextOutput.partits[i];
    if (!prev) return true;
    if (
      prev.numero !== curr.numero ||
      prev.local !== curr.local ||
      prev.visitant !== curr.visitant ||
      prev.localCode !== curr.localCode ||
      prev.visitantCode !== curr.visitantCode ||
      prev.signe !== curr.signe ||
      prev.fixtureId !== curr.fixtureId ||
      prev.dataInici !== curr.dataInici
    ) {
      return true;
    }
  }

  return false;
}

function hasRanquingChanges(rawPrevious, nextParticipants) {
  if (!rawPrevious || typeof rawPrevious !== 'object') return true;
  if (typeof rawPrevious.dataActualitzacio !== 'string' || !rawPrevious.dataActualitzacio) {
    return true;
  }
  if (!Array.isArray(rawPrevious.participants)) return true;
  if (rawPrevious.participants.length !== nextParticipants.length) return true;

  for (let i = 0; i < nextParticipants.length; i++) {
    const prev = rawPrevious.participants[i];
    const curr = nextParticipants[i];
    if (!prev) return true;
    if (prev.nom !== curr.nom || prev.premis !== curr.premis) return true;
    if (!Array.isArray(prev.jornades) || prev.jornades.length !== curr.jornades.length) {
      return true;
    }
    for (let j = 0; j < curr.jornades.length; j++) {
      if (prev.jornades[j] !== curr.jornades[j]) return true;
    }
  }

  return false;
}

/**
 * Calcula els encerts de la jornada actual (1 punt per cada partit encertat, inclòs el Ple al 15)
 * i actualitza public/data/ranquing.json amb la longitud exacta de numeroJornada.
 */
async function syncRanquing({ jornadaRaw, numeroJornada, partits }) {
  const ranquingRaw = await loadRanquing();

  const signeByNumero = new Map();
  for (const p of partits) {
    if (typeof p.numero === 'number' && typeof p.signe === 'string' && p.signe !== '-') {
      signeByNumero.set(p.numero, p.signe.trim().toUpperCase());
    }
  }

  const apostesList = Array.isArray(jornadaRaw.apostes) ? jornadaRaw.apostes : [];
  const encertsByNom = new Map();

  for (const aposta of apostesList) {
    const nom = sanitizeText(aposta?.nom, 30);
    if (!nom) continue;

    const signes = Array.isArray(aposta?.signes) ? aposta.signes : [];
    let encerts = 0;

    for (let idx = 0; idx < jornadaRaw.partits.length; idx++) {
      const numero =
        typeof jornadaRaw.partits[idx]?.numero === 'number'
          ? jornadaRaw.partits[idx].numero
          : idx + 1;
      const signeOficial = signeByNumero.get(numero);
      if (!signeOficial) continue;

      const signeAposta =
        typeof signes[idx] === 'string' ? signes[idx].trim().toUpperCase() : '';
      if (signeAposta === signeOficial) {
        encerts += 1;
      }
    }

    encertsByNom.set(nom, encerts);
  }

  const seenParticipants = new Set();
  const updatedParticipants = [];

  // 1. Actualitzem els participants ja existents a ranquing.json
  for (const p of ranquingRaw.participants) {
    const nom = sanitizeText(p?.nom, 30);
    if (!nom || seenParticipants.has(nom)) continue;
    seenParticipants.add(nom);

    const premis = typeof p?.premis === 'number' && Number.isFinite(p.premis) ? p.premis : 0;
    const prevJornades = Array.isArray(p?.jornades) ? p.jornades : [];

    const nextJornades = Array.from({ length: numeroJornada - 1 }, (_, i) => {
      const val = prevJornades[i];
      return typeof val === 'number' && Number.isFinite(val) ? val : 0;
    });

    nextJornades.push(encertsByNom.get(nom) ?? 0);

    updatedParticipants.push({
      nom,
      premis,
      jornades: nextJornades,
    });
  }

  // 2. Afegim els nous participants d'apostes que encara no existien a ranquing.json
  for (const aposta of apostesList) {
    const nom = sanitizeText(aposta?.nom, 30);
    if (!nom || seenParticipants.has(nom)) continue;
    seenParticipants.add(nom);

    const nextJornades = Array.from({ length: numeroJornada - 1 }, () => 0);
    nextJornades.push(encertsByNom.get(nom) ?? 0);

    updatedParticipants.push({
      nom,
      premis: 0,
      jornades: nextJornades,
    });
  }

  if (!hasRanquingChanges(ranquingRaw, updatedParticipants)) {
    console.log('Sense canvis nous a desar a ranquing.json.');
    return;
  }

  const nextRanquing = {
    dataActualitzacio: new Date().toISOString(),
    participants: updatedParticipants,
  };

  await writeFile(RANQUING_PATH, `${JSON.stringify(nextRanquing, null, 2)}\n`, 'utf8');
  console.log(
    `Fitxer public/data/ranquing.json actualitzat (Jornada ${numeroJornada}, ${updatedParticipants.length} participants).`
  );
}

async function main() {
  const apiKey = process.env.API_FOOTBALL_KEY?.trim();
  if (!apiKey) {
    throw new Error('Falta la variable d’entorn API_FOOTBALL_KEY.');
  }

  const jornadaRaw = JSON.parse(await readFile(JORNADA_PATH, 'utf8'));
  const dataJornada = typeof jornadaRaw.dataJornada === 'string' ? jornadaRaw.dataJornada.trim() : '';
  const baseDate = parseDateUTC(dataJornada);
  const numeroJornada =
    typeof jornadaRaw.numeroJornada === 'number' &&
    Number.isInteger(jornadaRaw.numeroJornada) &&
    jornadaRaw.numeroJornada > 0
      ? jornadaRaw.numeroJornada
      : null;

  if (!baseDate || !numeroJornada || !Array.isArray(jornadaRaw.partits) || jornadaRaw.partits.length !== 15) {
    throw new Error(
      'El fitxer jornadaEnJoc.json no té un valor vàlid a numeroJornada, dataJornada o una llista de 15 partits vàlida.'
    );
  }

  const infoLligues = await loadInfoLligues();
  let infoLliguesChanged = false;

  const { saved: previousState, rawPrevious } = await loadPreviousState(
    dataJornada,
    jornadaRaw.partits
  );

  const alreadyFinishedCount = [...previousState.values()].filter((s) => s.signe !== null).length;
  const allCodesSaved =
    previousState.size === 15 &&
    [...previousState.values()].every((s) => Boolean(s.localCode && s.visitantCode));

  if (alreadyFinishedCount === 15 && allCodesSaved) {
    console.log(
      'Els 15 partits de la jornada ja estan finalitzats i tenen els codis desats. No es fan peticions a l’API.'
    );

    const completedPartits = jornadaRaw.partits.map((p, idx) => {
      const numero = typeof p.numero === 'number' ? p.numero : idx + 1;
      const prev = previousState.get(numero);
      return {
        numero,
        local: sanitizeText(p.local, 60),
        visitant: sanitizeText(p.visitant, 60),
        signe: prev?.signe ?? '-',
      };
    });

    await syncRanquing({ jornadaRaw, numeroJornada, partits: completedPartits });
    return;
  }

  const leagueIds = parseLeagueIds(jornadaRaw);
  const leagueIdsSet = new Set(leagueIds);

  const now = new Date();
  const nowMs = now.getTime();
  const todayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todayISO = formatDateISO(todayUTC, 0);
  const yesterdayISO = formatDateISO(todayUTC, -1);

  const jornadaDates = [-2, -1, 0, 1].map((offset) => formatDateISO(baseDate, offset));
  const jornadaDatesSet = new Set(jornadaDates);

  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const isCatchUpWindowUTC = utcMinutes <= 150;
  const eventName = process.env.GITHUB_EVENT_NAME ?? '';
  const isManualOrPush = eventName === 'workflow_dispatch' || eventName === 'push';

  // 1. Agrupació dels partits pendents (nous, sense codi o que ja han superat +2h des de l'inici)
  const datesToQuerySet = new Set();
  const dueKickoffSlots = new Map();
  let pendingMatchesCount = 0;

  for (let idx = 0; idx < jornadaRaw.partits.length; idx++) {
    const p = jornadaRaw.partits[idx];
    const numero = typeof p.numero === 'number' ? p.numero : idx + 1;
    const prev = previousState.get(numero);

    const isMissingFixture = !prev || prev.fixtureId === undefined;
    const needsCodes = !prev?.localCode || !prev?.visitantCode;
    const isUnfinished = !prev || prev.signe === null;
    const kickoffMs = prev?.dataInici ? Date.parse(prev.dataInici) : Number.NaN;
    const isDueForResult =
      isUnfinished &&
      !isMissingFixture &&
      (Number.isNaN(kickoffMs) || nowMs >= kickoffMs + KICKOFF_FINISH_OFFSET_MS);

    if (
      !isMissingFixture &&
      !needsCodes &&
      !isDueForResult &&
      !(isUnfinished && isManualOrPush)
    ) {
      continue;
    }

    pendingMatchesCount += 1;

    if (isDueForResult && prev?.dataInici) {
      const slotList = dueKickoffSlots.get(prev.dataInici) ?? [];
      slotList.push(numero);
      dueKickoffSlots.set(prev.dataInici, slotList);
    }

    if (!Number.isNaN(kickoffMs)) {
      datesToQuerySet.add(new Date(kickoffMs).toISOString().slice(0, 10));
    } else if (isManualOrPush || isMissingFixture) {
      for (const d of jornadaDates) {
        datesToQuerySet.add(d);
      }
    } else {
      if (jornadaDatesSet.has(yesterdayISO) && isCatchUpWindowUTC) {
        datesToQuerySet.add(yesterdayISO);
      }
      if (jornadaDatesSet.has(todayISO)) {
        datesToQuerySet.add(todayISO);
      }
    }
  }

  const datesToQuery = [...datesToQuerySet];

  const seenFixtureIds = new Set();
  const fixturesById = new Map();
  const candidateFixtures = [];
  let apiCallsCount = 0;
  let totalReceivedCount = 0;

  function registerFixture(f) {
    const fixtureId = f?.fixture?.id;
    if (typeof fixtureId === 'number') {
      if (seenFixtureIds.has(fixtureId)) return;
      seenFixtureIds.add(fixtureId);
      fixturesById.set(fixtureId, f);
    }
    candidateFixtures.push(f);
  }

  for (const dateISO of datesToQuery) {
    apiCallsCount += 1;
    const fixtures = await fetchApiRequest({
      baseUrl: API_FIXTURES_URL,
      params: { date: dateISO },
      label: `date=${dateISO}`,
      apiKey,
    });
    totalReceivedCount += fixtures.length;

    for (const f of fixtures) {
      const leagueId = f?.league?.id;
      if (leagueIdsSet.size > 0 && (typeof leagueId !== 'number' || !leagueIdsSet.has(leagueId))) {
        continue;
      }
      registerFixture(f);

      if (upsertLeagueAndTeamsFromFixture(infoLligues, f)) {
        infoLliguesChanged = true;
      }
    }
  }

  // 2. Emparellament dels 15 partits
  const resolvedMatches = jornadaRaw.partits.map((p, idx) => {
    const numero = typeof p.numero === 'number' ? p.numero : idx + 1;
    const local = sanitizeText(p.local, 60);
    const visitant = sanitizeText(p.visitant, 60);
    const prev = previousState.get(numero);

    const matched =
      (prev?.fixtureId !== undefined ? fixturesById.get(prev.fixtureId) : undefined) ??
      candidateFixtures.find(
        (f) => teamsMatch(local, f?.teams?.home?.name) && teamsMatch(visitant, f?.teams?.away?.name)
      );

    return { numero, local, visitant, prev, matched };
  });

  // 3. Obtenció de codis curts: primer des de infoLligues.json i només si falta, via /teams?id=...
  const teamsToQuery = new Map();
  const teamCodeById = new Map();

  for (const { local, visitant, prev, matched } of resolvedMatches) {
    const homeTeamId = matched?.teams?.home?.id;
    if (typeof homeTeamId === 'number') {
      const savedCode = findTeamCodeInInfoLligues(infoLligues, homeTeamId);
      if (savedCode) {
        teamCodeById.set(homeTeamId, savedCode);
      } else if (!prev?.localCode && !teamsToQuery.has(homeTeamId)) {
        teamsToQuery.set(homeTeamId, local);
      }
    }

    const awayTeamId = matched?.teams?.away?.id;
    if (typeof awayTeamId === 'number') {
      const savedCode = findTeamCodeInInfoLligues(infoLligues, awayTeamId);
      if (savedCode) {
        teamCodeById.set(awayTeamId, savedCode);
      } else if (!prev?.visitantCode && !teamsToQuery.has(awayTeamId)) {
        teamsToQuery.set(awayTeamId, visitant);
      }
    }
  }

  for (const [teamId, fallbackName] of teamsToQuery.entries()) {
    apiCallsCount += 1;
    const teams = await fetchApiRequest({
      baseUrl: API_TEAMS_URL,
      params: { id: String(teamId) },
      label: `team id=${teamId}`,
      apiKey,
    });

    if (teams.length > 0) {
      const apiCode = sanitizeTeamCode(teams[0]?.team?.code);
      const apiCountry = sanitizeText(teams[0]?.team?.country, 60);
      const finalCode = apiCode ?? deriveFallbackTeamCode(fallbackName) ?? null;

      teamCodeById.set(teamId, finalCode);

      if (
        updateTeamDetailsInInfoLligues(infoLligues, teamId, {
          code: finalCode ?? '',
          country: apiCountry,
        })
      ) {
        infoLliguesChanged = true;
      }
    }
  }

  console.log(`Dates de la jornada: ${jornadaDates.join(', ')}`);
  if (dueKickoffSlots.size > 0) {
    const slotsSummary = [...dueKickoffSlots.entries()]
      .map(([slot, nums]) => `${slot} (partits: ${nums.join(', ')})`)
      .join(' · ');
    console.log(`Franges (+2h) consultades: ${slotsSummary}`);
  }
  console.log(
    `Partits pendents: ${pendingMatchesCount} · Dates consultades: ${datesToQuery.length} · Equips consultats a /teams: ${teamsToQuery.size}`
  );
  console.log(
    `Peticions totals a l’API: ${apiCallsCount} · Partits rebuts: ${totalReceivedCount} · Filtrats útils: ${candidateFixtures.length}`
  );
  for (const f of candidateFixtures) {
    console.log(
      ` [API] [#${f?.fixture?.id} · ${f?.fixture?.date}] [${f?.league?.id} · ${f?.league?.name}] ${f?.teams?.home?.name} vs ${f?.teams?.away?.name} (${f?.fixture?.status?.short}: ${f?.goals?.home ?? f?.score?.fulltime?.home}-${f?.goals?.away ?? f?.score?.fulltime?.away})`
    );
  }

  if (infoLliguesChanged) {
    await writeFile(INFO_LLIGUES_PATH, `${JSON.stringify(infoLligues, null, 2)}\n`, 'utf8');
    console.log('Fitxer public/data/infoLligues.json actualitzat.');
  }

  let finishedCount = 0;

  const partits = resolvedMatches.map(({ numero, local, visitant, prev, matched }) => {
    const fixtureId =
      typeof matched?.fixture?.id === 'number' ? matched.fixture.id : prev?.fixtureId;

    const rawMatchedDate = sanitizeText(matched?.fixture?.date, 40);
    const dataInici =
      rawMatchedDate && !Number.isNaN(Date.parse(rawMatchedDate))
        ? rawMatchedDate
        : prev?.dataInici;

    const homeTeamId = matched?.teams?.home?.id;
    const awayTeamId = matched?.teams?.away?.id;

    const localCode =
      (typeof homeTeamId === 'number' ? teamCodeById.get(homeTeamId) ?? undefined : undefined) ??
      prev?.localCode;
    const visitantCode =
      (typeof awayTeamId === 'number' ? teamCodeById.get(awayTeamId) ?? undefined : undefined) ??
      prev?.visitantCode;

    const metadata = {
      ...(localCode !== undefined ? { localCode } : {}),
      ...(visitantCode !== undefined ? { visitantCode } : {}),
      ...(fixtureId !== undefined ? { fixtureId } : {}),
      ...(dataInici !== undefined ? { dataInici } : {}),
    };

    const statusShort = matched?.fixture?.status?.short;
    const homeGoals = matched?.goals?.home ?? matched?.score?.fulltime?.home;
    const awayGoals = matched?.goals?.away ?? matched?.score?.fulltime?.away;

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
        ...metadata,
      };
    }

    if (prev?.signe) {
      finishedCount += 1;
      return {
        numero,
        local,
        visitant,
        signe: prev.signe,
        ...metadata,
      };
    }

    return {
      numero,
      local,
      visitant,
      signe: '-',
      ...metadata,
    };
  });

  const output = {
    publicat: finishedCount > 0,
    dataJornada,
    dataActualitzacio: new Date().toISOString(),
    partits,
  };

  if (hasMeaningfulChanges(rawPrevious, output)) {
    await writeFile(RESULTATS_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
    console.log(`Resultats desats: ${finishedCount}/15 partits finalitzats.`);
  } else {
    console.log(
      `Sense canvis nous a desar (${finishedCount}/15 partits finalitzats). No es modifica resultats.json.`
    );
  }

  // Sincronitzem public/data/ranquing.json amb els encerts de la jornada actual
  await syncRanquing({ jornadaRaw, numeroJornada, partits });
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
