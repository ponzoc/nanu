import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '@actions/core';

const API_BASE_URL = 'https://www.thesportsdb.com/api/v1/json/123';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
const RESULTATS_FILE_INPUT = core.getInput('resultatsFile').trim();
const RESULTATS_FILE = ['resultats.json', 'resultats-prova-temporal.json'].includes(RESULTATS_FILE_INPUT)
  ? RESULTATS_FILE_INPUT
  : 'resultats-prova-temporal.json';
const RESULTATS_PATH = resolve('public/data', RESULTATS_FILE);
const CLOUDFLARE_ACCOUNT_ID = 'bc35bb9ee93beeed8d0273769a2c3194';
const CLOUDFLARE_D1_DATABASE_ID = '15c8e178-1552-46a3-814e-99e20a9bb5cc';
const RANQUING_PATH = resolve('public/data/ranquing.json');
const DB_LEAGUES_PATH = resolve('public/data/dbLeagues.json');
const DB_TEAMS_PATH = resolve('public/data/dbTeams.json');

// FT=Final Time, AET=After Extra Time, PEN=After Penalty, AWD=Technical Loss, WO=WalkOver
const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN', 'AP', 'AWD', 'WO']);
const VALID_SIGNES_1_14 = new Set(['1', 'X', '2']);
const PLENO_15_REGEX = /^\d{1,2}-\d{1,2}$/;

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

const FEMALE_TOKENS = new Set(['femenino', 'femeni', 'women', 'cff', 'gloriosas']);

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

function normalizeStatus(rawStatus) {
  if (typeof rawStatus !== 'string') return 'NS';
  const cleaned = sanitizeText(rawStatus, 15).toUpperCase();
  return cleaned.length > 0 ? cleaned : 'NS';
}

function normalizeScore(rawScore, strStatus) {
  if (strStatus === 'NS' || rawScore === null || rawScore === undefined || rawScore === '') {
    return 0;
  }
  const parsed = Number(rawScore);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function isFinishedStatus(strStatus) {
  return typeof strStatus === 'string' && FINISHED_STATUSES.has(strStatus.trim().toUpperCase());
}

async function consultarD1(sql, params = []) {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error('Falta el secret CLOUDFLARE_API_TOKEN a GitHub Actions.');

  const response = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' + CLOUDFLARE_ACCOUNT_ID +
      '/d1/database/' + CLOUDFLARE_D1_DATABASE_ID + '/query',
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sql, params: params.map((value) => String(value)) }),
      signal: AbortSignal.timeout(20000),
    }
  );

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Cloudflare D1 ha retornat una resposta que no és JSON.');
  }

  const resultat = Array.isArray(payload?.result) ? payload.result[0] : null;
  if (!response.ok || payload?.success !== true || resultat?.success !== true) {
    const detall = (payload?.errors || []).map((e) => e.message).filter(Boolean).join('; ');
    throw new Error('No s’ha pogut consultar D1 (' + response.status + '): ' + (detall || 'error desconegut'));
  }

  return Array.isArray(resultat.results) ? resultat.results : [];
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
    console.log(`\n[INFO][TEST] Contingut que s'hauria escrit a ${relativeLabel}:`);
    console.log(serialized);
    return;
  }
  await writeFile(filePath, serialized, 'utf8');
  console.log(`[INFO] Fitxer ${relativeLabel} actualitzat correctament.`);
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

function hasFemaleMarker(tokens) {
  return tokens.some((t) => FEMALE_TOKENS.has(t));
}

function teamsMatch(expectedName, candidateNames = []) {
  const targetTokens = tokenizeTeamName(expectedName);
  if (targetTokens.length === 0) return false;
  const targetIsFemale = hasFemaleMarker(targetTokens);

  for (const rawCandidate of candidateNames) {
    if (!rawCandidate) continue;
    const variants = String(rawCandidate).split(',');
    for (const variant of variants) {
      const candidateTokens = tokenizeTeamName(variant);
      if (candidateTokens.length === 0) continue;

      // Evita creuar equips masculins amb femenins (ex: "Valencia" vs "Valencia Femenino")
      if (targetIsFemale !== hasFemaleMarker(candidateTokens)) {
        continue;
      }

      const targetInsideCandidate = targetTokens.every((t) => candidateTokens.includes(t));
      const candidateInsideTarget = candidateTokens.every((t) => targetTokens.includes(t));
      if (targetInsideCandidate || candidateInsideTarget) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Cerca un equip dins de dbTeams.json a partir del seu nom a jornadaEnJoc.json.
 */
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
    const rawTs = event.strTimestamp.trim().replace(' ', 'T');
    const isoCandidate = rawTs.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(rawTs) ? rawTs : `${rawTs}Z`;
    if (!Number.isNaN(Date.parse(isoCandidate))) {
      return new Date(isoCandidate).toISOString();
    }
  }
  return undefined;
}

/**
 * Petició GET a TheSportsDB v1 amb control de rate-limit (màx 10 peticions/minut).
 */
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
    console.warn(`[WARN] Límit de peticions per minut assolit (HTTP 429) a (${label}). S'ajorna la resta.`);
    return null;
  }

  if (!response.ok) {
    throw new Error(`[ERROR] Error HTTP ${response.status} en consultar TheSportsDB (${label}).`);
  }

  return response.json();
}

/**
 * Sincronitza els equips de les lligues actives (teamsList a dbLeagues.json) amb dbTeams.json.
 * Si algun equip no existeix a dbTeams.json, el consulta a lookupteam.php i l'afegeix.
 */
async function syncMissingTeams({ leagueIds, dbLeagues, dbTeams, isTest }) {
  const existingTeamIds = new Set(
    dbTeams.teams.map((t) => String(t?.idTeam ?? '').trim()).filter(Boolean)
  );
  const missingTeamIds = new Set();

  for (const leagueId of leagueIds) {
    const leagueObj = dbLeagues.leagues.find((l) => String(l?.idLeague ?? '').trim() === leagueId);
    if (!leagueObj) {
      console.warn(`[WARN] La lliga amb id "${leagueId}" no s'ha trobat a dbLeagues.json.`);
      continue;
    }

    const teamsList = Array.isArray(leagueObj.teamsList) ? leagueObj.teamsList : [];
    for (const rawTeamId of teamsList) {
      const teamIdStr = String(rawTeamId).trim();
      if (teamIdStr && !existingTeamIds.has(teamIdStr)) {
        missingTeamIds.add(teamIdStr);
      }
    }
  }

  if (missingTeamIds.size === 0) {
    console.log('[INFO] Tots els equips de les lligues en joc ja existeixen a dbTeams.json.');
    return { addedCount: 0, apiCalls: 0 };
  }

  console.log(`[INFO] S'han trobat ${missingTeamIds.size} equips pendents d'afegir a dbTeams.json.`);
  let addedCount = 0;
  let apiCalls = 0;

  for (const teamId of missingTeamIds) {
    apiCalls += 1;
    const payload = await fetchSportsDbV1({
      endpoint: 'lookupteam.php',
      params: { id: teamId },
      label: `lookupteam id=${teamId}`,
    });

    if (payload === null) {
      break;
    }

    const apiTeam = Array.isArray(payload?.teams) ? payload.teams[0] : null;
    if (!apiTeam) {
      console.warn(`[ERROR] No s'ha trobat informació a TheSportsDB per a l'equip id=${teamId}.`);
      continue;
    }

    const newTeamEntry = {
      idTeam: sanitizeText(String(apiTeam.idTeam ?? teamId), 20),
      strTeam: sanitizeText(apiTeam.strTeam, 80),
      strTeamAlternate: sanitizeText(apiTeam.strTeamAlternate, 120),
      strTeamShort: sanitizeTeamCode(apiTeam.strTeamShort) ?? deriveFallbackTeamCode(apiTeam.strTeam) ?? '',
      strBadge: sanitizeUrl(apiTeam.strBadge),
      strLogo: sanitizeUrl(apiTeam.strLogo),
    };

    dbTeams.teams.push(newTeamEntry);
    existingTeamIds.add(newTeamEntry.idTeam);
    addedCount += 1;
    console.log(`[INFO] + Equip afegit: ${newTeamEntry.idTeam} = ${newTeamEntry.strTeam}`);
  }

  if (addedCount > 0) {
    await persistJson(DB_TEAMS_PATH, 'public/data/dbTeams.json', dbTeams, isTest);
  }

  return { addedCount, apiCalls };
}

async function loadPreviousState(dataJornada, expectedPartits, temporadaId, numeroJornada) {
  const saved = new Map();
  let rawPrevious = null;

  try {
    rawPrevious = await readJsonFile(RESULTATS_PATH, null);
    if (!rawPrevious || rawPrevious?.dataJornada !== dataJornada || !Array.isArray(rawPrevious?.partits) ||
        (temporadaId !== undefined && Number(rawPrevious?.temporadaId) !== Number(temporadaId)) ||
        (numeroJornada !== undefined && Number(rawPrevious?.numeroJornada) !== Number(numeroJornada))) {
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

      const localCode = sanitizeTeamCode(item?.localCode);
      const visitantCode = sanitizeTeamCode(item?.visitantCode);
      const strStatus = typeof item?.strStatus === 'string' ? normalizeStatus(item.strStatus) : undefined;
      const intHomeScore =
        typeof item?.intHomeScore === 'number' && Number.isInteger(item.intHomeScore) && item.intHomeScore >= 0
          ? item.intHomeScore
          : undefined;
      const intAwayScore =
        typeof item?.intAwayScore === 'number' && Number.isInteger(item.intAwayScore) && item.intAwayScore >= 0
          ? item.intAwayScore
          : undefined;

      saved.set(numero, {
        signe,
        ...(fixtureId !== undefined ? { fixtureId } : {}),
        ...(dataInici !== undefined ? { dataInici } : {}),
        ...(localCode !== undefined ? { localCode } : {}),
        ...(visitantCode !== undefined ? { visitantCode } : {}),
        ...(strStatus !== undefined ? { strStatus } : {}),
        ...(intHomeScore !== undefined ? { intHomeScore } : {}),
        ...(intAwayScore !== undefined ? { intAwayScore } : {}),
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
  if (Number(rawPrevious.temporadaId ?? 0) !== Number(nextOutput.temporadaId ?? 0)) return true;
  if (Number(rawPrevious.numeroJornada ?? 0) !== Number(nextOutput.numeroJornada ?? 0)) return true;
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
      String(prev.fixtureId ?? '') !== String(curr.fixtureId ?? '') ||
      prev.dataInici !== curr.dataInici ||
      prev.strStatus !== curr.strStatus ||
      prev.intHomeScore !== curr.intHomeScore ||
      prev.intAwayScore !== curr.intAwayScore ||
      Boolean(prev.senseInformacio) !== Boolean(curr.senseInformacio)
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

async function syncRanquing({ jornadaRaw, numeroJornada, partits, isTest }) {
  const ranquingRaw = await readJsonFile(RANQUING_PATH, { participants: [] });
  if (!Array.isArray(ranquingRaw.participants)) {
    ranquingRaw.participants = [];
  }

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
    console.log('[INFO] Sense canvis nous a desar a ranquing.json.');
    return;
  }

  const nextRanquing = {
    ...(typeof ranquingRaw.nom_temporada === 'string' ? { nom_temporada: ranquingRaw.nom_temporada } : {}),
    dataActualitzacio: new Date().toISOString(),
    participants: updatedParticipants,
  };

  await persistJson(RANQUING_PATH, 'public/data/ranquing.json', nextRanquing, isTest);
}

/**
 * Acció "nova-jornada":
 * 1. Llegeix la jornada més recent no finalitzada de la temporada activa a D1.
 * 2. Consulta eventsnext.php sempre amb l'idTeam de l'equip local.
 * 3. Accepta un event només si idHomeTeam, idAwayTeam i idLeague coincideixen exactament.
 * 4. Desa fixtureId i dataInici a jornada_resultats de D1 i al fitxer de resultats de proves.
 */
async function runNovaJornada(isTest) {
  const sqlJornada = [
    'SELECT j.id, j.temporada_id, t.nom AS temporada, j.numero_jornada,',
    'j.data_jornada, j.lligues_json, j.partits_json, j.estat_cicle',
    'FROM jornades j JOIN temporades t ON t.id = j.temporada_id',
    "WHERE t.activa = 1 AND j.estat_cicle IN ('creada', 'publicada', 'en_joc')",
    'ORDER BY j.numero_jornada DESC LIMIT 1',
  ].join(' ');
  const jornades = await consultarD1(sqlJornada);
  const jornada = jornades[0];

  if (!jornada) {
    console.log('[INFO] No hi ha cap jornada pendent de processar a la temporada activa de D1.');
    return;
  }

  let lligues;
  let partitsConfigurats;
  try {
    lligues = JSON.parse(jornada.lligues_json);
    partitsConfigurats = JSON.parse(jornada.partits_json);
  } catch {
    throw new Error('La configuració de la jornada ' + jornada.numero_jornada + ' desada a D1 no és JSON vàlid.');
  }

  const dataJornada = typeof jornada.data_jornada === 'string' ? jornada.data_jornada.trim() : '';
  const baseDate = parseDateUTC(dataJornada);
  const numeroJornada = Number(jornada.numero_jornada);
  if (!baseDate || !Number.isInteger(numeroJornada) || numeroJornada < 1 ||
      !Array.isArray(lligues) || !Array.isArray(partitsConfigurats) || partitsConfigurats.length !== 15) {
    throw new Error('La jornada activa de D1 no té una data, temporada, lligues o 15 partits vàlids.');
  }

  const numeros = new Set(partitsConfigurats.map((p) => Number(p?.numero)));
  if (numeros.size !== 15 || [...numeros].some((n) => !Number.isInteger(n) || n < 1 || n > 15)) {
    throw new Error('La jornada de D1 no conté els números de partit de l’1 al 15 sense duplicats.');
  }

  const jornadaRaw = {
    id: Number(jornada.id),
    temporadaId: Number(jornada.temporada_id),
    temporada: jornada.temporada,
    numeroJornada,
    dataJornada,
    lligues,
    partits: [...partitsConfigurats].sort((a, b) => Number(a.numero) - Number(b.numero)),
  };

  const dbLeagues = await readJsonFile(DB_LEAGUES_PATH, { leagues: [] });
  const dbTeams = await readJsonFile(DB_TEAMS_PATH, { teams: [] });
  if (!Array.isArray(dbLeagues.leagues)) dbLeagues.leagues = [];
  if (!Array.isArray(dbTeams.teams)) dbTeams.teams = [];

  const leagueIds = parseLeagueIds({ lligues: jornadaRaw.lligues });
  const leagueIdsSet = new Set(leagueIds);

  const { apiCalls: teamApiCalls } = await syncMissingTeams({
    leagueIds,
    dbLeagues,
    dbTeams,
    isTest,
  });

  const teamsById = new Map();
  for (const team of dbTeams.teams) {
    const id = String(team?.idTeam ?? '').trim();
    if (id) teamsById.set(id, team);
  }

  const filesD1 = await consultarD1(
    'SELECT partits_json, publicat, data_actualitzacio FROM jornada_resultats WHERE jornada_id = ? LIMIT 1',
    [jornadaRaw.id]
  );

  let rawPrevious = null;
  const previousState = new Map();
  if (filesD1.length > 0) {
    try {
      rawPrevious = JSON.parse(filesD1[0].partits_json);
      if (Array.isArray(rawPrevious) && rawPrevious.length === 15) {
        for (const item of rawPrevious) {
          const numero = Number(item?.numero);
          const configurat = jornadaRaw.partits.find((p) => Number(p.numero) === numero);
          if (!configurat ||
              sanitizeText(item.local, 60) !== sanitizeText(configurat.local, 60) ||
              sanitizeText(item.visitant, 60) !== sanitizeText(configurat.visitant, 60)) continue;
          previousState.set(numero, item);
        }
      } else {
        rawPrevious = null;
      }
    } catch {
      rawPrevious = null;
    }
  }

  const jornadaDates = [-1, 0, 1].map((offset) => formatDateISO(baseDate, offset));
  const jornadaDatesSet = new Set(jornadaDates);
  const candidateEvents = [];
  const queriedLocalTeamIds = new Set();
  let eventApiCalls = 0;
  let totalReceivedCount = 0;
  let pendingMatchesCount = 0;
  let rateLimitHit = false;

  for (const partit of jornadaRaw.partits) {
    const numero = Number(partit.numero);
    const prev = previousState.get(numero);
    const hasCompleteInitialData = prev &&
      prev.fixtureId !== undefined && String(prev.fixtureId).trim() !== '' &&
      Boolean(prev.dataInici) &&
      prev.strStatus !== undefined &&
      prev.intHomeScore !== undefined &&
      prev.intAwayScore !== undefined;

    if (prev?._manualitzat === true || (prev?.signe && prev.signe !== '-') || hasCompleteInitialData) {
      continue;
    }

    pendingMatchesCount += 1;
    if (rateLimitHit) continue;

    const local = sanitizeText(partit.local, 60);
    const visitant = sanitizeText(partit.visitant, 60);
    const localTeamDb = findTeamInDbByName(local, dbTeams.teams);
    const awayTeamDb = findTeamInDbByName(visitant, dbTeams.teams);

    if (!localTeamDb?.idTeam) {
      console.warn('[WARN][Partit ' + numero + ']: L’equip local "' + local + '" no existeix a dbTeams.json. No es consulta l’equip visitant com a alternativa.');
      continue;
    }
    if (!awayTeamDb?.idTeam) {
      console.warn('[WARN][Partit ' + numero + ']: L’equip visitant "' + visitant + '" no existeix a dbTeams.json.');
      continue;
    }

    const localTeamId = String(localTeamDb.idTeam).trim();
    if (queriedLocalTeamIds.has(localTeamId)) continue;
    queriedLocalTeamIds.add(localTeamId);

    eventApiCalls += 1;
    const payload = await fetchSportsDbV1({
      endpoint: 'eventsnext.php',
      params: { id: localTeamId },
      label: 'eventsnext id=' + localTeamId + ' (equip local del partit ' + numero + ': ' + local + ' vs ' + visitant + ')',
    });

    if (payload === null) {
      rateLimitHit = true;
      continue;
    }

    const events = Array.isArray(payload?.events) ? payload.events : [];
    totalReceivedCount += events.length;

    for (const event of events) {
      const eventDate = String(event?.dateEvent ?? '').trim();
      if (!eventDate || !jornadaDatesSet.has(eventDate)) continue;

      const eventLeagueId = String(event?.idLeague ?? '').trim();
      if (!leagueIdsSet.has(eventLeagueId)) continue;

      if (!event?.idEvent) continue;
      candidateEvents.push(event);
    }
  }

  const findMatchingEvent = (partit) => {
    const localTeamDb = findTeamInDbByName(partit.local, dbTeams.teams);
    const awayTeamDb = findTeamInDbByName(partit.visitant, dbTeams.teams);
    if (!localTeamDb?.idTeam || !awayTeamDb?.idTeam) return undefined;

    const expectedHomeId = String(localTeamDb.idTeam).trim();
    const expectedAwayId = String(awayTeamDb.idTeam).trim();
    const expectedLeagueId = String(partit.idLeague ?? '').trim();

    return candidateEvents.find((event) =>
      String(event?.idEvent ?? '').trim() !== '' &&
      String(event?.idHomeTeam ?? '').trim() === expectedHomeId &&
      String(event?.idAwayTeam ?? '').trim() === expectedAwayId &&
      String(event?.idLeague ?? '').trim() === expectedLeagueId
    );
  };

  console.log('[INFO] Jornada D1: ' + jornadaRaw.temporada + ' · J' + numeroJornada + ' · id=' + jornadaRaw.id + ' · estat=' + jornada.estat_cicle);
  console.log('[INFO] Dates de la jornada (-1, 0, +1): ' + jornadaDates.join(', '));
  console.log('[INFO] Partits pendents: ' + pendingMatchesCount + ' · Peticions API (equips: ' + teamApiCalls + ', eventsnext: ' + eventApiCalls + ') · Events rebuts: ' + totalReceivedCount + ' · Events candidats: ' + candidateEvents.length);

  let finishedCount = 0;
  const partits = jornadaRaw.partits.map((partit) => {
    const numero = Number(partit.numero);
    const local = sanitizeText(partit.local, 60);
    const visitant = sanitizeText(partit.visitant, 60);
    const prev = previousState.get(numero);
    const matched = findMatchingEvent(partit);

    if (matched) {
      console.log('[MATCH][Partit ' + numero + '] idEvent=' + matched.idEvent + ' · ' +
        matched.idHomeTeam + ' vs ' + matched.idAwayTeam + ' · ' +
        matched.strHomeTeam + ' vs ' + matched.strAwayTeam);
    } else if (!prev?.fixtureId) {
      console.warn('[SENSE INFORMACIÓ][Partit ' + numero + '] No s’ha trobat cap event amb idHomeTeam/idAwayTeam/idLeague coincidents: ' + local + ' vs ' + visitant);
    }

    const rawEventId = matched?.idEvent
      ? (Number(matched.idEvent) || String(matched.idEvent).trim())
      : undefined;
    const fixtureId = rawEventId ?? prev?.fixtureId;
    const dataInici = (matched ? parseEventKickoffISO(matched) : undefined) ?? prev?.dataInici;

    const homeTeamId = String(matched?.idHomeTeam ?? '').trim();
    const awayTeamId = String(matched?.idAwayTeam ?? '').trim();
    const homeDbTeam = (homeTeamId ? teamsById.get(homeTeamId) : undefined) ?? findTeamInDbByName(local, dbTeams.teams);
    const awayDbTeam = (awayTeamId ? teamsById.get(awayTeamId) : undefined) ?? findTeamInDbByName(visitant, dbTeams.teams);

    const localCode = sanitizeTeamCode(homeDbTeam?.strTeamShort) ?? prev?.localCode;
    const visitantCode = sanitizeTeamCode(awayDbTeam?.strTeamShort) ?? prev?.visitantCode;
    const strStatus = matched ? normalizeStatus(matched.strStatus) : (prev?.strStatus ?? 'NS');
    const intHomeScore = matched
      ? normalizeScore(matched.intHomeScore, strStatus)
      : (prev?.intHomeScore ?? null);
    const intAwayScore = matched
      ? normalizeScore(matched.intAwayScore, strStatus)
      : (prev?.intAwayScore ?? null);

    const apiFinished = Boolean(matched) && isFinishedStatus(strStatus) &&
      matched.intHomeScore !== null && matched.intHomeScore !== undefined && matched.intHomeScore !== '' &&
      matched.intAwayScore !== null && matched.intAwayScore !== undefined && matched.intAwayScore !== '';

    let signe = prev?.signe && prev.signe !== '-' ? prev.signe : '-';
    if (apiFinished) {
      signe = computeSigne(numero, intHomeScore, intAwayScore);
    }
    if (signe !== '-') finishedCount += 1;

    return {
      numero,
      local,
      visitant,
      ...(localCode ? { localCode } : {}),
      ...(visitantCode ? { visitantCode } : {}),
      ...(fixtureId !== undefined ? { fixtureId } : {}),
      ...(dataInici ? { dataInici } : {}),
      signe,
      strStatus,
      intHomeScore,
      intAwayScore,
      senseInformacio: !fixtureId,
      ...(prev?._manualitzat === true ? { _manualitzat: true } : {}),
    };
  });

  const output = {
    publicat: finishedCount > 0,
    finalitzada: false,
    dataJornada,
    temporadaId: jornadaRaw.temporadaId,
    numeroJornada,
    dataActualitzacio: new Date().toISOString(),
    partits,
  };

  const d1Changed = !rawPrevious || hasMeaningfulChanges(
    { publicat: Number(filesD1[0]?.publicat) === 1, dataJornada, temporadaId: jornadaRaw.temporadaId, numeroJornada, partits: rawPrevious },
    output
  );

  if (d1Changed && !isTest) {
    await consultarD1(
      'INSERT INTO jornada_resultats (jornada_id, partits_json, publicat, data_actualitzacio) VALUES (?, ?, ?, ?) ON CONFLICT(jornada_id) DO UPDATE SET partits_json = excluded.partits_json, publicat = excluded.publicat, data_actualitzacio = excluded.data_actualitzacio',
      [jornadaRaw.id, JSON.stringify(partits), finishedCount > 0 ? 1 : 0, output.dataActualitzacio]
    );
    console.log('[INFO] Identificadors i horaris desats a jornada_resultats de D1.');
  } else if (isTest) {
    console.log('[INFO][TEST] No s’ha modificat D1.');
  } else {
    console.log('[INFO] D1 ja conté les dades actualitzades; no cal modificar-les.');
  }

  const rawFile = await readJsonFile(RESULTATS_PATH, null);
  if (hasMeaningfulChanges(rawFile, output)) {
    await persistJson(RESULTATS_PATH, 'public/data/' + RESULTATS_FILE, output, isTest);
  } else {
    console.log('[INFO] El fitxer ' + RESULTATS_FILE + ' ja conté les dades actualitzades.');
  }

  console.log('[INFO] Partits amb resultat final: ' + finishedCount + '/15.');
}

/**
 * Acció "actualitza-resultats":
 * 1. Llegeix resultats.json i jornadaEnJoc.json.
 * 2. Consulta lookupevent.php?id={fixtureId} només per als partits que NO han finalitzat
 *    (segons strStatus) i que ja han arribat a la seva hora d'inici (nowMs >= Date.parse(dataInici)),
 *    o bé que encara no tenen dataInici informada.
 * 3. Si el partit s'ha ajornat o encara no ha començat, actualitza dataInici (si l'API retorna una nova hora),
 *    strStatus, intHomeScore i intAwayScore mantenint signe: "-". Quan finalitza, actualitza també la clau signe.
 * 4. Desa resultats.json (amb dataActualitzacio) i sincronitza ranquing.json (excepte si isTest és true).
 */
async function runActualitzaResultats(isTest) {
  const jornades = await consultarD1([
    'SELECT j.id, j.temporada_id, t.nom AS temporada, j.numero_jornada,',
    'j.data_jornada, j.lligues_json, j.partits_json, j.estat_cicle',
    'FROM jornades j JOIN temporades t ON t.id = j.temporada_id',
    "WHERE t.activa = 1 AND j.estat_cicle IN ('publicada', 'en_joc')",
    'ORDER BY j.numero_jornada DESC LIMIT 1',
  ].join(' '));
  const jornada = jornades[0];
  if (!jornada) {
    console.log('[INFO] No hi ha cap jornada publicada o en joc a la temporada activa de D1.');
    return;
  }

  let configurats;
  let lligues;
  try {
    configurats = JSON.parse(jornada.partits_json);
    lligues = JSON.parse(jornada.lligues_json);
  } catch {
    throw new Error('La configuració de la jornada activa de D1 no és JSON vàlida.');
  }
  if (!Array.isArray(configurats) || configurats.length !== 15 || !Array.isArray(lligues)) {
    throw new Error('La jornada activa de D1 no conté 15 partits i les lligues esperades.');
  }

  const jornadaRaw = {
    id: Number(jornada.id),
    temporadaId: Number(jornada.temporada_id),
    temporada: jornada.temporada,
    numeroJornada: Number(jornada.numero_jornada),
    dataJornada: jornada.data_jornada,
    lligues,
    partits: configurats,
  };

  const filesD1 = await consultarD1(
    'SELECT partits_json, publicat, data_actualitzacio FROM jornada_resultats WHERE jornada_id = ? LIMIT 1',
    [jornadaRaw.id]
  );
  if (!filesD1.length) {
    console.log('[INFO] La jornada encara no té identificadors d’events a D1. Executa nova-jornada primer.');
    return;
  }

  let resultatsRaw;
  try {
    resultatsRaw = JSON.parse(filesD1[0].partits_json);
  } catch {
    throw new Error('Els resultats desats a D1 no són JSON vàlids.');
  }
  if (!Array.isArray(resultatsRaw) || resultatsRaw.length !== 15) {
    throw new Error('D1 no conté els 15 partits de la jornada activa.');
  }

  const mapaConfigurats = new Map(configurats.map((p) => [Number(p.numero), p]));
  const ara = Date.now();
  let apiCalls = 0;
  let skippedNotStartedCount = 0;
  let rateLimitHit = false;
  let finishedCount = 0;
  const updatedPartits = [];

  for (const partit of resultatsRaw) {
    const numero = Number(partit?.numero);
    const configurat = mapaConfigurats.get(numero);
    if (!configurat ||
        sanitizeText(partit.local, 60) !== sanitizeText(configurat.local, 60) ||
        sanitizeText(partit.visitant, 60) !== sanitizeText(configurat.visitant, 60)) {
      throw new Error('Els resultats de D1 no coincideixen amb els partits configurats de la jornada.');
    }

    const currentStatus = normalizeStatus(partit?.strStatus);
    const currentSigne = typeof partit?.signe === 'string' ? partit.signe.trim().toUpperCase() : '-';
    const alreadyFinished = isFinishedStatus(currentStatus) && isValidSavedSigne(numero, currentSigne);

    if (alreadyFinished || partit?._manualitzat === true) {
      if (alreadyFinished) finishedCount += 1;
      updatedPartits.push(partit);
      continue;
    }

    const fixtureId = partit?.fixtureId !== undefined && String(partit.fixtureId).trim() !== ''
      ? String(partit.fixtureId).trim()
      : null;

    if (!fixtureId) {
      console.warn('[WARN][Partit ' + numero + ']: Sense informació; no hi ha idEvent per consultar.');
      updatedPartits.push(partit);
      continue;
    }

    const kickoffMs = typeof partit?.dataInici === 'string' ? Date.parse(partit.dataInici) : Number.NaN;
    const hasStarted = Number.isNaN(kickoffMs) || ara >= kickoffMs;
    if (!hasStarted) {
      skippedNotStartedCount += 1;
      updatedPartits.push(partit);
      continue;
    }

    if (rateLimitHit) {
      updatedPartits.push(partit);
      continue;
    }

    apiCalls += 1;
    const payload = await fetchSportsDbV1({
      endpoint: 'lookupevent.php',
      params: { id: fixtureId },
      label: 'lookupevent id=' + fixtureId + ' (partit ' + numero + ': ' + partit.local + ' vs ' + partit.visitant + ')',
    });

    if (payload === null) {
      rateLimitHit = true;
      updatedPartits.push(partit);
      continue;
    }

    const apiEvent = Array.isArray(payload?.events) ? payload.events[0] : null;
    if (!apiEvent) {
      console.warn('[WARN][Partit ' + numero + ']: No s’ha trobat l’event id=' + fixtureId + ' a lookupevent.php.');
      updatedPartits.push(partit);
      continue;
    }

    const nextStatus = normalizeStatus(apiEvent.strStatus);
    const nextHomeScore = normalizeScore(apiEvent.intHomeScore, nextStatus);
    const nextAwayScore = normalizeScore(apiEvent.intAwayScore, nextStatus);
    const updatedDataInici = parseEventKickoffISO(apiEvent) ?? partit.dataInici;
    const hasValidApiScores =
      apiEvent.intHomeScore !== null && apiEvent.intHomeScore !== undefined && apiEvent.intHomeScore !== '' &&
      apiEvent.intAwayScore !== null && apiEvent.intAwayScore !== undefined && apiEvent.intAwayScore !== '';
    const isNowFinished = isFinishedStatus(nextStatus) && hasValidApiScores;
    const nextSigne = isNowFinished ? computeSigne(numero, nextHomeScore, nextAwayScore) : '-';
    if (isNowFinished) finishedCount += 1;

    updatedPartits.push({
      ...partit,
      ...(updatedDataInici ? { dataInici: updatedDataInici } : {}),
      strStatus: nextStatus,
      intHomeScore: nextHomeScore,
      intAwayScore: nextAwayScore,
      signe: nextSigne,
      senseInformacio: false,
    });
  }

  const dataActualitzacio = new Date().toISOString();
  const nextOutput = {
    publicat: finishedCount > 0,
    finalitzada: false,
    dataJornada: jornadaRaw.dataJornada,
    temporadaId: jornadaRaw.temporadaId,
    numeroJornada: jornadaRaw.numeroJornada,
    dataActualitzacio,
    partits: updatedPartits,
  };

  if (hasMeaningfulChanges(
    { publicat: Number(filesD1[0].publicat) === 1, dataJornada: jornadaRaw.dataJornada,
      temporadaId: jornadaRaw.temporadaId, numeroJornada: jornadaRaw.numeroJornada,
      partits: resultatsRaw },
    nextOutput
  )) {
    if (!isTest) {
      await consultarD1(
        'UPDATE jornada_resultats SET partits_json = ?, publicat = ?, data_actualitzacio = ? WHERE jornada_id = ?',
        [JSON.stringify(updatedPartits), finishedCount > 0 ? 1 : 0, dataActualitzacio, jornadaRaw.id]
      );
      console.log('[INFO] Resultats actualitzats a D1.');
    } else {
      console.log('[INFO][TEST] No s’ha modificat D1.');
    }

    await persistJson(RESULTATS_PATH, 'public/data/' + RESULTATS_FILE, nextOutput, isTest);
  } else {
    console.log('[INFO] Sense canvis nous als resultats de D1.');
  }

  console.log('[INFO] Consultes lookupevent.php: ' + apiCalls +
    ' · Pendents d’inici omesos: ' + skippedNotStartedCount +
    ' · Partits finalitzats: ' + finishedCount + '/' + updatedPartits.length);
}

async function runDesarResultatsManuals(isTest) {
  const payload = core.getInput('payload', { required: true }).trim();
  const resultatsFile = core.getInput('resultatsFile', { required: true }).trim();
  let dades;
  try { dades = JSON.parse(payload); }
  catch { throw new Error('El contingut rebut per desar els resultats no és JSON vàlid.'); }

  const fitxersPermesos = {
    'resultats.json': { path: resolve('public/data/resultats.json'), label: 'public/data/resultats.json' },
    'resultats-prova-temporal.json': {
      path: resolve('public/data/resultats-prova-temporal.json'),
      label: 'public/data/resultats-prova-temporal.json',
    },
  };
  const destinacio = fitxersPermesos[resultatsFile];
  if (!destinacio) throw new Error('El fitxer de resultats indicat no està autoritzat.');

  const resultatsRaw = await readJsonFile(destinacio.path);
  if (!Array.isArray(dades?.partits) || dades.partits.length !== 15 ||
      !Array.isArray(resultatsRaw?.partits) || resultatsRaw.partits.length !== 15 ||
      dades.dataJornada !== resultatsRaw.dataJornada ||
      !Number.isInteger(Number(dades.temporadaId)) || Number(dades.temporadaId) <= 0 ||
      !Number.isInteger(Number(dades.numeroJornada)) || Number(dades.numeroJornada) <= 0) {
    throw new Error('Els resultats rebuts no corresponen al fitxer de resultats actiu.');
  }

  const actualsByNumero = new Map(resultatsRaw.partits.map((p, idx) => [Number(p.numero ?? idx + 1), p]));
  const resultatsByNumero = new Map();
  for (const raw of dades.partits) {
    const numero = Number(raw?.numero);
    const actual = actualsByNumero.get(numero);
    if (!Number.isInteger(numero) || numero < 1 || numero > 15 || resultatsByNumero.has(numero) ||
        !actual || sanitizeText(raw.local, 60) !== sanitizeText(actual.local, 60) ||
        sanitizeText(raw.visitant, 60) !== sanitizeText(actual.visitant, 60)) {
      throw new Error('La llista de resultats no coincideix amb els 15 partits del fitxer actiu.');
    }

    const estat = normalizeStatus(raw.strStatus);
    const local = raw.intHomeScore;
    const visitant = raw.intAwayScore;
    if (!(local === null || (Number.isInteger(local) && local >= 0 && local <= 99)) ||
        !(visitant === null || (Number.isInteger(visitant) && visitant >= 0 && visitant <= 99))) {
      throw new Error(`El marcador del partit ${numero} no és vàlid.`);
    }

    resultatsByNumero.set(numero, {
      ...actual,
      ...raw,
      numero,
      local: actual.local,
      visitant: actual.visitant,
      strStatus: estat,
      intHomeScore: local,
      intAwayScore: visitant,
      signe: isFinishedStatus(estat) && Number.isInteger(local) && Number.isInteger(visitant)
        ? computeSigne(numero, local, visitant)
        : '-',
    });
  }

  if (resultatsByNumero.size !== 15) throw new Error('Cal incloure els 15 partits, sense duplicats.');

  const output = {
    ...resultatsRaw,
    ...dades,
    temporadaId: Number(dades.temporadaId),
    numeroJornada: Number(dades.numeroJornada),
    publicat: true,
    dataActualitzacio: new Date().toISOString(),
    partits: [...resultatsByNumero.values()].sort((a, b) => a.numero - b.numero),
  };
  await persistJson(destinacio.path, destinacio.label, output, isTest);
  console.log("[INFO] Resultats manuals desats. No s'ha modificat el rànquing antic.");
}

async function main() {
  const action = core.getInput('action', { required: true }).trim();
  const isTest = core.getBooleanInput('isTest');

  console.log(`[INFO] Acció rebuda: ${action} (test: ${isTest})`);

  switch (action) {
    case 'nova-jornada':
      await runNovaJornada(isTest);
      break;

    case 'actualitza-resultats':
      await runActualitzaResultats(isTest);
      break;

    case 'desar-resultats-manuals':
      await runDesarResultatsManuals(isTest);
      break;

    default:
      throw new Error(`[ERROR] Acció desconeguda: "${action}". Accions suportades: nova-jornada, actualitza-resultats`);
  }
}

main().catch((error) => {
  core.setFailed(error.message);
});
