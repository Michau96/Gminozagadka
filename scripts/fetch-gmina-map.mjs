/**
 * Dzieli granice gmin z PRG (Geoportal, WGS84, kod JPT_KOD_JE) na 16 plików TopoJSON.
 * Źródło: https://github.com/waszkiewiczja/GeoJSON-Polska-Wojewodztwa-Powiaty-Gminy
 * Uruchomienie: npm run fetch-gminy
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { feature, neighbors, quantize } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, quantile, simplify } from "topojson-simplify";
import { geoArea } from "d3-geo";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheFile = path.join(root, ".cache", "map", "gminy.geojson");
const outDir = path.join(root, "public", "geo");
const sourceUrl = "https://raw.githubusercontent.com/waszkiewiczja/GeoJSON-Polska-Wojewodztwa-Powiaty-Gminy/main/gminy.json";

const TYPE_BY_DIGIT = { 1: "miejska", 2: "wiejska", 3: "miejsko-wiejska" };

async function loadGeo() {
  try {
    return JSON.parse(await readFile(cacheFile, "utf8"));
  } catch {
    const response = await fetch(sourceUrl);
    if (!response.ok) throw new Error(`Nie udało się pobrać granic gmin: ${response.status}`);
    const text = await response.text();
    await mkdir(path.dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, text);
    return JSON.parse(text);
  }
}

function rewind(item) {
  const polygons = item.geometry.type === "Polygon" ? [item.geometry.coordinates] : item.geometry.coordinates;
  for (const polygon of polygons) {
    if (geoArea({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: polygon } }) > 2) polygon[0].reverse();
  }
}

function packVoivodeship(rows) {
  const collection = {
    type: "FeatureCollection",
    features: rows.map((row) => ({
      type: "Feature",
      properties: { teryt: row.teryt },
      geometry: row.geometry,
    })),
  };
  const weighted = presimplify(topology({ gminy: collection }));
  let chosen = null;
  for (const portion of [0.55, 0.4, 0.28, 0.18, 0.1, 0.05]) {
    const simplified = simplify(weighted, quantile(weighted, portion));
    const rebuilt = topology({
      gminy: {
        type: "FeatureCollection",
        features: rows.map((row, index) => ({
          type: "Feature",
          properties: { teryt: row.teryt },
          geometry: feature(simplified, simplified.objects.gminy.geometries[index]).geometry,
        })),
      },
    });
    const quantized = quantize(rebuilt, 1e4);
    const payload = {
      source: "PRG, Geoportal 2025, kody JPT_KOD_JE",
      voivodeshipTeryt: rows[0].teryt.slice(0, 2),
      gminy: rows.map((row) => ({
        teryt: row.teryt,
        powiatTeryt: row.powiatTeryt,
        name: row.name,
        type: row.type,
      })),
      neighbors: neighbors(quantized.objects.gminy.geometries),
      topology: quantized,
    };
    const bytes = Buffer.byteLength(JSON.stringify(payload));
    if (!chosen || Math.abs(bytes - 70_000) < Math.abs(chosen.bytes - 70_000)) chosen = { payload, bytes, portion };
    if (bytes >= 40_000 && bytes <= 90_000) break;
  }
  return chosen;
}

async function main() {
  const geo = await loadGeo();
  const groups = new Map();
  for (const item of geo.features) {
    const teryt = String(item.properties?.JPT_KOD_JE ?? "");
    const type = TYPE_BY_DIGIT[teryt.slice(-1)];
    if (!/^\d{7}$/.test(teryt) || !type || !item.geometry) continue;
    const voivodeship = teryt.slice(0, 2);
    const rows = groups.get(voivodeship) ?? [];
    const row = {
      teryt,
      powiatTeryt: teryt.slice(0, 4),
      name: String(item.properties.JPT_NAZWA_ ?? "").trim(),
      type,
      geometry: item.geometry,
    };
    rewind(row);
    rows.push(row);
    groups.set(voivodeship, rows);
  }
  if (groups.size !== 16) throw new Error(`Oczekiwano 16 województw, jest ${groups.size}.`);
  await mkdir(outDir, { recursive: true });
  let total = 0;
  for (const [code, rows] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    rows.sort((a, b) => a.teryt.localeCompare(b.teryt));
    const chosen = packVoivodeship(rows);
    const file = path.join(outDir, `gminy-${code}.json`);
    await writeFile(file, JSON.stringify(chosen.payload));
    total += rows.length;
    console.log(`${code}: ${rows.length} gmin, ${(chosen.bytes / 1024).toFixed(0)} KB, uproszczenie ${chosen.portion}`);
  }
  console.log(`zapisano ${groups.size} plików, ${total} gmin.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
