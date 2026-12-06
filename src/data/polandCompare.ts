import rawCompare from "./gus-compare.json";
import { GMINA_BY_TERYT } from "./gus";

export const POLAND = {
  population: 15_200,
  areaKm2: 126,
  density: 121,
  wageIndex: 100,
} as const;

export interface CompareRow {
  id: string;
  label: string;
  valueLabel: string;
  deltaLabel: string;
  above: boolean;
  /** Pozycja końca paska, 4–96. Średnia krajowa stoi na 50. */
  width: number;
}

interface CompareRecord {
  areaKm2?: number | null;
  wageIndex?: number | null;
}

const byTeryt = (rawCompare as { byTeryt?: Record<string, CompareRecord> }).byTeryt ?? {};

function positive(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function grouped(value: number): string {
  return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

export function deltaLabel(value: number, average: number): string {
  const pct = Math.round((value / average - 1) * 100);
  return `${pct > 0 ? "+" : ""}${pct}% vs Polska`;
}

/** Skala logarytmiczna: średnia krajowa zostaje w połowie paska. */
export function barWidth(value: number, average: number): number {
  const steps = Math.log(value / average) / Math.log(2);
  const position = 0.5 + steps * 0.16;
  return Math.round(Math.min(0.96, Math.max(0.04, position)) * 1000) / 10;
}

function row(id: string, label: string, valueLabel: string, value: number, average: number): CompareRow {
  return {
    id,
    label,
    valueLabel,
    deltaLabel: deltaLabel(value, average),
    above: value >= average,
    width: barWidth(value, average),
  };
}

export function polandRows(population: number, teryt: string | undefined): CompareRow[] {
  const gus = teryt ? GMINA_BY_TERYT.get(teryt) : undefined;
  const extra = teryt ? byTeryt[teryt] : undefined;
  const people = positive(gus?.population) ?? positive(population);
  const area = positive(gus?.areaKm2) ?? positive(extra?.areaKm2);
  const wage = positive(gus?.wageIndex) ?? positive(extra?.wageIndex);
  const rows: CompareRow[] = [];
  if (people != null) {
    rows.push(row("population", "Liczba mieszkańców", `${grouped(people)} mieszk.`, people, POLAND.population));
  }
  if (area != null) {
    const areaLabel = area >= 10 ? `${grouped(area)} km²` : `${area.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km²`;
    rows.push(row("area", "Powierzchnia gminy", areaLabel, area, POLAND.areaKm2));
  }
  if (people != null && area != null) {
    const density = people / area;
    rows.push(row("density", "Gęstość zaludnienia", `${grouped(density)} os./km²`, density, POLAND.density));
  }
  if (wage != null) {
    rows.push(row("wage", "Wynagrodzenia w powiecie", `${grouped(wage)}% średniej`, wage, POLAND.wageIndex));
  }
  return rows;
}
