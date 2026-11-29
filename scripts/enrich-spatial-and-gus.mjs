/**
 * ETL: sąsiedztwo z granic PRG oraz lesistość i sołectwa z BDL.
 * Uruchomienie: npm run enrich-spatial
 *
 * Dla każdej zagadki z src/data/zagadki.ts (oraz src/data/generated-zagadki.json,
 * gdy plik istnieje) dopisuje rekord do scripts/cache/spatial-gus.json.
 * Kod TERYT już obecny w tym pliku jest pomijany.
 * SPATIAL_LIMIT=10 ogranicza liczbę nowych rekordów (do testów).
 *
 * Sąsiedztwo: wspólne wierzchołki wielokątów z GeoJSON granic gmin
 * (to samo źródło co scripts/fetch-gus-data.mjs, cache .cache/gus/gminy.json).
 * Dwa wielokąty graniczą ze sobą, gdy dzielą co najmniej dwa wierzchołki
 * zaokrąglone do 0,0001 stopnia. Miasto na prawach powiatu rozpoznaje
 * człon powiatu TERYT od 61 wzwyż. Krawędź, której wierzchołek nie występuje
 * w żadnej innej gminie, jest brzegiem zewnętrznym (granica państwa albo morze).
 *
 * BDL: zmienna 194828 (lesistość w %) i 1705255 (sołectwa).
 * Między zapytaniami jest 200 ms przerwy. Klucz X-ClientId, jeśli jest
 * GUS_API_KEY w środowisku albo w .env.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "scripts", "cache", "spatial-gus.json");
const boundaryFile = path.join(root, ".cache", "gus", "gminy.json");
const BOUNDARY_URL = "https://raw.githubusercontent.com/waszkiewiczja/GeoJSON-Polska-Wojewodztwa-Powiaty-Gminy/main/gminy.json";
const BDL = "https://bdl.stat.gov.pl/api/v1";
const DELAY_MS = 200;
const FOREST_VAR = 194828;
const SOLECTWA_VAR = 1705255;
const VERTEX_DIGITS = 4;
const MIN_SHARED_VERTICES = 2;
const COUNTRY_BORDER_KM = 1;
const limit = Number(process.env.SPATIAL_LIMIT || 0);

const CAPITALS = {
  "02": { name: "Wrocław", lat: 51.107883, lng: 17.038538 },
  "04": { name: "Bydgoszcz", lat: 53.12348, lng: 18.008438 },
  "06": { name: "Lublin", lat: 51.246454, lng: 22.568446 },
  "08": { name: "Gorzów Wielkopolski", lat: 52.73679, lng: 15.228777 },
  "10": { name: "Łódź", lat: 51.759248, lng: 19.455983 },
  "12": { name: "Kraków", lat: 50.06465, lng: 19.94498 },
  "14": { name: "Warszawa", lat: 52.229676, lng: 21.012229 },
  "16": { name: "Opole", lat: 50.675107, lng: 17.921298 },
  "18": { name: "Rzeszów", lat: 50.041187, lng: 21.999121 },
  "20": { name: "Białystok", lat: 53.132489, lng: 23.16884 },
  "22": { name: "Gdańsk", lat: 54.352025, lng: 18.646638 },
  "24": { name: "Katowice", lat: 50.264892, lng: 19.023781 },
  "26": { name: "Kielce", lat: 50.866077, lng: 20.628568 },
  "28": { name: "Olsztyn", lat: 53.778422, lng: 20.480119 },
  "30": { name: "Poznań", lat: 52.406374, lng: 16.925168 },
  "32": { name: "Szczecin", lat: 53.428543, lng: 14.552812 },
};

const KIND = { miejska: "1", wiejska: "2", "miejsko-wiejska": "3" };
const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

async function loadEnv() {
  if (process.env.GUS_API_KEY) return;
  try {
    const text = await readFile(path.join(root, ".env"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*GUS_API_KEY\s*=\s*(.*?)\s*$/);
      if (!match || !match[1] || match[1].startsWith("#")) continue;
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
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    let response;
    try {
      response = await fetch(url, { headers: headers() });
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.warn(`  ponawiam (sieć) ${pathname.split("?")[0]}`);
      await sleep(2000 * attempt);
      continue;
    }
    if (response.status === 429) {
      const header = response.headers.get("retry-after") ?? "";
      const seconds = Number(String(header).match(/\d+/)?.[0] ?? 90);
      console.warn(`  limit BDL, czekam ${seconds}s`);
      await response.text().catch(() => undefined);
      await sleep((seconds + 2) * 1000);
      continue;
    }
    if (response.status >= 500) {
      lastError = `${response.status} ${pathname}`;
      console.warn(`  ponawiam (${response.status}) ${pathname.split("?")[0]}`);
      await sleep(2000 * attempt);
      continue;
    }
    if (!response.ok) throw new Error(`${response.status} ${url}\n${(await response.text()).slice(0, 240)}`);
    return response.json();
  }
  throw new Error(`Limit BDL: ${lastError}`);
}

function parsePuzzleSource(source) {
  const text = source.replace(/\r\n/g, "\n");
  const puzzles = [];
  const pattern = /id:\s*"([^"]+)"[\s\S]*?gmina:\s*"((?:\\.|[^"])*)"[\s\S]*?type:\s*"(miejska|miejsko-wiejska|wiejska)"[\s\S]*?voivodeshipId:\s*"([^"]+)"[\s\S]*?powiatId:\s*"([^"]+)"/g;
  for (const match of text.matchAll(pattern)) {
    puzzles.push({
      id: match[1],
      gmina: match[2].replace(/\\"/g, '"'),
      type: match[3],
      voivodeshipId: match[4],
      powiatId: match[5],
      teryt: "",
    });
  }
  return puzzles;
}

function asPuzzle(item) {
  if (!item || typeof item !== "object") return null;
  const gmina = String(item.gmina ?? item.name ?? "").trim();
  if (!gmina) return null;
  return {
    id: String(item.id ?? item.puzzleId ?? fold(gmina)),
    gmina,
    type: String(item.type ?? ""),
    voivodeshipId: String(item.voivodeshipId ?? ""),
    powiatId: String(item.powiatId ?? ""),
    teryt: String(item.teryt ?? "").replace(/\D/g, ""),
  };
}

async function loadPuzzles() {
  const source = await readFile(path.join(root, "src", "data", "zagadki.ts"), "utf8");
  const puzzles = parsePuzzleSource(source);
  const generatedPath = path.join(root, "src", "data", "generated-zagadki.json");
  try {
    const parsed = JSON.parse(await readFile(generatedPath, "utf8"));
    const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.zagadki) ? parsed.zagadki : [];
    const known = new Set(puzzles.map((puzzle) => puzzle.id));
    for (const row of rows) {
      const puzzle = asPuzzle(row);
      if (!puzzle || known.has(puzzle.id)) continue;
      puzzles.push(puzzle);
      known.add(puzzle.id);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }

  const wiki = JSON.parse(await readFile(path.join(root, "src", "data", "wiki-enrichment.json"), "utf8"));
  const byPuzzle = new Map();
  const byName = new Map();
  for (const record of Object.values(wiki)) {
    if (!/^\d{7}$/.test(record?.teryt ?? "")) continue;
    if (record.puzzleId) byPuzzle.set(record.puzzleId, record.teryt);
    if (record.gmina) byName.set(`${fold(record.gmina)}|${record.type ?? ""}`, record.teryt);
  }
  for (const puzzle of puzzles) {
    if (/^\d{7}$/.test(puzzle.teryt)) continue;
    puzzle.teryt = byPuzzle.get(puzzle.id) || byName.get(`${fold(puzzle.gmina)}|${puzzle.type}`) || "";
  }
  return puzzles;
}

function outerRings(geometry) {
  if (geometry?.type === "Polygon") return geometry.coordinates.map((ring) => ring);
  if (geometry?.type === "MultiPolygon") return geometry.coordinates.map((polygon) => polygon[0]).filter(Boolean);
  return [];
}

function openRing(ring) {
  if (ring.length < 2) return ring.slice();
  const last = ring.length - 1;
  const closed = ring[0][0] === ring[last][0] && ring[0][1] === ring[last][1];
  return closed ? ring.slice(0, -1) : ring.slice();
}

function quantize(point) {
  return `${point[0].toFixed(VERTEX_DIGITS)},${point[1].toFixed(VERTEX_DIGITS)}`;
}

function haversine(lat1, lng1, lat2, lng2) {
  const radius = 6371;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)));
}

function centroidOf(geometry) {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  let fallbackLng = 0;
  let fallbackLat = 0;
  let count = 0;
  for (const ring of outerRings(geometry)) {
    const points = ring.length > 1 ? ring : [];
    const closed = points.length > 2 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1]
      ? points
      : [...points, points[0]];
    for (let index = 0; index < closed.length - 1; index += 1) {
      const [x1, y1] = closed[index];
      const [x2, y2] = closed[index + 1];
      const cross = x1 * y2 - x2 * y1;
      twice += cross;
      cx += (x1 + x2) * cross;
      cy += (y1 + y2) * cross;
    }
    for (const point of openRing(ring)) {
      fallbackLng += point[0];
      fallbackLat += point[1];
      count += 1;
    }
  }
  if (Math.abs(twice) > 1e-10) return { lat: cy / (3 * twice), lng: cx / (3 * twice) };
  if (!count) return null;
  return { lat: fallbackLat / count, lng: fallbackLng / count };
}

function isCityCounty(teryt) {
  return Number(teryt.slice(2, 4)) >= 61;
}

function geometryCode(spatial, teryt) {
  if (spatial.has(teryt)) return teryt;
  if (/[45]$/.test(teryt)) {
    const gmina = `${teryt.slice(0, 6)}3`;
    if (spatial.has(gmina)) return gmina;
  }
  return null;
}

async function loadBoundaries() {
  let text = "";
  try {
    text = await readFile(boundaryFile, "utf8");
  } catch {
    text = "";
  }
  if (!text) {
    console.log("pobieram granice gmin (PRG)");
    await mkdir(path.dirname(boundaryFile), { recursive: true });
    const response = await fetch(BOUNDARY_URL);
    if (!response.ok) throw new Error(`${response.status} ${BOUNDARY_URL}`);
    text = await response.text();
    await writeFile(boundaryFile, text);
  }
  const json = JSON.parse(text);
  return json.features.map((feature) => {
    const teryt = String(feature.properties?.JPT_KOD_JE ?? "").replace(/\D/g, "");
    const points = outerRings(feature.geometry).flatMap(openRing);
    return {
      teryt,
      name: String(feature.properties?.JPT_NAZWA_ ?? ""),
      points,
      centroid: centroidOf(feature.geometry),
    };
  }).filter((feature) => feature.teryt.length === 7 && feature.points.length >= 3);
}

function buildSpatial(features) {
  const vertexOwners = new Map();
  for (const feature of features) {
    const seen = new Set(feature.points.map(quantize));
    for (const key of seen) {
      if (!vertexOwners.has(key)) vertexOwners.set(key, new Set());
      vertexOwners.get(key).add(feature.teryt);
    }
  }

  const byTeryt = new Map(features.map((feature) => [feature.teryt, feature]));
  const facts = new Map();
  for (const feature of features) {
    const shared = new Map();
    let externalKm = 0;
    for (let index = 0; index < feature.points.length; index += 1) {
      const current = feature.points[index];
      const next = feature.points[(index + 1) % feature.points.length];
      const owners = vertexOwners.get(quantize(current)) ?? new Set();
      const nextOwners = vertexOwners.get(quantize(next)) ?? new Set();
      const unique = [...owners].every((teryt) => teryt === feature.teryt) || [...nextOwners].every((teryt) => teryt === feature.teryt);
      if (unique) externalKm += haversine(current[1], current[0], next[1], next[0]);
      for (const teryt of owners) {
        if (teryt === feature.teryt) continue;
        shared.set(teryt, (shared.get(teryt) ?? 0) + 1);
      }
    }
    const neighbors = [...shared.entries()]
      .filter(([, count]) => count >= MIN_SHARED_VERTICES)
      .map(([teryt]) => byTeryt.get(teryt))
      .filter(Boolean)
      .sort((a, b) => a.teryt.localeCompare(b.teryt));
    const capital = CAPITALS[feature.teryt.slice(0, 2)] ?? null;
    const distance = feature.centroid && capital
      ? haversine(feature.centroid.lat, feature.centroid.lng, capital.lat, capital.lng)
      : null;
    facts.set(feature.teryt, {
      neighborCount: neighbors.length,
      bordersCityCounty: neighbors.some((neighbor) => isCityCounty(neighbor.teryt)),
      bordersVoivodeship: neighbors.some((neighbor) => neighbor.teryt.slice(0, 2) !== feature.teryt.slice(0, 2)),
      bordersCountry: externalKm >= COUNTRY_BORDER_KM,
      externalBorderKm: round(externalKm, 1),
      neighbors: neighbors.map((neighbor) => ({
        teryt: neighbor.teryt,
        name: neighbor.name,
        cityCounty: isCityCounty(neighbor.teryt),
      })),
      centroid: feature.centroid
        ? { lat: round(feature.centroid.lat, 5), lng: round(feature.centroid.lng, 5) }
        : null,
      capital: capital?.name ?? null,
      distanceToCapitalKm: distance == null ? null : round(distance, 1),
    });
  }
  return facts;
}

function latestValue(values) {
  const usable = (values ?? []).filter((item) => typeof item.val === "number" && Number.isFinite(item.val));
  usable.sort((a, b) => Number(b.year) - Number(a.year));
  if (!usable.length) return { value: null, year: null };
  return { value: usable[0].val, year: Number(usable[0].year) };
}

function forestHint(percent) {
  if (percent == null) return null;
  const shown = Number.isInteger(percent) ? String(percent) : String(round(percent, 1));
  if (percent > 45) return `Lasy pokrywają ponad ${shown}% powierzchni tej gminy`;
  if (percent < 8) return `To wybitnie bezleśny, rolniczy obszar — lasy zajmują tu zaledwie ${shown}% terenu`;
  return null;
}

function powiatSlug(puzzle) {
  if (!puzzle.powiatId || !puzzle.voivodeshipId) return "";
  const prefix = `${puzzle.voivodeshipId}-`;
  const slug = puzzle.powiatId.startsWith(prefix) ? puzzle.powiatId.slice(prefix.length) : puzzle.powiatId;
  return fold(slug).replace(/^m(?=[a-z])/, "");
}

async function resolveUnit(puzzle) {
  const params = new URLSearchParams({ name: puzzle.gmina, level: "6", format: "json", "page-size": "20" });
  const found = await bdl(`/units/search?${params}`);
  let hits = (found.results ?? []).filter((unit) => ["1", "2", "3"].includes(String(unit.kind)));
  const kind = KIND[puzzle.type];
  const typed = kind ? hits.filter((unit) => String(unit.kind) === kind) : hits;
  if (typed.length) hits = typed;
  if (hits.length <= 1) return hits[0] ?? null;

  const slug = powiatSlug(puzzle);
  if (!slug) return null;
  const matched = [];
  for (const hit of hits) {
    const parent = await bdl(`/units/${hit.parentId}?format=json`);
    const parentName = fold(String(parent.name ?? "").replace(/^powiat\s+/i, "").replace(/^m\.\s*/i, ""));
    if (parentName === slug || parentName.includes(slug) || slug.includes(parentName)) matched.push(hit);
  }
  return matched.length === 1 ? matched[0] : null;
}

async function landscape(puzzle) {
  const unit = await resolveUnit(puzzle);
  if (!unit) return { status: "unmatched" };
  const years = ["2025", "2024", "2023", "2022", "2021"];
  const params = new URLSearchParams({ format: "json", "page-size": "10" });
  for (const year of years) params.append("year", year);
  params.append("var-id", String(FOREST_VAR));
  params.append("var-id", String(SOLECTWA_VAR));
  const data = await bdl(`/data/by-unit/${unit.id}?${params}`);
  const forest = latestValue(data.results?.find((row) => row.id === FOREST_VAR)?.values);
  const solectwa = latestValue(data.results?.find((row) => row.id === SOLECTWA_VAR)?.values);
  const rural = puzzle.type === "wiejska" || puzzle.type === "miejsko-wiejska";
  return {
    status: "ok",
    bdlId: unit.id,
    forestPercent: forest.value == null ? null : round(forest.value, 1),
    forestYear: forest.year,
    forestHint: forestHint(forest.value == null ? null : round(forest.value, 1)),
    solectwa: rural && solectwa.value != null ? Math.round(solectwa.value) : null,
    solectwaYear: rural ? solectwa.year : null,
  };
}

async function loadCache() {
  try {
    const parsed = JSON.parse(await readFile(outFile, "utf8"));
    const records = parsed.byTeryt && typeof parsed.byTeryt === "object" ? parsed.byTeryt : {};
    return records;
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return {};
  }
}

async function saveCache(records) {
  await mkdir(path.dirname(outFile), { recursive: true });
  const ordered = Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b)));
  const payload = {
    source: "PRG (GeoJSON granic gmin) + BDL GUS",
    generatedAt: new Date().toISOString(),
    variables: { forestPercent: FOREST_VAR, solectwa: SOLECTWA_VAR },
    byTeryt: ordered,
  };
  await writeFile(outFile, `${JSON.stringify(payload, null, 2)}\n`);
}

async function main() {
  await loadEnv();
  const puzzles = await loadPuzzles();
  const cache = await loadCache();
  console.log(`zagadki ${puzzles.length}, w cache ${Object.keys(cache).length}`);
  console.log(process.env.GUS_API_KEY ? "BDL: zapytania z kluczem X-ClientId" : `BDL: zapytania niezarejestrowane (${DELAY_MS} ms przerwy)`);

  const features = await loadBoundaries();
  console.log(`granice gmin: ${features.length}`);
  const spatial = buildSpatial(features);

  const queue = limit > 0 ? puzzles.slice(0, limit) : puzzles;
  let written = 0;
  let skipped = 0;
  for (const puzzle of queue) {
    if (!/^\d{7}$/.test(puzzle.teryt)) {
      console.warn(`pomijam ${puzzle.gmina}: brak 7-cyfrowego TERYT`);
      continue;
    }
    if (cache[puzzle.teryt]) {
      skipped += 1;
      console.log(`pomijam ${puzzle.gmina} (TERYT ${puzzle.teryt} już zapisany)`);
      continue;
    }
    const geometryTeryt = geometryCode(spatial, puzzle.teryt);
    const where = geometryTeryt ? spatial.get(geometryTeryt) : null;
    if (!where) console.warn(`  brak geometrii PRG dla ${puzzle.gmina} ${puzzle.teryt}`);
    console.log(`liczę ${puzzle.gmina} ${puzzle.teryt}`);
    const gus = await landscape(puzzle);
    if (gus.status !== "ok") {
      console.warn(`  nie dopasowano jednostki BDL dla ${puzzle.gmina}, rekord bez wskaźników`);
    }
    cache[puzzle.teryt] = {
      teryt: puzzle.teryt,
      puzzleId: puzzle.id,
      gmina: puzzle.gmina,
      type: puzzle.type,
      voivodeshipId: puzzle.voivodeshipId,
      geometryTeryt,
      neighborCount: where?.neighborCount ?? null,
      bordersCityCounty: where?.bordersCityCounty ?? null,
      bordersVoivodeship: where?.bordersVoivodeship ?? null,
      bordersCountry: where?.bordersCountry ?? null,
      externalBorderKm: where?.externalBorderKm ?? null,
      neighbors: where?.neighbors ?? [],
      centroid: where?.centroid ?? null,
      capital: where?.capital ?? null,
      distanceToCapitalKm: where?.distanceToCapitalKm ?? null,
      forestPercent: gus.forestPercent ?? null,
      forestYear: gus.forestYear ?? null,
      forestHint: gus.forestHint ?? null,
      solectwa: gus.solectwa ?? null,
      solectwaYear: gus.solectwaYear ?? null,
      bdlId: gus.bdlId ?? null,
    };
    written += 1;
    await saveCache(cache);
    const hint = cache[puzzle.teryt].forestHint ? "trop lesistości" : "bez tropu lesistości";
    console.log(`  sąsiedzi ${cache[puzzle.teryt].neighborCount}, do stolicy ${cache[puzzle.teryt].distanceToCapitalKm} km, las ${cache[puzzle.teryt].forestPercent}% (${hint}), sołectwa ${cache[puzzle.teryt].solectwa ?? "brak"}`);
  }
  console.log(`zapisano ${outFile}: nowych ${written}, pominiętych ${skipped}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
