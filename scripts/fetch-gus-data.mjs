/**
 * ETL: Bank Danych Lokalnych (GUS) + centroidy TERYT.
 * Uruchomienie: npm run update-gus
 *
 * Pobiera hierarchię /units i wskaźniki /data/by-variable, dokleja
 * współrzędne środków z otwartego GeoJSON granic (PRG/Geoportal via
 * waszkiewiczja/GeoJSON-Polska) i zapisuje src/data/gus-database.json.
 *
 * Między zapytaniami do BDL jest 150 ms przerwy. Niezarejestrowany
 * klient ma limit 100 żądań na 15 minut — po odpowiedzi 429 skrypt
 * czeka tyle, ile poda nagłówek Retry-After, i wznawia pobieranie.
 * Opcjonalny klucz
 * z api.stat.gov.pl wczytywany jest ze zmiennej GUS_API_KEY albo z .env
 * i wysyłany jako nagłówek X-ClientId. Plik .env nie jest commitowany.
 *
 * Udane odpowiedzi lądują w .cache/gus, więc ponowne uruchomienie
 * nie dobija limitów. Świeże pobranie: usuń .cache/gus albo ustaw GUS_REFRESH=1.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cacheDir = path.join(root, ".cache", "gus");
const outFile = path.join(root, "src", "data", "gus-database.json");
const BASE = "https://bdl.stat.gov.pl/api/v1";
const DELAY_MS = Number(process.env.GUS_DELAY_MS || 150);
const refresh = process.env.GUS_REFRESH === "1";

const VARIABLES = {
  population: 72305,
  areaKm2: 2018,
  wageIndex: 64429,
  regonPer10k: 60530,
  touristNightsPer10k: 1539596,
};

const GEO = {
  wojewodztwa: "https://raw.githubusercontent.com/waszkiewiczja/GeoJSON-Polska-Wojewodztwa-Powiaty-Gminy/main/wojewodztwa.json",
  powiaty: "https://raw.githubusercontent.com/waszkiewiczja/GeoJSON-Polska-Wojewodztwa-Powiaty-Gminy/main/powiaty.json",
  gminy: "https://raw.githubusercontent.com/waszkiewiczja/GeoJSON-Polska-Wojewodztwa-Powiaty-Gminy/main/gminy.json",
};

const VOIVODESHIP_IDS = {
  dolnoslaskie: "dolnoslaskie",
  kujawskopomorskie: "kujawsko-pomorskie",
  lubelskie: "lubelskie",
  lubuskie: "lubuskie",
  lodzkie: "lodzkie",
  malopolskie: "malopolskie",
  mazowieckie: "mazowieckie",
  opolskie: "opolskie",
  podkarpackie: "podkarpackie",
  podlaskie: "podlaskie",
  pomorskie: "pomorskie",
  slaskie: "slaskie",
  swietokrzyskie: "swietokrzyskie",
  warminskomazurskie: "warminsko-mazurskie",
  wielkopolskie: "wielkopolskie",
  zachodniopomorskie: "zachodniopomorskie",
};

const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "");
}

function coreName(value) {
  return String(value)
    .replace(/^powiat\s+/i, "")
    .replace(/^m\.\s*st\.\s*/i, "")
    .replace(/^m\.\s*/i, "")
    .replace(/^miasto\s+stołeczne\s+/i, "")
    .replace(/^miasto\s+/i, "")
    .trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    // brak .env — zapytania niezarejestrowane
  }
}

function headers() {
  const result = { Accept: "application/json", "Accept-Language": "pl", "User-Agent": "GminozgadkaETL/1.0" };
  if (process.env.GUS_API_KEY) result["X-ClientId"] = process.env.GUS_API_KEY;
  return result;
}

async function cachedJson(url, { polite } = { polite: true }) {
  await mkdir(cacheDir, { recursive: true });
  const file = path.join(cacheDir, `${createHash("sha1").update(url).digest("hex")}.json`);
  if (!refresh) {
    try {
      return JSON.parse(await readFile(file, "utf8"));
    } catch {
      // pobierz z sieci
    }
  }
  if (polite) await sleep(DELAY_MS);
  let lastError = "brak odpowiedzi";
  let networkErrors = 0;
  let limited = 0;
  while (networkErrors < 10 && limited < 8) {
    let response;
    try {
      response = await fetch(url, { headers: headers() });
    } catch (error) {
      networkErrors += 1;
      lastError = error instanceof Error ? error.message : String(error);
      console.warn(`  ponawiam (sieć) ${url.split("?")[0]}`);
      await sleep(3000 * networkErrors);
      continue;
    }
    if (response.status === 429) {
      limited += 1;
      const header = response.headers.get("retry-after") ?? "";
      const seconds = Number(String(header).match(/\d+/)?.[0] ?? 90);
      console.warn(`\n  limit BDL (100 żądań / 15 min), czekam ${seconds}s`);
      await response.text().catch(() => undefined);
      await sleep((seconds + 2) * 1000);
      continue;
    }
    if (response.status >= 500) {
      const detail = (await response.text()).slice(0, 180);
      if (detail.includes("Blocked") || detail.toLowerCase().includes("limit")) {
        limited += 1;
        console.warn(`\n  zapora BDL, czekam 75s`);
        await sleep(75_000);
        continue;
      }
      networkErrors += 1;
      lastError = `${response.status} ${url}`;
      console.warn(`  ponawiam (${response.status}) ${url.split("?")[0]} ${detail}`);
      await sleep(4000 * networkErrors);
      continue;
    }
    if (!response.ok) throw new Error(`${response.status} ${url}\n${(await response.text()).slice(0, 300)}`);
    const json = await response.json();
    await writeFile(file, JSON.stringify(json));
    return json;
  }
  throw new Error(`Limit BDL: ${lastError}`);
}

function query(extra) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ format: "json", "page-size": "100", ...extra })) {
    const list = Array.isArray(value) ? value : [value];
    for (const item of list) params.append(key, String(item));
  }
  return params;
}

async function paged(pathname, extra) {
  const rows = [];
  for (let page = 0; page < 80; page += 1) {
    const url = `${BASE}${pathname}?${query({ ...extra, page })}`;
    const json = await cachedJson(url);
    const chunk = json.results ?? [];
    rows.push(...chunk);
    const total = json.totalRecords ?? rows.length;
    process.stdout.write(`  ${pathname} ${extra.level ?? extra["unit-level"] ?? ""} ${rows.length}/${total}\r`);
    if (rows.length >= total || chunk.length === 0) break;
  }
  process.stdout.write("\n");
  return rows;
}

function latestValue(values) {
  const usable = (values ?? []).filter((item) => typeof item.val === "number" && Number.isFinite(item.val));
  usable.sort((a, b) => Number(b.year) - Number(a.year));
  if (!usable.length) return { value: null, year: null };
  return { value: usable[0].val, year: Number(usable[0].year) };
}

async function indicator(varId, level) {
  const rows = await paged(`/data/by-variable/${varId}`, {
    "unit-level": String(level),
    year: ["2025", "2024"],
  });
  const map = new Map();
  const years = new Map();
  for (const row of rows) {
    const picked = latestValue(row.values);
    if (picked.value == null) continue;
    map.set(row.id, picked.value);
    years.set(picked.year, (years.get(picked.year) ?? 0) + 1);
  }
  return { map, years };
}

function dominantYear(maps) {
  const totals = new Map();
  for (const { years } of maps) {
    for (const [year, count] of years) totals.set(year, (totals.get(year) ?? 0) + count);
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function property(feature, names) {
  const bag = feature.properties ?? {};
  for (const name of names) {
    if (bag[name] != null && bag[name] !== "") return String(bag[name]);
  }
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  for (const [key, value] of Object.entries(bag)) {
    if (wanted.has(key.toLowerCase()) && value != null && value !== "") return String(value);
  }
  return "";
}

function centroidOf(geometry) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
  let lat = 0;
  let lng = 0;
  let count = 0;
  for (const polygon of polygons) {
    const ring = polygon[0] ?? [];
    const last = ring.length - 1;
    const end = last > 0 && ring[0][0] === ring[last][0] && ring[0][1] === ring[last][1] ? last : ring.length;
    for (let index = 0; index < end; index += 1) {
      lng += ring[index][0];
      lat += ring[index][1];
      count += 1;
    }
  }
  if (!count) return null;
  return { lat: lat / count, lng: lng / count };
}

async function loadGeo(name) {
  const url = GEO[name];
  const file = path.join(cacheDir, `${name}.json`);
  let text;
  if (!refresh) {
    try {
      text = await readFile(file, "utf8");
    } catch {
      text = null;
    }
  }
  if (!text) {
    console.log(`pobieram granice: ${name}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    text = await response.text();
    await writeFile(file, text);
  }
  const json = JSON.parse(text);
  const sample = json.features?.[0];
  if (name === "gminy") console.log("  przykładowe pola gminy:", Object.keys(sample?.properties ?? {}).join(", "));
  return json.features.map((feature) => {
    const code = property(feature, ["JPT_KOD_JE", "teryt", "TERYT", "kod", "id"]).replace(/\D/g, "");
    const label = property(feature, ["JPT_NAZWA_", "JPT_NAZWA", "name", "nazwa"]);
    const point = centroidOf(feature.geometry);
    return { code, name: label, ...point };
  }).filter((item) => item.code && item.lat != null && item.lng != null && Math.abs(item.lat) <= 90 && Math.abs(item.lng) <= 180);
}

function quantile(values, ratio) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round(ratio * (sorted.length - 1))));
  return sorted[index];
}

async function mapCatalog() {
  const text = await readFile(path.join(root, "src", "data", "powiaty.ts"), "utf8");
  const catalog = new Map();
  let voivodeshipId = "";
  for (const line of text.split(/\r?\n/)) {
    const section = line.match(/^  ([a-z0-9-]+):\s*\[/);
    if (section) voivodeshipId = section[1];
    const row = line.match(/^\s*\["([^"]+)", "((?:\\.|[^"])*)", "(?:\\.|[^"])*", "(land|city)"/);
    if (!row || !voivodeshipId) continue;
    const name = row[2].replace(/\\"/g, '"');
    catalog.set(`${voivodeshipId}|${fold(name)}|${row[3]}`, `${voivodeshipId}-${row[1]}`);
  }
  return catalog;
}

function round(value) {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
}

function wealthOf(index, eliteFloor) {
  if (index == null) return "sredni";
  if (index >= eliteFloor || index >= 120) return "elita";
  if (index >= 105) return "bogaty";
  if (index >= 92) return "sredni";
  return "skromny";
}

function characterOf(tourism, regon, tourismCut, regonCut) {
  if (tourism != null && tourism >= tourismCut && tourism > 0) return { character: "Turystyka", characterIcon: "🏖️" };
  if (regon != null && regon >= regonCut) return { character: "Przemysł/Biznes", characterIcon: "🏭" };
  return { character: "Region rolniczy", characterIcon: "🌾" };
}

async function main() {
  await loadEnv();
  await mkdir(cacheDir, { recursive: true });
  console.log(process.env.GUS_API_KEY ? "BDL: zapytania z kluczem X-ClientId" : `BDL: zapytania niezarejestrowane (${DELAY_MS} ms przerwy)`);

  const units = [];
  for (const level of ["2", "3", "4", "5", "6"]) {
    units.push(...(await paged("/units", { level })));
  }
  const byId = new Map(units.map((unit) => [unit.id, unit]));

  function climb(unit, level) {
    let current = unit;
    for (let guard = 0; guard < 8 && current && current.level !== level; guard += 1) {
      current = byId.get(current.parentId);
    }
    return current?.level === level ? current : null;
  }

  const voivodeshipUnits = units.filter((unit) => unit.level === 2);
  const powiatUnits = units.filter((unit) => unit.level === 5);
  const gminaUnits = units.filter((unit) => unit.level === 6 && ["1", "2", "3"].includes(String(unit.kind)));
  const kindCount = {};
  for (const unit of powiatUnits) kindCount[String(unit.kind)] = (kindCount[String(unit.kind)] ?? 0) + 1;
  console.log(`jednostki: woj ${voivodeshipUnits.length}, powiaty ${powiatUnits.length} (${JSON.stringify(kindCount)}), gminy 1–3 ${gminaUnits.length}`);

  console.log("wskaźniki BDL…");
  const population6 = await indicator(VARIABLES.population, 6);
  const population5 = await indicator(VARIABLES.population, 5);
  const area6 = await indicator(VARIABLES.areaKm2, 6);
  const area5 = await indicator(VARIABLES.areaKm2, 5);
  const wages = await indicator(VARIABLES.wageIndex, 5);
  const regon = await indicator(VARIABLES.regonPer10k, 6);
  const tourism = await indicator(VARIABLES.touristNightsPer10k, 5);
  const year = dominantYear([population6, population5, area6, area5, wages, regon, tourism]);

  console.log("granice i centroidy…");
  const [geoWoj, geoPow, geoGmi] = await Promise.all([loadGeo("wojewodztwa"), loadGeo("powiaty"), loadGeo("gminy")]);
  const wojByFold = new Map(geoWoj.map((item) => [fold(item.name), item]));
  const powByCode = new Map(geoPow.map((item) => [item.code.slice(0, 4), item]));
  const gminaByKey = new Map();
  for (const item of geoGmi) {
    if (item.code.length < 7) continue;
    const powiat = powByCode.get(item.code.slice(0, 4));
    const woj = geoWoj.find((entry) => item.code.startsWith(entry.code.slice(0, 2)));
    const key = `${fold(woj?.name)}|${fold(coreName(powiat?.name))}|${fold(item.name)}|${item.code.slice(-1)}`;
    gminaByKey.set(key, item);
  }

  const catalog = await mapCatalog();
  const wojewodztwa = [];
  const wojByBdl = new Map();
  for (const unit of voivodeshipUnits) {
    const geo = wojByFold.get(fold(unit.name));
    const id = VOIVODESHIP_IDS[fold(unit.name)];
    if (!geo || !id) {
      console.warn("  brak województwa", unit.name);
      continue;
    }
    const record = {
      teryt: geo.code.slice(0, 2),
      bdlId: unit.id,
      id,
      name: unit.name.toLocaleLowerCase("pl-PL"),
      lat: round(geo.lat),
      lng: round(geo.lng),
    };
    wojewodztwa.push(record);
    wojByBdl.set(unit.id, record);
  }

  const powiaty = [];
  const powiatByBdl = new Map();
  let unmatchedMaps = 0;
  for (const unit of powiatUnits) {
    const kind = String(unit.kind) === "2" ? "city" : String(unit.kind) === "1" ? "land" : null;
    if (!kind) continue;
    const wojUnit = climb(unit, 2);
    const woj = wojUnit ? wojByBdl.get(wojUnit.id) : null;
    if (!woj) continue;
    const geoPowiat = geoPow.find((item) => item.code.startsWith(woj.teryt) && fold(coreName(item.name)) === fold(coreName(unit.name)) && (Number(item.code.slice(2, 4)) >= 61) === (kind === "city"));
    const fallback = geoPow.find((item) => item.code.startsWith(woj.teryt) && fold(coreName(item.name)) === fold(coreName(unit.name)));
    const geo = geoPowiat ?? fallback;
    const name = coreName(unit.name);
    let mapId = catalog.get(`${woj.id}|${fold(name)}|${kind}`);
    if (!mapId && fold(name) === "jeleniogorski" && kind === "land") mapId = catalog.get(`${woj.id}|karkonoski|land`);
    if (!mapId) {
      unmatchedMaps += 1;
      mapId = `${woj.id}-teryt-${geo?.code.slice(0, 4) ?? unit.id}`;
      console.warn("  brak ścieżki mapy dla", woj.id, unit.name);
    }
    const record = {
      teryt: geo?.code.slice(0, 4) ?? "",
      bdlId: unit.id,
      id: mapId,
      name,
      voivodeshipId: woj.id,
      voivodeshipTeryt: woj.teryt,
      kind,
      lat: round(geo?.lat),
      lng: round(geo?.lng),
      population: population5.map.get(unit.id) ?? null,
      areaKm2: area5.map.get(unit.id) ?? null,
      wageIndex: wages.map.get(unit.id) ?? null,
      touristNightsPer10k: tourism.map.get(unit.id) ?? null,
    };
    powiaty.push(record);
    powiatByBdl.set(unit.id, record);
  }

  const wageValues = powiaty.map((item) => item.wageIndex).filter((value) => value != null);
  const eliteFloor = quantile(wageValues, 0.95);
  const tourismCut = Math.max(quantile(powiaty.map((item) => item.touristNightsPer10k), 0.75), 1500);
  const regonCut = quantile([...regon.map.values()], 0.7);
  console.log(`progi: elita wynagrodzeń ≥ ${eliteFloor}, turystyka ≥ ${tourismCut} noclegów/10 tys., biznes ≥ ${regonCut} REGON/10 tys.`);

  const gminy = [];
  let unmatchedGminy = 0;
  for (const unit of gminaUnits) {
    const powiatUnit = climb(unit, 5);
    const powiat = powiatUnit ? powiatByBdl.get(powiatUnit.id) : null;
    if (!powiat) continue;
    const type = String(unit.kind) === "1" ? "miejska" : String(unit.kind) === "2" ? "wiejska" : "miejsko-wiejska";
    const wojName = wojewodztwa.find((item) => item.id === powiat.voivodeshipId)?.name;
    const geo = gminaByKey.get(`${fold(wojName)}|${fold(powiat.name)}|${fold(unit.name)}|${String(unit.kind)}`);
    if (!geo) unmatchedGminy += 1;
    const profile = characterOf(powiat.touristNightsPer10k, regon.map.get(unit.id) ?? null, tourismCut, regonCut);
    gminy.push({
      teryt: geo?.code.slice(0, 7) ?? "",
      bdlId: unit.id,
      name: unit.name,
      type,
      powiatTeryt: powiat.teryt,
      powiatId: powiat.id,
      voivodeshipId: powiat.voivodeshipId,
      lat: round(geo?.lat ?? powiat.lat),
      lng: round(geo?.lng ?? powiat.lng),
      population: population6.map.get(unit.id) ?? null,
      areaKm2: area6.map.get(unit.id) ?? null,
      wageIndex: powiat.wageIndex,
      regonPer10k: regon.map.get(unit.id) ?? null,
      touristNightsPer10k: powiat.touristNightsPer10k,
      wealth: wealthOf(powiat.wageIndex, eliteFloor),
      ...profile,
      coordsFrom: geo ? "teryt" : "powiat",
    });
  }

  const withPopulation = gminy.filter((item) => item.population != null);
  const publishedGminy = withPopulation.length >= 2300 ? withPopulation : gminy;
  const usedPowiatIds = new Set(publishedGminy.map((item) => item.powiatId));
  const publishedPowiaty = powiaty.filter((item) => item.population != null || usedPowiatIds.has(item.id));
  console.log(`do zapisu: powiaty ${publishedPowiaty.length}/${powiaty.length}, gminy ${publishedGminy.length}/${gminy.length}`);

  const database = {
    source: "BDL GUS / Rejestr TERYT",
    generatedAt: new Date().toISOString(),
    year,
    variables: VARIABLES,
    wojewodztwa: wojewodztwa.sort((a, b) => a.teryt.localeCompare(b.teryt)),
    powiaty: publishedPowiaty.sort((a, b) => a.teryt.localeCompare(b.teryt) || a.name.localeCompare(b.name, "pl")),
    gminy: publishedGminy.sort((a, b) => a.teryt.localeCompare(b.teryt) || a.name.localeCompare(b.name, "pl")),
  };
  await writeFile(outFile, `${JSON.stringify(database, null, 2)}\n`);

  const withTeryt = publishedGminy.filter((item) => item.teryt).length;
  console.log(`zapisano ${outFile}`);
  console.log(`województwa ${database.wojewodztwa.length}, powiaty ${database.powiaty.length} (bez mapy: ${unmatchedMaps}), gminy ${database.gminy.length}`);
  console.log(`TERYT ${withTeryt}, bez dopasowania granic ${unmatchedGminy}, ludność ${publishedGminy.length}, rok ${year}`);
  for (const name of ["Kleszczów", "Zakopane", "Płock", "Hel"]) {
    const hit = publishedGminy.find((item) => item.name === name);
    if (!hit) console.log(`  brak ${name}`);
    else console.log(`  ${hit.name} ${hit.teryt} ludność ${hit.population} km2 ${hit.areaKm2} ${hit.character} ${hit.wealth}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
