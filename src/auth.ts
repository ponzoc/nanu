import { useCallback, useEffect, useRef, useState } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || (window.location.hostname.endsWith('nanu-proves.pages.dev') ? 'https://nanu-api-proves.ponzoc.workers.dev' : 'https://nanu-api.ponzoc.workers.dev');
const SESSION_KEY = 'nanu_session_v1';

export interface UsuariAutenticat {
  id: number;
  correu_electronic: string;
  codi_participant: string | null;
  rols: string[];
}

export interface InvitacioPendent {
  id: number;
  correu_electronic: string;
  codi_participant: string;
  data_expiracio: string;
  tipus: 'alta' | 'restabliment';
}

export interface RespostaLlistaInvitacions {
  invitacions: InvitacioPendent[];
}

export interface UsuariAdministrable {
  id: number;
  correu_electronic: string;
  estat: 'actiu' | 'desactivat' | 'pendent' | 'bloquejat';
  correu_verificat: number;
  codi_participant: string;
  estat_participant: 'actiu' | 'inactiu' | 'baixa';
  estat_totp: 'actiu' | 'pendent' | null;
  rols: string;
}

export interface RespostaLlistaUsuaris {
  usuaris: UsuariAdministrable[];
}

export interface TemporadaGestio {
  id: number;
  nom: string;
  activa: number;
  participants_actius?: number;
  total_jornades?: number;
  historic_nom?: string | null;
}

export interface JornadaGestio {
  id: number;
  temporada_id: number;
  temporada: string;
  numero_jornada: number;
  data_jornada: string;
  data_limit_apostes: string;
  estat: 'creada' | 'publicada' | 'en_joc' | 'finalitzada';
  total_apostes?: number;
  lligues_json?: string;
  partits_json?: string;
}

export interface PartitGestio {
  numero: number;
  idLeague: number;
  local: string;
  visitant: string;
}

export interface JornadaAposta {
  id: number;
  temporada: string;
  numeroJornada: number;
  dataJornada: string;
  dataLimitApostes: string;
  estat: 'creada' | 'publicada' | 'en_joc' | 'finalitzada';
  partits: PartitGestio[];
  signes: string[] | null;
}

export interface RespostaLlistaTemporades {
  temporades: TemporadaGestio[];
}

export interface RespostaLlistaJornades {
  jornades: JornadaGestio[];
}

export interface ResultatPartitGestio {
  numero: number;
  local: string;
  visitant: string;
  signe: string;
  fixtureId?: number;
  dataInici?: string;
  strStatus?: string;
  intHomeScore: number | null;
  intAwayScore: number | null;
}

export interface ResultatsJornadaGestio {
  publicat: boolean;
  finalitzada?: boolean;
  temporadaId?: number;
  numeroJornada?: number;
  dataJornada: string;
  dataActualitzacio: string;
  partits: ResultatPartitGestio[];
}



export interface RespostaInvitacio {
  invitacio_creada: true;
  correu_electronic: string;
  codi_participant: string;
  codi_invitacio: string;
  caduca: string;
  tipus?: 'alta' | 'restabliment';
  instruccio?: string;
}

export interface RespostaIniciActivacio {
  activacio_iniciada: true;
  activation_token: string;
  expires_in: number;
  secret_totp: string;
  otpauth_uri: string;
  instruccio: string;
}

export interface RespostaRegeneracioCodisRecuperacio {
  codis_recuperacio: string[];
  instruccio: string;
}

export interface RespostaVerificacioActivacio {
  compte_activat: true;
  correu_verificat: true;
  segon_factor_activat: true;
  codis_recuperacio: string[];
  instruccio: string;
}

interface SessioEmmagatzemada {
  token: string;
  expires_at: string;
}

interface RespostaSessio {
  autenticat: true;
  usuari: UsuariAutenticat;
}

interface RespostaLogin {
  requereix_totp: true;
  challenge_token: string;
  expires_in: number;
}

interface RespostaTOTP {
  autenticat: true;
  token: string;
  token_type: 'Bearer';
  expires_at: string;
  expires_in: number;
}

export class ErrorAutenticacio extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ErrorAutenticacio';
    this.status = status;
  }
}

async function peticioJSON<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  let response: Response;
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      cache: 'no-store',
      headers,
    });
  } catch {
    throw new Error("No s'ha pogut connectar amb el servidor. Comprova la connexió i torna-ho a provar.");
  }

  let dades: unknown = null;
  try {
    dades = await response.json();
  } catch {
    // La resposta pot no contenir JSON.
  }

  if (!response.ok) {
    const missatge =
      typeof dades === 'object' && dades !== null && 'error' in dades &&
      typeof dades.error === 'string'
        ? dades.error
        : "No s'ha pogut completar l'operació.";
    throw new ErrorAutenticacio(missatge, response.status);
  }

  return dades as T;
}

function llegirSessioEmmagatzemada(): SessioEmmagatzemada | null {
  try {
    const valor = sessionStorage.getItem(SESSION_KEY);
    if (!valor) return null;

    const sessio: unknown = JSON.parse(valor);
    if (
      typeof sessio !== 'object' || sessio === null ||
      !('token' in sessio) || typeof sessio.token !== 'string' ||
      !('expires_at' in sessio) || typeof sessio.expires_at !== 'string' ||
      !Number.isFinite(Date.parse(sessio.expires_at)) ||
      Date.parse(sessio.expires_at) <= Date.now()
    ) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }

    return { token: sessio.token, expires_at: sessio.expires_at };
  } catch {
    return null;
  }
}

function desarSessio(sessio: SessioEmmagatzemada): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessio));
  } catch {
    throw new Error("El navegador no permet desar la sessió en aquesta pestanya. Revisa la configuració d'emmagatzematge i torna-ho a provar.");
  }
}

function eliminarSessioEmmagatzemada(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // La sessió en memòria també s'elimina encara que l'emmagatzematge no estigui disponible.
  }
}

export function useAutenticacio() {
  const tokenRef = useRef<string | null>(null);
  const expiracioRef = useRef<string | null>(null);
  const [estat, setEstat] = useState<'comprovant' | 'anonim' | 'autenticat'>('comprovant');
  const [usuari, setUsuari] = useState<UsuariAutenticat | null>(null);

  const esborrarSessio = useCallback(() => {
    tokenRef.current = null;
    expiracioRef.current = null;
    eliminarSessioEmmagatzemada();
    setUsuari(null);
    setEstat('anonim');
  }, []);

  const obtenirUsuari = useCallback(async (token: string): Promise<UsuariAutenticat> => {
    const resposta = await peticioJSON<RespostaSessio>('/auth/session', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resposta.autenticat || !resposta.usuari) {
      throw new Error('La sessió no és vàlida.');
    }
    return resposta.usuari;
  }, []);

  useEffect(() => {
    let cancel·lat = false;

    async function validarSessioInicial() {
      const sessio = llegirSessioEmmagatzemada();
      if (!sessio) {
        setEstat('anonim');
        return;
      }

      tokenRef.current = sessio.token;
      expiracioRef.current = sessio.expires_at;

      try {
        const usuariActual = await obtenirUsuari(sessio.token);
        if (cancel·lat) return;
        setUsuari(usuariActual);
        setEstat('autenticat');
      } catch {
        if (cancel·lat) return;
        esborrarSessio();
      }
    }

    void validarSessioInicial();
    return () => {
      cancel·lat = true;
    };
  }, [esborrarSessio, obtenirUsuari]);

  useEffect(() => {
    if (estat !== 'autenticat') return;

    let comprovacioEnCurs = false;

    async function comprovarSessioActiva() {
      if (comprovacioEnCurs) return;
      const token = tokenRef.current;
      const expiracio = expiracioRef.current;

      if (!token || (expiracio && Date.parse(expiracio) <= Date.now())) {
        esborrarSessio();
        return;
      }

      comprovacioEnCurs = true;
      try {
        const usuariActual = await obtenirUsuari(token);
        setUsuari(usuariActual);
      } catch {
        esborrarSessio();
      } finally {
        comprovacioEnCurs = false;
      }
    }

    function gestionarVisibilitat() {
      if (document.visibilityState === 'visible') void comprovarSessioActiva();
    }

    const interval = window.setInterval(() => void comprovarSessioActiva(), 5 * 60_000);
    document.addEventListener('visibilitychange', gestionarVisibilitat);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', gestionarVisibilitat);
    };
  }, [estat, esborrarSessio, obtenirUsuari]);

  const iniciarLogin = useCallback(async (
    correu: string,
    contrasenya: string
  ): Promise<RespostaLogin> => {
    return peticioJSON<RespostaLogin>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        correu_electronic: correu.trim().toLowerCase(),
        contrasenya,
      }),
    });
  }, []);

  const verificarTOTP = useCallback(async (
    repte: string,
    codi: string
  ): Promise<void> => {
    const resposta = await peticioJSON<RespostaTOTP>('/auth/totp/verify', {
      method: 'POST',
      body: JSON.stringify({ challenge_token: repte, codi }),
    });

    desarSessio({ token: resposta.token, expires_at: resposta.expires_at });
    tokenRef.current = resposta.token;
    expiracioRef.current = resposta.expires_at;

    try {
      const usuariActual = await obtenirUsuari(resposta.token);
      setUsuari(usuariActual);
      setEstat('autenticat');
    } catch (error) {
      esborrarSessio();
      throw error;
    }
  }, [esborrarSessio, obtenirUsuari]);

  const crearInvitacio = useCallback(async (
    correu: string,
    codiParticipant: string
  ): Promise<RespostaInvitacio> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");

    return peticioJSON<RespostaInvitacio>('/auth/invitations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        correu_electronic: correu.trim().toLowerCase(),
        codi_participant: codiParticipant.trim().toUpperCase(),
      }),
    });
  }, []);

  const llistarInvitacions = useCallback(async (): Promise<RespostaLlistaInvitacions> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON<RespostaLlistaInvitacions>('/auth/invitations', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
  }, []);

  const eliminarInvitacio = useCallback(async (id: number): Promise<void> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    await peticioJSON<{ invitacio_eliminada: true }>(`/auth/invitations?id=${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  }, []);


  const llistarUsuaris = useCallback(async (): Promise<RespostaLlistaUsuaris> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON<RespostaLlistaUsuaris>('/auth/admin/users', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
  }, []);

  const canviarEstatUsuari = useCallback(async (id: number, estat: 'actiu' | 'desactivat'): Promise<void> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    await peticioJSON('/auth/admin/users/status', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ usuari_id: id, estat }),
    });
  }, []);

  const canviarCodiParticipant = useCallback(async (id: number, codiParticipant: string): Promise<void> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    await peticioJSON('/auth/admin/users/code', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ usuari_id: id, codi_participant: codiParticipant }),
    });
  }, []);

  const canviarCorreuUsuari = useCallback(async (id: number, correu: string): Promise<void> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    await peticioJSON('/auth/admin/users/email', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ usuari_id: id, correu_electronic: correu.trim().toLowerCase() }),
    });
  }, []);

  const restablirAccesUsuari = useCallback(async (id: number): Promise<RespostaInvitacio> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON<RespostaInvitacio>('/auth/admin/users/reset', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ usuari_id: id }),
    });
  }, []);

  const eliminarCompteUsuari = useCallback(async (id: number, codi: string): Promise<void> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    await peticioJSON('/auth/admin/users/delete', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ usuari_id: id, codi }),
    });
  }, []);

  const llistarTemporades = useCallback(async (): Promise<RespostaLlistaTemporades> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON<RespostaLlistaTemporades>('/auth/admin/temporades', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
  }, []);

  const llegirAposta = useCallback(async (): Promise<{ jornada: JornadaAposta | null }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON('/auth/aposta', {
      method: 'GET', headers: { Authorization: `Bearer ${token}` },
    });
  }, []);

  const desarAposta = useCallback(async (signes: string[]): Promise<{ aposta_desar: true; signes: string[] }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON('/auth/aposta', {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ signes }),
    });
  }, []);

  const crearTemporada = useCallback(async (nom: string, ranquingHistoric: unknown): Promise<{ temporada: TemporadaGestio }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON('/auth/admin/temporades', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ nom, ranquing_historic: ranquingHistoric }),
    });
  }, []);

  const canviarNomTemporada = useCallback(async (temporadaId: number, nom: string): Promise<void> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    await peticioJSON('/auth/admin/temporades/nom', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ temporada_id: temporadaId, nom }),
    });
  }, []);

  const llistarJornades = useCallback(async (): Promise<RespostaLlistaJornades> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON<RespostaLlistaJornades>('/auth/admin/jornades', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
  }, []);

  const crearJornada = useCallback(async (dades: {
    temporada_id: number;
    data_jornada: string;
    data_limit_apostes: string;
    lligues: number[];
    partits: PartitGestio[];
  }): Promise<{ jornada: JornadaGestio }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON('/auth/admin/jornades', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(dades),
    });
  }, []);

  const editarJornada = useCallback(async (id: number, dades: {
    data_jornada: string; data_limit_apostes: string; lligues: number[]; partits: PartitGestio[];
  }): Promise<{ jornada_actualitzada: true; apostes_afectades: number }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON(`/auth/admin/jornades/${id}/editar`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(dades),
    });
  }, []);

  const llistarResultatsJornada = useCallback(async (id: number): Promise<{ resultats: ResultatsJornadaGestio }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON(`/auth/admin/jornades/${id}/resultats`, {
      method: 'GET', headers: { Authorization: `Bearer ${token}` },
    });
  }, []);

  const desarResultatsJornada = useCallback(async (id: number, resultats: ResultatsJornadaGestio): Promise<{ resultats_desar: true; sincronitzacio_fitxer: boolean; avis_sincronitzacio: string | null; dataActualitzacio: string }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON(`/auth/admin/jornades/${id}/resultats`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ resultats }),
    });
  }, []);

  const eliminarJornada = useCallback(async (id: number, codi: string): Promise<{ jornada_eliminada: true }> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON(`/auth/admin/jornades/${id}/eliminar`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ codi }),
    });
  }, []);

  const iniciarActivacio = useCallback(async (
    codiInvitacio: string,
    correu: string,
    contrasenya: string
  ): Promise<RespostaIniciActivacio> => {
    return peticioJSON<RespostaIniciActivacio>('/auth/activate/start', {
      method: 'POST',
      body: JSON.stringify({
        codi_invitacio: codiInvitacio,
        correu_electronic: correu.trim().toLowerCase(),
        contrasenya,
      }),
    });
  }, []);

  const canviarContrasenya = useCallback(async (contrasenya: string, codi: string): Promise<void> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    await peticioJSON<{ contrasenya_actualitzada: true }>('/auth/password/change', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ contrasenya, codi }),
    });
    esborrarSessio();
  }, [esborrarSessio]);

  const regenerarCodisRecuperacio = useCallback(async (codi: string): Promise<RespostaRegeneracioCodisRecuperacio> => {
    const token = tokenRef.current;
    if (!token) throw new Error("La sessió no és vàlida. Torna a iniciar sessió.");
    return peticioJSON<RespostaRegeneracioCodisRecuperacio>('/auth/recovery-codes/regenerate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ codi }),
    });
  }, []);

  const verificarActivacio = useCallback(async (
    activationToken: string,
    codi: string
  ): Promise<RespostaVerificacioActivacio> => {
    return peticioJSON<RespostaVerificacioActivacio>('/auth/activate/verify', {
      method: 'POST',
      body: JSON.stringify({ activation_token: activationToken, codi }),
    });
  }, []);

  const tancarSessio = useCallback(async (): Promise<void> => {
    const token = tokenRef.current;
    esborrarSessio();

    if (!token) return;

    try {
      await peticioJSON<{ sessio_tancada: boolean }>('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // El token local ja s'ha eliminat; si el servidor no respon, la sessió caducarà igualment.
    }
  }, [esborrarSessio]);

  return {
    estat,
    usuari,
    iniciarLogin,
    verificarTOTP,
    crearInvitacio,
    llistarInvitacions,
    eliminarInvitacio,
    llistarUsuaris,
    canviarEstatUsuari,
    canviarCodiParticipant,
    canviarCorreuUsuari,
    restablirAccesUsuari,
    eliminarCompteUsuari,
    iniciarActivacio,
    verificarActivacio,
    regenerarCodisRecuperacio,
    canviarContrasenya,
    llistarTemporades,
    llegirAposta,
    desarAposta,
    crearTemporada,
    canviarNomTemporada,
    llistarJornades,
    crearJornada,
    editarJornada,
    llistarResultatsJornada,
    desarResultatsJornada,
    eliminarJornada,
    tancarSessio,
  };
}
