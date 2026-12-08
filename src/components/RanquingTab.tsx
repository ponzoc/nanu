import type { JornadaEnJoc, RanquingData, ResultatsJornada } from '../types';
import { formatDataActualitzacio, isJornadaFinalitzada } from '../utils/funcionsUtils';

interface RanquingTabProps {
  loading: boolean;
  data: JornadaEnJoc | null;
  ranquing: RanquingData | null;
  resultats: ResultatsJornada | null;
  error: string | null;
}

const euroFormatter = new Intl.NumberFormat('ca-ES', {
  style: 'currency',
  currency: 'EUR',
});

export function RanquingTab({ loading, data, ranquing, resultats, error }: RanquingTabProps) {
  if (loading) return <p className="status-msg">Carregant el rànquing...</p>;
  if (error || !ranquing || !data) {
    return <p className="status-msg error">{error ?? '.No hi ha dades del rànquing.'}</p>;
  }

  const totalJornades = Math.max(0, data.numeroJornada);
  const columnesJornada = Array.from(
    { length: totalJornades },
    (_, i) => `J${i + 1}`
  );
  const ultimaActualitzacio = formatDataActualitzacio(ranquing.dataActualitzacio);
  const finalitzada = isJornadaFinalitzada(data, resultats);
  const filesOrdenades = ranquing.participants
    .map((participant) => {
      const punts = columnesJornada.reduce(
        (acc, _, idx) => acc + (participant.jornades[idx] ?? 0),
        0
      );
      return {
        ...participant,
        punts,
      };
    })
    .sort((a, b) => {
      if (b.punts !== a.punts) return b.punts - a.punts;
      if (b.premis !== a.premis) return b.premis - a.premis;
      return a.nom.localeCompare(b.nom, 'ca');
    });

  if (filesOrdenades.length === 0) {
    return <p className="status-msg">Encara no hi ha participants registrats al rànquing.</p>;
  }

  return (
    <section className="ranking-section" aria-label="Rànquing acumulat">
      <div className="quiniela-banner">
        <span className="quiniela-brand">La Quiniela</span>
        <div className="quiniela-banner-right">
          <span className="quiniela-meta">
            Jornada {data.numeroJornada} · {finalitzada ? 'FINALITZADA' : ultimaActualitzacio ? `EN JOC [última actualització: ${ultimaActualitzacio}]` : 'EN JOC'}
          </span>
        </div>
      </div>
      <div className="table-scroll">
        <table className="ranking-table">
          <thead>
            <tr>
              <th className="sticky-name">Nom</th>
              <th>Punts</th>
              <th>Premis</th>
              {columnesJornada.map((col) => (
                <th key={col}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filesOrdenades.map((row) => (
              <tr key={row.nom}>
                <td className="sticky-name col-name">{row.nom}</td>
                <td className="col-points">{row.punts}</td>
                <td className="col-prizes">{euroFormatter.format(row.premis)}</td>
                {columnesJornada.map((col, idx) => (
                  <td key={`${row.nom}-${col}`} className="col-j">
                    {row.jornades[idx] ?? 0}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
