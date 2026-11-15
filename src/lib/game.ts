import { POWIAT_BY_ID } from "../data/powiaty";
import { puzzleById, type Puzzle, ZAGADKI } from "../data/zagadki";
import { VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { formatPuzzleNumber, isPlayableDate, polishDate, puzzleNumberFor, seededShuffle, warsawDate } from "./daily";
import { compassLabel, haversineKm } from "./geo";
import { loadDaily, loadDay, saveDay } from "./storage";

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
  mode: "daily" | "archive" | "test";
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
  startedAt: number | null;
  finishedAt: number | null;
}

const LIMITS = { voivodeship: 3, powiat: 4, gmina: 2 } as const;

const GMINA_POINTS = [250, 150] as const;

export const VOIVODESHIP_MAX = 250;
export const POWIAT_MAX = 350;
export const GMINA_MAX = GMINA_POINTS[0];
export const ACCURACY_MAX = VOIVODESHIP_MAX + POWIAT_MAX + GMINA_MAX;
export const TIME_MAX = 150;
export const MAX_SCORE = ACCURACY_MAX + TIME_MAX;

export interface ScoreBreakdown {
  total: number;
  max: number;
  voivodeship: number;
  voivodeshipMax: number;
  voivodeshipNote: string;
  voivodeshipFormula: string;
  powiat: number;
  powiatMax: number;
  powiatNote: string;
  powiatFormula: string;
  gmina: number;
  gminaMax: number;
  voivodeshipTries: number;
  powiatTries: number;
  gminaTries: number;
  voivodeshipSolved: boolean;
  powiatSolved: boolean;
  gminaSolved: boolean;
  timeSeconds: number | null;
  timePoints: number;
  timeMax: number;
  timeLabel: string | null;
  clicks: number;
}

interface StagePoints {
  total: number;
  note: string;
  formula: string;
}

function pointsFor(count: number, solved: boolean, table: readonly number[]): number {
  if (!solved || count < 1) return 0;
  return table[count - 1] ?? 0;
}

function kmLabel(distance: number): string {
  return `${Math.round(distance)} km`;
}

function voivodeshipCloseness(distance: number, neighbor: boolean, full: number): number {
  if (neighbor || distance < 150) return full;
  if (distance < 300) return Math.round(full / 2);
  return 0;
}

function scoreVoivodeship(state: GameState, locked: boolean): StagePoints {
  if (!locked) return { total: 0, note: "", formula: `0 / ${VOIVODESHIP_MAX} pkt` };
  const puzzle = puzzleById(state.puzzleId);
  const neighbors = VOIVODESHIP_BY_ID[puzzle.voivodeshipId]?.neighbors ?? [];
  const misses = state.voivodeshipGuesses.filter((guess) => !guess.correct);
  const award = (distance: number, id: string, full: number) => voivodeshipCloseness(distance, neighbors.includes(id), full);
  if (state.voivodeshipSolved && misses.length === 0) {
    return { total: 250, note: "", formula: `250 / ${VOIVODESHIP_MAX} pkt` };
  }
  if (state.voivodeshipSolved && misses.length === 1) {
    const bonus = award(misses[0].distance, misses[0].id, 50);
    return { total: 150 + bonus, note: `1. strzał ${kmLabel(misses[0].distance)}`, formula: `150 + ${bonus} pkt` };
  }
  if (state.voivodeshipSolved && misses.length >= 2) {
    const bonuses = misses.slice(0, 2).map((guess) => award(guess.distance, guess.id, 50));
    const bonus = Math.round(bonuses.reduce((sum, value) => sum + value, 0) / bonuses.length);
    const average = misses.slice(0, 2).reduce((sum, guess) => sum + guess.distance, 0) / 2;
    return { total: 75 + bonus, note: `śr. błąd ${kmLabel(average)}`, formula: `75 + ${bonus} pkt` };
  }
  if (misses.length === 0) return { total: 0, note: "", formula: `0 / ${VOIVODESHIP_MAX} pkt` };
  const best = misses.reduce((chosen, guess) => {
    const chosenAward = award(chosen.distance, chosen.id, 40);
    const nextAward = award(guess.distance, guess.id, 40);
    return nextAward > chosenAward || (nextAward === chosenAward && guess.distance < chosen.distance) ? guess : chosen;
  });
  const consolation = award(best.distance, best.id, 40);
  return { total: consolation, note: `najlepszy ${kmLabel(best.distance)}`, formula: `${consolation} pkt` };
}

function powiatPrecision(averageKm: number): number {
  if (averageKm < 40) return 50;
  if (averageKm < 80) return 35;
  if (averageKm < 150) return 15;
  return 0;
}

function powiatConsolation(bestKm: number): number {
  if (bestKm < 25) return 40;
  if (bestKm < 50) return 25;
  return 0;
}

function scorePowiat(state: GameState, locked: boolean): StagePoints {
  if (!locked) return { total: 0, note: "", formula: `0 / ${POWIAT_MAX} pkt` };
  const misses = state.powiatGuesses.filter((guess) => !guess.correct);
  const bases = [350, 250, 175, 100];
  if (state.powiatSolved && misses.length === 0) {
    return { total: 350, note: "", formula: `350 / ${POWIAT_MAX} pkt` };
  }
  if (state.powiatSolved && misses.length > 0) {
    const average = misses.reduce((sum, guess) => sum + guess.distance, 0) / misses.length;
    const bonus = powiatPrecision(average);
    const base = bases[misses.length] ?? 100;
    return { total: base + bonus, note: `śr. błąd ${kmLabel(average)}`, formula: `${base} + ${bonus} pkt` };
  }
  if (misses.length === 0) return { total: 0, note: "", formula: `0 / ${POWIAT_MAX} pkt` };
  const best = Math.min(...misses.map((guess) => guess.distance));
  const consolation = powiatConsolation(best);
  return { total: consolation, note: `najlepszy ${kmLabel(best)}`, formula: `${consolation} pkt` };
}

export function scoreGame(state: GameState): ScoreBreakdown {
  const voivodeshipLocked = state.stage !== 1 || state.review;
  const powiatLocked = state.stage === 3 || state.stage === "done" || (state.stage === 2 && state.review);
  const gminaLocked = state.stage === "done";
  const voivodeshipScore = scoreVoivodeship(state, voivodeshipLocked);
  const powiatScore = scorePowiat(state, powiatLocked);
  const voivodeship = voivodeshipScore.total;
  const powiat = powiatScore.total;
  const gmina = gminaLocked ? pointsFor(state.gminaGuesses.length, state.gminaSolved, GMINA_POINTS) : 0;
  const timeSeconds = elapsedSeconds(state);
  const bonus =
    state.stage === "done" && timeSeconds != null ? timeBonus(timeSeconds, state.gminaSolved) : { points: 0, label: null };

  return {
    total: voivodeship + powiat + gmina + bonus.points,
    max: MAX_SCORE,
    voivodeship,
    voivodeshipMax: VOIVODESHIP_MAX,
    voivodeshipNote: voivodeshipScore.note,
    voivodeshipFormula: voivodeshipScore.formula,
    powiat,
    powiatMax: POWIAT_MAX,
    powiatNote: powiatScore.note,
    powiatFormula: powiatScore.formula,
    gmina,
    gminaMax: GMINA_MAX,
    voivodeshipTries: state.voivodeshipGuesses.length,
    powiatTries: state.powiatGuesses.length,
    gminaTries: state.gminaGuesses.length,
    voivodeshipSolved: state.voivodeshipSolved,
    powiatSolved: state.powiatSolved,
    gminaSolved: state.gminaSolved,
    timeSeconds,
    timePoints: bonus.points,
    timeMax: TIME_MAX,
    timeLabel: bonus.label,
    clicks: state.voivodeshipGuesses.length + state.powiatGuesses.length + state.gminaGuesses.length,
  };
}

export function elapsedSeconds(state: Pick<GameState, "startedAt" | "finishedAt" | "stage">, now = Date.now()): number | null {
  if (state.startedAt == null) return null;
  const end = state.finishedAt ?? now;
  const elapsedMs = end - state.startedAt;
  if (state.finishedAt != null && elapsedMs < 1000) return null;
  return Math.max(0, Math.floor(elapsedMs / 1000));
}

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function timeBonus(seconds: number, gminaSolved: boolean): { points: number; label: string | null } {
  if (!gminaSolved) return { points: 0, label: null };
  if (seconds < 30) return { points: 150, label: "Błyskawica ⚡" };
  if (seconds <= 60) return { points: 100, label: "Szybko 🔥" };
  if (seconds <= 120) return { points: 50, label: "Dobry czas ⏱️" };
  return { points: 0, label: null };
}

function hydrateTiming(state: GameState): GameState {
  const now = Date.now();
  if (typeof state.startedAt === "number") {
    const finishedAt = state.stage === "done" ? (typeof state.finishedAt === "number" ? state.finishedAt : now) : null;
    return { ...state, startedAt: state.startedAt, finishedAt };
  }
  if (state.stage === "done") return { ...state, startedAt: null, finishedAt: null };
  return { ...state, startedAt: now, finishedAt: null };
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
    startedAt: Date.now(),
    finishedAt: null,
  };
}

export function createDatedGame(date: string): GameState {
  const puzzleNumber = puzzleNumberFor(date);
  const puzzle = puzzleForNumber(puzzleNumber);
  return {
    mode: date === warsawDate() ? "daily" : "archive",
    date,
    puzzleNumber,
    puzzleId: puzzle.id,
    options: seededShuffle([puzzle.gmina, ...puzzle.decoys], puzzleNumber * 997),
    stage: 1,
    review: false,
    voivodeshipGuesses: [],
    powiatGuesses: [],
    gminaGuesses: [],
    voivodeshipSolved: false,
    powiatSolved: false,
    gminaSolved: false,
    startedAt: Date.now(),
    finishedAt: null,
  };
}

export function loadDayGame(date: string): GameState {
  const today = warsawDate();
  const target = isPlayableDate(date, today) ? date : today;
  const expected = puzzleForNumber(puzzleNumberFor(target));
  const saved = loadDay<GameState>(target) ?? migratedDaily(target, expected.id);
  if (saved && saved.date === target && saved.puzzleId === expected.id && saved.mode !== "test") return hydrateTiming(saved);
  return createDatedGame(target);
}

function migratedDaily(date: string, puzzleId: string): GameState | null {
  const legacy = loadDaily<GameState>();
  if (!legacy || legacy.date !== date || legacy.puzzleId !== puzzleId || legacy.mode === "test") return null;
  saveDay(date, legacy);
  return legacy;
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
    finishedAt: done ? Date.now() : state.finishedAt,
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
  const number = formatPuzzleNumber(state.puzzleNumber);
  const title =
    state.mode === "archive"
      ? `Gminozgadka #${number} [Archiwum]`
      : state.mode === "daily"
        ? `Gminozgadka #${number} (${polishDate(state.date)})`
        : "Gminozgadka · runda testowa";
  const score = scoreGame(state);
  return [
    title,
    voivodeship,
    powiat,
    gmina,
    `Wynik: ${score.total}/${score.max} pkt · Czas: ${score.timeSeconds == null ? "—" : formatClock(score.timeSeconds)}`,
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
