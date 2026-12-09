import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '@actions/core';

//const API_BASE_URL = 'https://www.thesportsdb.com/api/v1/json/123/';
const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
//const RESULTATS_PATH = resolve('public/data/resultats.json');
//const RANQUING_PATH = resolve('public/data/ranquing.json');

try {
  // Llegir input de l'acció a executar (és obligatori)
  const action = core.getInput('action', { required: true });
  // Llegir input booleà (retorna true o false)
  const isTest = core.getBooleanInput('isTest');
	
  console.log(`----- ACCIÓ: ${action} ( MODE TEST: ${isTest} ) -----`);

  function parseDateUTC(dataJornada) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataJornada);
    if (!match) return null;
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      return null;
    }
    return date;
  }
	
  async function main() {
	  const jornadaRaw = JSON.parse(await readFile(JORNADA_PATH, 'utf8'));
	  const dataJornada = typeof jornadaRaw.dataJornada === 'string' ? jornadaRaw.dataJornada.trim() : '';
      const baseDate = parseDateUTC(dataJornada);

	  console.log(`- baseDate: ${baseDate}`);
  }
} catch (error) {
  core.setFailed(error.message);
}
