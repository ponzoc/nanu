import type { JornadaEnJoc, ResultatsJornada } from '../types';

interface JornadaTabProps {
  loading: boolean;
  data: JornadaEnJoc | null;
  resultats: ResultatsJornada | null;
  error: string | null;
}

const OPCIONS_1X2 = ['1', 'X', '2'] as const;

export function JornadaTab({ loading, data, resultats, error }: JornadaTabProps) {
  if (loading) return <p className="status-msg">Carregant la jornada actual...</p>;
  if (error || !data) {
    return <p className="status-msg error">{error ?? 'No hi ha dades de la jornada.'}</p>;
  }

  const isPublishedForCurrentDate =
    resultats !== null &&
    resultats.publicat &&
    resultats.dataJornada === data.dataJornada &&
    resultats.partits.length === 15;

  const resultatsMap = new Map<number, string>();
  if (isPublishedForCurrentDate) {
    for (const partitRes of resultats.partits) {
      resultatsMap.set(partitRes.numero, partitRes.signe);
    }
  }

  return (
    <section className="quiniela-sheet" aria-label="Butlleta de la jornada actual">
      <div className="quiniela-banner">
        <span className="quiniela-brand">LA QUINIELA</span>
        <span className="quiniela-meta">
          Jornada {data.numeroJornada} · {data.dataJornada}
        </span>
      </div>

      <div className="table-scroll">
        <table className="quiniela-table">
          <thead>
            <tr>
              <th className="col-num sticky-num">#</th>
              <th className="col-match sticky-match">Partit</th>
              <th className="col-result">Resultat</th>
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
              const resultatSigne = resultatsMap.get(partit.numero) ?? null;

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
                  <td className="col-result">
                    {isPleno15 ? (
                      resultatSigne && resultatSigne !== '-' ? (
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
                  {data.apostes.map((aposta) => (
                    <td key={`${aposta.nom}-${partit.numero}`} className="col-bet">
                      <span className={`sign-box ${isPleno15 ? 'sign-pleno' : ''}`}>
                        {aposta.signes[idx]}
                      </span>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
