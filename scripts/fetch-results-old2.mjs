import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const API_BASE_URL = 'https://www.loteriasyapuestas.es/servicios/buscadorSorteos';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
const RESULTATS_PATH = resolve('public/data/resultats.json');

const SIGNES_1_14 = new Set(['1', 'X', '2']);
const PLENO_15_REGEX = /^(?:\d{1,2}|M)-(?:\d{1,2}|M)$/;

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'es-ES,es;q=0.9,ca;q=0.8',
  Referer: 'https://www.loteriasyapuestas.es/es/la-quiniela',
};

function sanitizeText(value, maxLength = 60) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

function toYYYYMMDD(dataJornada) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataJornada);
  if (!match) return null;
  const [, day, month, year] = match;
  return `${year}${month}${day}`;
}

function normalizeSigne(rawSigne) {
  if (typeof rawSigne !== 'string') return '';
  return rawSigne.replace(/\s+/g, '').toUpperCase();
}

function parsePartits(rawPartidos) {
  if (!Array.isArray(rawPartidos) || rawPartidos.length !== 15) {
    return null;
  }

  const partits = [];

  for (let i = 0; i < 15; i++) {
    const item = rawPartidos[i];
    if (typeof item !== 'object' || item === null) return null;

    const numero = i + 1;
    const local = sanitizeText(item.local, 60);
    const visitant = sanitizeText(item.visitante, 60);
    const signe = normalizeSigne(item.signo);

    if (!local || !visitant || !signe) return null;

    if (numero < 15) {
      if (!SIGNES_1_14.has(signe)) return null;
    } else if (!PLENO_15_REGEX.test(signe)) {
      return null;
    }

    partits.push({ numero, local, visitant, signe });
  }

  return partits;
}

async function main() {
  const jornadaRaw = JSON.parse(await readFile(JORNADA_PATH, 'utf8'));
  const dataJornada = typeof jornadaRaw.dataJornada === 'string' ? jornadaRaw.dataJornada.trim() : '';
  const yyyymmdd = toYYYYMMDD(dataJornada);

  if (!yyyymmdd) {
    throw new Error('dataJornada invàlida a jornadaEnJoc.json (format esperat: DD/MM/YYYY).');
  }

  const url = new URL(API_BASE_URL);
  url.searchParams.set('game_id', 'LAQU');
  url.searchParams.set('celebrados', 'true');
  url.searchParams.set('fechaInicioInclusiva', yyyymmdd);
  url.searchParams.set('fechaFinInclusiva', yyyymmdd);

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: BROWSER_HEADERS,
  });

  const contentType = response.headers.get('content-type') ?? '';
  console.log(`HTTP ${response.status} | Content-Type: ${contentType}`);

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} en consultar buscadorSorteos.`);
  }

  if (!contentType.includes('application/json')) {
    throw new Error("L'API no ha retornat JSON (possible bloqueig WAF/HTML).");
  }

  const payload = await response.json();
  console.log(`Sorteigs trobats: ${Array.isArray(payload) ? payload.length : 0}`);

  const sorteig = Array.isArray(payload) && payload.length > 0 ? payload[0] : null;
  if (sorteig && Array.isArray(sorteig.partidos)) {
    const informats = sorteig.partidos.filter((p) => typeof p?.signo === 'string' && p.signo.trim() !== '').length;
    console.log(`Partits amb signe informat: ${informats}/${sorteig.partidos.length}`);
  }

  const partits = sorteig ? parsePartits(sorteig.partidos) : null;

  if (!partits) {
    const notPublished = {
      publicat: false,
      dataJornada,
      dataActualitzacio: new Date().toISOString(),
      partits: [],
    };
    await writeFile(RESULTATS_PATH, `${JSON.stringify(notPublished, null, 2)}\n`, 'utf8');
    console.log(`Resultats encara no disponibles per a ${dataJornada} (${yyyymmdd}).`);
    return;
  }

  const output = {
    publicat: true,
    dataJornada,
    dataActualitzacio: new Date().toISOString(),
    partits,
  };

  await writeFile(RESULTATS_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Resultats actualitzats correctament per a ${dataJornada}.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
