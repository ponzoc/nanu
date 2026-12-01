import type { RanquingParticipant } from '../types';

export const PARTICIPANT_COLORS = [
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
] as const;

export const CHART_MARGIN = {
  top: 24,
  right: 28,
  bottom: 42,
  left: 48,
} as const;

export const CHART_PLOT_HEIGHT = 320;

export interface ChartLayout {
  yMax: number;
  yTicks: number[];
  plotWidth: number;
  plotHeight: number;
  svgWidth: number;
  svgHeight: number;
  getX: (index: number) => number;
  getY: (value: number) => number;
}

export function sortParticipantsForChart(
  participants: readonly RanquingParticipant[]
): RanquingParticipant[] {
  return [...participants].sort(
    (a, b) => b.punts - a.punts || b.premis - a.premis || a.nom.localeCompare(b.nom, 'ca')
  );
}

export function buildChartLayout(
  numJornades: number,
  allValues: readonly number[],
  minYMax = 15,
  yStep = 5
): ChartLayout {
  const maxValue = Math.max(minYMax, ...allValues);
  const yMax = Math.ceil(maxValue / yStep) * yStep;

  const yTicks: number[] = [];
  for (let v = 0; v <= yMax; v += yStep) {
    yTicks.push(v);
  }

  const stepX = numJornades > 10 ? 58 : 72;
  const plotWidth = Math.max(540, (numJornades - 1) * stepX + 80);
  const plotHeight = CHART_PLOT_HEIGHT;
  const svgWidth = CHART_MARGIN.left + plotWidth + CHART_MARGIN.right;
  const svgHeight = CHART_MARGIN.top + plotHeight + CHART_MARGIN.bottom;

  const getX = (index: number): number => {
    if (numJornades <= 1) {
      return CHART_MARGIN.left + plotWidth / 2;
    }
    return CHART_MARGIN.left + (index / (numJornades - 1)) * plotWidth;
  };

  const getY = (value: number): number => {
    return CHART_MARGIN.top + plotHeight - (value / yMax) * plotHeight;
  };

  return {
    yMax,
    yTicks,
    plotWidth,
    plotHeight,
    svgWidth,
    svgHeight,
    getX,
    getY,
  };
}