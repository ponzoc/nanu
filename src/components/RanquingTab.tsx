import type { JornadaEnJoc, RanquingData, ResultatsJornada } from '../types';

interface RanquingTabProps {
  loading: boolean;
  data: JornadaEnJoc | null;
  ranquing: RanquingData | null;
  numeroJornadaActual: number | null;
  resultats: ResultatsJornada | null;
  error: string | null;
}

const euroFormatter = new Intl.NumberFormat('ca-ES', {
  style: 'currency',
  currency: 'EUR',
});

function formatDataActualitzacio(isoDate?: string): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;

  const dia = String(date.getDate()).padStart(2, '0');
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const any = date.getFullYear();
  const hores = String(date.getHours()).padStart(2, '0');
  const minuts = String(date.getMinutes()).padStart(2, '0');

  return `${dia}/${mes}/${any} ${hores}:${minuts}h`;
}

function isJornadaFinalitzada(data: JornadaEnJoc | null, resultats: ResultatsJornada | null): boolean {
  if (!data || !resultats) return false;
  if (resultats.dataJornada !== data.dataJornada) return false;
  if (!resultats.publicat || resultats.partits.length !== data.partits.length) return false;
  if (data.partits.length === 0) return false;

  const finishedMatchesCount = resultats.partits.filter((p) => p.signe !== '-').length;
  return finishedMatchesCount === data.partits.length;
}

export function RanquingTab({ loading, data, ranquing, numeroJornadaActual, resultats, error }: RanquingTabProps) {
  if (loading) return <p className="status-msg">Carregant el rànquing...</p>;
  if (error || !ranquing || numeroJornadaActual === null) {
    return <p className="status-msg error">{error ?? 'No hi ha dades del rànquing.'}</p>;
  }

  const totalJornades = Math.max(0, numeroJornadaActual);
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
            Jornada {numeroJornadaActual} · {finalitzada ? 'FINALITZADA' : ultimaActualitzacio ? `EN JOC [última actualització: ${ultimaActualitzacio}]` : 'EN JOC'}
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
