import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '@actions/core';

const API_BASE_URL = 'https://www.thesportsdb.com/api/v1/json/123';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
const RESULTATS_PATH = resolve('public/data/resultats.json');
const DB_LEAGUES_PATH = resolve('public/data/dbLeagues.json');
const DB_TEAMS_PATH = resolve('public/data/dbTeams.json');

const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN', 'MATCH FINISHED', 'FINISHED']);
const VALID_SIGNES_1_14 = new Set(['1', 'X', '2']);
const PLENO_15_REGEX = /^\d{1,2}-\d{1,2}$/;
const KICKOFF_FINISH_OFFSET_MS = 2 * 60 * 60 * 1000; // 2 hores després de l'inici del partit

// Límit de TheSportsDB v1: 10 consultes/minut -> 6.5 segons entre peticions (~9.2 req/min)
const MIN_REQUEST_INTERVAL_MS = 6500;
let lastRequestTimestampMs = 0;

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

const STOP_WORDS = new Set([
  'fc', 'cf', 'cd', 'ud', 'rcd', 'rc', 'sd', 'ca', 'ad', 'm',
  'club', 'balompie', 'futbol', 'de', 'del', 'la', 'los', 'las', 'as', 'ac', 'sc',
]);

const TOKEN_ALIASES = {
  at: 'atletico',
  ath: 'athletic',
  r: 'real',
  dep: 'deportivo',
  sp: 'sporting',
  psg: 'paris saint germain',
};

function sanitizeText(value, maxLength = 80) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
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

function sanitizeEventDate(value) {
  const cleaned = sanitizeText(value, 20);
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeEventTime(value) {
  const cleaned = sanitizeText(value, 20);
  if (!cleaned) return undefined;
  // Si ve en format HH:MM:SS (ex. "21:00:00"), ho deixem en "21:00"
  const hhmmMatch = /^(\d{2}:\d{2})(?::\d{2})?$/.exec(cleaned);
  return hhmmMatch ? hhmmMatch[1] : cleaned;
}

async function readJsonFile(filePath, fallbackValue = null) {
  try {
    const rawText = await readFile(filePath, 'utf8');
    return JSON.parse(rawText);
  } catch (err) {
    if (fallbackValue !== null) return fallbackValue;
    throw new Error(`No s'ha pogut llegir o parsejar ${filePath}: ${err.message}`);
  }
}

async function persistJson(filePath, relativeLabel, dataObject, isTest) {
  const serialized = `${JSON.stringify(dataObject, null, 2)}\n`;
  if (isTest) {
    console.log(`\n[MODE TEST] Contingut que s'hauria escrit a ${relativeLabel}:`);
    console.log(serialized);
    return;
  }
  await writeFile(filePath, serialized, 'utf8');
  console.log(`Fitxer ${relativeLabel} actualitzat correctament.`);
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
    const strId = String(id).trim();
    if (strId && strId !== 'undefined' && strId !== 'null') {
      uniqueIds.add(strId);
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

function teamsMatch(expectedName, candidateNames = []) {
  const targetTokens = tokenizeTeamName(expectedName);
  if (targetTokens.length === 0) return false;

  for (const rawCandidate of candidateNames) {
    if (!rawCandidate) continue;
    const variants = String(rawCandidate).split(',');
    for (const variant of variants) {
      const candidateTokens = tokenizeTeamName(variant);
      if (candidateTokens.length === 0) continue;

      const targetInsideCandidate = targetTokens.every((t) => candidateTokens.includes(t));
      const candidateInsideTarget = candidateTokens.every((t) => targetTokens.includes(t));
      if (targetInsideCandidate || candidateInsideTarget) {
        return true;
      }
    }
  }
  return false;
}

function findTeamInDbByName(expectedName, dbTeamsList) {
  return dbTeamsList.find((t) =>
    teamsMatch(expectedName, [t?.strTeam, t?.strTeamAlternate])
  );
}

function isValidSavedSigne(numero, signe) {
  if (typeof signe !== 'string') return false;
  return numero < 15 ? VALID_SIGNES_1_14.has(signe) : PLENO_15_REGEX.test(signe);
}

function computeSigne(numeroPartit, homeGoals, awayGoals) {
  if (numeroPartit === 15) {
    return `${homeGoals}-${awayGoals}`;
  }
  if (homeGoals > awayGoals) return '1';
  if (homeGoals < awayGoals) return '2';
  return 'X';
}

function parseEventKickoffISO(event) {
  if (typeof event?.strTimestamp === 'string' && event.strTimestamp.trim()) {
    const rawTs = event.strTimestamp.trim();
    const isoCandidate = rawTs.endsWith('Z') || rawTs.includes('+') ? rawTs : `${rawTs}Z`;
    if (!Number.isNaN(Date.parse(isoCandidate))) {
      return new Date(isoCandidate).toISOString();
    }
  }
  if (typeof event?.dateEvent === 'string' && event.dateEvent.trim()) {
    const timePart =
      typeof event?.strTime === 'string' && event.strTime.trim()
        ? event.strTime.trim()
        : '00:00:00';
    const isoCandidate = `${event.dateEvent.trim()}T${timePart}Z`;
    if (!Number.isNaN(Date.parse(isoCandidate))) {
      return new Date(isoCandidate).toISOString();
    }
  }
  return undefined;
}

async function fetchSportsDbV1({ endpoint, params, label }) {
  const elapsedMs = Date.now() - lastRequestTimestampMs;
  if (lastRequestTimestampMs > 0 && elapsedMs < MIN_REQUEST_INTERVAL_MS) {
    await sleep(MIN_REQUEST_INTERVAL_MS - elapsedMs);
  }
  lastRequestTimestampMs = Date.now();

  const url = new URL(`${API_BASE_URL}/${endpoint}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  console.log(`[API GET] ${url.toString()}`);

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/json' },
  });

  if (response.status === 429) {
    console.warn(`Límit de peticions per minut assolit (HTTP 429) a (${label}). S'ajorna la resta.`);
    return null;
  }

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} en consultar TheSportsDB (${label}).`);
  }

  return response.json();
}

async function loadPreviousState(dataJornada, expectedPartits) {
  const saved = new Map();
  let rawPrevious = null;

  try {
    rawPrevious = await readJsonFile(RESULTATS_PATH, null);
    if (!rawPrevious || rawPrevious?.dataJornada !== dataJornada || !Array.isArray(rawPrevious?.partits)) {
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
        item?.fixtureId !== undefined && String(item.fixtureId).trim() !== ''
          ? Number(item.fixtureId) || String(item.fixtureId).trim()
          : undefined;

      const rawDataInici = sanitizeText(item?.dataInici, 40);
      const dataInici =
        rawDataInici && !Number.isNaN(Date.parse(rawDataInici)) ? rawDataInici : undefined;

      const dataPartit = sanitizeEventDate(item?.dataPartit);
      const horaPartit = sanitizeEventTime(item?.horaPartit);
      const localCode = sanitizeTeamCode(item?.localCode);
      const visitantCode = sanitizeTeamCode(item?.visitantCode);

      saved.set(numero, {
        signe,
        ...(fixtureId !== undefined ? { fixtureId } : {}),
        ...(dataInici !== undefined ? { dataInici } : {}),
        ...(dataPartit !== undefined ? { dataPartit } : {}),
        ...(horaPartit !== undefined ? { horaPartit } : {}),
        ...(localCode !== undefined ? { localCode } : {}),
        ...(visitantCode !== undefined ? { visitantCode } : {}),
      });
    }
  } catch {
    // Si encara no existeix resultats.json, comencem des de zero
  }

  return { saved, rawPrevious };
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
      prev.dataPartit !== curr.dataPartit ||
      prev.horaPartit !== curr.horaPartit ||
      String(prev.fixtureId ?? '') !== String(curr.fixtureId ?? '') ||
      prev.dataInici !== curr.dataInici
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Acció "nova-jornada":
 * Consulta els propers partits a TheSportsDB v1 (eventsnext.php?id={idTeam}) dins el marge [-1, 0, +1] dies
 * de dataJornada, extreu dataPartit (dateEventLocal) i horaPartit (strTimeLocal),
 * i desa els canvis únicament a public/data/resultats.json.
 */
async function runNovaJornada(isTest) {
  const jornadaRaw = await readJsonFile(JORNADA_PATH);
  const dbTeams = await readJsonFile(DB_TEAMS_PATH, { teams: [] });

  if (!Array.isArray(dbTeams.teams)) dbTeams.teams = [];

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

  const leagueIds = parseLeagueIds(jornadaRaw);
  const leagueIdsSet = new Set(leagueIds);

  const teamsById = new Map();
  for (const t of dbTeams.teams) {
    const idStr = String(t?.idTeam ?? '').trim();
    if (idStr) {
      teamsById.set(idStr, t);
    }
  }

  const { saved: previousState, rawPrevious } = await loadPreviousState(
    dataJornada,
    jornadaRaw.partits
  );

  // Finestra de 3 dies de la quiniela: [-1, 0, +1] respecte a dataJornada (dia central)
  const jornadaDates = [-1, 0, 1].map((offset) => formatDateISO(baseDate, offset));
  const jornadaDatesSet = new Set(jornadaDates);

  const nowMs = Date.now();
  const eventName = process.env.GITHUB_EVENT_NAME ?? '';
  const isManualOrPush = eventName === 'workflow_dispatch' || eventName === 'push';

  const seenEventIds = new Set();
  const eventsById = new Map();
  const candidateEvents = [];
  const queriedTeamIds = new Set();
  let eventApiCalls = 0;
  let totalReceivedCount = 0;
  let pendingMatchesCount = 0;
  let rateLimitHit = false;

  const findMatchingEventInCache = (localName, visitantName, savedFixtureId) => {
    if (savedFixtureId !== undefined && eventsById.has(String(savedFixtureId))) {
      return eventsById.get(String(savedFixtureId));
    }
    return candidateEvents.find((ev) => {
      const homeDbTeam = teamsById.get(String(ev?.idHomeTeam ?? '').trim());
      const awayDbTeam = teamsById.get(String(ev?.idAwayTeam ?? '').trim());

      const homeCandidates = [ev?.strHomeTeam, homeDbTeam?.strTeam, homeDbTeam?.strTeamAlternate];
      const awayCandidates = [ev?.strAwayTeam, awayDbTeam?.strTeam, awayDbTeam?.strTeamAlternate];

      return teamsMatch(localName, homeCandidates) && teamsMatch(visitantName, awayCandidates);
    });
  };

  for (let idx = 0; idx < jornadaRaw.partits.length; idx++) {
    const p = jornadaRaw.partits[idx];
    const numero = typeof p.numero === 'number' ? p.numero : idx + 1;
    const local = sanitizeText(p.local, 60);
    const visitant = sanitizeText(p.visitant, 60);
    const prev = previousState.get(numero);

    const isMissingSchedule = !prev?.dataPartit || !prev?.horaPartit;
    const isMissingFixture = !prev || prev.fixtureId === undefined;
    const needsCodes = !prev?.localCode || !prev?.visitantCode;
    const isUnfinished = !prev || prev.signe === null;
    const kickoffMs = prev?.dataInici ? Date.parse(prev.dataInici) : Number.NaN;
    const isDueForResult =
      isUnfinished &&
      !isMissingFixture &&
      (Number.isNaN(kickoffMs) || nowMs >= kickoffMs + KICKOFF_FINISH_OFFSET_MS);

    if (
      !isMissingSchedule &&
      !isMissingFixture &&
      !needsCodes &&
      !isDueForResult &&
      !(isUnfinished && isManualOrPush)
    ) {
      continue;
    }

    pendingMatchesCount += 1;

    if (findMatchingEventInCache(local, visitant, prev?.fixtureId) || rateLimitHit) {
      continue;
    }

    const localTeamDb = findTeamInDbByName(local, dbTeams.teams);
    const awayTeamDb = findTeamInDbByName(visitant, dbTeams.teams);
    const teamIdToQuery = localTeamDb?.idTeam ?? awayTeamDb?.idTeam;

    if (!teamIdToQuery) {
      console.warn(
        `Avís [Partit ${numero}]: Ni "${local}" ni "${visitant}" s'han trobat a dbTeams.json per consultar eventsnext.php.`
      );
      continue;
    }

    const teamIdStr = String(teamIdToQuery).trim();
    if (queriedTeamIds.has(teamIdStr)) {
      continue;
    }
    queriedTeamIds.add(teamIdStr);

    eventApiCalls += 1;
    const payload = await fetchSportsDbV1({
      endpoint: 'eventsnext.php',
      params: { id: teamIdStr },
      label: `eventsnext id=${teamIdStr} (partit ${numero}: ${local} vs ${visitant})`,
    });

    if (payload === null) {
      rateLimitHit = true;
      continue;
    }

    const events = Array.isArray(payload?.events) ? payload.events : [];
    totalReceivedCount += events.length;

    for (const ev of events) {
      const evDate = String(ev?.dateEventLocal || ev?.dateEvent || '').trim();
      if (evDate && !jornadaDatesSet.has(evDate)) {
        continue;
      }

      const evLeagueId = String(ev?.idLeague ?? '').trim();
      if (leagueIdsSet.size > 0 && evLeagueId && !leagueIdsSet.has(evLeagueId)) {
        continue;
      }

      const evId = String(ev?.idEvent ?? '').trim();
      if (evId) {
        if (seenEventIds.has(evId)) continue;
        seenEventIds.add(evId);
        eventsById.set(evId, ev);
      }
      candidateEvents.push(ev);
    }
  }

  const resolvedMatches = jornadaRaw.partits.map((p, idx) => {
    const numero = typeof p.numero === 'number' ? p.numero : idx + 1;
    const local = sanitizeText(p.local, 60);
    const visitant = sanitizeText(p.visitant, 60);
    const prev = previousState.get(numero);
    const matched = findMatchingEventInCache(local, visitant, prev?.fixtureId);

    return { numero, local, visitant, prev, matched };
  });

  console.log(`Dates de la jornada (-1, 0, +1): ${jornadaDates.join(', ')}`);
  console.log(
    `Partits pendents: ${pendingMatchesCount} · Peticions API (eventsnext: ${eventApiCalls}) · Events rebuts: ${totalReceivedCount} · Filtrats útils: ${candidateEvents.length}`
  );

  for (const ev of candidateEvents) {
    console.log(
      ` [API] [#${ev?.idEvent} · ${ev?.dateEventLocal ?? ev?.dateEvent} ${ev?.strTimeLocal ?? ev?.strTime ?? ''}] [${ev?.idLeague} · ${ev?.strLeague}] ${ev?.strHomeTeam} vs ${ev?.strAwayTeam}`
    );
  }

  let finishedCount = 0;

  const partits = resolvedMatches.map(({ numero, local, visitant, prev, matched }) => {
    const rawEventId = matched?.idEvent ? Number(matched.idEvent) || String(matched.idEvent).trim() : undefined;
    const fixtureId = rawEventId ?? prev?.fixtureId;

    const dataPartit =
      (matched ? sanitizeEventDate(matched.dateEventLocal ?? matched.dateEvent) : undefined) ??
      prev?.dataPartit;

    const horaPartit =
      (matched ? sanitizeEventTime(matched.strTimeLocal ?? matched.strTime) : undefined) ??
      prev?.horaPartit;

    const dataInici = (matched ? parseEventKickoffISO(matched) : undefined) ?? prev?.dataInici;

    const homeTeamId = String(matched?.idHomeTeam ?? '').trim();
    const awayTeamId = String(matched?.idAwayTeam ?? '').trim();
    const homeDbTeam = (homeTeamId ? teamsById.get(homeTeamId) : undefined) ?? findTeamInDbByName(local, dbTeams.teams);
    const awayDbTeam = (awayTeamId ? teamsById.get(awayTeamId) : undefined) ?? findTeamInDbByName(visitant, dbTeams.teams);

    const localCode =
      sanitizeTeamCode(homeDbTeam?.strTeamShort) ??
      prev?.localCode ??
      (matched ? deriveFallbackTeamCode(local) : undefined);

    const visitantCode =
      sanitizeTeamCode(awayDbTeam?.strTeamShort) ??
      prev?.visitantCode ??
      (matched ? deriveFallbackTeamCode(visitant) : undefined);

    const metadata = {
      ...(localCode !== undefined ? { localCode } : {}),
      ...(visitantCode !== undefined ? { visitantCode } : {}),
      ...(dataPartit !== undefined ? { dataPartit } : {}),
      ...(horaPartit !== undefined ? { horaPartit } : {}),
      ...(fixtureId !== undefined ? { fixtureId } : {}),
      ...(dataInici !== undefined ? { dataInici } : {}),
    };

    const statusUpper = typeof matched?.strStatus === 'string' ? matched.strStatus.trim().toUpperCase() : '';
    const homeGoals =
      matched?.intHomeScore !== null && matched?.intHomeScore !== undefined && matched?.intHomeScore !== ''
        ? Number(matched.intHomeScore)
        : Number.NaN;
    const awayGoals =
      matched?.intAwayScore !== null && matched?.intAwayScore !== undefined && matched?.intAwayScore !== ''
        ? Number(matched.intAwayScore)
        : Number.NaN;

    const isFinished =
      FINISHED_STATUSES.has(statusUpper) &&
      Number.isInteger(homeGoals) &&
      homeGoals >= 0 &&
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
    await persistJson(RESULTATS_PATH, 'public/data/resultats.json', output, isTest);
    console.log(`Resultats processats: ${finishedCount}/15 partits finalitzats.`);
  } else {
    console.log(
      `Sense canvis nous a desar (${finishedCount}/15 partits finalitzats). No es modifica resultats.json.`
    );
  }
}

async function main() {
  const action = core.getInput('action', { required: true }).trim();
  const isTest = core.getBooleanInput('isTest');

  console.log(`Acció a realitzar: ${action} (mode test: ${isTest})`);

  switch (action) {
    case 'nova-jornada':
      await runNovaJornada(isTest);
      break;

    default:
      throw new Error(`Acció desconeguda: "${action}". Accions suportades: nova-jornada`);
  }
}

main().catch((error) => {
  core.setFailed(error.message);
});
