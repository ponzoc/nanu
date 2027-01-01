import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import logoTactica from './img/logo-tactica.svg';
import loginNanu from './img/login-nanu.svg';
import logoutNanu from './img/logout-nanu.svg';
import { JornadaTab } from './components/JornadaTab';
import { ApostaTab } from './components/ApostaTab';
import { RanquingTab } from './components/RanquingTab';
import { GraficPosTab } from './components/GraficPosTab';
import { AccesPrivat } from './components/AccesPrivat';
import { AreaPrivada } from './components/AreaPrivada';
import { GestioTab } from './components/GestioTab';
import { ActivacioCompte } from './components/ActivacioCompte';
import { useAutenticacio } from './auth';
import type { JornadaEnJoc, RanquingData, ResultatsJornada, ValidationResult } from './types';
import { validateJornadaEnJoc, validateRanquing, validateResultats } from './validation';

type TabId = 'jornada' | 'ranquing' | 'grafic-pos' | 'aposta' | 'privada' | 'gestio';
type Vista = 'publica' | 'login';

const CLAU_INVITACIO_ACTIVACIO = 'nanu_activation_invitation_v1';
const CLAU_REPTE_ACTIVACIO = 'nanu_activation_challenge_v1';
const CLAU_CODIS_ACTIVACIO = 'nanu_activation_recovery_codes_v1';

interface DadesActivacioEnllac {
  codiInvitacio: string;
  correu: string;
}

interface AsyncState<T> {
  loading: boolean;
  data: T | null;
  error: string | null;
}


const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ||
  (window.location.hostname.endsWith('nanu-proves.pages.dev')
    ? 'https://nanu-api-proves.ponzoc.workers.dev'
    : 'https://nanu-api.ponzoc.workers.dev');

async function fetchRanquingPublic(signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/public/ranquing`, { signal, cache: "no-store", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Error HTTP ${response.status} en consultar el rànquing públic.`);
  return response.json();
}
async function fetchJornadaPublica(signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/public/jornada`, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Error HTTP ${response.status} en consultar la jornada pública.`);
  return response.json();
}

function actualitzarJornadaPublica(
  resultat: PromiseSettledResult<unknown>,
  setJornada: Dispatch<SetStateAction<AsyncState<JornadaEnJoc>>>,
  setResultats: Dispatch<SetStateAction<AsyncState<ResultatsJornada>>>
) {
  if (resultat.status === 'rejected') {
    const missatge = "No s'ha pogut consultar la jornada pública a D1.";
    setJornada(anterior => ({ loading: false, data: anterior.data, error: anterior.data ? null : missatge }));
    setResultats(anterior => ({ loading: false, data: anterior.data, error: anterior.data ? null : missatge }));
    return;
  }
  const dades = resultat.value;
  if (typeof dades !== 'object' || dades === null || !('jornada' in dades) || !('resultats' in dades)) {
    const missatge = "La resposta de la jornada pública no té un format vàlid.";
    setJornada(anterior => ({ loading: false, data: anterior.data, error: anterior.data ? null : missatge }));
    setResultats(anterior => ({ loading: false, data: anterior.data, error: anterior.data ? null : missatge }));
    return;
  }
  const resposta = dades as { jornada: unknown | null; resultats: unknown | null };
  if (resposta.jornada === null) {
    setJornada({ loading: false, data: null, error: null });
    setResultats({ loading: false, data: null, error: null });
    return;
  }
  const jornadaValidada = validateJornadaEnJoc(resposta.jornada);
  if (jornadaValidada.ok) setJornada({ loading: false, data: jornadaValidada.data, error: null });
  else setJornada(anterior => ({ loading: false, data: anterior.data, error: anterior.data ? null : jornadaValidada.error }));

  if (resposta.resultats === null) setResultats({ loading: false, data: null, error: null });
  else {
    const resultatsValidats = validateResultats(resposta.resultats);
    if (resultatsValidats.ok) setResultats({ loading: false, data: resultatsValidats.data, error: null });
    else setResultats(anterior => ({ loading: false, data: anterior.data, error: anterior.data ? null : resultatsValidats.error }));
  }
}

function actualitzarEstat<T>(
  resultat: PromiseSettledResult<unknown>,
  validar: (valor: unknown) => ValidationResult<T>,
  setEstat: Dispatch<SetStateAction<AsyncState<T>>>,
  missatgeError: string
) {
  if (resultat.status === 'fulfilled') {
    const validacio = validar(resultat.value);
    if (validacio.ok) {
      setEstat({ loading: false, data: validacio.data, error: null });
    } else {
      setEstat((anterior) => ({
        loading: false,
        data: anterior.data,
        error: anterior.data ? null : validacio.error,
      }));
    }
    return;
  }

  setEstat((anterior) => ({
    loading: false,
    data: anterior.data,
    error: anterior.data ? null : missatgeError,
  }));
}

export default function App() {
  const [dadesActivacio, setDadesActivacio] = useState<DadesActivacioEnllac | null>(null);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#activar?')) {
      const params = new URLSearchParams(hash.slice('#activar?'.length));
      const dades = {
        codiInvitacio: params.get('codi') ?? '',
        correu: params.get('correu') ?? '',
      };
      // Retira el token de la invitació de l'adreça abans de fer cap petició.
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (dades.codiInvitacio && dades.correu) {
        try {
          sessionStorage.setItem(CLAU_INVITACIO_ACTIVACIO, JSON.stringify(dades));
        } catch {
          // La pantalla continua funcionant mentre aquesta pestanya romangui oberta.
        }
        setDadesActivacio(dades);
        return;
      }
    }

    // Recupera el flux si s'ha recarregat la pàgina dins de la mateixa pestanya.
    try {
      const guardades = sessionStorage.getItem(CLAU_INVITACIO_ACTIVACIO);
      if (!guardades) return;
      const dades = JSON.parse(guardades) as DadesActivacioEnllac;
      if (dades.codiInvitacio && dades.correu) setDadesActivacio(dades);
      else sessionStorage.removeItem(CLAU_INVITACIO_ACTIVACIO);
    } catch {
      sessionStorage.removeItem(CLAU_INVITACIO_ACTIVACIO);
    }
  }, []);
  const [activeTab, setActiveTab] = useState<TabId>('jornada');
  const [vista, setVista] = useState<Vista>('publica');
  const autenticacio = useAutenticacio();

  const [jornadaState, setJornadaState] = useState<AsyncState<JornadaEnJoc>>({
    loading: true,
    data: null,
    error: null,
  });
  const [resultatsState, setResultatsState] = useState<AsyncState<ResultatsJornada>>({
    loading: true,
    data: null,
    error: null,
  });
  const [ranquingState, setRanquingState] = useState<AsyncState<RanquingData>>({
    loading: true,
    data: null,
    error: null,
  });
  const [darreraActualitzacio, setDarreraActualitzacio] = useState<Date | null>(null);

  useEffect(() => {
    let enCurs = false;
    let controladorActiu: AbortController | null = null;

    async function carregarDades() {
      if (document.visibilityState !== 'visible' || enCurs) return;

      enCurs = true;
      const controlador = new AbortController();
      controladorActiu = controlador;

      const [jornadaRes, ranquingRes] = await Promise.allSettled([
        fetchJornadaPublica(controlador.signal),
        fetchRanquingPublic(controlador.signal),
      ]);

      if (!controlador.signal.aborted) {
        actualitzarJornadaPublica(jornadaRes, setJornadaState, setResultatsState);
        actualitzarEstat(ranquingRes, validateRanquing, setRanquingState,
          "No s'ha pogut consultar el rànquing públic a D1.");
        if (jornadaRes.status === 'fulfilled' || ranquingRes.status === 'fulfilled') {
          setDarreraActualitzacio(new Date());
        }
      }

      if (controladorActiu === controlador) controladorActiu = null;
      enCurs = false;
    }

    function gestionarVisibilitat() {
      if (document.visibilityState === 'visible') void carregarDades();
    }

    void carregarDades();
    const interval = window.setInterval(() => void carregarDades(), 30_000);
    document.addEventListener('visibilitychange', gestionarVisibilitat);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', gestionarVisibilitat);
      controladorActiu?.abort();
    };
  }, []);

  useEffect(() => {
    if (autenticacio.estat === 'autenticat' && vista === 'login') {
      setVista('publica');
      setActiveTab('aposta');
    }
    if (autenticacio.estat === 'anonim' && (activeTab === 'aposta' || activeTab === 'privada' || activeTab === 'gestio')) {
      setActiveTab('jornada');
    }
    if (autenticacio.estat === 'autenticat' && !autenticacio.usuari?.rols.includes('administrador') && activeTab === 'gestio') {
      setActiveTab('jornada');
    }
  }, [autenticacio.estat, vista, activeTab]);

  async function sortir() {
    await autenticacio.tancarSessio();
    setVista('publica');
    setActiveTab('jornada');
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="logo-slot" aria-label="Logo NANU">
          <img src={logoTactica} alt="" width={76} height={76} aria-hidden="true" className="logo-svg" />
        </div>
        <div className="header-titles">
          <h1>NANU</h1>
          <p className="subtitle">No acertamos ni una</p>
        </div>
        <div className="header-account">
        {autenticacio.estat === 'autenticat' ? (
          <>
          <span className="header-user-label">
          {autenticacio.usuari?.correu_electronic}
          </span>
          <button type="button" className="header-image-button" onClick={() => void sortir()} aria-label="Tancar sessió" title="Tancar sessió">
            <img src={logoutNanu} alt="Tancar sessió" />
          </button>
          </>
        ) : (
          <button type="button" className="header-image-button" onClick={() => setVista('login')} disabled={autenticacio.estat === 'comprovant'} aria-label="Accedir a l'àrea privada" title="Accedir a l'àrea privada">
            <img src={loginNanu} alt="" />
          </button>
        )}
      </div>
      </header>

      {dadesActivacio ? (
        <ActivacioCompte
          codiInvitacio={dadesActivacio.codiInvitacio}
          correu={dadesActivacio.correu}
          iniciarActivacio={autenticacio.iniciarActivacio}
          verificarActivacio={autenticacio.verificarActivacio}
          anarALogin={() => {
            try {
              sessionStorage.removeItem(CLAU_INVITACIO_ACTIVACIO);
              sessionStorage.removeItem(CLAU_REPTE_ACTIVACIO);
              sessionStorage.removeItem(CLAU_CODIS_ACTIVACIO);
            } catch {}
            setDadesActivacio(null);
            setVista('login');
          }}
        />
      ) : vista === 'publica' && (
        <>
          <nav className="tabs" role="tablist" aria-label="Seccions de l'aplicació">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'jornada'}
              className={`tab-btn ${activeTab === 'jornada' ? 'active' : ''}`}
              onClick={() => setActiveTab('jornada')}
            >
              Jornada
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ranquing'}
              className={`tab-btn ${activeTab === 'ranquing' ? 'active' : ''}`}
              onClick={() => setActiveTab('ranquing')}
            >
              Rànquing
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'grafic-pos'}
              className={`tab-btn ${activeTab === 'grafic-pos' ? 'active' : ''}`}
              onClick={() => setActiveTab('grafic-pos')}
            >
              Progrés
            </button>
            {autenticacio.estat === 'autenticat' && autenticacio.usuari && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'aposta'}
                className={`tab-btn ${activeTab === 'aposta' ? 'active' : ''}`}
                onClick={() => setActiveTab('aposta')}
              >
                {autenticacio.usuari.codi_participant || 'Aposta'}
              </button>
            )}
            {autenticacio.estat === 'autenticat' && autenticacio.usuari && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'privada'}
                className={`tab-btn ${activeTab === 'privada' ? 'active' : ''}`}
                onClick={() => setActiveTab('privada')}
              >
                El meu compte
              </button>
            )}
            {autenticacio.estat === 'autenticat' && autenticacio.usuari?.rols.includes('administrador') && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'gestio'}
                className={`tab-btn ${activeTab === 'gestio' ? 'active' : ''}`}
                onClick={() => setActiveTab('gestio')}
              >
                Gestió
              </button>
            )}
          </nav>

          <main className="tab-panel" role="tabpanel">
            {activeTab === 'jornada' && (
              <JornadaTab
                loading={jornadaState.loading}
                data={jornadaState.data}
                resultats={resultatsState.data}
                resultatsError={resultatsState.error}
                error={jornadaState.error}
              />
            )}

            {activeTab === 'ranquing' && (
              <RanquingTab
                loading={ranquingState.loading || jornadaState.loading}
                data={jornadaState.data}
                ranquing={ranquingState.data}
                resultats={resultatsState.data}
                error={ranquingState.error ?? jornadaState.error}
              />
            )}

            {activeTab === 'grafic-pos' && (
              <GraficPosTab
                loading={ranquingState.loading}
                data={jornadaState.data}
                ranquing={ranquingState.data}
                resultats={resultatsState.data}
                error={ranquingState.error}
              />
            )}
            {activeTab === 'aposta' && autenticacio.estat === 'autenticat' && autenticacio.usuari && (
              <ApostaTab
                codiParticipant={autenticacio.usuari.codi_participant || ''}
                llegirAposta={autenticacio.llegirAposta}
                desarAposta={autenticacio.desarAposta}
              />
            )}
            {activeTab === 'privada' && autenticacio.estat === 'autenticat' && autenticacio.usuari && (
              <AreaPrivada
                usuari={autenticacio.usuari}
                crearInvitacio={autenticacio.crearInvitacio}
                llistarInvitacions={autenticacio.llistarInvitacions}
                eliminarInvitacio={autenticacio.eliminarInvitacio}
                llistarUsuaris={autenticacio.llistarUsuaris}
                canviarEstatUsuari={autenticacio.canviarEstatUsuari}
                canviarCodiParticipant={autenticacio.canviarCodiParticipant}
                canviarCorreuUsuari={autenticacio.canviarCorreuUsuari}
                restablirAccesUsuari={autenticacio.restablirAccesUsuari}
                eliminarCompteUsuari={autenticacio.eliminarCompteUsuari}
                regenerarCodisRecuperacio={autenticacio.regenerarCodisRecuperacio}
                canviarContrasenya={autenticacio.canviarContrasenya}
              />
            )}
            {activeTab === 'gestio' && autenticacio.estat === 'autenticat' && autenticacio.usuari?.rols.includes('administrador') && (
              <GestioTab
                llistarTemporades={autenticacio.llistarTemporades}
                crearTemporada={autenticacio.crearTemporada}
                canviarNomTemporada={autenticacio.canviarNomTemporada}
                llistarJornades={autenticacio.llistarJornades}
                crearJornada={autenticacio.crearJornada}
                editarJornada={autenticacio.editarJornada}
                eliminarJornada={autenticacio.eliminarJornada}
                llistarResultatsJornada={autenticacio.llistarResultatsJornada}
                desarResultatsJornada={autenticacio.desarResultatsJornada}
              />
            )}
          </main>
          <p className="data-refresh-note" aria-live="polite">
            Dades públiques actualitzades automàticament cada 30 segons
            {darreraActualitzacio ? ` · Darrera consulta: ${darreraActualitzacio.toLocaleTimeString('ca-ES')}` : ''}.
          </p>
        </>
      )}

      {!dadesActivacio && vista === 'login' && (
        <main className="auth-view">
          <AccesPrivat
            usuari={autenticacio.usuari}
            iniciarLogin={autenticacio.iniciarLogin}
            verificarTOTP={autenticacio.verificarTOTP}
            enrere={() => setVista('publica')}
            sortir={() => void sortir()}
          />
        </main>
      )}

    </div>
  );
}
