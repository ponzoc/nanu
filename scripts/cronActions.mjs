import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '@actions/core';

//const API_BASE_URL = 'https://www.thesportsdb.com/api/v1/json/123/';
//const JORNADA_PATH = resolve('public/data/jornadaEnJoc.json');
//const RESULTATS_PATH = resolve('public/data/resultats.json');
//const RANQUING_PATH = resolve('public/data/ranquing.json');

try {
  // Llegir input de l'acció a executar (és obligatori)
  const action = core.getInput('action', { required: true });
  // Llegir input booleà (retorna true o false)
  const isTest = core.getBooleanInput('isTest');
	
  console.log(`Acció a realitzar: ${action} ( mode test: ${isTest} )`);
  
} catch (error) {
  core.setFailed(error.message);
}