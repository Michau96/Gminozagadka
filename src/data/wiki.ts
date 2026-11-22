import raw from "./wiki-enrichment.json";

export interface WikiPerson {
  name: string;
  description: string;
}

export interface WikiPlace {
  name: string;
  article: string;
}

export interface WikiEntry {
  teryt: string;
  puzzleId: string;
  gmina: string;
  type: string;
  title: string;
  extract: string;
  page: string;
  wikidataId: string;
  people: WikiPerson[];
  places: WikiPlace[];
  hint: string;
}

const entries = Object.values(raw as Record<string, WikiEntry>);

const byPuzzle = new Map(entries.filter((item) => item?.puzzleId).map((item) => [item.puzzleId, item]));

export function wikiForPuzzle(puzzleId: string): WikiEntry | null {
  return byPuzzle.get(puzzleId) ?? null;
}

export function gradedHints(puzzle: { id: string; gmina: string; hints: readonly string[] }): string[] {
  const wiki = wikiForPuzzle(puzzle.id);
  if (!wiki?.hint) return [...puzzle.hints];
  const hint = wiki.hint.replace(new RegExp(puzzle.gmina.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), "ta gmina");
  return [puzzle.hints[0], hint, puzzle.hints[2] ?? puzzle.hints[puzzle.hints.length - 1]].map((line) => line.replace(/[—–]/g, "-"));
}
