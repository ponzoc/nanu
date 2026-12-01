import { useState } from 'react';
import type { RanquingData } from '../types';
import { PARTICIPANT_COLORS, sortParticipantsForChart } from '../utils/chartConfig';
import { EvolutionLineChart, type ChartSeriesItem } from './EvolutionLineChart';

interface GraficTabProps {
  loading: boolean;
  ranquing: RanquingData | null;
  error: string | null;
}

interface ParticipantAcumulatSeries extends ChartSeriesItem {
  jornades: number[];
}

interface HoveredPoint {
  nom: string;
  jornadaIndex: number;
  acumulat: number;
  jornadaPunts: number;
  color: string;
}

export function GraficTab({ loading, ranquing, error }: GraficTabProps) {
  const [selectedParticipant, setSelectedParticipant] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<HoveredPoint | null>(null);

  if (loading) return <p className="status-msg">Carregant l'evolució de puntuacions...</p>;
  if (error) return <p className="status-msg error">{error}</p>;
  if (!ranquing) return <p className="status-msg error">No s'han pogut carregar les dades.</p>;

  const numJornades = ranquing.participants[0]?.jornades.length ?? 0;

  if (numJornades === 0) {
    return (
      <section className="quiniela-sheet" aria-label="Gràfic d'evolució de puntuacions">
        <div className="quiniela-banner">
          <span className="quiniela-brand">LA QUINIELA · GRÀFIC</span>
          <span className="quiniela-meta">Evolució acumulada</span>
        </div>
        <div className="status-card-body">
          <p>Encara no hi ha jornades registrades per representar el gràfic.</p>
        </div>
      </section>
    );
  }

  const sortedParticipants = sortParticipantsForChart(ranquing.participants);

  const series: ParticipantAcumulatSeries[] = sortedParticipants.map((p, idx) => {
    let suma = 0;
    const acumulats = p.jornades.map((pts) => {
      suma += pts;
      return suma;
    });
    const total = acumulats[acumulats.length - 1] ?? 0;

    return {
      nom: p.nom,
      color: PARTICIPANT_COLORS[idx % PARTICIPANT_COLORS.length],
      values: acumulats,
      jornades: p.jornades,
      legendLabel: String(total),
    };
  });

  const seriesByName = new Map(series.map((s) => [s.nom, s]));

  const handlePointHover = (nom: string, jornadaIndex: number) => {
    const person = seriesByName.get(nom);
    if (!person) return;
    setHoveredPoint({
      nom: person.nom,
      jornadaIndex,
      acumulat: person.values[jornadaIndex],
      jornadaPunts: person.jornades[jornadaIndex],
      color: person.color,
    });
  };

  const toggleParticipant = (nom: string) => {
    setSelectedParticipant((prev) => (prev === nom ? null : nom));
  };

  return (
    <section className="quiniela-sheet" aria-label="Gràfic d'evolució de puntuacions">
      <div className="quiniela-banner">
        <span className="quiniela-brand">LA QUINIELA · GRÀFIC</span>
        <span className="quiniela-meta">
          Puntuació acumulada · {numJornades} {numJornades === 1 ? 'jornada' : 'jornades'}
        </span>
      </div>

      <div className="chart-info-bar" aria-live="polite">
        {hoveredPoint ? (
          <span>
            <strong style={{ color: hoveredPoint.color }}>{hoveredPoint.nom}</strong> ·{' '}
            <strong>J{hoveredPoint.jornadaIndex + 1}</strong>: {hoveredPoint.acumulat} punts
            acumulats (+{hoveredPoint.jornadaPunts} aquesta jornada)
          </span>
        ) : (
          <span className="chart-hint">
            Passa el ratolí per un punt per veure el detall o clica un nom a la llegenda per
            destacar-lo.
          </span>
        )}
      </div>

      <EvolutionLineChart
        numJornades={numJornades}
        series={series}
        ariaLabel="Gràfic de línies amb l'evolució dels punts acumulats per jornada"
        selectedParticipant={selectedParticipant}
        onToggleParticipant={toggleParticipant}
        onPointHover={handlePointHover}
        onPointLeave={() => setHoveredPoint(null)}
      />
    </section>
  );
}
