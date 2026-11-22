import { puzzleById } from "../data/zagadki";

export interface ScoreBucket {
  label: string;
  count: number;
  yours: boolean;
}

export interface DailyField {
  betterThanPercent: number;
  averageScore: number;
  averageSeconds: number;
  buckets: ScoreBucket[];
}

const RANGES: [number, number, string][] = [
  [0, 200, "0-200"],
  [201, 400, "201-400"],
  [401, 600, "401-600"],
  [601, 800, "601-800"],
  [801, 1000, "801-1000"],
];

function hashSeed(puzzleId: string, puzzleNumber: number): number {
  let seed = (puzzleNumber * 997) >>> 0;
  for (let index = 0; index < puzzleId.length; index += 1) {
    seed = Math.imul(seed ^ puzzleId.charCodeAt(index), 16777619) >>> 0;
  }
  return seed || 1;
}

function unit(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function dailyField(puzzleId: string, puzzleNumber: number, playerScore: number): DailyField {
  const puzzle = puzzleById(puzzleId);
  const random = unit(hashSeed(puzzleId, puzzleNumber));
  const rarity = puzzle.population < 8000 ? -70 : puzzle.population < 20000 ? -25 : puzzle.population > 60000 ? 40 : 0;
  const wobble = Math.round((random() - 0.5) * 80);
  const mean = Math.min(760, Math.max(470, 610 + rarity + wobble));
  const scores: number[] = [];
  const times: number[] = [];
  for (let index = 0; index < 240; index += 1) {
    const noise = (random() + random() + random() + random() - 2) * 210;
    const score = Math.max(0, Math.min(1000, Math.round(mean + noise)));
    const seconds = Math.round(95 - (score - 500) / 12 + (random() - 0.5) * 24);
    scores.push(score);
    times.push(Math.max(18, Math.min(240, seconds)));
  }
  const below = scores.filter((score) => score < playerScore).length;
  return {
    betterThanPercent: Math.min(99, Math.round((below / scores.length) * 100)),
    averageScore: Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length),
    averageSeconds: Math.round(times.reduce((sum, seconds) => sum + seconds, 0) / times.length),
    buckets: RANGES.map(([from, to, label]) => ({
      label,
      count: scores.filter((score) => score >= from && score <= to).length,
      yours: playerScore >= from && playerScore <= to,
    })),
  };
}
