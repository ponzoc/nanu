export type SigneQuiniela = '1' | 'X' | '2';

export interface Partit {
  numero: number; // 1..15
  local: string;
  visitant: string;
  idLeague?: number;
  dataInici?: string;
}

export interface ApostaPersona {
  nom: string;
  signes: string[]; // 0..13: '1'|'X'|'2', 14: 'G-G' (ex. '2-4')
}

export interface JornadaEnJoc {
  numeroJornada: number;
  dataJornada: string; // DD/MM/YYYY
  lligues?: number[];
  temporada?: string;
  temporadaId?: number;
  dataLimitApostes?: string;
  estat?: 'creada' | 'publicada' | 'en_joc' | 'finalitzada';
  partits: Partit[]; // 15 elements
  apostes: ApostaPersona[]; // nombre variable de participants
}

export interface ResultatPartit {
  numero: number;
  local: string;
  visitant: string;
  localCode?: string;
  visitantCode?: string;
  signe: string;
  fixtureId?: number;
  dataInici?: string;
  senseInformacio?: boolean;
  strStatus?: string;
  intHomeScore?: number;
  intAwayScore?: number;
}

export interface ResultatsJornada {
  publicat: boolean;
  finalitzada?: boolean;
  dataJornada: string; // DD/MM/YYYY
  dataActualitzacio: string;
  partits: ResultatPartit[];
}

export interface RanquingParticipant {
  nom: string;
  premis: number;
  jornades: number[];
  punts: number;
}

export interface RanquingData {
  dataActualitzacio?: string;
  temporadaId?: number;
  temporada?: string;
  numeroJornada?: number;
  participants: RanquingParticipant[];
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };
