import { POWIAT_BY_ID } from "../data/powiaty";
import { puzzleById, type Puzzle, ZAGADKI } from "../data/zagadki";
import { VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { puzzleNumberFor, seededShuffle, warsawDate } from "./daily";
import { compassLabel, haversineKm } from "./geo";
import { loadDaily } from "./storage";

export type Stage = 1 | 2 | 3 | "done";

export interface VoivodeshipGuess {
  id: string;
  distance: number;
  direction: string;
  correct: boolean;
}

export interface PowiatGuess {
  id: string;
  distance: number;
  direction: string;
  correct: boolean;
}

export interface GameState {
  mode: "daily" | "test";
  date: string;
  puzzleNumber: number;
  puzzleId: string;
  options: string[];
  stage: Stage;
  review: boolean;
  voivodeshipGuesses: VoivodeshipGuess[];
  powiatGuesses: PowiatGuess[];
  gminaGuesses: string[];
  voivodeshipSolved: boolean;
  powiatSolved: boolean;
  gminaSolved: boolean;
}

const LIMITS = { voivodeship: 3, powiat: 4, gmina: 2 } as const;

const STAGE_POINTS = {
  voivodeship: [300, 200, 100],
  powiat: [400, 300, 200, 100],
  gmina: [200, 100],
} as const;

export const MAX_SCORE = STAGE_POINTS.voivodeship[0] + STAGE_POINTS.powiat[0] + STAGE_POINTS.gmina[0];

export interface ScoreBreakdown {
  total: number;
  max: number;
  voivodeship: number;
  powiat: number;
  gmina: number;
  clicks: number;
}

function pointsFor(count: number, solved: boolean, table: readonly number[]): number {
  if (!solved || count < 1) return 0;
  return table[count - 1] ?? 0;
}

export function scoreGame(state: GameState): ScoreBreakdown {
  const voivodeshipLocked = state.stage !== 1 || state.review;
  const powiatLocked = state.stage === 3 || state.stage === "done" || (state.stage === 2 && state.review);
  const gminaLocked = state.stage === "done";
  const voivodeship = voivodeshipLocked
    ? pointsFor(state.voivodeshipGuesses.length, state.voivodeshipSolved, STAGE_POINTS.voivodeship)
    : 0;
  const powiat = powiatLocked ? pointsFor(state.powiatGuesses.length, state.powiatSolved, STAGE_POINTS.powiat) : 0;
  const gmina = gminaLocked ? pointsFor(state.gminaGuesses.length, state.gminaSolved, STAGE_POINTS.gmina) : 0;

  return {
    total: voivodeship + powiat + gmina,
    max: MAX_SCORE,
    voivodeship,
    powiat,
    gmina,
    clicks: state.voivodeshipGuesses.length + state.powiatGuesses.length + state.gminaGuesses.length,
  };
}

export function puzzleForNumber(number: number): Puzzle {
  const index = (number - 1) % ZAGADKI.length;
  return ZAGADKI[index];
}

export function createGame(mode: "daily" | "test", puzzleId?: string): GameState {
  const date = warsawDate();
  const puzzleNumber = puzzleNumberFor(date);
  const puzzle = puzzleId ? puzzleById(puzzleId) : puzzleForNumber(puzzleNumber);
  const seed = mode === "daily" ? puzzleNumber * 997 : Math.floor(Math.random() * 1_000_000);
  return {
    mode,
    date,
    puzzleNumber: mode === "daily" ? puzzleNumber : puzzleNumber,
    puzzleId: puzzle.id,
    options: seededShuffle([puzzle.gmina, ...puzzle.decoys], seed),
    stage: 1,
    review: false,
    voivodeshipGuesses: [],
    powiatGuesses: [],
    gminaGuesses: [],
    voivodeshipSolved: false,
    powiatSolved: false,
    gminaSolved: false,
  };
}

export function loadDailyGame(): GameState {
  const today = warsawDate();
  const saved = loadDaily<GameState>();
  if (saved && saved.date === today && saved.puzzleId && saved.mode === "daily") return saved;
  return createGame("daily");
}

export function guessVoivodeship(state: GameState, id: string): GameState {
  if (state.stage !== 1 || state.review) return state;
  if (state.voivodeshipGuesses.some((guess) => guess.id === id)) return state;
  const puzzle = puzzleById(state.puzzleId);
  const voivodeship = VOIVODESHIP_BY_ID[id];
  if (!voivodeship) return state;
  const correct = id === puzzle.voivodeshipId;
  const guesses = [
    ...state.voivodeshipGuesses,
    {
      id,
      distance: haversineKm(voivodeship.lat, voivodeship.lng, puzzle.lat, puzzle.lng),
      direction: compassLabel(voivodeship.lat, voivodeship.lng, puzzle.lat, puzzle.lng),
      correct,
    },
  ];
  return {
    ...state,
    voivodeshipGuesses: guesses,
    voivodeshipSolved: correct,
    review: correct || guesses.length >= LIMITS.voivodeship,
  };
}

export function guessPowiat(state: GameState, id: string): GameState {
  if (state.stage !== 2 || state.review) return state;
  if (state.powiatGuesses.some((guess) => guess.id === id)) return state;
  const puzzle = puzzleById(state.puzzleId);
  const guessed = POWIAT_BY_ID[id];
  const target = POWIAT_BY_ID[puzzle.powiatId];
  if (!guessed || !target || guessed.voivodeshipId !== puzzle.voivodeshipId) return state;
  const correct = id === puzzle.powiatId;
  const guesses = [
    ...state.powiatGuesses,
    {
      id,
      distance: haversineKm(guessed.lat, guessed.lng, target.lat, target.lng),
      direction: compassLabel(guessed.lat, guessed.lng, target.lat, target.lng),
      correct,
    },
  ];
  return {
    ...state,
    powiatGuesses: guesses,
    powiatSolved: correct,
    review: correct || guesses.length >= LIMITS.powiat,
  };
}

export function guessGmina(state: GameState, name: string): GameState {
  if (state.stage !== 3) return state;
  if (!state.options.includes(name) || state.gminaGuesses.includes(name)) return state;
  const puzzle = puzzleById(state.puzzleId);
  const correct = name === puzzle.gmina;
  const guesses = [...state.gminaGuesses, name];
  const done = correct || guesses.length >= LIMITS.gmina;
  return {
    ...state,
    gminaGuesses: guesses,
    gminaSolved: correct,
    stage: done ? "done" : state.stage,
  };
}

export function advance(state: GameState): GameState {
  if (!state.review) return state;
  if (state.stage === 1) return { ...state, stage: 2, review: false };
  if (state.stage === 2) return { ...state, stage: 3, review: false };
  return state;
}

export function squaresFor(correctFlags: boolean[], solved: boolean, limit: number): string {
  if (correctFlags.length === 0) return "🟥";
  return correctFlags
    .map((correct, index) => {
      if (correct) return "🟩";
      const lastAndFailed = !solved && index === correctFlags.length - 1 && correctFlags.length >= limit;
      return lastAndFailed ? "🟥" : "🟨";
    })
    .join("");
}

export function resultRows(state: GameState): [string, string, string] {
  const puzzle = puzzleById(state.puzzleId);
  return [
    squaresFor(
      state.voivodeshipGuesses.map((guess) => guess.correct),
      state.voivodeshipSolved,
      LIMITS.voivodeship,
    ),
    squaresFor(
      state.powiatGuesses.map((guess) => guess.correct),
      state.powiatSolved,
      LIMITS.powiat,
    ),
    squaresFor(
      state.gminaGuesses.map((name) => name === puzzle.gmina),
      state.gminaSolved,
      LIMITS.gmina,
    ),
  ];
}

export function shareText(state: GameState, streak: number): string {
  const [voivodeship, powiat, gmina] = resultRows(state);
  const title =
    state.mode === "daily"
      ? `Gminozgadka #${state.puzzleNumber}`
      : "Gminozgadka · runda testowa";
  const score = scoreGame(state);
  return [
    title,
    voivodeship,
    powiat,
    gmina,
    `Punkty: ${score.total}/${score.max}`,
    `Seria: ${streak}`,
    "Zagraj na: gminozgadka.pl",
  ].join("\n");
}

export function isWin(state: GameState): boolean {
  return state.voivodeshipSolved && state.powiatSolved && state.gminaSolved;
}

export function revealedHintCount(state: GameState): number {
  const puzzle = puzzleById(state.puzzleId);
  const fails =
    state.voivodeshipGuesses.filter((guess) => !guess.correct).length +
    state.powiatGuesses.filter((guess) => !guess.correct).length +
    state.gminaGuesses.filter((name) => name !== puzzle.gmina).length;
  const stageBonus = state.stage === 1 ? 0 : state.stage === 2 ? 1 : 2;
  return Math.min(3, 1 + fails + stageBonus);
}

export const ATTEMPT_LIMITS = LIMITS;
