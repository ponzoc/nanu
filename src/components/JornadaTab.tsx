import type { JornadaEnJoc, ResultatPartit, ResultatsJornada } from '../types';
import { abreujarNomEquip, isJornadaFinalitzada } from '../utils/funcionsUtils';

interface JornadaTabProps {
  loading: boolean;
  data: JornadaEnJoc | null;
  resultats: ResultatsJornada | null;
  resultatsError: string | null;
  error: string | null;
}

const OPCIONS_1X2 = ['1', 'X', '2'] as const;
const DIES_SETMANA = ['dg.', 'dl.', 'dt.', 'dc.', 'dj.', 'dv.', 'ds.'] as const;
const NOT_STARTED_STATUSES = new Set(['NS', 'TBD', 'PST', 'CANC', 'ABD']);

function formatDataInici(isoDate?: string): { data: string; hora: string } | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;

  const diaSetmana = DIES_SETMANA[date.getDay()];
  const dia = date.getDate();
  const mes = date.getMonth() + 1;
  const hores = String(date.getHours()).padStart(2, '0');
  const minuts = String(date.getMinutes()).padStart(2, '0');

  return {
    data: `${diaSetmana} ${dia}/${mes}`,
    hora: `${hores}:${minuts}h`,
  };
}

function getLiveScore(partitRes: ResultatPartit | undefined, nowMs: number): string | null {
  if (!partitRes || partitRes.signe !== '-') return null;

  const { intHomeScore, intAwayScore, strStatus, dataInici } = partitRes;
  if (typeof intHomeScore !== 'number' || typeof intAwayScore !== 'number') {
    return null;
  }

  const status = strStatus?.trim().toUpperCase();
  if (status && NOT_STARTED_STATUSES.has(status)) {
    return null;
  }

  if (!status && dataInici) {
    const kickoffMs = Date.parse(dataInici);
    if (!Number.isNaN(kickoffMs) && nowMs < kickoffMs) {
      return null;
    }
  }

  return `${intHomeScore}-${intAwayScore}`;
}

export function JornadaTab({ loading, data, resultats, resultatsError, error }: JornadaTabProps) {
  if (loading) return <p className="status-msg">Carregant la jornada actual...</p>;
  if (error) return <p className="status-msg error">{error}</p>;
  if (!data) return <p className="status-msg">Encara no hi ha cap jornada publicada.</p>;

  const isSameJornada =
    resultats !== null &&
    resultats.dataJornada === data.dataJornada &&
    resultats.partits.length === 15;

  const isPublishedForCurrentDate = isSameJornada && resultats.publicat;
  const finalitzada = isJornadaFinalitzada(data, resultats);
  const nowMs = Date.now();

  const resultatsPartitMap = new Map<number, ResultatPartit>();
  const resultatsMap = new Map<number, string>();
  const codisMap = new Map<number, { localCode?: string; visitantCode?: string }>();
  const dataIniciMap = new Map<number, string>();
  let finishedMatchesCount = 0;

  if (isSameJornada) {
    for (const partitRes of resultats.partits) {
      resultatsPartitMap.set(partitRes.numero, partitRes);

      if (partitRes.localCode || partitRes.visitantCode) {
        codisMap.set(partitRes.numero, {
          localCode: partitRes.localCode,
          visitantCode: partitRes.visitantCode,
        });
      }

      if (partitRes.dataInici) {
        dataIniciMap.set(partitRes.numero, partitRes.dataInici);
      }

      if (isPublishedForCurrentDate) {
        resultatsMap.set(partitRes.numero, partitRes.signe);
        if (partitRes.signe !== '-') {
          finishedMatchesCount += 1;
        }
      }
    }
  }

  const encertsPerParticipant = data.apostes.map((aposta) =>
    data.partits.reduce((acc, partit, idx) => {
      const signeOficial = resultatsMap.get(partit.numero);
      if (!signeOficial || signeOficial === '-') return acc;
      return aposta.signes[idx] === signeOficial ? acc + 1 : acc;
    }, 0)
  );

  return (
    <section className="quiniela-sheet" aria-label="Butlleta de la jornada actual">
      <div className="quiniela-banner">
        <span className="quiniela-brand">La Quiniela</span>
        <div className="quiniela-banner-right">
          {resultatsError && (
            <span
              className="quiniela-warning-badge"
              role="status"
              title={resultatsError}
            >
              Resultats oficials no disponibles
            </span>
          )}
          <span className="quiniela-meta">
            {data.temporada || 'Temporada desconeguda'} · J{data.numeroJornada} · {finalitzada ? 'FINALITZADA' : data.estat === 'publicada' ? 'PUBLICADA' : 'EN JOC'}
          </span>
        </div>
      </div>

      <div className="table-scroll">
        <table className="quiniela-table">
          <thead>
            <tr>
              <th className="col-num sticky-num">#</th>
              <th className="col-match sticky-match">Partit</th>
              <th className="col-result sticky-result">Resultat</th>
              {data.apostes.map((aposta) => (
                <th key={aposta.nom} className="col-bet">
                  {aposta.nom}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.partits.map((partit, idx) => {
              const isPleno15 = partit.numero === 15;
              const partitRes = resultatsPartitMap.get(partit.numero);
              const resultatSigne = resultatsMap.get(partit.numero) ?? null;
              const hasResult = resultatSigne !== null && resultatSigne !== '-';
              const liveScore = !hasResult ? getLiveScore(partitRes, nowMs) : null;
              const horariInici =
                !hasResult && !liveScore
                  ? formatDataInici(dataIniciMap.get(partit.numero))
                  : null;
              const codis = codisMap.get(partit.numero);
              const localShort = codis?.localCode ?? partit.local;
              const visitantShort = codis?.visitantCode ?? partit.visitant;
              const localDisplay = abreujarNomEquip(partit.local);
              const visitantDisplay = abreujarNomEquip(partit.visitant);

              return (
                <tr key={partit.numero} className={isPleno15 ? 'pleno-15-row' : ''}>
                  <td className="col-num sticky-num">
                    {partit.numero}
                  </td>
                  <td
                    className="col-match sticky-match"
                    title={`${localDisplay} - ${visitantDisplay}`}
                  >
                    <span className="match-full">
                      <span className="team">{localDisplay}</span>
                      <span className="vs"> - </span>
                      <span className="team">{visitantDisplay}</span>
                    </span>
                    <span className="match-short">
                      <span className="team">{localShort}</span>
                      <span className="vs"> - </span>
                      <span className="team">{visitantShort}</span>
                    </span>
                  </td>
                  <td className="col-result sticky-result">
                    {partitRes?.senseInformacio && !hasResult ? (
                      <span className="result-no-info">Sense informació</span>
                    ) : liveScore ? (
                      <span
                        className="sign-box sign-pleno "
                        title={
                          partitRes?.strStatus
                            ? `Partit en joc (${partitRes.strStatus}): ${liveScore}`
                            : `Partit en joc: ${liveScore}`
                        }
                      >
                        {liveScore}
                      </span>
                    ) : !hasResult && horariInici ? (
                      <div
                        className="sign-box result-schedule-box"
                        title={`Inici del partit: ${horariInici.data} ${horariInici.hora}`}
                      >
                        <span className="result-schedule-date">{horariInici.data}</span>
                        <span className="result-schedule-time">{horariInici.hora}</span>
                      </div>
                    ) : isPleno15 ? (
                      hasResult ? (
                        <span className="sign-box sign-pleno result-sign-active">
                          {resultatSigne}
                        </span>
                      ) : (
                        <span className="sign-box sign-pleno sign-pending">-</span>
                      )
                    ) : (
                      <div className="result-boxes">
                        {OPCIONS_1X2.map((opcio) => {
                          const isMatch = resultatSigne === opcio;
                          return (
                            <span
                              key={opcio}
                              className={`sign-box result-sign-box ${
                                isMatch ? 'result-sign-active' : 'result-sign-inactive'
                              }`}
                            >
                              {opcio}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  {data.apostes.map((aposta) => {
                    const signeAposta = aposta.signes[idx];
                    const isHit = hasResult && signeAposta === resultatSigne;

                    return (
                      <td key={`${aposta.nom}-${partit.numero}`} className="col-bet">
                        <span
                          className={`sign-box ${isPleno15 && signeAposta !== '?' ? 'sign-pleno' : ''} ${
                            isHit ? 'bet-hit' : ''
                          }`}
                        >
                          {signeAposta}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="summary-row">
              <td className="col-num sticky-num"></td>
              <td className="col-match sticky-match">Puntuació</td>
              <td className="col-result sticky-result">
                {finishedMatchesCount > 0 ? `${finishedMatchesCount}/15` : '-'}
              </td>
              {data.apostes.map((aposta, idx) => (
                <td key={`total-${aposta.nom}`} className="col-bet col-summary-total">
                  {finishedMatchesCount > 0 ? encertsPerParticipant[idx] : '-'}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
