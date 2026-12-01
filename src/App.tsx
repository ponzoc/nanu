import { useEffect, useState } from 'react';
import { JornadaTab } from './components/JornadaTab';
import { ResultatsTab } from './components/ResultatsTab';
import { RanquingTab } from './components/RanquingTab';
import { GraficTab } from './components/GraficTab';
import { GraficPosTab } from './components/GraficPosTab';
import type { JornadaEnJoc, RanquingData, ResultatsJornada } from './types';
import { validateJornadaEnJoc, validateRanquing, validateResultats } from './validation';

type TabId = 'jornada' | 'resultats' | 'ranquing' | 'grafic' | 'grafic-pos';

interface AsyncState<T> {
  loading: boolean;
  data: T | null;
  error: string | null;
}

async function fetchJson(path: string, signal: AbortSignal): Promise<unknown> {
  const url = `${import.meta.env.BASE_URL}${path}`;
  const response = await fetch(url, { signal, cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} en carregar ${path}`);
  }
  return response.json();
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('jornada');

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

  useEffect(() => {
    const controller = new AbortController();

    async function loadAll() {
      const [jornadaRes, resultatsRes, ranquingRes] = await Promise.allSettled([
        fetchJson('data/jornadaEnJoc.json', controller.signal),
        fetchJson('data/resultats.json', controller.signal),
        fetchJson('data/ranquing.json', controller.signal),
      ]);

      if (controller.signal.aborted) return;

      if (jornadaRes.status === 'fulfilled') {
        const validated = validateJornadaEnJoc(jornadaRes.value);
        setJornadaState(
          validated.ok
            ? { loading: false, data: validated.data, error: null }
            : { loading: false, data: null, error: validated.error }
        );
      } else {
        setJornadaState({
          loading: false,
          data: null,
          error: "No s'ha pogut carregar jornadaEnJoc.json.",
        });
      }

      if (resultatsRes.status === 'fulfilled') {
        const validated = validateResultats(resultatsRes.value);
        setResultatsState(
          validated.ok
            ? { loading: false, data: validated.data, error: null }
            : { loading: false, data: null, error: validated.error }
        );
      } else {
        setResultatsState({
          loading: false,
          data: null,
          error: "No s'ha pogut carregar resultats.json.",
        });
      }

      if (ranquingRes.status === 'fulfilled') {
        const validated = validateRanquing(ranquingRes.value);
        setRanquingState(
          validated.ok
            ? { loading: false, data: validated.data, error: null }
            : { loading: false, data: null, error: validated.error }
        );
      } else {
        setRanquingState({
          loading: false,
          data: null,
          error: "No s'ha pogut carregar ranquing.json.",
        });
      }
    }

    loadAll();
    return () => controller.abort();
  }, []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="logo-slot" aria-label="Logo pilota punxada">
          {/* Espai per substituir per una imatge si es vol, amb SVG per defecte */}
          <svg
            viewBox="0 0 64 64"
            width="56"
            height="56"
            role="img"
            aria-hidden="true"
            className="logo-svg"
          >
            <path
              d="M10 42 C10 22, 24 14, 34 18 C42 21, 44 30, 54 34 C56 44, 46 52, 32 52 C18 52, 10 49, 10 42 Z"
              fill="#ffffff"
              stroke="#1f2937"
              strokeWidth="3"
            />
            <polygon points="28,26 35,30 33,38 24,38 22,30" fill="#1f2937" />
            <line x1="28" y1="26" x2="26" y2="17" stroke="#1f2937" strokeWidth="2" />
            <line x1="35" y1="30" x2="43" y2="27" stroke="#1f2937" strokeWidth="2" />
            <line x1="33" y1="38" x2="40" y2="46" stroke="#1f2937" strokeWidth="2" />
            <line x1="24" y1="38" x2="17" y2="46" stroke="#1f2937" strokeWidth="2" />
            <path d="M46 16 L54 10 M49 21 L58 19" stroke="#b31b24" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>
        <div className="header-titles">
          <h1>NANU</h1>
          <p className="subtitle">No acertamos ni una</p>
        </div>
      </header>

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
          aria-selected={activeTab === 'resultats'}
          className={`tab-btn ${activeTab === 'resultats' ? 'active' : ''}`}
          onClick={() => setActiveTab('resultats')}
        >
          Resultats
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
          aria-selected={activeTab === 'grafic'}
          className={`tab-btn ${activeTab === 'grafic' ? 'active' : ''}`}
          onClick={() => setActiveTab('grafic')}
        >
          Gràfic
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'grafic-pos'}
          className={`tab-btn ${activeTab === 'grafic-pos' ? 'active' : ''}`}
          onClick={() => setActiveTab('grafic-pos')}
        >
          Gràfic pos
        </button>
      </nav>

      <main className="tab-panel" role="tabpanel">
        {activeTab === 'jornada' && (
          <JornadaTab
            loading={jornadaState.loading}
            data={jornadaState.data}
            resultats={resultatsState.data}
            error={jornadaState.error}
          />
        )}

        {activeTab === 'resultats' && (
          <ResultatsTab
            loading={resultatsState.loading || jornadaState.loading}
            resultats={resultatsState.data}
            jornada={jornadaState.data}
            error={resultatsState.error ?? jornadaState.error}
          />
        )}

        {activeTab === 'ranquing' && (
          <RanquingTab
            loading={ranquingState.loading || jornadaState.loading}
            ranquing={ranquingState.data}
            numeroJornadaActual={jornadaState.data?.numeroJornada ?? null}
            error={ranquingState.error ?? jornadaState.error}
          />
        )}
        {activeTab === 'grafic' && (
          <GraficTab
            loading={ranquingState.loading}
            ranquing={ranquingState.data}
            error={ranquingState.error}
          />
        )}
        {activeTab === 'grafic-pos' && (
          <GraficPosTab
            loading={ranquingState.loading}
            ranquing={ranquingState.data}
            error={ranquingState.error}
          />
        )}
      </main>
    </div>
  );
}
