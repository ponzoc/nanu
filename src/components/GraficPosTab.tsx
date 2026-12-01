import { useState } from 'react';
import type { RanquingData } from '../types';

interface GraficPosTabProps {
  loading: boolean;
  ranquing: RanquingData | null;
  error: string | null;
}

interface SeriesParticipant {
  nom: string;
  color: string;
  jornades: number[];
  acumulats: number[];
  diferencies: number[];
}

interface HoveredPoint {
  nom: string;
  jornadaIndex: number;
  diferencia: number;
  acumulat: number;
  minJornada: number;
  color: string;
}

const PARTICIPANT_COLORS = [
  '#c8102e', // Vermell Quiniela
  '#1d4ed8', // Blau intens
  '#15803d', // Verd fosc
  '#d97706', // Ambre
  '#7c3aed', // Violeta
  '#0891b2', // Cian fosc
  '#be185d', // Magenta
  '#4d7c0f', // Verd oliva
  '#b45309', // Marró torrat
  '#4338ca', // Indi
  '#0f766e', // Verd maragda
  '#334155', // Pissarra
];

export function GraficPosTab({ loading, ranquing, error }: GraficPosTabProps) {
  const [selectedParticipant, setSelectedParticipant] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<HoveredPoint | null>(null);

  if (loading) return <p className="status-msg">Carregant l'evolució de posicions...</p>;
  if (error) return <p className="status-msg error">{error}</p>;
  if (!ranquing) return <p className="status-msg error">No s'han pogut carregar les dades.</p>;

  const numJornades = ranquing.participants[0]?.jornades.length ?? 0;

  if (numJornades === 0) {
    return (
      <section className="quiniela-sheet" aria-label="Gràfic d'evolució respecte a l'últim">
        <div className="quiniela-banner">
          <span className="quiniela-brand">LA QUINIELA · GRÀFIC POS</span>
          <span className="quiniela-meta">Diferència respecte a l'últim</span>
        </div>
        <div className="status-card-body">
          <p>Encara no hi ha jornades registrades per representar el gràfic.</p>
        </div>
      </section>
    );
  }

  const sortedParticipants = [...ranquing.participants].sort(
    (a, b) => b.punts - a.punts || b.premis - a.premis || a.nom.localeCompare(b.nom, 'ca')
  );

  const baseSeries = sortedParticipants.map((p, idx) => {
    let suma = 0;
    const acumulats = p.jornades.map((pts) => {
      suma += pts;
      return suma;
    });

    return {
      nom: p.nom,
      color: PARTICIPANT_COLORS[idx % PARTICIPANT_COLORS.length],
      jornades: p.jornades,
      acumulats,
    };
  });

  const minPerJornada: number[] = Array.from({ length: numJornades }, (_, jIdx) =>
    Math.min(...baseSeries.map((s) => s.acumulats[jIdx]))
  );

  const series: SeriesParticipant[] = baseSeries.map((s) => ({
    ...s,
    diferencies: s.acumulats.map((acum, jIdx) => acum - minPerJornada[jIdx]),
  }));

  const maxDiferencia = Math.max(5, ...series.flatMap((s) => s.diferencies));
  const yMax = Math.ceil(maxDiferencia / 5) * 5;

  const yTicks: number[] = [];
  for (let v = 0; v <= yMax; v += 5) {
    yTicks.push(v);
  }

  const margin = { top: 24, right: 28, bottom: 42, left: 48 };
  const stepX = numJornades > 10 ? 58 : 72;
  const plotWidth = Math.max(540, (numJornades - 1) * stepX + 80);
  const plotHeight = 320;
  const svgWidth = margin.left + plotWidth + margin.right;
  const svgHeight = margin.top + plotHeight + margin.bottom;

  const getX = (index: number): number => {
    if (numJornades === 1) {
      return margin.left + plotWidth / 2;
    }
    return margin.left + (index / (numJornades - 1)) * plotWidth;
  };

  const getY = (value: number): number => {
    return margin.top + plotHeight - (value / yMax) * plotHeight;
  };

  const toggleParticipant = (nom: string) => {
    setSelectedParticipant((prev) => (prev === nom ? null : nom));
  };

  return (
    <section className="quiniela-sheet" aria-label="Gràfic d'evolució respecte a l'últim">
      <div className="quiniela-banner">
        <span className="quiniela-brand">LA QUINIELA · GRÀFIC POS</span>
        <span className="quiniela-meta">
          Diferència respecte a l'últim · {numJornades}{' '}
          {numJornades === 1 ? 'jornada' : 'jornades'}
        </span>
      </div>

      <div className="chart-info-bar" aria-live="polite">
        {hoveredPoint ? (
          <span>
            <strong style={{ color: hoveredPoint.color }}>{hoveredPoint.nom}</strong> ·{' '}
            <strong>J{hoveredPoint.jornadaIndex + 1}</strong>: +{hoveredPoint.diferencia} punts
            sobre l'últim ({hoveredPoint.acumulat} acumulats · mínim: {hoveredPoint.minJornada})
          </span>
        ) : (
          <span className="chart-hint">
            Passa el ratolí per un punt per veure el detall o clica un nom a la llegenda per
            destacar-lo.
          </span>
        )}
      </div>

      <div className="table-scroll chart-scroll">
        <svg
          className="evolution-chart"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          width={svgWidth}
          height={svgHeight}
          role="img"
          aria-label="Gràfic de línies amb l'evolució dels punts de diferència respecte a l'últim per jornada"
        >
          {/* Línies horitzontals i etiquetes de l'eix Y (de 5 en 5 punts) */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={margin.left + plotWidth}
                  y2={y}
                  className={tick === 0 ? 'chart-axis-line' : 'chart-grid-line'}
                />
                <text x={margin.left - 10} y={y + 4} textAnchor="end" className="chart-axis-text">
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Eix vertical esquerre */}
          <line
            x1={margin.left}
            y1={margin.top}
            x2={margin.left}
            y2={margin.top + plotHeight}
            className="chart-axis-line"
          />

          {/* Etiquetes de l'eix X (J1, J2, J3...) */}
          {Array.from({ length: numJornades }, (_, idx) => {
            const x = getX(idx);
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={margin.top + plotHeight}
                  x2={x}
                  y2={margin.top + plotHeight + 5}
                  className="chart-axis-line"
                />
                <text
                  x={x}
                  y={margin.top + plotHeight + 22}
                  textAnchor="middle"
                  className="chart-axis-text"
                >
                  J{idx + 1}
                </text>
              </g>
            );
          })}

          {/* Línies de cada participant */}
          {series.map((person) => {
            const isHighlighted =
              selectedParticipant === null || selectedParticipant === person.nom;
            const pointsAttr = person.diferencies
              .map((val, idx) => `${getX(idx)},${getY(val)}`)
              .join(' ');

            return (
              <g
                key={person.nom}
                className="chart-series"
                style={{ opacity: isHighlighted ? 1 : 0.14 }}
              >
                {numJornades > 1 && (
                  <polyline
                    fill="none"
                    stroke={person.color}
                    strokeWidth={selectedParticipant === person.nom ? 3.5 : 2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={pointsAttr}
                  />
                )}

                {person.diferencies.map((val, idx) => (
                  <circle
                    key={idx}
                    cx={getX(idx)}
                    cy={getY(val)}
                    r={selectedParticipant === person.nom ? 5 : 3.8}
                    fill={person.color}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    className="chart-point"
                    onMouseEnter={() =>
                      setHoveredPoint({
                        nom: person.nom,
                        jornadaIndex: idx,
                        diferencia: val,
                        acumulat: person.acumulats[idx],
                        minJornada: minPerJornada[idx],
                        color: person.color,
                      })
                    }
                    onMouseLeave={() => setHoveredPoint(null)}
                  />
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Llegenda interactiva dels 12 participants */}
      <div className="chart-legend" role="group" aria-label="Llegenda de participants">
        {series.map((person) => {
          const active = selectedParticipant === person.nom;
          const dimmed = selectedParticipant !== null && !active;
          const ultimaDiferencia = person.diferencies[person.diferencies.length - 1] ?? 0;

          return (
            <button
              key={person.nom}
              type="button"
              onClick={() => toggleParticipant(person.nom)}
              className={`legend-item ${active ? 'active' : ''} ${dimmed ? 'dimmed' : ''}`}
              aria-pressed={active}
            >
              <span className="legend-swatch" style={{ backgroundColor: person.color }} />
              <span className="legend-name">{person.nom}</span>
              <span className="legend-pts">+{ultimaDiferencia}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
