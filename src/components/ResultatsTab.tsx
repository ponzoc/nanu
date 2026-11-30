import type { JornadaEnJoc, ResultatsJornada } from '../types';

interface ResultatsTabProps {
  loading: boolean;
  resultats: ResultatsJornada | null;
  jornada: JornadaEnJoc | null;
  error: string | null;
}

export function ResultatsTab({ loading, resultats, jornada, error }: ResultatsTabProps) {
  if (loading) return <p className="status-msg">Comprovant els resultats oficials...</p>;
  if (error) return <p className="status-msg error">{error}</p>;
  if (!jornada) return <p className="status-msg error">No s'ha pogut determinar la jornada actual.</p>;

  const isPublishedForCurrentDate =
    resultats !== null &&
    resultats.publicat &&
    resultats.dataJornada === jornada.dataJornada &&
    resultats.partits.length === 15;

  if (!isPublishedForCurrentDate) {
    return (
      <section className="quiniela-sheet" aria-label="Resultats oficials de la jornada">
        <div className="quiniela-banner">
          <span className="quiniela-brand">LA QUINIELA · RESULTATS</span>
          <span className="quiniela-meta">
            Jornada {jornada.numeroJornada} · {jornada.dataJornada}
          </span>
        </div>
        <div className="status-card-body">
          <p>
            Els resultats oficials de la jornada {jornada.numeroJornada} ({jornada.dataJornada})
            encara no s'han publicat.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="quiniela-sheet" aria-label="Resultats oficials de la jornada">
      <div className="quiniela-banner">
        <span className="quiniela-brand">LA QUINIELA · RESULTATS</span>
        <span className="quiniela-meta">
          Jornada {jornada.numeroJornada} · {resultats.dataJornada}
        </span>
      </div>

      <div className="table-scroll">
        <table className="quiniela-table">
          <thead>
            <tr>
              <th className="col-num sticky-num">Núm</th>
              <th className="col-match sticky-match">Partit</th>
              <th className="col-bet">Resultat</th>
            </tr>
          </thead>
          <tbody>
            {resultats.partits.map((partit) => {
              const isPleno15 = partit.numero === 15;
              return (
                <tr key={partit.numero} className={isPleno15 ? 'pleno-15-row' : ''}>
                  <td className="col-num sticky-num">
                    {isPleno15 ? 'P-15' : partit.numero}
                  </td>
                  <td className="col-match sticky-match">
                    <span className="team">{partit.local}</span>
                    <span className="vs"> - </span>
                    <span className="team">{partit.visitant}</span>
                  </td>
                  <td className="col-bet">
                    <span 
                      className={`sign-box ${isPleno15 ? 'sign-pleno' : ''} ${
                        partit.signe === '-' ? 'sign-pending' : ''
                      }`}
                    >
                      {partit.signe}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
