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

export interface PassportDiscovery {
  puzzleId: string;
  gmina: string;
  voivodeshipId: string;
  date: string;
  score: number;
  sniper: boolean;
  niche: boolean;
}

export interface PassportStore {
  discoveries: PassportDiscovery[];
  badges: Record<string, string>;
}

const STREAK_KEY = "wpg-streak-v1";
const HISTORY_KEY = "wpg-history-v1";
const PASSPORT_KEY = "wpg-passport-v1";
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
  return parsed.filter(isHistoryEntry);
}

export function loadDaily<T>(): T | null {
  return readJson<T>(DAILY_KEY);
}

export function loadDay<T>(date: string): T | null {
  return readJson<T>(dayStorageKey(date));
}

export function saveDay(date: string, value: unknown): void {
  const existing = loadDay<{ stage?: string }>(date);
  const incoming = value as { stage?: string };
  if (existing?.stage === "done" && incoming?.stage !== "done") return;
  if (existing?.stage === "done" && incoming?.stage === "done") return;
  storageSet(dayStorageKey(date), JSON.stringify(value));
}

export function isGameStorageKey(key: string | null): boolean {
  if (!key) return false;
  return key === STREAK_KEY || key === HISTORY_KEY || key === PASSPORT_KEY || key.startsWith(DAY_PREFIX) || key.startsWith("wpg-settled-");
}

export function loadPassportStore(): PassportStore {
  const parsed = readJson<Partial<PassportStore>>(PASSPORT_KEY);
  if (!parsed || !Array.isArray(parsed.discoveries)) return { discoveries: [], badges: {} };
  const discoveries = parsed.discoveries.filter(isPassportDiscovery);
  const badges: Record<string, string> = {};
  if (parsed.badges && typeof parsed.badges === "object") {
    for (const [id, date] of Object.entries(parsed.badges)) {
      if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) badges[id] = date;
    }
  }
  return { discoveries, badges };
}

export function savePassportStore(store: PassportStore): void {
  storageSet(PASSPORT_KEY, JSON.stringify(store));
}

export function dateFromDayKey(key: string | null): string | null {
  if (!key?.startsWith(DAY_PREFIX)) return null;
  return key.slice(DAY_PREFIX.length);
}

export function loadHelpSeen(): boolean {
  return storageGet(HELP_SEEN_KEY) === "1";
}

export function saveHelpSeen(): void {
  storageSet(HELP_SEEN_KEY, "1");
}

export function loadTheme(): "light" | "dark" {
  return storageGet(THEME_KEY) === "dark" ? "dark" : "light";
}

export function saveTheme(theme: "light" | "dark"): void {
  storageSet(THEME_KEY, theme);
}

export function isDaySettled(date: string, puzzleId: string): boolean {
  return storageGet(`wpg-settled-${date}`) === puzzleId;
}

export function settleStreak(date: string, puzzleId: string, won: boolean): Streak {
  const markerKey = `wpg-settled-${date}`;
  const current = loadStreak();
  if (storageGet(markerKey) === puzzleId) return current;

  storageSet(markerKey, puzzleId);
  if (current.lastWinDate && current.lastWinDate > date) return current;
  if (!won) {
    const reset = { count: 0, lastWinDate: null, best: current.best };
    storageSet(STREAK_KEY, JSON.stringify(reset));
    return reset;
  }

  const count =
    current.lastWinDate === date ? current.count : current.lastWinDate === addDays(date, -1) ? current.count + 1 : 1;
  const next: Streak = { count, lastWinDate: date, best: Math.max(current.best, count) };
  storageSet(STREAK_KEY, JSON.stringify(next));
  return next;
}

export function rememberDay(entry: HistoryEntry): HistoryEntry[] {
  const history = loadHistory();
  const settled = storageGet(`wpg-settled-${entry.date}`);
  const existing = history.find((item) => item.puzzleNumber === entry.puzzleNumber || item.date === entry.date);
  if (existing && settled) return history;
  const next = [entry, ...history.filter((item) => item.puzzleNumber !== entry.puzzleNumber && item.date !== entry.date)].slice(0, 30);
  storageSet(HISTORY_KEY, JSON.stringify(next));
  return next;
}

const progressListeners = new Set<() => void>();

export function subscribeProgress(listener: () => void): () => void {
  progressListeners.add(listener);
  return () => progressListeners.delete(listener);
}

export function exportProgressCode(): string {
  const payload = JSON.stringify({ streak: loadStreak(), history: loadHistory(), passport: loadPassportStore() });
  const body = encodeBase64(payload);
  return `GZ1:${body}.${checksum(body)}`;
}

export function progressCodeError(code: string): string | null {
  return decodeProgress(code).error;
}

export function hasLocalProgress(): boolean {
  const streak = loadStreak();
  return loadHistory().length > 0 || streak.count > 0 || streak.best > 0;
}

export function importProgressCode(code: string, mode: "merge" | "replace"): string | null {
  const decoded = decodeProgress(code);
  if (decoded.error || !decoded.value) return decoded.error ?? "Ten kod jest niekompletny albo uszkodzony.";
  const incoming = decoded.value;
  const history = mode === "replace" ? incoming.history : mergeHistory(loadHistory(), incoming.history);
  const streak = mode === "replace" ? incoming.streak : mergeStreak(loadStreak(), incoming.streak);
  const passport = mode === "replace" ? incoming.passport : mergePassport(loadPassportStore(), incoming.passport);
  storageSet(HISTORY_KEY, JSON.stringify(history));
  storageSet(STREAK_KEY, JSON.stringify(streak));
  storageSet(PASSPORT_KEY, JSON.stringify(passport));
  for (const listener of progressListeners) listener();
  return null;
}

function mergeHistory(local: HistoryEntry[], incoming: HistoryEntry[]): HistoryEntry[] {
  const byDate = new Map<string, HistoryEntry>();
  for (const entry of [...incoming, ...local]) {
    const current = byDate.get(entry.date);
    if (!current || entry.score >= current.score) byDate.set(entry.date, entry);
  }
  return [...byDate.values()].sort((left, right) => (left.date < right.date ? 1 : -1)).slice(0, 30);
}

function mergeStreak(local: Streak, incoming: Streak): Streak {
  const chosen = !local.lastWinDate || (incoming.lastWinDate && incoming.lastWinDate > local.lastWinDate) ? incoming : local;
  return {
    count: chosen.count,
    lastWinDate: chosen.lastWinDate,
    best: Math.max(local.best, incoming.best, chosen.count),
  };
}

function mergePassport(local: PassportStore, incoming: PassportStore): PassportStore {
  const byId = new Map(local.discoveries.map((item) => [item.puzzleId, item]));
  for (const item of incoming.discoveries) {
    const current = byId.get(item.puzzleId);
    if (!current) {
      byId.set(item.puzzleId, item);
      continue;
    }
    byId.set(item.puzzleId, {
      ...current,
      date: current.date <= item.date ? current.date : item.date,
      score: Math.max(current.score, item.score),
      sniper: current.sniper || item.sniper,
      niche: current.niche || item.niche,
    });
  }
  return { discoveries: [...byId.values()], badges: { ...incoming.badges, ...local.badges } };
}

function decodeProgress(code: string): { value?: { streak: Streak; history: HistoryEntry[]; passport: PassportStore }; error: string | null } {
  const trimmed = code.trim();
  if (!trimmed.startsWith("GZ1:")) return { error: "To nie jest kod postępu Gminozgadki." };
  const packed = trimmed.slice(4);
  const split = packed.lastIndexOf(".");
  if (split <= 0) return { error: "Ten kod jest niekompletny albo uszkodzony." };
  const body = packed.slice(0, split);
  const sum = packed.slice(split + 1);
  if (sum !== checksum(body)) return { error: "Ten kod jest uszkodzony. Suma kontrolna się nie zgadza." };
  try {
    const parsed = JSON.parse(decodeBase64(body)) as { streak?: unknown; history?: unknown; passport?: unknown };
    if (!isStreak(parsed.streak) || !Array.isArray(parsed.history)) return { error: "Ten kod jest niekompletny albo uszkodzony." };
    const history = parsed.history.filter(isHistoryEntry);
    if (history.length !== parsed.history.length) return { error: "Ten kod jest niekompletny albo uszkodzony." };
    return { value: { streak: parsed.streak, history, passport: readPassportPayload(parsed.passport) }, error: null };
  } catch {
    return { error: "Ten kod jest niekompletny albo uszkodzony." };
  }
}

function readPassportPayload(value: unknown): PassportStore {
  if (!value || typeof value !== "object") return { discoveries: [], badges: {} };
  const parsed = value as Partial<PassportStore>;
  const discoveries = Array.isArray(parsed.discoveries) ? parsed.discoveries.filter(isPassportDiscovery) : [];
  const badges: Record<string, string> = {};
  if (parsed.badges && typeof parsed.badges === "object") {
    for (const [id, date] of Object.entries(parsed.badges)) {
      if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) badges[id] = date;
    }
  }
  return { discoveries, badges };
}

function isPassportDiscovery(item: unknown): item is PassportDiscovery {
  if (!item || typeof item !== "object") return false;
  const entry = item as Partial<PassportDiscovery>;
  return (
    typeof entry.puzzleId === "string" &&
    entry.puzzleId.length > 0 &&
    typeof entry.gmina === "string" &&
    entry.gmina.length > 0 &&
    typeof entry.voivodeshipId === "string" &&
    entry.voivodeshipId.length > 0 &&
    typeof entry.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
    typeof entry.score === "number" &&
    Number.isFinite(entry.score) &&
    typeof entry.sniper === "boolean" &&
    typeof entry.niche === "boolean"
  );
}

function isHistoryEntry(item: unknown): item is HistoryEntry {
  if (!item || typeof item !== "object") return false;
  const entry = item as Partial<HistoryEntry>;
  return (
    typeof entry.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
    typeof entry.puzzleNumber === "number" &&
    Number.isFinite(entry.puzzleNumber) &&
    typeof entry.won === "boolean" &&
    typeof entry.score === "number" &&
    Number.isFinite(entry.score) &&
    Array.isArray(entry.rows) &&
    entry.rows.length === 3 &&
    entry.rows.every((row) => typeof row === "string")
  );
}

function isStreak(value: unknown): value is Streak {
  if (!value || typeof value !== "object") return false;
  const streak = value as Partial<Streak>;
  return (
    typeof streak.count === "number" &&
    Number.isFinite(streak.count) &&
    streak.count >= 0 &&
    (streak.lastWinDate === null || (typeof streak.lastWinDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(streak.lastWinDate))) &&
    typeof streak.best === "number" &&
    Number.isFinite(streak.best) &&
    streak.best >= 0
  );
}

function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decodeBase64(value: string): string {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function checksum(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function readJson<T>(key: string): T | null {
  try {
    const raw = storageGet(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Pełna pamięć przeglądarki albo tryb prywatny nie powinny zatrzymać gry. */
  }
}
