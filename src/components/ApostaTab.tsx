import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JornadaAposta } from '../auth';
import { abreujarNomEquip } from '../utils/funcionsUtils';

interface ApostaTabProps {
  codiParticipant: string;
  llegirAposta: () => Promise<{ jornada: JornadaAposta | null }>;
  desarAposta: (signes: string[]) => Promise<{ aposta_desar: true; signes: string[] }>;
}

const OPCIONS = ['1', 'X', '2'] as const;
const MISSATGE_INCOMPLET = 'Emplena tots els resultats abans de guardar l\'aposta';

function calcularCompteEnrere(dataLimit: string, ara: number): string {
  const limit = Date.parse(dataLimit);
  if (!Number.isFinite(limit) || limit <= ara) return 'Termini tancat';
  const minuts = Math.floor((limit - ara) / 60000);
  const dies = Math.floor(minuts / 1440);
  const hores = Math.floor((minuts % 1440) / 60);
  const restants = minuts % 60;
  return `${dies}d ${hores}h ${restants}m`;
}

export function ApostaTab({ codiParticipant, llegirAposta, desarAposta }: ApostaTabProps) {
  const [jornada, setJornada] = useState<JornadaAposta | null>(null);
  const [carregant, setCarregant] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signes, setSignes] = useState<string[]>(Array(16).fill(''));
  const [signesDesats, setSignesDesats] = useState<string[]>(Array(16).fill(''));
  const [ara, setAra] = useState(Date.now());
  const [guardant, setGuardant] = useState(false);
  const [avis, setAvis] = useState<{ tipus: 'ok' | 'error'; text: string } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const resposta = await llegirAposta();
      setJornada(resposta.jornada);
      const carregades = resposta.jornada?.signes ? [...resposta.jornada.signes.slice(0, 14), ...(String(resposta.jornada.signes[14] || '').split('-').length === 2 ? String(resposta.jornada.signes[14]).split('-') : ['', ''])] : Array(16).fill('');
      setSignes(carregades);
      setSignesDesats(carregades);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut carregar l'aposta.");
    } finally {
      setCarregant(false);
    }
  }, [llegirAposta]);

  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => {
    const interval = window.setInterval(() => setAra(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!avis) return;
    const timeout = window.setTimeout(() => setAvis(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [avis]);

  const termini = jornada ? Date.parse(jornada.dataLimitApostes) : NaN;
  const editable = Boolean(jornada && jornada.estat === 'creada' && Number.isFinite(termini) && termini > ara);
  const compteEnrere = useMemo(
    () => jornada ? calcularCompteEnrere(jornada.dataLimitApostes, ara) : '',
    [jornada, ara]
  );

  function canviarSigne(index: number, signe: string) {
    setSignes(actuals => actuals.map((valor, i) => i === index ? signe : valor));
    setAvis(null);
  }

  function canviarGol(index: number, valor: string) {
    const digitos = valor.replace(/[^0-9]/g, '').slice(0, 1);
    setSignes(actuals => actuals.map((actual, i) => i === index ? digitos : actual));
    setAvis(null);
  }

  async function guardar() {
    if (!editable || guardant) return;
    if (signes.slice(0, 14).some(s => !OPCIONS.includes(s as typeof OPCIONS[number])) ||
        !/^\d$/.test(signes[14] || '') || !/^\d$/.test(signes[15] || '')) {
      setAvis({ tipus: 'error', text: MISSATGE_INCOMPLET });
      return;
    }
    setGuardant(true);
    setAvis(null);
    try {
      const signesDesats = [...signes.slice(0, 14), `${signes[14]}-${signes[15]}`];
      const resultat = await desarAposta(signesDesats);
      const desades = [...resultat.signes.slice(0, 14), ...String(resultat.signes[14]).split('-')];
      setSignes(desades);
      setSignesDesats(desades);
      setAvis({ tipus: 'ok', text: 'Aposta guardada correctament' });
    } catch (e) {
      setAvis({ tipus: 'error', text: "L'aposta no s'ha pogut guardar" });
    } finally {
      setGuardant(false);
    }
  }

  if (carregant) return <p className="status-msg">Carregant la teva aposta...</p>;
  if (error) return <p className="status-msg error">{error}</p>;
  if (!jornada) return <p className="status-msg">Encara no hi ha cap jornada disponible per introduir una aposta.</p>;

  return (
    <section className="quiniela-sheet" aria-label="La meva aposta">
      <div className="quiniela-banner">
        <span className="quiniela-brand">La Quiniela</span>
        <span className="quiniela-meta">
          {jornada.temporada} · J{jornada.numeroJornada} · [{compteEnrere}]
        </span>
      </div>
      {!editable && (
        <p className="bet-locked-note">
          {jornada.estat === 'creada'
            ? 'El termini per introduir o modificar l\'aposta ja s\'ha tancat.'
            : 'El termini per introduir o modificar l\'aposta ja s\'ha tancat.'}
        </p>
      )}
      <div className="table-scroll">
        <table className="quiniela-table bet-entry-table">
          <thead>
            <tr>
              <th className="col-num">#</th>
              <th className="col-match">Partit</th>
              <th className="col-result">Aposta</th>
            </tr>
          </thead>
          <tbody>
            {jornada.partits.map((partit, idx) => {
              const ple15 = partit.numero === 15;
              const local = abreujarNomEquip(partit.local);
              const visitant = abreujarNomEquip(partit.visitant);
              return (
                <tr key={partit.numero} className={ple15 ? 'pleno-15-row' : ''}>
                  <td className="col-num">{partit.numero}</td>
                  <td className="col-match" title={`${partit.local} - ${partit.visitant}`}>
                    <span className="match-full"><span className="team">{local}</span><span className="vs"> - </span><span className="team">{visitant}</span></span>
                    <span className="match-short"><span className="team">{local}</span><span className="vs"> - </span><span className="team">{visitant}</span></span>
                  </td>
                  <td className="col-result bet-entry-cell">
                    {editable ? (
                      ple15 ? (
                        <div className="pleno-entry" aria-label="Resultat exacte del Ple 15">
                          <input aria-label="Gols de l'equip local" className="pleno-digit" type="text" inputMode="numeric" pattern="[0-9]" maxLength={1} value={signes[14] || ''} onChange={e => canviarGol(14, e.target.value)} />
                          <span className="pleno-separator">-</span>
                          <input aria-label="Gols de l'equip visitant" className="pleno-digit" type="text" inputMode="numeric" pattern="[0-9]" maxLength={1} value={signes[15] || ''} onChange={e => canviarGol(15, e.target.value)} />
                        </div>
                      ) : (
                        <div className="result-boxes">
                          {OPCIONS.map(opcio => (
                            <button key={opcio} type="button" className={`sign-box result-sign-box bet-choice ${signes[idx] === opcio ? 'bet-hit' : ''}`} aria-pressed={signes[idx] === opcio} onClick={() => canviarSigne(idx, opcio)}>{opcio}</button>
                          ))}
                        </div>
                      )
                    ) : (
                      <span className={`sign-box ${ple15 ? 'sign-pleno' : ''} bet-readonly`}>
                        {ple15 ? (signesDesats[14] && signesDesats[15] ? `${signesDesats[14]}-${signesDesats[15]}` : '?') : (signesDesats[idx] || '?')}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="bet-actions">
          <button type="button" className="primary-btn" onClick={() => void guardar()} disabled={guardant}>
            {guardant ? 'Guardant...' : 'Guardar'}
          </button>
        </div>
      )}
      {avis && (
        <div className={`bet-toast ${avis.tipus === 'ok' ? 'success' : 'error'}`} role="status" aria-live="polite">
          {avis.text}
        </div>
      )}
      <span className="sr-only">Participant {codiParticipant}</span>
    </section>
  );
}
