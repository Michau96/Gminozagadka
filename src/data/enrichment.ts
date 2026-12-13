import raw from "./enriched-hints.json";
import { fold } from "../lib/geo";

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

const PERSON_FACT = /związan\p{L}*\s+jest\s+(?:osoba|postać):\s*([^,.(]+)/iu;

export function personIdentity(name: string): string {
  return fold(name).replace(/[^a-z0-9]+/g, " ").trim();
}

export function personNameKey(line: string): string | null {
  const match = line.match(PERSON_FACT);
  if (!match) return null;
  return personIdentity(match[1]) || null;
}

export function dedupePersonFacts(lines: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const line of lines) {
    if (!line) continue;
    const key = personNameKey(line);
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    } else if (unique.includes(line)) {
      continue;
    }
    unique.push(line);
  }
  return unique;
}

export function playHints(puzzle: { id: string; hints: readonly string[] }): string[] {
  const hints = dedupePersonFacts(enrichmentFor(puzzle.id)?.hints ?? []);
  if (hints.length >= 4) return hints.slice(0, 5);
  return dedupePersonFacts(puzzle.hints);
}
