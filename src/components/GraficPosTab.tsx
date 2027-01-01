import { useState } from 'react';
import type { JornadaEnJoc, RanquingData, ResultatsJornada } from '../types';
import { PARTICIPANT_COLORS, sortParticipantsForChart } from '../utils/chartConfig';
import { isJornadaFinalitzada } from '../utils/funcionsUtils';
import { EvolutionLineChart, type ChartSeriesItem } from './EvolutionLineChart';

interface GraficPosTabProps {
  loading: boolean;
  data: JornadaEnJoc | null;
  ranquing: RanquingData | null;
  resultats: ResultatsJornada | null;
  error: string | null;
}

interface ParticipantDiferenciaSeries extends ChartSeriesItem {
  acumulats: number[];
}

interface HoveredPoint {
  nom: string;
  jornadaIndex: number;
  diferencia: number;
  acumulat: number;
  minJornada: number;
  color: string;
}

export function GraficPosTab({ loading, data, ranquing, resultats, error }: GraficPosTabProps) {
  const [selectedParticipant, setSelectedParticipant] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<HoveredPoint | null>(null);

  if (loading) return <p className="status-msg">Carregant l'evolució de posicions...</p>;
  if (error || !data) return <p className="status-msg error">{error ?? 'No hi ha dades de la jornada.'}</p>;
  if (!ranquing) return <p className="status-msg error">No s'han pogut carregar les dades.</p>;

  const finalitzada = isJornadaFinalitzada(data, resultats);
  const numJornades = ranquing.numeroJornada ?? (ranquing.participants[0]?.jornades.length ?? 0);

  if (numJornades === 0) {
    return (
      <section className="quiniela-sheet" aria-label="Gràfic d'evolució respecte a l'últim">
        <div className="quiniela-banner">
          <span className="quiniela-brand">La Quiniela</span>
          <span className="quiniela-meta">{ranquing.temporada || data.temporada || 'Temporada desconeguda'} · J{ranquing.numeroJornada ?? data.numeroJornada} · {finalitzada ? 'FINALITZADA' : data.estat === 'publicada' ? 'PUBLICADA' : 'EN JOC'}</span>
        </div>
        <div className="status-card-body">
          <p>Encara no hi ha jornades registrades per representar el gràfic.</p>
        </div>
      </section>
    );
  }

  const sortedParticipants = sortParticipantsForChart(ranquing.participants);

  const baseSeries = sortedParticipants.map((p, idx) => {
    let suma = 0;
    const acumulats = p.jornades.map((pts) => {
      suma += pts;
      return suma;
    });

    return {
      nom: p.nom,
      color: PARTICIPANT_COLORS[idx % PARTICIPANT_COLORS.length],
      acumulats,
    };
  });

  const minPerJornada: number[] = Array.from({ length: numJornades }, (_, jIdx) =>
    Math.min(...baseSeries.map((s) => s.acumulats[jIdx]))
  );

  const series: ParticipantDiferenciaSeries[] = baseSeries.map((s) => {
    const diferencies = s.acumulats.map((acum, jIdx) => acum - minPerJornada[jIdx]);
    const ultimaDiferencia = diferencies[diferencies.length - 1] ?? 0;

    return {
      nom: s.nom,
      color: s.color,
      values: diferencies,
      acumulats: s.acumulats,
      legendLabel: `+${ultimaDiferencia}`,
    };
  });

  const seriesByName = new Map(series.map((s) => [s.nom, s]));

  const handlePointHover = (nom: string, jornadaIndex: number) => {
    const person = seriesByName.get(nom);
    if (!person) return;
    setHoveredPoint({
      nom: person.nom,
      jornadaIndex,
      diferencia: person.values[jornadaIndex],
      acumulat: person.acumulats[jornadaIndex],
      minJornada: minPerJornada[jornadaIndex],
      color: person.color,
    });
  };

  const toggleParticipant = (nom: string) => {
    setSelectedParticipant((prev) => (prev === nom ? null : nom));
  };

  return (
    <section className="quiniela-sheet" aria-label="Gràfic d'evolució respecte a l'últim">
      <div className="quiniela-banner">
        <span className="quiniela-brand">La Quiniela</span>
        <span className="quiniela-meta">
          {data.temporada || 'Temporada desconeguda'} · J{data.numeroJornada} · {finalitzada ? 'FINALITZADA' : data.estat === 'publicada' ? 'PUBLICADA' : 'EN JOC'}
        </span>
      </div>

      <div className="chart-info-bar" aria-live="polite">
        {hoveredPoint ? (
          <span>
            <strong style={{ color: hoveredPoint.color }}>{hoveredPoint.nom}</strong> ·{' '}
            <strong>J{hoveredPoint.jornadaIndex + 1}</strong> · {hoveredPoint.acumulat} punts
            ({hoveredPoint.diferencia} punts sobre l'últim classificat amb {hoveredPoint.minJornada} punts)
          </span>
        ) : (
          <span className="chart-hint">
            Passa el ratolí per un punt per veure el detall o clica un nom a la llegenda per
            destacar la seva progressió.
          </span>
        )}
      </div>

      <EvolutionLineChart
        numJornades={numJornades}
        series={series}
        minYMax={5}
        ariaLabel="Gràfic de línies amb l'evolució dels punts de diferència respecte a l'últim per jornada"
        selectedParticipant={selectedParticipant}
        onToggleParticipant={toggleParticipant}
        onPointHover={handlePointHover}
        onPointLeave={() => setHoveredPoint(null)}
      />
    </section>
  );
}
