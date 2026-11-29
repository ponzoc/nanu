import type { JornadaEnJoc } from '../types';

interface JornadaTabProps {
  loading: boolean;
  data: JornadaEnJoc | null;
  error: string | null;
}

export function JornadaTab({ loading, data, error }: JornadaTabProps) {
  if (loading) return <p className="status-msg">Carregant la jornada actual...</p>;
  if (error || !data) {
    return <p className="status-msg error">{error ?? 'No hi ha dades de la jornada.'}</p>;
  }

  return (
    <section className="quiniela-sheet" aria-label="Butlleta de la jornada actual">
      <div className="quiniela-banner">
        <!-- <span className="quiniela-brand">LA QUINIELA</span> -->
        <span className="quiniela-meta">
          Jornada {data.numeroJornada} · {data.dataJornada}
        </span>
      </div>

      <div className="table-scroll">
        <table className="quiniela-table">
          <thead>
            <tr>
              <th className="col-num sticky-num">Núm</th>
              <th className="col-match sticky-match">Partit</th>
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
