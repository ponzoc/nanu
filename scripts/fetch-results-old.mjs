import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const RSS_URL = 'https://www.loteriasyapuestas.es/es/la-quiniela/.formatoRSS';
const ALLOWED_ORIGIN = 'https://www.loteriasyapuestas.es';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
const RESULTATS_PATH = resolve('public/data/resultats.json');

const MONTHS_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function decodeHtmlEntities(text) {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html) {
  return decodeHtmlEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|li|tr|br|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function extractTag(xml, tag) {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = regex.exec(xml);
  return match ? decodeHtmlEntities(match[1]).trim() : '';
}

function matchesJornadaDate(title, dataJornada) {
  const normalizedTitle = title.toLowerCase();
  if (normalizedTitle.includes(dataJornada.toLowerCase())) {
    return true;
  }

  // També contempla el format textual habitual del RSS de Loterías (ex. "29 de noviembre de 2026")
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataJornada);
  if (!match) return false;
  const day = Number(match[1]);
  const monthName = MONTHS_ES[Number(match[2]) - 1];
  const year = match[3];
  if (!monthName) return false;

  const textualDate = `${day} de ${monthName} de ${year}`;
  const paddedTextualDate = `${match[1]} de ${monthName} de ${year}`;
  return normalizedTitle.includes(textualDate) || normalizedTitle.includes(paddedTextualDate);
}

function validateOfficialUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.origin === ALLOWED_ORIGIN ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function extractPartitsFromText(text) {
  const partits = [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const lineRegex = /^(\d{1,2})\s*[.-]?\s+(.+?)\s+(1|X|2|\d{1,2}-\d{1,2}|[012M]-[012M])$/i;

  for (const line of lines) {
    const match = lineRegex.exec(line);
    if (!match) continue;
    const numero = Number(match[1]);
    if (numero >= 1 && numero <= 15 && !partits.some((p) => p.numero === numero)) {
      partits.push({
        numero,
        partit: match[2].trim().slice(0, 100),
        signe: match[3].toUpperCase(),
      });
    }
  }
  return partits.sort((a, b) => a.numero - b.numero);
}

async function main() {
  const jornadaRaw = JSON.parse(await readFile(JORNADA_PATH, 'utf8'));
  const dataJornada = typeof jornadaRaw.dataJornada === 'string' ? jornadaRaw.dataJornada.trim() : '';

  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dataJornada)) {
    throw new Error('dataJornada invàlida a jornadaEnJoc.json');
  }

  const response = await fetch(RSS_URL, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'NANU-Quiniela-Bot/1.0' },
  });

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} en consultar el RSS oficial.`);
  }

  const xml = await response.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);

  let matchedItem = null;
  for (const itemXml of items) {
    const title = extractTag(itemXml, 'title');
    if (matchesJornadaDate(title, dataJornada)) {
      matchedItem = {
        title,
        link: validateOfficialUrl(extractTag(itemXml, 'link')),
        description: extractTag(itemXml, 'description'),
      };
      break;
    }
  }

  if (!matchedItem) {
    const notPublished = {
      publicat: false,
      dataJornada,
      titol: '',
      enllacOficial: null,
      dataActualitzacio: new Date().toISOString(),
      partits: [],
      detallText: [],
    };
    await writeFile(RESULTATS_PATH, `${JSON.stringify(notPublished, null, 2)}\n`, 'utf8');
    console.log(`Resultats encara no publicats per a ${dataJornada}.`);
    return;
  }

  const cleanText = stripTags(matchedItem.description);
  const partits = extractPartitsFromText(cleanText);
  const detallText = cleanText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 40);

  const output = {
    publicat: true,
    dataJornada,
    titol: matchedItem.title.slice(0, 200),
    enllacOficial: matchedItem.link,
    dataActualitzacio: new Date().toISOString(),
    partits,
    detallText,
  };

  await writeFile(RESULTATS_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Resultats actualitzats correctament per a ${dataJornada}.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
