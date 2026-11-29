/**
 * ETL: drogi i kolej z OpenStreetMap (Overpass API).
 * Uruchomienie: npm run enrich-osm
 *
 * Dla każdej zagadki bierze bbox obrysu gminy (PRG) i pyta Overpass o autostrady
 * A1-A4, drogi ekspresowe S1-S74, drogi krajowe oraz czynne stacje i przystanki.
 * Między zapytaniami jest 1,5 s przerwy. Postęp ląduje od razu w
 * scripts/cache/osm-infra.json. Zapisany TERYT jest pomijany.
 * OSM_LIMIT=15 ogranicza liczbę pierwszych zagadek.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import booleanIntersects from "@turf/boolean-intersects";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "scripts", "cache", "osm-infra.json");
const boundaryFile = path.join(root, ".cache", "gus", "gminy.json");
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
];
const DELAY_MS = 1500;
const SOURCE = "OpenStreetMap";
const limit = Number(process.env.OSM_LIMIT || 0);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePuzzleSource(source) {
  const puzzles = [];
  const pattern = /id:\s*"([^"]+)"[\s\S]*?gmina:\s*"((?:\\.|[^"])*)"[\s\S]*?type:\s*"(miejska|miejsko-wiejska|wiejska)"[\s\S]*?voivodeshipId:\s*"([^"]+)"[\s\S]*?powiatId:\s*"([^"]+)"/g;
  for (const match of source.replace(/\r\n/g, "\n").matchAll(pattern)) {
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

async function loadPuzzles() {
  const puzzles = parsePuzzleSource(await readFile(path.join(root, "src", "data", "zagadki.ts"), "utf8"));
  try {
    const parsed = JSON.parse(await readFile(path.join(root, "src", "data", "generated-zagadki.json"), "utf8"));
    const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.zagadki) ? parsed.zagadki : [];
    const known = new Set(puzzles.map((puzzle) => puzzle.id));
    for (const row of rows) {
      const gmina = String(row?.gmina ?? row?.name ?? "").trim();
      if (!gmina) continue;
      const id = String(row.id ?? row.puzzleId ?? gmina);
      if (known.has(id)) continue;
      puzzles.push({
        id,
        gmina,
        type: String(row.type ?? ""),
        voivodeshipId: String(row.voivodeshipId ?? ""),
        powiatId: String(row.powiatId ?? ""),
        teryt: String(row.teryt ?? "").replace(/\D/g, ""),
      });
      known.add(id);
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
    if (record.gmina) byName.set(`${record.gmina}|${record.type ?? ""}`, record.teryt);
  }
  for (const puzzle of puzzles) {
    if (/^\d{7}$/.test(puzzle.teryt)) continue;
    puzzle.teryt = byPuzzle.get(puzzle.id) || byName.get(`${puzzle.gmina}|${puzzle.type}`) || "";
  }
  return puzzles;
}

function outerRings(geometry) {
  if (geometry?.type === "Polygon") return geometry.coordinates.map((ring) => ring);
  if (geometry?.type === "MultiPolygon") return geometry.coordinates.map((polygon) => polygon[0]).filter(Boolean);
  return [];
}

function openRing(ring) {
  if (!ring?.length) return [];
  const last = ring.length - 1;
  const closed = ring[0][0] === ring[last][0] && ring[0][1] === ring[last][1];
  return closed ? ring.slice(0, -1) : ring.slice();
}

async function loadBoundaries() {
  const json = JSON.parse(await readFile(boundaryFile, "utf8"));
  const byTeryt = new Map();
  for (const feature of json.features ?? []) {
    const teryt = String(feature.properties?.JPT_KOD_JE ?? "").replace(/\D/g, "");
    const rings = outerRings(feature.geometry).map(openRing).filter((ring) => ring.length >= 3);
    if (teryt.length === 7 && rings.length) byTeryt.set(teryt, rings);
  }
  return byTeryt;
}

function geometryCode(boundaries, teryt) {
  if (boundaries.has(teryt)) return teryt;
  if (/[45]$/.test(teryt)) {
    const gmina = `${teryt.slice(0, 6)}3`;
    if (boundaries.has(gmina)) return gmina;
  }
  return null;
}

function areaOf(rings) {
  const polygons = rings.map((ring) => [[...ring, ring[0]]]);
  const geometry = polygons.length === 1
    ? { type: "Polygon", coordinates: polygons[0] }
    : { type: "MultiPolygon", coordinates: polygons };
  return { type: "Feature", geometry, properties: {} };
}

function bboxOf(rings) {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      west = Math.min(west, lon);
      south = Math.min(south, lat);
      east = Math.max(east, lon);
      north = Math.max(north, lat);
    }
  }
  if (!Number.isFinite(west)) return "";
  return `${south},${west},${north},${east}`;
}

const NEAR_M = 1100;

function elementCoordinates(element) {
  if (element.type === "node" && Number.isFinite(element.lon) && Number.isFinite(element.lat)) return [[element.lon, element.lat]];
  return (element.geometry ?? [])
    .map((point) => [point.lon, point.lat])
    .filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]));
}

function nearRing(rings, coordinates) {
  for (const point of coordinates) {
    const midLat = (point[1] * Math.PI) / 180;
    const kx = 111320 * Math.cos(midLat);
    const ky = 110540;
    for (const ring of rings) {
      for (let index = 0; index < ring.length; index += 1) {
        const start = ring[index];
        const end = ring[(index + 1) % ring.length];
        const ax = (start[0] - point[0]) * kx;
        const ay = (start[1] - point[1]) * ky;
        const bx = (end[0] - point[0]) * kx;
        const by = (end[1] - point[1]) * ky;
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
        if (Math.hypot(ax + t * dx, ay + t * dy) <= NEAR_M) return true;
      }
    }
  }
  return false;
}

function fastRoad(element) {
  return /^(A[1-4]|S\d{1,2})$/i.test(String(element.tags?.ref ?? "").replace(/\s+/g, ""));
}

function crossesArea(area, rings, element) {
  try {
    const coordinates = elementCoordinates(element);
    if (!coordinates.length) return false;
    const geometry = coordinates.length === 1
      ? { type: "Point", coordinates: coordinates[0] }
      : { type: "LineString", coordinates };
    if (booleanIntersects(area, geometry)) return true;
    if (fastRoad(element)) return false;
    return nearRing(rings, coordinates);
  } catch {
    return false;
  }
}

async function overpass(query) {
  let lastError = "brak odpowiedzi";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const endpoint = ENDPOINTS[attempt % ENDPOINTS.length];
    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "User-Agent": "GminozgadkaETL/1.0 (educational geography puzzle)",
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(50_000),
      });
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.warn(`  ponawiam (sieć) ${endpoint}`);
      await sleep(4000 * (attempt + 1));
      continue;
    }
    if (response.status === 429 || response.status === 504 || response.status === 502) {
      const wait = Number(response.headers.get("retry-after")) || 8 + attempt * 4;
      console.warn(`  Overpass ${response.status}, czekam ${wait}s`);
      await response.text().catch(() => undefined);
      await sleep(wait * 1000);
      continue;
    }
    if (!response.ok) {
      lastError = `${response.status} ${(await response.text()).slice(0, 180)}`;
      await sleep(3000);
      continue;
    }
    return response.json();
  }
  throw new Error(`Overpass: ${lastError}`);
}

function nationalRefSet(elements) {
  const refs = new Set();
  for (const element of elements) {
    if (element.type !== "relation" || element.tags?.network !== "pl:national") continue;
    const ref = String(element.tags.ref ?? "").replace(/\s+/g, "").toUpperCase();
    if (ref) refs.add(ref);
  }
  return refs;
}

function roadNumbers(elements, nationalRefs) {
  const motorways = new Set();
  const expressways = new Set();
  const national = new Set();
  for (const element of elements) {
    if (element.type === "relation") continue;
    const tags = element.tags ?? {};
    const highway = String(tags.highway ?? "");
    if (!/^(motorway|trunk|primary|secondary)$/.test(highway)) continue;
    for (const raw of String(tags.ref ?? "").split(/[;,]/)) {
      const ref = raw.trim().replace(/\s+/g, "");
      const motorway = ref.match(/^A([1-4])$/i);
      if (motorway && highway !== "secondary") {
        motorways.add(`A${motorway[1]}`);
        continue;
      }
      const express = ref.match(/^S(\d{1,2})$/i);
      if (express && highway !== "secondary" && Number(express[1]) >= 1 && Number(express[1]) <= 74) {
        expressways.add(`S${express[1]}`);
        continue;
      }
      const prefixed = ref.match(/^DK(\d{1,3})$/i);
      const plain = ref.match(/^(\d{1,2})$/);
      const number = Number(prefixed?.[1] ?? plain?.[1]);
      if (!Number.isFinite(number) || number < 1 || number > 98) continue;
      const listed = nationalRefs.has(String(number)) || nationalRefs.has(`DK${number}`);
      if (prefixed || listed || ((highway === "primary" || highway === "trunk" || highway === "motorway") && plain)) national.add(`DK${number}`);
    }
  }
  const sort = (values) => [...values].sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
  return { motorways: sort(motorways), expressways: sort(expressways), nationalRoads: sort(national) };
}

function stationCount(elements) {
  const seen = new Set();
  for (const element of elements) {
    const tags = element.tags ?? {};
    if (!["station", "halt"].includes(String(tags.railway))) continue;
    if (tags.disused === "yes" || tags.abandoned === "yes" || tags.railway === "disused") continue;
    if (["freight", "yard", "service"].includes(String(tags.station))) continue;
    seen.add(String(tags.name ?? element.id));
  }
  return seen.size;
}

function roadPhrase(one, many, values) {
  if (values.length === 1) return { text: `${one} ${values[0]}`, plural: false };
  return { text: `${many} ${values[0]} oraz ${values[1]}`, plural: true };
}

function hintsFor(roads, stations) {
  const hints = [];
  const parts = [];
  if (roads.motorways.length) parts.push(roadPhrase("autostrada", "autostrady", roads.motorways.slice(0, 2)));
  if (roads.expressways.length) parts.push(roadPhrase("droga ekspresowa", "drogi ekspresowe", roads.expressways.slice(0, 2)));
  if (!parts.length && roads.nationalRoads.length) parts.push(roadPhrase("droga krajowa", "drogi krajowe", roads.nationalRoads.slice(0, 2)));
  const plural = parts.length > 1 || parts.some((part) => part.plural);
  if (parts.length === 1) hints.push(`Przez teren tej gminy ${plural ? "przebiegają" : "przebiega"} ${parts[0].text}`);
  if (parts.length > 1) hints.push(`Przez teren tej gminy przebiegają ${parts[0].text} oraz ${parts[1].text}`);
  if (stations > 0) hints.push("Przez gminę przebiega linia kolejowa z czynnym przystankiem pasażerskim");
  if (!roads.motorways.length && !roads.expressways.length && !roads.nationalRoads.length && stations === 0) {
    hints.push("To gmina leżąca na uboczu głównych szlaków. Nie ma tu żadnej drogi krajowej ani czynnego przystanku kolejowego");
  }
  return hints;
}

async function loadCache() {
  try {
    const parsed = JSON.parse(await readFile(outFile, "utf8"));
    return parsed.byTeryt && typeof parsed.byTeryt === "object" ? parsed.byTeryt : {};
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return {};
  }
}

async function saveCache(records) {
  await mkdir(path.dirname(outFile), { recursive: true });
  const ordered = Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(outFile, `${JSON.stringify({ source: SOURCE, generatedAt: new Date().toISOString(), byTeryt: ordered }, null, 2)}\n`);
}

async function main() {
  const puzzles = await loadPuzzles();
  const boundaries = await loadBoundaries();
  const cache = await loadCache();
  const queue = limit > 0 ? puzzles.slice(0, limit) : puzzles;
  console.log(`zagadki w kolejce ${queue.length}, w cache ${Object.keys(cache).length}`);
  let written = 0;
  let skipped = 0;
  for (const puzzle of queue) {
    if (!/^\d{7}$/.test(puzzle.teryt)) {
      console.warn(`pomijam ${puzzle.gmina}: brak TERYT`);
      continue;
    }
    if (cache[puzzle.teryt]) {
      const fresh = hintsFor(cache[puzzle.teryt], cache[puzzle.teryt].stations ?? 0);
      if (fresh.join("\n") !== (cache[puzzle.teryt].hints ?? []).join("\n")) {
        cache[puzzle.teryt].hints = fresh;
        await saveCache(cache);
        console.log(`poprawiam trop ${puzzle.gmina}: ${fresh.join(" | ")}`);
      }
      skipped += 1;
      console.log(`pomijam ${puzzle.gmina} (TERYT ${puzzle.teryt} już zapisany)`);
      continue;
    }
    const code = geometryCode(boundaries, puzzle.teryt);
    const rings = code ? boundaries.get(code) : null;
    const bbox = rings ? bboxOf(rings) : "";
    if (!bbox) {
      console.warn(`brak geometrii dla ${puzzle.gmina}`);
      continue;
    }
    const area = areaOf(rings);
    await sleep(DELAY_MS);
    console.log(`pytam Overpass: ${puzzle.gmina}`);
    const query = `[out:json][timeout:25];(way["highway"~"^(motorway|trunk|primary|secondary)$"]["ref"](${bbox});node["railway"~"^(station|halt)$"](${bbox});way["railway"~"^(station|halt)$"](${bbox});)->.feats;rel["route"="road"]["network"="pl:national"](${bbox})->.rels;.feats out geom;.rels out tags;`;
    let json;
    try {
      json = await overpass(query);
    } catch (error) {
      console.warn(`  pomijam ${puzzle.gmina}: ${error instanceof Error ? error.message : error}`);
      continue;
    }
    const raw = json.elements ?? [];
    const elements = raw.filter((element) => element.type === "relation" || crossesArea(area, rings, element));
    const roads = roadNumbers(elements, nationalRefSet(raw));
    const stations = stationCount(elements);
    const hints = hintsFor(roads, stations);
    cache[puzzle.teryt] = {
      teryt: puzzle.teryt,
      puzzleId: puzzle.id,
      gmina: puzzle.gmina,
      geometryTeryt: code,
      source: SOURCE,
      ...roads,
      stations,
      hints,
    };
    written += 1;
    await saveCache(cache);
    console.log(`  ${hints.join(" | ") || "brak tropu"}`);
  }
  console.log(`zapisano ${outFile}: nowych ${written}, pominiętych ${skipped}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
