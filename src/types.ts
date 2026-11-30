export type SigneQuiniela = '1' | 'X' | '2';

export interface Partit {
  numero: number; // 1..15
  local: string;
  visitant: string;
}

export interface ApostaPersona {
  nom: string;
  signes: string[]; // 0..13: '1'|'X'|'2', 14: 'G-G' (ex. '2-4')
}

export interface JornadaEnJoc {
  numeroJornada: number;
  dataJornada: string; // DD/MM/YYYY
  partits: Partit[]; // 15 elements
  apostes: ApostaPersona[]; // 14 elements
}

export interface ResultatPartit {
  numero: number;
  local: string;
  visitant: string;
  signe: string;
}

export interface ResultatsJornada {
  publicat: boolean;
  dataJornada: string; // DD/MM/YYYY
  dataActualitzacio: string;
  partits: ResultatPartit[];
}

export interface ParticipantRanquing {
  nom: string;
  premis: number; // Import en euros
  jornades: Record<string, number>; // Clau: "J1", "J2", ...
}

export interface RanquingData {
  participants: ParticipantRanquing[];
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };
