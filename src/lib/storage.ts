import { addDays } from "./daily";

export interface Streak {
  count: number;
  lastWinDate: string | null;
  best: number;
}

export interface HistoryEntry {
  date: string;
  puzzleNumber: number;
  won: boolean;
  score: number;
  rows: [string, string, string];
}

const STREAK_KEY = "wpg-streak-v1";
const HISTORY_KEY = "wpg-history-v1";
const DAILY_KEY = "wpg-daily-v1";
const THEME_KEY = "wpg-theme";
const HELP_SEEN_KEY = "gminozgadka_help_seen";
const DAY_PREFIX = "gminozgadka_day_";

export function dayStorageKey(date: string): string {
  return `${DAY_PREFIX}${date}`;
}

export function loadStreak(): Streak {
  const parsed = readJson<Partial<Streak>>(STREAK_KEY);
  if (!parsed || typeof parsed.count !== "number") return { count: 0, lastWinDate: null, best: 0 };
  const best = typeof parsed.best === "number" ? Math.max(parsed.best, parsed.count) : parsed.count;
  return { count: parsed.count, lastWinDate: parsed.lastWinDate ?? null, best };
}

export function loadHistory(): HistoryEntry[] {
  const parsed = readJson<Array<Partial<HistoryEntry>>>(HISTORY_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item) => {
    if (!item || typeof item.date !== "string" || typeof item.puzzleNumber !== "number" || !Array.isArray(item.rows)) return [];
    return [
      {
        date: item.date,
        puzzleNumber: item.puzzleNumber,
        won: Boolean(item.won),
        score: typeof item.score === "number" ? item.score : 0,
        rows: item.rows as [string, string, string],
      },
    ];
  });
}

export function loadDaily<T>(): T | null {
  return readJson<T>(DAILY_KEY);
}

export function loadDay<T>(date: string): T | null {
  return readJson<T>(dayStorageKey(date));
}

export function saveDay(date: string, value: unknown): void {
  localStorage.setItem(dayStorageKey(date), JSON.stringify(value));
}

export function loadHelpSeen(): boolean {
  return localStorage.getItem(HELP_SEEN_KEY) === "1";
}

export function saveHelpSeen(): void {
  localStorage.setItem(HELP_SEEN_KEY, "1");
}

export function loadTheme(): "light" | "dark" {
  return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
}

export function saveTheme(theme: "light" | "dark"): void {
  localStorage.setItem(THEME_KEY, theme);
}

export function settleStreak(date: string, puzzleId: string, won: boolean): Streak {
  const markerKey = `wpg-settled-${date}`;
  const current = loadStreak();
  if (localStorage.getItem(markerKey) === puzzleId) return current;

  localStorage.setItem(markerKey, puzzleId);
  if (!won) {
    const reset = { count: 0, lastWinDate: null, best: current.best };
    localStorage.setItem(STREAK_KEY, JSON.stringify(reset));
    return reset;
  }

  const count =
    current.lastWinDate === date ? current.count : current.lastWinDate === addDays(date, -1) ? current.count + 1 : 1;
  const next: Streak = { count, lastWinDate: date, best: Math.max(current.best, count) };
  localStorage.setItem(STREAK_KEY, JSON.stringify(next));
  return next;
}

export function rememberDay(entry: HistoryEntry): HistoryEntry[] {
  const history = loadHistory().filter((item) => item.date !== entry.date);
  const next = [entry, ...history].slice(0, 30);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
