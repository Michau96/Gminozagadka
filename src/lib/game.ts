import scheduleFile from "../data/schedule.json";
import { POWIAT_BY_ID } from "../data/powiaty";
import { gminasFor, puzzleGmina } from "../data/gus";
import { VOIVODESHIP_BY_ID } from "../data/wojewodztwa";
import { playHints } from "../data/enrichment";
import { puzzleById, type Puzzle, ZAGADKI } from "../data/zagadki";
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

export interface GminaGuess {
  id: string;
  distance: number;
  direction: string;
  correct: boolean;
}

export interface GameState {
  mode: "daily" | "archive" | "test";
  date: string;
  puzzleNumber: number;
  /** Numer dnia zamrożony przy starcie rundy. Nie zmienia się po północy. */
  sessionDayNumber: number;
  puzzleId: string;
  options: string[];
  stage: Stage;
  review: boolean;
  voivodeshipGuesses: VoivodeshipGuess[];
  powiatGuesses: PowiatGuess[];
  gminaGuesses: GminaGuess[];
  voivodeshipSolved: boolean;
  powiatSolved: boolean;
  gminaSolved: boolean;
  startedAt: number | null;
  finishedAt: number | null;
}

const LIMITS = { voivodeship: 5, powiat: 5, gmina: 5 } as const;

const VOIVODESHIP_BASE = [250, 175, 125, 80, 40] as const;
const POWIAT_BASE = [350, 250, 180, 115, 60] as const;
const VOIVODESHIP_CLOSE = [0, 35, 30, 25, 20] as const;
const POWIAT_CLOSE = [0, 45, 40, 35, 30] as const;
const GMINA_POINTS = [250, 210, 175, 140, 105] as const;

export const VOIVODESHIP_MAX = VOIVODESHIP_BASE[0];
export const POWIAT_MAX = POWIAT_BASE[0];
export const GMINA_MAX = GMINA_POINTS[0];
export const ACCURACY_MAX = VOIVODESHIP_MAX + POWIAT_MAX + GMINA_MAX;
export const TIME_MAX = 150;
export const MAX_SCORE = ACCURACY_MAX + TIME_MAX;

export interface ScoreBreakdown {
  total: number;
  max: number;
  voivodeship: number;
  voivodeshipMax: number;
  powiat: number;
  powiatMax: number;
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

function pointsFor(count: number, solved: boolean, table: readonly number[]): number {
  if (!solved || count < 1) return 0;
  return table[count - 1] ?? 0;
}

function voivodeshipCloseness(distance: number, neighbor: boolean): number {
  if (neighbor || distance < 150) return 1;
  if (distance < 300) return 0.5;
  return 0;
}

function powiatCloseness(distance: number): number {
  if (distance < 40) return 1;
  if (distance < 80) return 0.7;
  if (distance < 150) return 0.3;
  return 0;
}

function scoredWithCloseness(
  solved: boolean,
  tries: number,
  bases: readonly number[],
  caps: readonly number[],
  closeness: number[],
): number {
  if (!solved || tries < 1 || tries > bases.length) return 0;
  const base = bases[tries - 1] ?? 0;
  if (closeness.length === 0) return base;
  const cap = caps[tries - 1] ?? 0;
  const ratio = closeness.reduce((sum, value) => sum + value, 0) / closeness.length;
  return base + Math.round(ratio * cap);
}

function scoreVoivodeship(state: GameState, locked: boolean): number {
  if (!locked) return 0;
  const puzzle = puzzleById(state.puzzleId);
  const neighbors = VOIVODESHIP_BY_ID[puzzle.voivodeshipId]?.neighbors ?? [];
  const misses = state.voivodeshipGuesses.filter((guess) => !guess.correct);
  return scoredWithCloseness(
    state.voivodeshipSolved,
    state.voivodeshipGuesses.length,
    VOIVODESHIP_BASE,
    VOIVODESHIP_CLOSE,
    misses.map((guess) => voivodeshipCloseness(guess.distance, neighbors.includes(guess.id))),
  );
}

function scorePowiat(state: GameState, locked: boolean): number {
  if (!locked) return 0;
  const misses = state.powiatGuesses.filter((guess) => !guess.correct);
  return scoredWithCloseness(
    state.powiatSolved,
    state.powiatGuesses.length,
    POWIAT_BASE,
    POWIAT_CLOSE,
    misses.map((guess) => powiatCloseness(guess.distance)),
  );
}

export function scoreGame(state: GameState): ScoreBreakdown {
  const voivodeshipLocked = state.stage !== 1 || state.review;
  const powiatLocked = state.stage === 3 || state.stage === "done" || (state.stage === 2 && state.review);
  const gminaLocked = state.stage === "done";
  const voivodeship = scoreVoivodeship(state, voivodeshipLocked);
  const powiat = scorePowiat(state, powiatLocked);
  const gmina = gminaLocked ? pointsFor(state.gminaGuesses.length, state.gminaSolved, GMINA_POINTS) : 0;
  const timeSeconds = elapsedSeconds(state);
  const bonus =
    state.stage === "done" && timeSeconds != null ? timeBonus(timeSeconds, state.gminaSolved) : { points: 0, label: null };

  return {
    total: voivodeship + powiat + gmina + bonus.points,
    max: MAX_SCORE,
    voivodeship,
    voivodeshipMax: VOIVODESHIP_MAX,
    powiat,
    powiatMax: POWIAT_MAX,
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
  if (seconds < 30) return { points: 150, label: "Błyskawicznie" };
  if (seconds <= 60) return { points: 100, label: "Szybko" };
  if (seconds <= 120) return { points: 50, label: "Dobry czas" };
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

const SCHEDULE = scheduleFile as { schedule?: { puzzleId: string }[] };

export function puzzleForNumber(number: number): Puzzle {
  const days = SCHEDULE.schedule ?? [];
  const length = days.length || ZAGADKI.length;
  const day = ((Math.max(1, Math.floor(number)) - 1) % length) + 1;
  const entry = days[day - 1];
  if (entry?.puzzleId) return puzzleById(entry.puzzleId);
  return ZAGADKI[(day - 1) % ZAGADKI.length];
}

export function createGame(mode: "daily" | "test", puzzleId?: string): GameState {
  const date = warsawDate();
  const puzzleNumber = puzzleNumberFor(date);
  const puzzle = puzzleId ? puzzleById(puzzleId) : puzzleForNumber(puzzleNumber);
  const seed = mode === "daily" ? puzzleNumber * 997 : Math.floor(Math.random() * 1_000_000);
  return {
    mode,
    date,
    puzzleNumber,
    sessionDayNumber: puzzleNumber,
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
    sessionDayNumber: puzzleNumber,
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
  if (saved && saved.date === target && saved.puzzleId === expected.id && saved.mode !== "test") {
    return freezeSession(hydrateTiming(hydrateGminaGuesses(saved)));
  }
  return createDatedGame(target);
}

export function attemptCount(state: Pick<GameState, "voivodeshipGuesses" | "powiatGuesses" | "gminaGuesses">): number {
  return state.voivodeshipGuesses.length + state.powiatGuesses.length + state.gminaGuesses.length;
}

export function sessionDay(state: Pick<GameState, "sessionDayNumber" | "puzzleNumber">): number {
  return state.sessionDayNumber || state.puzzleNumber;
}

function hydrateGminaGuesses(state: GameState): GameState {
  const puzzle = puzzleById(state.puzzleId);
  const gminaGuesses = (state.gminaGuesses ?? []).map((guess) => {
    if (typeof guess === "string") return { id: guess, distance: 0, direction: "", correct: guess === puzzle.gmina };
    return guess;
  });
  return { ...state, gminaGuesses };
}

function freezeSession<T extends GameState>(state: T): T {
  return { ...state, sessionDayNumber: state.sessionDayNumber || state.puzzleNumber };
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
    review: correct,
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
    review: correct,
  };
}

export function guessGmina(state: GameState, id: string): GameState {
  if (state.stage !== 3 || state.review) return state;
  if (state.gminaGuesses.some((guess) => guess.id === id)) return state;
  const puzzle = puzzleById(state.puzzleId);
  const target = puzzleGmina(puzzle);
  const guessed = gminasFor(puzzle).find((item) => item.bdlId === id);
  if (!target || !guessed) return state;
  const correct = guessed.bdlId === target.bdlId;
  const guesses = [
    ...state.gminaGuesses,
    {
      id,
      distance: haversineKm(guessed.lat, guessed.lng, target.lat, target.lng),
      direction: compassLabel(guessed.lat, guessed.lng, target.lat, target.lng),
      correct,
    },
  ];
  return {
    ...state,
    gminaGuesses: guesses,
    gminaSolved: correct,
    stage: correct ? "done" : state.stage,
    finishedAt: correct ? Date.now() : state.finishedAt,
  };
}

export function revealStage(state: GameState): GameState {
  if (state.review) return state;
  if (state.stage === 1 && !state.voivodeshipSolved && state.voivodeshipGuesses.length >= LIMITS.voivodeship) {
    return { ...state, review: true };
  }
  if (state.stage === 2 && !state.powiatSolved && state.powiatGuesses.length >= LIMITS.powiat) {
    return { ...state, review: true };
  }
  if (state.stage === 3 && !state.gminaSolved && state.gminaGuesses.length >= LIMITS.gmina) {
    return { ...state, stage: "done", finishedAt: Date.now() };
  }
  return state;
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
      state.gminaGuesses.map((guess) => guess.correct),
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
    `Wynik: ${score.total}/${score.max} pkt · Czas: ${score.timeSeconds == null ? "-" : formatClock(score.timeSeconds)}`,
    `Seria: ${streak}`,
    `Zagraj na: ${shareHost()}`,
  ].join("\n");
}

export function shareHost(): string {
  if (typeof window === "undefined" || !window.location?.origin) return "gminozagadka.vercel.app";
  return window.location.origin.replace(/^https?:\/\//, "") || "gminozagadka.vercel.app";
}

export function isWin(state: GameState): boolean {
  return state.voivodeshipSolved && state.powiatSolved && state.gminaSolved;
}

export function revealedHintCount(state: GameState): number {
  const puzzle = puzzleById(state.puzzleId);
  const fails =
    state.voivodeshipGuesses.filter((guess) => !guess.correct).length +
    state.powiatGuesses.filter((guess) => !guess.correct).length +
    state.gminaGuesses.filter((guess) => !guess.correct).length;
  const stageBonus = state.stage === 1 ? 0 : state.stage === 2 ? 1 : 2;
  const total = Math.max(1, playHints(puzzle).length);
  return Math.min(total, 1 + fails + stageBonus);
}

export const ATTEMPT_LIMITS = LIMITS;
