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
    resultats.dataJornada === jornada.dataJornada;

  if (!isPublishedForCurrentDate) {
    return (
      <section className="status-card">
        <h2>Resultats no publicats</h2>
        <p>
          Els resultats oficials de la jornada {jornada.numeroJornada} ({jornada.dataJornada}) encara
          no consten publicats al canal RSS de Loterías y Apuestas del Estado.
        </p>
      </section>
    );
  }

  return (
    <section className="results-section">
      <div className="quiniela-banner">
        <span className="quiniela-brand">RESULTATS OFICIALS</span>
        <span className="quiniela-meta">
          Jornada {jornada.numeroJornada} · {resultats.dataJornada}
        </span>
      </div>

      {resultats.titol && <h2 className="results-title">{resultats.titol}</h2>}

      {resultats.partits.length > 0 && (
        <div className="table-scroll">
          <table className="quiniela-table results-table">
            <thead>
              <tr>
                <th className="col-num">Núm</th>
                <th className="col-match">Partit</th>
                <th className="col-bet">Resultat</th>
              </tr>
            </thead>
            <tbody>
              {resultats.partits.map((item) => (
                <tr key={item.numero} className={item.numero === 15 ? 'pleno-15-row' : ''}>
                  <td className="col-num">{item.numero === 15 ? 'P-15' : item.numero}</td>
                  <td className="col-match">{item.partit}</td>
                  <td className="col-bet">
                    <span className="sign-box">{item.signe}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {resultats.detallText.length > 0 && (
        <div className="results-details">
          {resultats.detallText.map((linia, index) => (
            <p key={index}>{linia}</p>
          ))}
        </div>
      )}

      {resultats.enllacOficial && (
        <p className="official-link-wrap">
          <a
            href={resultats.enllacOficial}
            target="_blank"
            rel="noopener noreferrer"
            className="official-link"
          >
            Veure publicació oficial a Loterías y Apuestas del Estado
          </a>
        </p>
      )}
    </section>
  );
}
