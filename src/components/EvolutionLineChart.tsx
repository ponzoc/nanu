import { CHART_MARGIN, buildChartLayout } from '../utils/chartConfig';

export interface ChartSeriesItem {
  nom: string;
  color: string;
  values: number[];
  legendLabel: string;
}

interface EvolutionLineChartProps {
  numJornades: number;
  series: readonly ChartSeriesItem[];
  minYMax?: number;
  yStep?: number;
  ariaLabel: string;
  selectedParticipant: string | null;
  onToggleParticipant: (nom: string) => void;
  onPointHover: (nom: string, jornadaIndex: number) => void;
  onPointLeave: () => void;
}

export function EvolutionLineChart({
  numJornades,
  series,
  minYMax = 15,
  yStep = 5,
  ariaLabel,
  selectedParticipant,
  onToggleParticipant,
  onPointHover,
  onPointLeave,
}: EvolutionLineChartProps) {
  const layout = buildChartLayout(
    numJornades,
    series.flatMap((s) => s.values),
    minYMax,
    yStep
  );

  return (
    <>
      <div className="table-scroll chart-scroll">
        <svg
          className="evolution-chart"
          viewBox={`0 0 ${layout.svgWidth} ${layout.svgHeight}`}
          width={layout.svgWidth}
          height={layout.svgHeight}
          role="img"
          aria-label={ariaLabel}
        >
          {/* Línies horitzontals i etiquetes de l'eix Y */}
          {layout.yTicks.map((tick) => {
            const y = layout.getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={CHART_MARGIN.left}
                  y1={y}
                  x2={CHART_MARGIN.left + layout.plotWidth}
                  y2={y}
                  className={tick === 0 ? 'chart-axis-line' : 'chart-grid-line'}
                />
                <text
                  x={CHART_MARGIN.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="chart-axis-text"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Eix vertical esquerre */}
          <line
            x1={CHART_MARGIN.left}
            y1={CHART_MARGIN.top}
            x2={CHART_MARGIN.left}
            y2={CHART_MARGIN.top + layout.plotHeight}
            className="chart-axis-line"
          />

          {/* Etiquetes de l'eix X (J1, J2, J3...) */}
          {Array.from({ length: numJornades }, (_, idx) => {
            const x = layout.getX(idx);
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={CHART_MARGIN.top + layout.plotHeight}
                  x2={x}
                  y2={CHART_MARGIN.top + layout.plotHeight + 5}
                  className="chart-axis-line"
                />
                <text
                  x={x}
                  y={CHART_MARGIN.top + layout.plotHeight + 22}
                  textAnchor="middle"
                  className="chart-axis-text"
                >
                  J{idx + 1}
                </text>
              </g>
            );
          })}

          {/* Línies i punts de cada participant */}
          {series.map((person) => {
            const isHighlighted =
              selectedParticipant === null || selectedParticipant === person.nom;
            const pointsAttr = person.values
              .map((val, idx) => `${layout.getX(idx)},${layout.getY(val)}`)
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

                {person.values.map((val, idx) => (
                  <circle
                    key={idx}
                    cx={layout.getX(idx)}
                    cy={layout.getY(val)}
                    r={selectedParticipant === person.nom ? 5 : 3.8}
                    fill={person.color}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    className="chart-point"
                    onMouseEnter={() => onPointHover(person.nom, idx)}
                    onMouseLeave={onPointLeave}
                  />
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Llegenda interactiva dels participants */}
      <div className="chart-legend" role="group" aria-label="Llegenda de participants">
        {series.map((person) => {
          const active = selectedParticipant === person.nom;
          const dimmed = selectedParticipant !== null && !active;

          return (
            <button
              key={person.nom}
              type="button"
              onClick={() => onToggleParticipant(person.nom)}
              className={`legend-item ${active ? 'active' : ''} ${dimmed ? 'dimmed' : ''}`}
              aria-pressed={active}
            >
              <span className="legend-swatch" style={{ backgroundColor: person.color }} />
              <span className="legend-name">{person.nom}</span>
              <span className="legend-pts">{person.legendLabel}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
