/** Pierwszy dzień publikacji. 14 dni przed 22.11.2026, więc ten dzień jest zagadką #015. */
export const START_DATE = "2026-11-08";

export function warsawDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function daysBetween(startIso: string, endIso: string): number {
  const [ys, ms, ds] = startIso.split("-").map(Number);
  const [ye, me, de] = endIso.split("-").map(Number);
  const start = Date.UTC(ys, ms - 1, ds);
  const end = Date.UTC(ye, me - 1, de);
  return Math.round((end - start) / 86_400_000);
}

export function puzzleNumberFor(date = warsawDate()): number {
  return Math.max(1, daysBetween(START_DATE, date) + 1);
}

export function formatPuzzleNumber(number: number): string {
  return String(number).padStart(3, "0");
}

export function polishDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}.${month}.${year}`;
}

export function polishWeekday(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("pl-PL", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function isPlayableDate(isoDate: string, today = warsawDate()): boolean {
  return isoDate >= START_DATE && isoDate <= today;
}

export function playableDates(today = warsawDate()): string[] {
  if (today < START_DATE) return [];
  const count = daysBetween(START_DATE, today) + 1;
  return Array.from({ length: count }, (_, index) => addDays(today, -index));
}

export function yesterday(date = warsawDate()): string {
  return addDays(date, -1);
}

export function secondsUntilWarsawMidnight(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const elapsed = read("hour") * 3600 + read("minute") * 60 + read("second");
  return elapsed === 0 ? 86_400 : 86_400 - elapsed;
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let state = seed >>> 0 || 1;
  const random = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}
