/**
 * Powierzchnia gminy (BDL 2018, km2) i wynagrodzenia powiatu
 * względem średniej krajowej (BDL 64429, Polska = 100).
 * Wynik: src/data/gus-compare.json. Zapisany TERYT jest pomijany.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "src", "data", "gus-compare.json");
const BDL = "https://bdl.stat.gov.pl/api/v1";
const DELAY_MS = 200;
const AREA_VAR = 2018;
const WAGE_VAR = 64429;
const KIND = { miejska: "1", wiejska: "2", "miejsko-wiejska": "3" };

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadEnv() {
  if (process.env.GUS_API_KEY) return;
  try {
    const text = await readFile(path.join(root, ".env"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*GUS_API_KEY\s*=\s*(.*?)\s*$/);
      if (!match?.[1] || match[1].startsWith("#")) continue;
      process.env.GUS_API_KEY = match[1].replace(/^["']|["']$/g, "");
      return;
    }
  } catch {
    // brak .env
  }
}

function headers() {
  const result = { Accept: "application/json", "Accept-Language": "pl", "User-Agent": "GminozgadkaETL/1.0" };
  if (process.env.GUS_API_KEY) result["X-ClientId"] = process.env.GUS_API_KEY;
  return result;
}

async function bdl(pathname) {
  await sleep(DELAY_MS);
  const url = `${BDL}${pathname}`;
  let lastError = "brak odpowiedzi";
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    let response;
    try {
      response = await fetch(url, { headers: headers() });
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await sleep(1500 * attempt);
      continue;
    }
    if (response.status === 429) {
      const seconds = Number(response.headers.get("retry-after")?.match(/\d+/)?.[0] ?? 60);
      console.warn(`  limit BDL, czekam ${seconds}s`);
      await response.text().catch(() => undefined);
      await sleep((seconds + 1) * 1000);
      continue;
    }
    if (!response.ok) {
      lastError = `${response.status} ${pathname}`;
      await sleep(1000 * attempt);
      continue;
    }
    return response.json();
  }
  throw new Error(lastError);
}

function latest(payload) {
  const values = payload?.results?.[0]?.values ?? [];
  const usable = values.filter((item) => typeof item.val === "number" && item.val > 0);
  usable.sort((a, b) => Number(b.year) - Number(a.year));
  if (!usable.length) return { value: null, year: null };
  return { value: usable[0].val, year: Number(usable[0].year) };
}

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9]+/g, "");
}

function parsePuzzles(source) {
  const puzzles = [];
  const pattern = /id:\s*"([^"]+)"[\s\S]*?gmina:\s*"((?:\\.|[^"])*)"[\s\S]*?type:\s*"(miejska|miejsko-wiejska|wiejska)"[\s\S]*?voivodeshipId:\s*"([^"]+)"[\s\S]*?powiatId:\s*"([^"]+)"/g;
  for (const match of source.replace(/\r\n/g, "\n").matchAll(pattern)) {
    puzzles.push({
      id: match[1],
      gmina: match[2],
      type: match[3],
      voivodeshipId: match[4],
      powiatId: match[5],
      teryt: "",
    });
  }
  return puzzles;
}

async function resolveUnit(puzzle, knownId) {
  if (knownId) {
    const unit = await bdl(`/units/${knownId}?format=json`);
    if (unit?.id) return unit;
  }
  const params = new URLSearchParams({ name: puzzle.gmina, level: "6", format: "json", "page-size": "20" });
  const found = await bdl(`/units/search?${params}`);
  let hits = (found.results ?? []).filter((unit) => ["1", "2", "3"].includes(String(unit.kind)));
  const kind = KIND[puzzle.type];
  const typed = hits.filter((unit) => String(unit.kind) === kind);
  if (typed.length) hits = typed;
  if (hits.length <= 1) return hits[0] ?? null;
  const slug = fold(puzzle.powiatId.replace(`${puzzle.voivodeshipId}-`, "").replace(/^m-/, ""));
  for (const hit of hits) {
    const parent = await bdl(`/units/${hit.parentId}?format=json`);
    const parentName = fold(String(parent.name ?? "").replace(/^powiat\s+/i, "").replace(/^m\.\s*/i, ""));
    if (parentName.includes(slug) || slug.includes(parentName)) return hit;
  }
  return null;
}

async function loadCache() {
  try {
    const parsed = JSON.parse(await readFile(outFile, "utf8"));
    return parsed.byTeryt && typeof parsed.byTeryt === "object" ? parsed : { byTeryt: {} };
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return { byTeryt: {} };
  }
}

async function save(cache) {
  await mkdir(path.dirname(outFile), { recursive: true });
  const ordered = Object.fromEntries(Object.entries(cache.byTeryt).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(outFile, `${JSON.stringify({ source: "BDL GUS", generatedAt: new Date().toISOString(), byTeryt: ordered }, null, 2)}\n`);
}

async function main() {
  await loadEnv();
  const puzzles = parsePuzzles(await readFile(path.join(root, "src", "data", "zagadki.ts"), "utf8"));
  const wiki = JSON.parse(await readFile(path.join(root, "src", "data", "wiki-enrichment.json"), "utf8"));
  const byPuzzle = new Map(Object.values(wiki).map((row) => [row.puzzleId, row.teryt]));
  for (const puzzle of puzzles) puzzle.teryt = byPuzzle.get(puzzle.id) ?? "";
  let spatial = {};
  try {
    spatial = JSON.parse(await readFile(path.join(root, "scripts", "cache", "spatial-gus.json"), "utf8")).byTeryt ?? {};
  } catch {
    spatial = {};
  }
  const cache = await loadCache();
  for (const puzzle of puzzles) {
    if (!/^\d{7}$/.test(puzzle.teryt)) continue;
    if (cache.byTeryt[puzzle.teryt]) {
      console.log(`pomijam ${puzzle.gmina}`);
      continue;
    }
    console.log(`BDL: ${puzzle.gmina}`);
    const unit = await resolveUnit(puzzle, spatial[puzzle.teryt]?.bdlId).catch((error) => {
      console.warn(`  jednostka: ${error instanceof Error ? error.message : error}`);
      return null;
    });
    if (!unit?.id) {
      console.warn(`  brak jednostki`);
      continue;
    }
    const areaPayload = await bdl(`/data/by-unit/${unit.id}?var-id=${AREA_VAR}&format=json`).catch((error) => {
      console.warn(`  powierzchnia: ${error instanceof Error ? error.message : error}`);
      return null;
    });
    const wagePayload = unit.parentId
      ? await bdl(`/data/by-unit/${unit.parentId}?var-id=${WAGE_VAR}&format=json`).catch((error) => {
          console.warn(`  wynagrodzenia: ${error instanceof Error ? error.message : error}`);
          return null;
        })
      : null;
    const area = latest(areaPayload);
    const wage = latest(wagePayload);
    cache.byTeryt[puzzle.teryt] = {
      teryt: puzzle.teryt,
      puzzleId: puzzle.id,
      areaKm2: area.value,
      areaYear: area.year,
      wageIndex: wage.value,
      wageYear: wage.year,
    };
    await save(cache);
    console.log(`  ${area.value ?? "-"} km2, wynagrodzenia ${wage.value ?? "-"}%`);
  }
  console.log(`zapisano ${outFile}: ${Object.keys(cache.byTeryt).length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
