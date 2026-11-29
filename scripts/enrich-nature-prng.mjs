/**
 * ETL: formy ochrony przyrody (GDOŚ / CRFOP) i nazwy fizjograficzne (PRNG).
 * Uruchomienie: npm run enrich-nature
 *
 * Parki i rezerwaty schodzą z WFS https://sdi.gdos.gov.pl/wfs (EPSG:4326).
 * Przecięcie z granicą gminy liczy @turf/boolean-intersects.
 * Rzeki, jeziora i szczyty schodzą z WFS PRNG (GUGiK). Ta usługa nie niesie
 * kodu TERYT, więc punkt obiektu (układ 1992) jest przeliczany do WGS84
 * i przypisywany do gminy, w której wielokącie leży. Kod TERYT rekordu
 * pochodzi z bazy zagadek.
 *
 * Wynik: scripts/cache/nature-prng.json. Zapisany TERYT jest pomijany.
 * NATURE_LIMIT=10 przetwarza tylko tyle pierwszych zagadek.
 * Surowe pobrania leżą w .cache/nature i nie są pobierane ponownie.
 */
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import proj4 from "proj4";
import booleanIntersects from "@turf/boolean-intersects";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "scripts", "cache", "nature-prng.json");
const cacheDir = path.join(root, ".cache", "nature");
const boundaryFile = path.join(root, ".cache", "gus", "gminy.json");
const BOUNDARY_URL = "https://raw.githubusercontent.com/waszkiewiczja/GeoJSON-Polska-Wojewodztwa-Powiaty-Gminy/main/gminy.json";
const GDOS = "https://sdi.gdos.gov.pl/wfs";
const PRNG = "https://mapy.geoportal.gov.pl/wss/service/PZGiK/PRNG/WFS/GeographicalNames";
const SOURCE = "CRFOP GDOŚ / PRNG GUGiK";
const limit = Number(process.env.NATURE_LIMIT || 0);

proj4.defs("EPSG:2180", "+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +units=m +no_defs");

const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
const PRNG_LAYERS = [
  "ms:O1_UrzedoweNazwyObiektowFizjograficznych",
  "ms:O2_ZestandaryzowaneNazwyObiektowFizjograficznych",
  "ms:O3_PozostaleNazwyObiektowFizjograficznych",
];
const PRNG_FILTER = `<Filter xmlns="http://www.opengis.net/fes/2.0"><Or>
<PropertyIsLike wildCard="*" singleChar="." escapeChar="!"><ValueReference>RODZAJOBIEKTU</ValueReference><Literal>*rzeka*</Literal></PropertyIsLike>
<PropertyIsLike wildCard="*" singleChar="." escapeChar="!"><ValueReference>RODZAJOBIEKTU</ValueReference><Literal>*jezioro*</Literal></PropertyIsLike>
<PropertyIsLike wildCard="*" singleChar="." escapeChar="!"><ValueReference>RODZAJOBIEKTU</ValueReference><Literal>*szczyt*</Literal></PropertyIsLike>
<PropertyIsLike wildCard="*" singleChar="." escapeChar="!"><ValueReference>RODZAJOBIEKTU</ValueReference><Literal>*wzniesien*</Literal></PropertyIsLike>
</Or></Filter>`;

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "");
}

function cleanAdmin(value) {
  return String(value ?? "")
    .replace(/^gmina\s+/i, "")
    .replace(/^powiat\s+/i, "")
    .replace(/^m\.\s*st\.\s*/i, "")
    .replace(/^m\.\s*/i, "")
    .trim();
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { "User-Agent": "GminozgadkaETL/1.0", Accept: "application/json, application/gml+xml, */*" } });
  if (!response.ok) throw new Error(`${response.status} ${url.split("?")[0]}`);
  return response.text();
}

async function cachedBuffer(file, load) {
  if (process.env.NATURE_REFRESH !== "1") {
    try {
      const info = await stat(file);
      if (info.size > 1000) return readFile(file);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  const buffer = await load();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buffer);
  return buffer;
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
      const puzzle = {
        id: String(row.id ?? row.puzzleId ?? fold(gmina)),
        gmina,
        type: String(row.type ?? ""),
        voivodeshipId: String(row.voivodeshipId ?? ""),
        powiatId: String(row.powiatId ?? ""),
        teryt: String(row.teryt ?? "").replace(/\D/g, ""),
      };
      if (known.has(puzzle.id)) continue;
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

function loadPowiats(source) {
  const map = new Map();
  let voivodeshipId = "";
  for (const line of source.replace(/\r\n/g, "\n").split("\n")) {
    const section = line.match(/^  (?:"([a-z0-9-]+)"|([a-z0-9-]+)):\s*\[/);
    if (section) voivodeshipId = section[1] || section[2];
    const row = line.match(/^\s*\["([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"(land|city)"/);
    if (!row || !voivodeshipId) continue;
    map.set(`${voivodeshipId}-${row[1]}`, { name: row[2], seat: row[3] });
  }
  return map;
}

function boundsOf(geometry) {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  const walk = (coords) => {
    if (typeof coords?.[0] === "number") {
      minLng = Math.min(minLng, coords[0]);
      maxLng = Math.max(maxLng, coords[0]);
      minLat = Math.min(minLat, coords[1]);
      maxLat = Math.max(maxLat, coords[1]);
      return;
    }
    for (const item of coords ?? []) walk(item);
  };
  walk(geometry?.coordinates);
  return { minLng, minLat, maxLng, maxLat };
}

function overlaps(left, right) {
  return left.minLng <= right.maxLng && left.maxLng >= right.minLng && left.minLat <= right.maxLat && left.maxLat >= right.minLat;
}

function intersects(left, right) {
  try {
    return booleanIntersects(left, right);
  } catch {
    return false;
  }
}

async function loadBoundaries() {
  const buffer = await cachedBuffer(boundaryFile, async () => {
    console.log("pobieram granice gmin (PRG)");
    const response = await fetch(BOUNDARY_URL, { headers: { "User-Agent": "GminozgadkaETL/1.0" } });
    if (!response.ok) throw new Error(`${response.status} granice gmin`);
    return Buffer.from(await response.arrayBuffer());
  });
  const json = JSON.parse(buffer.toString("utf8"));
  const byTeryt = new Map();
  for (const feature of json.features ?? []) {
    const teryt = String(feature.properties?.JPT_KOD_JE ?? "").replace(/\D/g, "");
    if (teryt.length !== 7 || !feature.geometry) continue;
    byTeryt.set(teryt, { geometry: feature.geometry, bounds: boundsOf(feature.geometry) });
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

async function loadGdos(typeName, fileName) {
  const file = path.join(cacheDir, fileName);
  const buffer = await cachedBuffer(file, async () => {
    console.log(`pobieram ${typeName}`);
    const url = `${GDOS}?service=WFS&version=1.1.0&request=GetFeature&typename=${typeName}&outputFormat=application/json&srsname=EPSG:4326`;
    const text = await fetchText(url);
    if (!text.includes("\"FeatureCollection\"")) throw new Error(`WFS ${typeName} nie zwrócił GeoJSON`);
    return Buffer.from(text);
  });
  const json = JSON.parse(buffer.toString("utf8"));
  return (json.features ?? []).map((feature) => ({
    name: String(feature.properties?.nazwa ?? "").trim(),
    code: String(feature.properties?.kodinspire ?? ""),
    geometry: feature.geometry,
    bounds: boundsOf(feature.geometry),
  })).filter((feature) => feature.name && feature.geometry);
}

function parkRecord(name) {
  const buffer = /otulina/i.test(name);
  const proper = name.replace(/\s*[-–—]\s*otulina\b.*/i, "").trim();
  const kind = /narodow/i.test(proper) ? "narodowy" : "krajobrazowy";
  return { name: proper, kind, buffer };
}

function plural(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (count === 1) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const GENERIC_NAME = new Set(["dolny", "dolna", "dolne", "gorny", "gorna", "gorne", "wielki", "wielka", "maly", "mala", "nowy", "nowa", "stary", "stara"]);

function forbiddenTokens(puzzle) {
  const tokens = new Set();
  const add = (value) => {
    const token = fold(cleanAdmin(value));
    if (token.length >= 3) tokens.add(token);
    if (GENERIC_NAME.has(token) || token.length < 5) return;
    tokens.add(token.slice(0, token.length >= 6 ? 5 : 4));
  };
  add(puzzle.gmina);
  for (const part of String(puzzle.gmina ?? "").split(/[\s-]+/)) add(part);
  return [...tokens];
}

function leaks(text, tokens) {
  const folded = fold(text);
  return tokens.some((token) => token.length >= 3 && folded.includes(token));
}

function scaleOf(value) {
  const match = String(value ?? "").match(/1\s*:\s*(\d+)/);
  return match ? Number(match[1]) : 0;
}

function klassOf(rodzaj) {
  const text = String(rodzaj ?? "").toLowerCase();
  if (text.includes("jezioro")) return "jezioro";
  if (text.includes("rzeka")) return "rzeka";
  if (text.includes("szczyt") || text.includes("wzniesien")) return "wzniesienie";
  return "";
}

function tag(chunk, name) {
  return chunk.match(new RegExp(`<ms:${name}>([^<]*)</ms:${name}>`))?.[1]?.trim() ?? "";
}

function parsePrng(gml) {
  return gml.split("<wfs:member>").slice(1).map((chunk) => {
    const pos = chunk.match(/<gml:pos>([^<]+)<\/gml:pos>/)?.[1]?.trim().split(/\s+/).map(Number);
    if (!pos || pos.length < 2) return null;
    // GML dla EPSG:2180 podaje najpierw północ, potem wschód. proj4 chce odwrotnie.
    const [lng, lat] = proj4("EPSG:2180", "EPSG:4326", [pos[1], pos[0]]);
    const kind = klassOf(tag(chunk, "RODZAJOBIEKTU"));
    const name = tag(chunk, "NAZWAGLOWNA");
    if (!kind || !name || !Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    return {
      id: tag(chunk, "IDENTYFIKATORPRNG") || `${name}|${lng}|${lat}`,
      name,
      kind,
      scale: scaleOf(tag(chunk, "SKALA_WYSWIETLANIA")),
      lng,
      lat,
    };
  }).filter(Boolean);
}

async function loadPrng() {
  const file = path.join(cacheDir, "prng-points.json");
  if (process.env.NATURE_REFRESH !== "1") {
    try {
      const parsed = JSON.parse(await readFile(file, "utf8"));
      if (Array.isArray(parsed) && parsed.length > 20) {
        console.log(`używam zapisanego PRNG (${parsed.length} obiektów)`);
        return parsed;
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  const points = [];
  const seen = new Set();
  for (const typeName of PRNG_LAYERS) {
    let start = 0;
    for (let page = 0; page < 100; page += 1) {
      const url = `${PRNG}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${encodeURIComponent(typeName)}&count=2000&startIndex=${start}&FILTER=${encodeURIComponent(PRNG_FILTER)}`;
      const gml = await fetchText(url);
      const batch = parsePrng(gml);
      let added = 0;
      for (const point of batch) {
        if (seen.has(point.id)) continue;
        seen.add(point.id);
        points.push(point);
        added += 1;
      }
      console.log(`  ${typeName} strona ${page + 1}: ${batch.length}`);
      if (batch.length < 2000 || added === 0) break;
      start += batch.length;
    }
  }
  const inside = points.filter((point) => point.lng >= 14 && point.lng <= 25 && point.lat >= 48.8 && point.lat <= 55.2);
  if (points.length && inside.length < points.length * 0.9) {
    throw new Error("Współrzędne PRNG nie wpadają w obszar Polski. Układ 1992 został źle przeliczony.");
  }
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, JSON.stringify(inside));
  console.log(`zapisano PRNG: ${inside.length} rzek, jezior i wzniesień`);
  return inside;
}

function indexPoints(points) {
  const grid = new Map();
  for (const point of points) {
    const key = `${Math.floor(point.lng * 2)}:${Math.floor(point.lat * 2)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(point);
  }
  return grid;
}

function pointsInBounds(grid, bounds) {
  const found = [];
  const minX = Math.floor(bounds.minLng * 2);
  const maxX = Math.floor(bounds.maxLng * 2);
  const minY = Math.floor(bounds.minLat * 2);
  const maxY = Math.floor(bounds.maxLat * 2);
  for (let x = minX; x <= maxX; x += 1) {
    for (let y = minY; y <= maxY; y += 1) found.push(...(grid.get(`${x}:${y}`) ?? []));
  }
  return found;
}

function uniqueNamed(items, tokens) {
  const byName = new Map();
  for (const item of items) {
    if (leaks(item.name, tokens)) continue;
    const key = fold(item.name);
    const current = byName.get(key);
    if (!current || item.scale > current.scale) byName.set(key, item);
  }
  return [...byName.values()].sort((a, b) => b.scale - a.scale || a.name.localeCompare(b.name, "pl"));
}

function riverHint(rivers) {
  const names = rivers.slice(0, 2).map((item) => item.name.replace(/^rzeka\s+/i, ""));
  if (!names.length) return null;
  if (names.length === 1) return `Przez teren gminy przepływa rzeka ${names[0]}`;
  return `Przez teren gminy przepływają rzeki ${names[0]} oraz ${names[1]}`;
}

function lakeHint(count) {
  if (!count) return null;
  const verb = count === 1 || plural(count, "a", "b", "c") === "c" ? "leży" : "leżą";
  const noun = plural(count, "nazwane jezioro", "nazwane jeziora", "nazwanych jezior");
  if (count >= 5 && count % 10 !== 2 && count % 10 !== 3 && count % 10 !== 4) {
    return `W granicach gminy leży ${count} ${noun}`;
  }
  return `W granicach gminy ${count === 1 ? "leży" : verb} ${count} ${noun}`;
}

function peakHint(peaks, totalNamed) {
  if (!totalNamed) return null;
  if (peaks.length === 1) return `W granicach gminy wznosi się ${peaks[0].name}`;
  if (peaks.length >= 2 && totalNamed <= 2) return `W granicach gminy wznoszą się ${peaks[0].name} oraz ${peaks[1].name}`;
  const noun = plural(totalNamed, "nazwane wzniesienie", "nazwane wzniesienia", "nazwanych wzniesień");
  const verb = totalNamed === 1 ? "leży" : plural(totalNamed, "leży", "leżą", "leży");
  return `W granicach gminy ${verb} ${totalNamed} ${noun}`;
}

function reserveHint(count) {
  if (!count) return null;
  const noun = plural(count, "rezerwat przyrody", "rezerwaty przyrody", "rezerwatów przyrody");
  const verb = count === 1 ? "znajduje się" : "znajdują się";
  return `Na terenie tej gminy ${verb} ${count} ${noun}`;
}

function parkHints(parks, tokens) {
  const hints = [];
  for (const park of parks) {
    if (hints.length >= 2) break;
    const kind = park.kind === "narodowy" ? "parku narodowego" : "parku krajobrazowego";
    const where = park.relation === "otulina" ? "w otulinie" : "w granicach";
    if (leaks(park.name, tokens)) {
      hints.push(`Ta gmina leży ${where} ${kind} objętego rejestrem GDOŚ`);
      continue;
    }
    hints.push(`Ta gmina leży ${where} ${kind}: ${park.name}`);
  }
  return hints;
}

function describe(puzzle, powiat, area, grid) {
  const tokens = forbiddenTokens(puzzle);
  const parks = new Map();
  for (const feature of area.parks) {
    if (!overlaps(area.bounds, feature.bounds) || !intersects(area.geometry, feature.geometry)) continue;
    const parsed = parkRecord(feature.name);
    const current = parks.get(`${parsed.kind}|${fold(parsed.name)}`);
    const relation = parsed.buffer ? "otulina" : "granica";
    if (!current || (current.relation === "otulina" && relation === "granica")) {
      parks.set(`${parsed.kind}|${fold(parsed.name)}`, { name: parsed.name, kind: parsed.kind, relation });
    }
  }
  const orderedParks = [...parks.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "narodowy" ? -1 : 1;
    if (a.relation !== b.relation) return a.relation === "granica" ? -1 : 1;
    return a.name.localeCompare(b.name, "pl");
  });

  const reserveCodes = new Set();
  for (const feature of area.reserves) {
    if (!overlaps(area.bounds, feature.bounds) || !intersects(area.geometry, feature.geometry)) continue;
    reserveCodes.add(feature.code || feature.name);
  }

  const inside = [];
  for (const point of pointsInBounds(grid, area.bounds)) {
    if (point.lng < area.bounds.minLng || point.lng > area.bounds.maxLng || point.lat < area.bounds.minLat || point.lat > area.bounds.maxLat) continue;
    const geometry = { type: "Point", coordinates: [point.lng, point.lat] };
    if (!intersects(geometry, area.geometry)) continue;
    inside.push(point);
  }
  const rivers = uniqueNamed(inside.filter((item) => item.kind === "rzeka"), tokens);
  const lakes = uniqueNamed(inside.filter((item) => item.kind === "jezioro"), tokens);
  const peaks = uniqueNamed(inside.filter((item) => item.kind === "wzniesienie"), tokens);
  const hints = [
    ...parkHints(orderedParks, tokens),
    reserveHint(reserveCodes.size),
    riverHint(rivers),
    lakeHint(lakes.length),
    peakHint(peaks, peaks.length),
  ].filter(Boolean);
  return {
    parks: orderedParks.slice(0, 4).map((park) => ({ name: park.name, kind: park.kind, relation: park.relation })),
    reserveCount: reserveCodes.size,
    rivers: rivers.slice(0, 2).map((item) => item.name),
    lakeCount: lakes.length,
    peaks: peaks.slice(0, 2).map((item) => item.name),
    hints,
  };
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
  const payload = {
    source: SOURCE,
    generatedAt: new Date().toISOString(),
    services: {
      gdos: GDOS,
      prng: PRNG,
    },
    byTeryt: ordered,
  };
  await writeFile(outFile, `${JSON.stringify(payload, null, 2)}\n`);
}

async function main() {
  const puzzles = await loadPuzzles();
  const powiats = loadPowiats(await readFile(path.join(root, "src", "data", "powiaty.ts"), "utf8"));
  const cache = await loadCache();
  const boundaries = await loadBoundaries();
  console.log(`granice gmin: ${boundaries.size}, w cache ${Object.keys(cache).length}`);
  const landscape = await loadGdos("GDOS:ParkiKrajobrazowe", "parki-krajobrazowe.json");
  const national = await loadGdos("GDOS:ParkiNarodowe", "parki-narodowe.json");
  const reserves = await loadGdos("GDOS:Rezerwaty", "rezerwaty.json");
  console.log(`parki krajobrazowe ${landscape.length}, narodowe ${national.length}, rezerwaty ${reserves.length}`);
  const parks = [...national, ...landscape];
  const points = await loadPrng();
  const grid = indexPoints(points);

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
    const code = geometryCode(boundaries, puzzle.teryt);
    const area = code ? boundaries.get(code) : null;
    if (!area) {
      console.warn(`brak geometrii PRG dla ${puzzle.gmina} ${puzzle.teryt}`);
      continue;
    }
    const facts = describe(puzzle, powiats.get(puzzle.powiatId), { ...area, parks, reserves }, grid);
    cache[puzzle.teryt] = {
      teryt: puzzle.teryt,
      puzzleId: puzzle.id,
      gmina: puzzle.gmina,
      geometryTeryt: code,
      source: SOURCE,
      ...facts,
    };
    written += 1;
    await saveCache(cache);
    console.log(`${puzzle.gmina}:`);
    if (!facts.hints.length) console.log("  brak tropu");
    for (const hint of facts.hints) console.log(`  ${hint}`);
  }
  console.log(`zapisano ${outFile}: nowych ${written}, pominiętych ${skipped}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
