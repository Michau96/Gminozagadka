import raw from "./enriched-hints.json";

export interface Enrichment {
  teryt: string;
  puzzleId: string;
  gmina: string;
  type: string;
  hints: string[];
  extras: string[];
  sources: string[];
}

const byId = raw.byId as Record<string, Enrichment>;

export function enrichmentFor(puzzleId: string): Enrichment | null {
  return byId[puzzleId] ?? null;
}

export function playHints(puzzle: { id: string; hints: readonly string[] }): string[] {
  const hints = enrichmentFor(puzzle.id)?.hints?.filter(Boolean) ?? [];
  if (hints.length >= 4) return hints.slice(0, 5);
  return [...puzzle.hints];
}
