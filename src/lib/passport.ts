import { VOIVODESHIPS } from "../data/wojewodztwa";
import { ZAGADKI, puzzleById } from "../data/zagadki";
import { warsawDate } from "./daily";
import { puzzleForNumber, scoreGame, type GameState } from "./game";
import {
  dateFromDayKey,
  loadDay,
  loadHistory,
  loadPassportStore,
  loadStreak,
  savePassportStore,
  type HistoryEntry,
  type PassportDiscovery,
  type PassportStore,
  type Streak,
} from "./storage";

export const PASSPORT_GMINA_TOTAL = ZAGADKI.length;
export const PASSPORT_VOIVODESHIP_TOTAL = VOIVODESHIPS.length;

export type BadgeId = "obiezyświat" | "snajper" | "nisze" | "kartograf" | "wyprawa";

export interface BadgeSpec {
  id: BadgeId;
  title: string;
  locked: string;
}

export const PASSPORT_BADGES: BadgeSpec[] = [
  { id: "obiezyświat", title: "Obieżyświat (16/16)", locked: "Odgadnij po jednej gminie w każdym z 16 województw." },
  { id: "snajper", title: "Snajper TERYT", locked: "Traf gminę za pierwszym razem w każdym z 3 etapów." },
  { id: "nisze", title: "Znawca Nisz", locked: "Ukończ 10 zagadek z koszyka gmin niszowych." },
  { id: "kartograf", title: "Kartograf na Medal", locked: "Zdobądź ponad 900 pkt w jednej zagadce dnia." },
  { id: "wyprawa", title: "Tygodniowa Wyprawa", locked: "Utrzymaj serię przez minimum 7 dni z rzędu." },
];

export interface RegionPassport {
  id: string;
  name: string;
  count: number;
  gminas: string[];
  tone: 0 | 1 | 2 | 3;
}

export interface ComputedPassport {
  discoveries: PassportDiscovery[];
  regions: RegionPassport[];
  uniqueGminas: number;
  percent: number;
  voivodeshipsCleared: number;
  badges: Record<BadgeId, string | null>;
}

export function recordPassport(state: GameState): void {
  if (state.mode === "test" || state.stage !== "done" || !state.gminaSolved) return;
  const discovery = discoveryFromState(state);
  if (!discovery) return;
  const store = mergeStore(loadPassportStore(), [discovery]);
  savePassportStore(withBadges(store, loadStreak(), warsawDate()));
}

export function loadComputedPassport(): ComputedPassport {
  const history = loadHistory();
  const streak = loadStreak();
  const fromHistory = history.flatMap(discoveryFromHistory);
  const fromDays = completedDayStates().flatMap((state) => {
    const item = discoveryFromState(state);
    return item ? [item] : [];
  });
  const store = withBadges(mergeStore(loadPassportStore(), [...fromHistory, ...fromDays]), streak, warsawDate());
  savePassportStore(store);
  return computePassport(store);
}

function computePassport(store: PassportStore): ComputedPassport {
  const byVoivodeship = new Map<string, PassportDiscovery[]>();
  for (const item of store.discoveries) {
    const list = byVoivodeship.get(item.voivodeshipId) ?? [];
    list.push(item);
    byVoivodeship.set(item.voivodeshipId, list);
  }
  const regions: RegionPassport[] = VOIVODESHIPS.map((voivodeship) => {
    const items = [...(byVoivodeship.get(voivodeship.id) ?? [])].sort((left, right) => left.gmina.localeCompare(right.gmina, "pl", { sensitivity: "base" }));
    const names = [...new Set(items.map((item) => item.gmina))];
    return { id: voivodeship.id, name: voivodeship.name, count: names.length, gminas: names, tone: toneFor(names.length) };
  });
  const uniqueGminas = store.discoveries.length;
  return {
    discoveries: store.discoveries,
    regions,
    uniqueGminas,
    percent: PASSPORT_GMINA_TOTAL ? Math.round((uniqueGminas / PASSPORT_GMINA_TOTAL) * 100) : 0,
    voivodeshipsCleared: regions.filter((region) => region.count > 0).length,
    badges: {
      "obiezyświat": store.badges["obiezyświat"] ?? null,
      snajper: store.badges.snajper ?? null,
      nisze: store.badges.nisze ?? null,
      kartograf: store.badges.kartograf ?? null,
      wyprawa: store.badges.wyprawa ?? null,
    },
  };
}

export function toneFor(count: number): 0 | 1 | 2 | 3 {
  if (count >= 6) return 3;
  if (count >= 3) return 2;
  if (count >= 1) return 1;
  return 0;
}

export function gminaCountLabel(count: number): string {
  const abs = Math.abs(count);
  const rest10 = abs % 10;
  const rest100 = abs % 100;
  if (abs === 1) return "1 gminę";
  if (rest10 >= 2 && rest10 <= 4 && (rest100 < 12 || rest100 > 14)) return `${count} gminy`;
  return `${count} gmin`;
}

export function regionCaption(region: RegionPassport): string {
  return `woj. ${region.name} · odkryto ${gminaCountLabel(region.count)}`;
}

function withBadges(store: PassportStore, streak: Streak, today: string): PassportStore {
  const earned = earnedDates(store.discoveries, streak);
  const badges = { ...store.badges };
  for (const id of Object.keys(earned) as BadgeId[]) {
    const date = earned[id];
    if (date && !badges[id]) badges[id] = date <= today ? date : today;
  }
  return { discoveries: store.discoveries, badges };
}

function earnedDates(discoveries: PassportDiscovery[], streak: Streak): Record<BadgeId, string | null> {
  const byDate = [...discoveries].sort((left, right) => left.date.localeCompare(right.date));
  const voivodeships = new Set<string>();
  let obiezyświat: string | null = null;
  let niszeAt: string | null = null;
  let nicheCount = 0;
  let snajper: string | null = null;
  let kartograf: string | null = null;
  for (const item of byDate) {
    voivodeships.add(item.voivodeshipId);
    if (!obiezyświat && voivodeships.size === PASSPORT_VOIVODESHIP_TOTAL) obiezyświat = item.date;
    if (item.niche) {
      nicheCount += 1;
      if (nicheCount === 10) niszeAt = item.date;
    }
    if (item.sniper && !snajper) snajper = item.date;
    if (item.score > 900 && !kartograf) kartograf = item.date;
  }
  const wyprawa = streak.best >= 7 ? streak.lastWinDate ?? byDate[byDate.length - 1]?.date ?? null : null;
  return { obiezyświat, snajper, nisze: niszeAt, kartograf, wyprawa };
}

function mergeStore(store: PassportStore, extra: PassportDiscovery[]): PassportStore {
  const byId = new Map(store.discoveries.map((item) => [item.puzzleId, item]));
  for (const item of extra) {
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
  return {
    discoveries: [...byId.values()].sort((left, right) => (left.date === right.date ? left.gmina.localeCompare(right.gmina, "pl") : left.date.localeCompare(right.date))),
    badges: store.badges,
  };
}

function discoveryFromState(state: GameState): PassportDiscovery | null {
  if (!state.gminaSolved) return null;
  try {
    const puzzle = puzzleById(state.puzzleId);
    return {
      puzzleId: puzzle.id,
      gmina: puzzle.gmina,
      voivodeshipId: puzzle.voivodeshipId,
      date: state.date,
      score: scoreGame(state).total,
      sniper: isSniperState(state),
      niche: puzzle.bucket === "niszowa",
    };
  } catch {
    return null;
  }
}

function discoveryFromHistory(entry: HistoryEntry): PassportDiscovery[] {
  if (!entry.won) return [];
  try {
    const puzzle = puzzleForNumber(entry.puzzleNumber);
    return [
      {
        puzzleId: puzzle.id,
        gmina: puzzle.gmina,
        voivodeshipId: puzzle.voivodeshipId,
        date: entry.date,
        score: entry.score,
        sniper: entry.rows.every((row) => row === "🟩"),
        niche: puzzle.bucket === "niszowa",
      },
    ];
  } catch {
    return [];
  }
}

function isSniperState(state: GameState): boolean {
  return (
    state.voivodeshipSolved &&
    state.voivodeshipGuesses.length === 1 &&
    state.powiatSolved &&
    state.powiatGuesses.length === 1 &&
    state.gminaSolved &&
    state.gminaGuesses.length === 1
  );
}

function completedDayStates(): GameState[] {
  const rows: GameState[] = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const date = dateFromDayKey(localStorage.key(index));
      if (!date) continue;
      const state = loadDay<GameState>(date);
      if (!state || state.mode === "test" || state.stage !== "done" || !state.gminaSolved) continue;
      rows.push(state);
    }
  } catch {
    return rows;
  }
  return rows;
}
