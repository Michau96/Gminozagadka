/**
 * Jednorazowo pobiera średnie granice PRG (województwa i powiaty) i składa
 * z nich TopoJSON ze wspólnymi krawędziami.
 * Źródło: https://github.com/ppatrzyk/polska-geojson (konwersja z GUGiK).
 * Uruchomienie: npm run fetch-map
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { geoContains } from "d3-geo";
import { feature, merge, neighbors, quantize } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, quantile, simplify } from "topojson-simplify";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = path.join(root, ".cache", "map");
const powiatyFile = path.join(root, "src", "data", "powiaty.ts");
const voivodeshipsFile = path.join(root, "src", "data", "wojewodztwa.ts");
const outFile = path.join(root, "src", "data", "poland-topo.json");

const SOURCES = {
  wojewodztwa: "https://raw.githubusercontent.com/ppatrzyk/polska-geojson/master/wojewodztwa/wojewodztwa-medium.geojson",
  powiaty: "https://raw.githubusercontent.com/ppatrzyk/polska-geojson/master/powiaty/powiaty-medium.geojson",
};

const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
const CHECKS = [
  { id: "pomorskie", name: "Hel", point: [18.801, 54.608] },
  { id: "pomorskie", name: "Jastarnia", point: [18.678, 54.7] },
  { id: "pomorskie", name: "Władysławowo", point: [18.41, 54.79] },
  { id: "pomorskie", name: "Krynica Morska", point: [19.444, 54.38] },
  { id: "zachodniopomorskie", name: "Wolin", point: [14.62, 53.9] },
  { id: "zachodniopomorskie", name: "Uznam", point: [14.247, 53.91] },
  { id: "dolnoslaskie", name: "Worek Turoszowski", point: [14.95, 50.94] },
  { id: "podkarpackie", name: "Bieszczady", point: [22.68, 49.07] },
];

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char)
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

const ALIASES = { jeleniogorski: "karkonoski" };

function nameKey(value) {
  const key = fold(value)
    .replace(/^wojewodztwo\s+/, "")
    .replace(/^powiat\s+/, "")
    .replace(/^m\.?\s*st\.?\s+/, "")
    .replace(/^miasto\s+/, "")
    .replace(/^m\.?\s+/, "")
    .replace(/^grodzki\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return ALIASES[key] ?? key;
}

function loadCatalog(source) {
  const rows = [];
  let voivodeshipId = "";
  for (const line of source.replace(/\r\n/g, "\n").split("\n")) {
    const section = line.match(/^  "?([a-z0-9-]+)"?:\s*\[/);
    if (section && !line.includes("[")) {
      /* section header is the line with the opening bracket */
    }
    const header = line.match(/^  "?([a-z0-9-]+)"?:\s*\[/);
    if (header && line.trim().endsWith("[")) {
      voivodeshipId = header[1];
      continue;
    }
    const row = line.match(/^\s+\["([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"(land|city)",\s*([-0-9.]+),\s*([-0-9.]+)/);
    if (!row || !voivodeshipId) continue;
    rows.push({
      id: `${voivodeshipId}-${row[1]}`,
      name: row[2],
      key: nameKey(row[2]),
      kind: row[4],
      lat: Number(row[5]),
      lng: Number(row[6]),
      voivodeshipId,
    });
  }
  return rows;
}

function loadVoivodeships(source) {
  const rows = [];
  const chunks = source.split(/\{\s*\n\s*id:\s*"/).slice(1);
  for (const chunk of chunks) {
    const id = chunk.match(/^([^"]+)"/)?.[1];
    const name = chunk.match(/name:\s*"([^"]+)"/)?.[1];
    if (id && name) rows.push({ id, name, key: nameKey(name) });
  }
  return rows;
}

function featureName(feature) {
  const props = feature.properties ?? {};
  return props.nazwa ?? props.Nazwa ?? props.name ?? props.NAME ?? props.jpt_nazwa_ ?? props.JPT_NAZWA_ ?? "";
}

function bboxCenter(geometry) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const walk = (coords) => {
    if (typeof coords[0] === "number") {
      minX = Math.min(minX, coords[0]);
      maxX = Math.max(maxX, coords[0]);
      minY = Math.min(minY, coords[1]);
      maxY = Math.max(maxY, coords[1]);
      return;
    }
    for (const item of coords) walk(item);
  };
  walk(geometry.coordinates);
  return { lng: (minX + maxX) / 2, lat: (minY + maxY) / 2 };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function loadGeo(name, url) {
  await mkdir(cacheDir, { recursive: true });
  const file = path.join(cacheDir, `${name}.geojson`);
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    console.log(`pobieram ${name}`);
    const response = await fetch(url, { headers: { "User-Agent": "GminozgadkaETL/1.0" } });
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    const text = await response.text();
    await writeFile(file, text);
    return JSON.parse(text);
  }
}

function pairFeatures(features, catalog) {
  const buckets = new Map();
  for (const item of features) {
    const key = nameKey(featureName(item));
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }
  const catalogBuckets = new Map();
  for (const item of catalog) {
    const list = catalogBuckets.get(item.key) ?? [];
    list.push(item);
    catalogBuckets.set(item.key, list);
  }
  const used = new Set();
  const paired = [];
  const missed = [];
  for (const [key, group] of buckets) {
    const options = (catalogBuckets.get(key) ?? []).filter((item) => !used.has(item.id));
    if (!options.length) {
      missed.push(...group.map((item) => featureName(item)));
      continue;
    }
    const pending = [...group];
    while (pending.length && options.length) {
      let best = null;
      for (const item of pending) {
        const center = bboxCenter(item.geometry);
        for (const option of options) {
          const distance = haversineKm(center.lat, center.lng, option.lat, option.lng);
          if (!best || distance < best.distance) best = { item, option, distance };
        }
      }
      if (!best || best.distance > 120) break;
      used.add(best.option.id);
      paired.push({ ...best.option, feature: best.item });
      pending.splice(pending.indexOf(best.item), 1);
      options.splice(options.indexOf(best.option), 1);
    }
    missed.push(...pending.map((item) => featureName(item)));
  }
  const unused = catalog.filter((item) => !used.has(item.id)).map((item) => item.id);
  return { paired, missed, unused };
}

function geometryOf(topo, index) {
  return feature(topo, topo.objects.powiaty.geometries[index]);
}

const WATER = [
  ["Zatoka Pucka", [18.55, 54.72]],
  ["Zalew Wiślany", [19.5, 54.42]],
];

function shapeOf(topo, indexes) {
  return merge(topo, indexes.map((index) => topo.objects.powiaty.geometries[index]));
}

function passesChecks(topo, groups) {
  const country = shapeOf(topo, topo.objects.powiaty.geometries.map((_, index) => index));
  for (const [name, point] of WATER) {
    if (geoContains(country, point)) return name;
  }
  for (const check of CHECKS) {
    if (!geoContains(shapeOf(topo, groups[check.id]), check.point)) return check.name;
  }
  const pomorskie = shapeOf(topo, groups.pomorskie);
  let maxLat = -Infinity;
  const walk = (coords) => {
    if (typeof coords[0] === "number") {
      maxLat = Math.max(maxLat, coords[1]);
      return;
    }
    for (const item of coords) walk(item);
  };
  walk(pomorskie.coordinates);
  if (maxLat < 54.8) return "czubek Helu";
  return null;
}

function coordinateCount(geometry) {
  let count = 0;
  const walk = (coords) => {
    if (typeof coords[0] === "number") {
      count += 1;
      return;
    }
    for (const item of coords) walk(item);
  };
  walk(geometry.coordinates);
  return count;
}

async function main() {
  const [voivodeshipGeo, powiatGeo, catalog, voivodeships] = await Promise.all([
    loadGeo("wojewodztwa-medium", SOURCES.wojewodztwa),
    loadGeo("powiaty-medium", SOURCES.powiaty),
    readFile(powiatyFile, "utf8").then(loadCatalog),
    readFile(voivodeshipsFile, "utf8").then(loadVoivodeships),
  ]);
  console.log(`PRG: województwa ${voivodeshipGeo.features.length}, powiaty ${powiatGeo.features.length}, katalog ${catalog.length}.`);
  const sample = powiatGeo.features[0];
  console.log(`przykładowe pola powiatu: ${Object.keys(sample.properties ?? {}).join(", ")} → ${featureName(sample)}`);

  const voiNames = new Set(voivodeshipGeo.features.map((item) => nameKey(featureName(item))));
  const missingVoi = voivodeships.filter((item) => !voiNames.has(item.key));
  if (missingVoi.length) {
    console.log(`nazwy województw w pliku: ${[...voiNames].join(", ")}`);
    throw new Error(`Nie dopasowano województw: ${missingVoi.map((item) => item.name).join(", ")}`);
  }

  const { paired, missed, unused } = pairFeatures(powiatGeo.features, catalog);
  if (missed.length || unused.length || paired.length !== catalog.length) {
    console.log(`bez pary w PRG (${missed.length}): ${missed.slice(0, 12).join(" | ")}`);
    console.log(`bez geometrii (${unused.length}): ${unused.slice(0, 12).join(", ")}`);
    throw new Error(`Dopasowano ${paired.length}/${catalog.length} powiatów.`);
  }

  paired.sort((a, b) => a.id.localeCompare(b.id, "pl"));
  const collection = {
    type: "FeatureCollection",
    features: paired.map((item) => ({
      type: "Feature",
      properties: { id: item.id },
      geometry: item.feature.geometry,
    })),
  };
  const base = topology({ powiaty: collection });
  const weighted = presimplify(base);
  const groups = {};
  paired.forEach((item, index) => {
    groups[item.voivodeshipId] ??= [];
    groups[item.voivodeshipId].push(index);
  });

  let chosen = null;
  let fallback = null;
  for (const portion of [0.32, 0.26, 0.2, 0.16, 0.12, 0.08]) {
    const minWeight = quantile(weighted, portion);
    const simplified = simplify(weighted, minWeight);
    const features = paired.map((item, index) => ({
      type: "Feature",
      properties: { id: item.id },
      geometry: geometryOf(simplified, index).geometry,
    }));
    const rebuilt = topology({ powiaty: { type: "FeatureCollection", features } });
    const quantized = quantize(rebuilt, 1e4);
    const failed = passesChecks(quantized, groups);
    const coast = merge(quantized, quantized.objects.powiaty.geometries);
    const points = coordinateCount(coast);
    const payload = {
      source: "PRG GUGiK, warstwa średnia (ppatrzyk/polska-geojson)",
      projection: { type: "geoConicEqualArea", rotate: [-21, 0], parallels: [50, 54], fit: [640, 720] },
      powiatIds: paired.map((item) => item.id),
      voivodeships: groups,
      neighbors: neighbors(quantized.objects.powiaty.geometries),
      topology: quantized,
    };
    const bytes = Buffer.byteLength(JSON.stringify(payload));
    console.log(`uproszczenie ${portion}: ${(bytes / 1024).toFixed(0)} KB, punktów brzegu ${points}${failed ? `, gubi ${failed}` : ""}`);
    if (failed) continue;
    if (!fallback || bytes < fallback.bytes) fallback = { payload, bytes, points };
    if (bytes >= 150_000 && bytes <= 350_000 && (!chosen || bytes > chosen.bytes)) chosen = { payload, bytes, points };
  }
  chosen ??= fallback;
  if (!chosen) throw new Error("Żadne uproszczenie nie zachowało Helu, Mierzei, Wolinu i Uznamu.");
  if (chosen.bytes > 350_000) {
    console.log(`zostawiam dokładniejszy plik ${(chosen.bytes / 1024).toFixed(0)} KB, bo mocniejsze uproszczenie gubiło brzeg.`);
  }
  await writeFile(outFile, JSON.stringify(chosen.payload));
  console.log(`zapisano ${outFile}: ${(chosen.bytes / 1024).toFixed(0)} KB, ${paired.length} powiatów, ${Object.keys(groups).length} województw.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
