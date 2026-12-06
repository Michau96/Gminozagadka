/**
 * Zapisuje kaskadę tropów i układa harmonogram 1000 dni od 30.11.2026.
 * Dni nieparzyste: popularna. Dni parzyste: niszowa.
 * Sąsiednie dni mają inne województwo. Gmina wraca dopiero po wyczerpaniu koszyka.
 * Uruchomienie: npm run generate-schedule
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expandAll } from "./expand-hints.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hintsFile = path.join(root, "src", "data", "enriched-hints.json");
const poolFile = path.join(root, "src", "data", "puzzle-pool.json");
const scheduleFile = path.join(root, "src", "data", "schedule.json");
const START_DATE = "2026-11-30";
const DAYS = 1000;
const EXAMPLES = ["kleszczow", "goldap", "cisna"];

function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function shuffle(items, random) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function buildSchedule(entries) {
  const random = lcg(20261130);
  const queues = {
    popularna: shuffle(entries.filter((entry) => entry.bucket === "popularna"), random),
    niszowa: shuffle(entries.filter((entry) => entry.bucket === "niszowa"), random),
  };
  if (queues.popularna.length < 8 || queues.niszowa.length < 8) {
    throw new Error(`Za małe koszyki: popularna ${queues.popularna.length}, niszowa ${queues.niszowa.length}`);
  }
  const used = { popularna: new Set(), niszowa: new Set() };
  const cursor = { popularna: 0, niszowa: 0 };
  const days = [];
  let lastVoivodeship = "";

  for (let day = 1; day <= DAYS; day += 1) {
    const bucket = day % 2 === 1 ? "popularna" : "niszowa";
    const queue = queues[bucket];
    const pick = (avoidVoivodeship, respectUsed) => {
      for (let step = 0; step < queue.length; step += 1) {
        const item = queue[(cursor[bucket] + step) % queue.length];
        if (respectUsed && used[bucket].has(item.id)) continue;
        if (avoidVoivodeship && item.voivodeshipId === lastVoivodeship) continue;
        return { item, step };
      }
      return null;
    };
    let found = pick(true, true);
    if (!found) {
      used[bucket].clear();
      found = pick(true, true);
    }
    if (!found) found = pick(false, true);
    if (!found) {
      used[bucket].clear();
      found = pick(false, false);
    }
    if (!found) throw new Error(`Brak gminy na dzień ${day}`);
    cursor[bucket] = (cursor[bucket] + found.step + 1) % queue.length;
    used[bucket].add(found.item.id);
    lastVoivodeship = found.item.voivodeshipId;
    days.push({
      day,
      date: addDays(START_DATE, day - 1),
      puzzleId: found.item.id,
      bucket,
      voivodeshipId: found.item.voivodeshipId,
      gmina: found.item.gmina,
    });
  }

  for (let index = 1; index < days.length; index += 1) {
    if (days[index].voivodeshipId === days[index - 1].voivodeshipId) {
      throw new Error(`To samo województwo w dniach ${index} i ${index + 1}`);
    }
    const expected = index % 2 === 0 ? "popularna" : "niszowa";
    if (days[index].bucket !== expected) throw new Error(`Zły koszyk w dniu ${index + 1}`);
  }
  return days;
}

const rows = await expandAll();
const byId = Object.fromEntries(rows.map((row) => [row.puzzleId, row]));
await mkdir(path.dirname(hintsFile), { recursive: true });
await writeFile(hintsFile, `${JSON.stringify({ generatedAt: new Date().toISOString(), byId }, null, 2)}\n`);
const short = rows.filter((row) => row.hints.length < 4);
console.log(`zapisano ${hintsFile}: ${rows.length - short.length}/${rows.length} gmin ma co najmniej 4 tropy`);

for (const id of EXAMPLES) {
  const row = byId[id];
  if (!row) {
    console.log(`brak ${id}`);
    continue;
  }
  console.log(`\n${row.gmina} (${row.hints.length} tropów)`);
  for (const hint of row.hints) console.log(`  ${hint}`);
  console.log(`  Źródła danych: ${row.sources.join(" · ")}`);
  if (row.hints.length < 4) console.log("  za mało tropów");
}

const pool = JSON.parse(await readFile(poolFile, "utf8"));
const days = buildSchedule(pool.entries ?? []);
await writeFile(scheduleFile, `${JSON.stringify({ generatedAt: new Date().toISOString(), startDate: START_DATE, days: DAYS, counts: pool.counts, schedule: days }, null, 2)}\n`);
console.log(`\nHarmonogram ${START_DATE} → ${days[days.length - 1].date}: ${days.length} dni.`);
console.log(`Koszyki w puli: popularna ${pool.counts?.popularna ?? "?"}, niszowa ${pool.counts?.niszowa ?? "?"}.`);
console.log("Pierwsze 10 dni:");
for (const day of days.slice(0, 10)) {
  console.log(`  ${day.date}  #${String(day.day).padStart(3, "0")}  ${day.bucket.padEnd(10)}  ${day.voivodeshipId.padEnd(22)}  ${day.gmina}`);
}
