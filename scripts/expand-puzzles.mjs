/**
 * Dobiera nowe zagadki z gus-database.json i polskiej Wikipedii.
 * Uruchomienie: npm run expand-puzzles
 *
 * Ziarno 20261130. Nowe gminy: około 35% popularna, 65% niszowa
 * (w niszowej około 70% z wyróżnikiem GUS i 30% zwykłych gmin ze środka tabeli).
 * W całej puli każde województwo ma zbliżony udział.
 * Wynik: src/data/generated-zagadki.json oraz src/data/puzzle-pool.json.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describeLocality, tercFromWikitext } from "./enrich-wikipedia.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const gusFile = path.join(root, "src", "data", "gus-database.json");
const puzzlesFile = path.join(root, "src", "data", "zagadki.ts");
const powiatyFile = path.join(root, "src", "data", "powiaty.ts");
const wikiFile = path.join(root, "src", "data", "wiki-enrichment.json");
const generatedFile = path.join(root, "src", "data", "generated-zagadki.json");
const poolFile = path.join(root, "src", "data", "puzzle-pool.json");
const cacheFile = path.join(root, "scripts", "cache", "expand-wiki.json");

const SEED = 20261130;
const IDEAL_PER_VOI = 14;
const MIN_TOTAL = 220;
const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
const GENERIC = new Set(["dolny", "dolna", "dolne", "gorny", "gorna", "gorne", "wielki", "wielka", "maly", "mala", "nowy", "nowa", "stary", "stara"]);
const CAPITALS = {
  "02": { lat: 51.107883, lng: 17.038538 },
  "04": { lat: 53.12348, lng: 18.008438 },
  "06": { lat: 51.246454, lng: 22.568446 },
  "08": { lat: 52.73679, lng: 15.228777 },
  "10": { lat: 51.759248, lng: 19.455983 },
  "12": { lat: 50.06465, lng: 19.94498 },
  "14": { lat: 52.229676, lng: 21.012229 },
  "16": { lat: 50.675107, lng: 17.921298 },
  "18": { lat: 50.041187, lng: 21.999121 },
  "20": { lat: 53.132489, lng: 23.16884 },
  "22": { lat: 54.352025, lng: 18.646638 },
  "24": { lat: 50.264892, lng: 19.023781 },
  "26": { lat: 50.866077, lng: 20.628568 },
  "28": { lat: 53.778422, lng: 20.480119 },
  "30": { lat: 52.406374, lng: 16.925168 },
  "32": { lat: 53.428543, lng: 14.552812 },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char);
}

function slug(name) {
  return fold(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function tidy(text) {
  const clean = String(text ?? "")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hash(value) {
  let h = 2166136261;
  for (const char of String(value)) {
    h ^= char.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function quantile(values, q) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const index = (sorted.length - 1) * q;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

function weightedPick(items, weightOf, random) {
  const weights = items.map((item) => Math.max(0, weightOf(item)));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return items[Math.floor(random() * items.length)];
  let cursor = random() * total;
  for (let index = 0; index < items.length; index += 1) {
    cursor -= weights[index];
    if (cursor <= 0) return items[index];
  }
  return items[items.length - 1];
}

function haversineKm(aLat, aLng, bLat, bLng) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function sizeLabel(type, population) {
  if (type === "miejska") {
    if (population < 5000) return "Małe miasteczko";
    if (population < 20000) return "Niewielkie miasto";
    if (population < 80000) return "Średnie miasto";
    return "Duże miasto";
  }
  if (type === "miejsko-wiejska") {
    if (population < 8000) return "Niewielka gmina";
    if (population < 20000) return "Średnia gmina";
    return "Duża gmina";
  }
  if (population < 3000) return "Mała gmina wiejska";
  if (population < 8000) return "Niewielka gmina wiejska";
  if (population < 15000) return "Średnia gmina wiejska";
  return "Duża gmina wiejska";
}

function loadCatalog(source) {
  const byId = new Map();
  let voivodeshipId = "";
  for (const line of source.replace(/\r\n/g, "\n").split("\n")) {
    const section = line.match(/^  "?([a-z0-9-]+)"?:\s*\[/);
    if (section) {
      voivodeshipId = section[1];
      continue;
    }
    const row = line.match(/^\s+\["([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"(land|city)"/);
    if (!row || !voivodeshipId) continue;
    const id = `${voivodeshipId}-${row[1]}`;
    byId.set(id, { id, name: row[2], seat: row[3], kind: row[4], voivodeshipId });
  }
  const byName = new Map();
  for (const powiat of byId.values()) {
    byName.set(`${powiat.voivodeshipId}|${fold(powiat.name)}`, powiat);
    byName.set(`${powiat.voivodeshipId}|${fold(powiat.seat)}`, powiat);
  }
  return { byId, byName };
}

function loadAuthored(source) {
  const chunks = source.replace(/\r\n/g, "\n").split(/\n  \{\n/).slice(1);
  return chunks.flatMap((chunk) => {
    const id = chunk.match(/id:\s*"([^"]+)"/)?.[1];
    const gmina = chunk.match(/gmina:\s*"([^"]+)"/)?.[1];
    const type = chunk.match(/type:\s*"([^"]+)"/)?.[1];
    const voivodeshipId = chunk.match(/voivodeshipId:\s*"([^"]+)"/)?.[1];
    const powiatId = chunk.match(/powiatId:\s*"([^"]+)"/)?.[1];
    const population = Number(chunk.match(/population:\s*(\d+)/)?.[1] ?? 0);
    const character = chunk.match(/character:\s*"([^"]+)"/)?.[1] ?? "";
    const wealth = chunk.match(/wealth:\s*"([^"]+)"/)?.[1] ?? "sredni";
    if (!id || !gmina || !type || !powiatId || !voivodeshipId) return [];
    return [{ id, gmina, type, powiatId, voivodeshipId, population, character, wealth }];
  });
}

function leaks(text, gmina, powiatName) {
  const folded = fold(text);
  const tokens = [gmina, powiatName]
    .flatMap((name) => fold(name).split(/[^a-z0-9]+/))
    .filter((token) => token.length >= 4 && !GENERIC.has(token));
  return tokens.some((token) => {
    const stem = token.length >= 6 ? token.slice(0, 5) : token.slice(0, 4);
    return stem.length >= 4 && folded.includes(stem);
  });
}

function sentence(text) {
  const line = tidy(text);
  return line.length >= 12 ? line : "";
}

function buildHints(gmina, article, cuts) {
  const lines = [];
  const push = (text) => {
    const line = sentence(text);
    if (!line || lines.includes(line) || leaks(line, gmina.name, gmina.powiatName)) return;
    lines.push(line);
  };
  const kind = gmina.type === "miejska" ? "miasto" : gmina.type === "miejsko-wiejska" ? "gmina miejsko-wiejska" : "gmina wiejska";
  const population = Math.max(10, Math.round(gmina.population / 10) * 10);
  const counting = gmina.type === "miejska" ? "liczące" : "licząca";
  push(`To ${kind} ${counting} około ${population.toLocaleString("pl-PL")} mieszkańców.`);
  if (article?.hint) push(article.hint);
  if ((gmina.touristNightsPer10k ?? 0) >= cuts.tourP75) push("Na jednego mieszkańca przypada tu wyjątkowo dużo noclegów turystycznych.");
  if (gmina.wealth === "elita" || (gmina.wageIndex ?? 0) >= 110) push("Wynagrodzenia w tym powiecie należą do najwyższych w kraju.");
  else if (gmina.wealth === "bogaty") push("Wynagrodzenia w tym powiecie są powyżej krajowej średniej.");
  else if (gmina.wealth === "skromny") push("Wynagrodzenia w tym powiecie zostają poniżej krajowej średniej.");
  if (gmina.areaKm2) push(`${gmina.type === "miejska" ? "Jego" : "Jej"} obszar to około ${Math.round(gmina.areaKm2)} km2.`);
  if (gmina.distanceKm) push(`Od stolicy województwa dzieli ją około ${Math.max(10, Math.round(gmina.distanceKm / 10) * 10)} km.`);
  if (gmina.population > 0 && gmina.population <= cuts.popP10) push("Pod względem liczby mieszkańców to jedna z najmniejszych gmin w kraju.");
  while (lines.length < 3) {
    const filler = sentence(`W oficjalnych zestawieniach GUS ta gmina ma charakter: ${gmina.character.toLowerCase()}.`);
    if (!filler || lines.includes(filler)) break;
    lines.push(filler);
  }
  return lines.length >= 3 ? lines.slice(0, 3) : null;
}

function pickDecoys(gmina, eligible) {
  const samePowiat = eligible.filter((other) => other.powiatId === gmina.powiatId && fold(other.name) !== fold(gmina.name));
  const ranked = [...samePowiat].sort((a, b) => Math.abs(a.population - gmina.population) - Math.abs(b.population - gmina.population) || hash(a.teryt) - hash(b.teryt));
  const names = [];
  for (const other of ranked) {
    if (names.length >= 3) break;
    if (!names.includes(other.name)) names.push(other.name);
  }
  if (names.length < 3) {
    const rest = eligible
      .filter((other) => other.voivodeshipId === gmina.voivodeshipId && fold(other.name) !== fold(gmina.name) && !names.includes(other.name))
      .sort((a, b) => hash(`${a.teryt}:${gmina.teryt}`) - hash(`${b.teryt}:${gmina.teryt}`));
    for (const other of rest) {
      if (names.length >= 3) break;
      names.push(other.name);
    }
  }
  return names.length === 3 ? names : null;
}

function classify(gmina, cuts) {
  const cityCounty = gmina.powiatKind === "city" && fold(gmina.name) === fold(gmina.powiatSeat || gmina.powiatName);
  const tourism = gmina.touristNightsPer10k ?? 0;
  const popular = cityCounty || gmina.population >= cuts.popP85 || (gmina.type === "miejska" && tourism > 0 && tourism >= cuts.tourP75);
  if (popular) return { bucket: "popularna", tier: "popularna" };
  const distinctive =
    (gmina.population > 0 && gmina.population <= cuts.popP10) ||
    (gmina.areaKm2 ?? 0) >= cuts.areaP90 ||
    (gmina.wageIndex ?? 0) >= cuts.wageP90 ||
    gmina.wealth === "elita" ||
    (tourism > 0 && tourism >= cuts.tourP75);
  if (distinctive) return { bucket: "niszowa", tier: "wyroznik" };
  const mid = gmina.type !== "miejska" && gmina.population >= cuts.popP35 && gmina.population <= cuts.popP65;
  if (mid) return { bucket: "niszowa", tier: "no-name" };
  return { bucket: "niszowa", tier: "ordinary" };
}

function popularWeight(gmina) {
  const city = gmina.powiatKind === "city" ? 4 : 0;
  const ownCoords = gmina.coordsFrom === "teryt" ? 1.3 : 1;
  return ownCoords * (0.5 + Math.log2(1 + gmina.population) + Math.log2(1 + (gmina.touristNightsPer10k ?? 0)) * 0.35 + city);
}

function distinctiveWeight(gmina, cuts) {
  let weight = gmina.coordsFrom === "teryt" ? 1.2 : 1;
  if (gmina.population > 0 && gmina.population <= cuts.popP10) weight += 3;
  if ((gmina.areaKm2 ?? 0) >= cuts.areaP90) weight += 2;
  if ((gmina.wageIndex ?? 0) >= cuts.wageP90 || gmina.wealth === "elita") weight += 2;
  if ((gmina.touristNightsPer10k ?? 0) >= cuts.tourP75) weight += 2;
  return weight;
}

function allocate(voivodeships, existingCounts) {
  const slots = new Map(voivodeships.map((id) => [id, Math.max(0, IDEAL_PER_VOI - (existingCounts.get(id) ?? 0))]));
  const totalOf = () => [...existingCounts.values()].reduce((sum, count) => sum + count, 0) + [...slots.values()].reduce((sum, count) => sum + count, 0);
  while (totalOf() < MIN_TOTAL) {
    const voi = [...voivodeships].sort((a, b) => (existingCounts.get(a) ?? 0) + slots.get(a) - ((existingCounts.get(b) ?? 0) + slots.get(b)))[0];
    slots.set(voi, slots.get(voi) + 1);
  }
  const popular = new Map();
  const distinctive = new Map();
  const noName = new Map();
  for (const [voi, count] of slots) {
    const popularCount = Math.round(count * 0.35);
    const niche = count - popularCount;
    const distinctiveCount = Math.round(niche * 0.7);
    popular.set(voi, popularCount);
    distinctive.set(voi, distinctiveCount);
    noName.set(voi, niche - distinctiveCount);
  }
  const sum = (map) => [...map.values()].reduce((total, count) => total + count, 0);
  const newTotal = sum(slots);
  let popularTarget = Math.round(newTotal * 0.35);
  const adjustable = () => [...voivodeships].sort((a, b) => slots.get(b) - slots.get(a));
  while (sum(popular) < popularTarget) {
    const voi = adjustable().find((id) => popular.get(id) + distinctive.get(id) + noName.get(id) < slots.get(id) + 1 && popular.get(id) < slots.get(id));
    if (!voi) break;
    if (noName.get(voi) > 0) noName.set(voi, noName.get(voi) - 1);
    else if (distinctive.get(voi) > 0) distinctive.set(voi, distinctive.get(voi) - 1);
    else break;
    popular.set(voi, popular.get(voi) + 1);
  }
  while (sum(popular) > popularTarget) {
    const voi = adjustable().find((id) => popular.get(id) > 0);
    if (!voi) break;
    popular.set(voi, popular.get(voi) - 1);
    distinctive.set(voi, distinctive.get(voi) + 1);
  }
  return { slots, popular, distinctive, noName };
}

async function loadJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function main() {
  const gus = JSON.parse(await readFile(gusFile, "utf8"));
  if (!Array.isArray(gus.gminy) || gus.gminy.length < 100) {
    throw new Error("gus-database.json nie ma gmin. Uruchom npm run update-gus.");
  }
  const catalog = loadCatalog(await readFile(powiatyFile, "utf8"));
  const authored = loadAuthored(await readFile(puzzlesFile, "utf8"));
  const wiki = await loadJson(wikiFile, {});
  const wikiCache = await loadJson(cacheFile, { byTeryt: {} });
  wikiCache.byTeryt ??= {};

  const powiatByGusId = new Map();
  for (const powiat of gus.powiaty ?? []) {
    const resolved = catalog.byId.get(powiat.id) ?? catalog.byName.get(`${powiat.voivodeshipId}|${fold(powiat.name)}`);
    if (resolved) powiatByGusId.set(powiat.id, resolved);
  }
  const capitalByVoi = new Map((gus.wojewodztwa ?? []).map((item) => [item.id, CAPITALS[item.teryt] ?? null]));
  const voiName = new Map((gus.wojewodztwa ?? []).map((item) => [item.id, item.name]));
  const voivodeships = [...voiName.keys()].sort();

  const authoredByTeryt = new Map();
  for (const [teryt, entry] of Object.entries(wiki)) {
    if (entry?.puzzleId && /^\d{7}$/.test(teryt)) authoredByTeryt.set(teryt, entry.puzzleId);
  }
  const authoredNames = new Set(authored.map((puzzle) => `${puzzle.voivodeshipId}|${fold(puzzle.gmina)}`));
  const authoredIds = new Set(authored.map((puzzle) => puzzle.id));

  const eligible = [];
  const seenTeryt = new Set();
  for (const gmina of gus.gminy) {
    if (!/^\d{7}$/.test(gmina.teryt) || seenTeryt.has(gmina.teryt)) continue;
    if (!["miejska", "wiejska", "miejsko-wiejska"].includes(gmina.type)) continue;
    if (!Number.isFinite(gmina.population) || gmina.population <= 0) continue;
    if (!Number.isFinite(gmina.lat) || !Number.isFinite(gmina.lng)) continue;
    const powiat = powiatByGusId.get(gmina.powiatId);
    if (!powiat || powiat.voivodeshipId !== gmina.voivodeshipId) continue;
    seenTeryt.add(gmina.teryt);
    const capital = capitalByVoi.get(gmina.voivodeshipId);
    eligible.push({
      ...gmina,
      powiatId: powiat.id,
      powiatName: powiat.name,
      powiatSeat: powiat.seat,
      powiatKind: powiat.kind,
      distanceKm: capital ? haversineKm(gmina.lat, gmina.lng, capital.lat, capital.lng) : null,
    });
  }

  const nameCounts = new Map();
  for (const gmina of eligible) {
    const key = `${gmina.powiatId}|${fold(gmina.name)}`;
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const unique = eligible.filter((gmina) => nameCounts.get(`${gmina.powiatId}|${fold(gmina.name)}`) === 1 || (gmina.type === "miejska" && gmina.population >= 5000));
  const droppedTwins = new Set(eligible.filter((gmina) => !unique.includes(gmina)).map((gmina) => gmina.teryt));
  const playable = unique.filter((gmina) => !droppedTwins.has(gmina.teryt));

  const takenTeryt = new Set(authoredByTeryt.keys());
  for (const gmina of playable) {
    if (authoredNames.has(`${gmina.voivodeshipId}|${fold(gmina.name)}`)) takenTeryt.add(gmina.teryt);
  }

  const cuts = {
    popP10: quantile(playable.map((gmina) => gmina.population), 0.1),
    popP35: quantile(playable.map((gmina) => gmina.population), 0.35),
    popP65: quantile(playable.map((gmina) => gmina.population), 0.65),
    popP85: quantile(playable.map((gmina) => gmina.population), 0.85),
    areaP90: quantile(playable.map((gmina) => gmina.areaKm2).filter((value) => value > 0), 0.9),
    wageP90: quantile(playable.map((gmina) => gmina.wageIndex).filter((value) => value > 0), 0.9),
    tourP75: quantile(playable.map((gmina) => gmina.touristNightsPer10k).filter((value) => value > 0), 0.75),
    tourP90: quantile(playable.map((gmina) => gmina.touristNightsPer10k).filter((value) => value > 0), 0.9),
  };

  const existingCounts = new Map(voivodeships.map((id) => [id, authored.filter((puzzle) => puzzle.voivodeshipId === id).length]));
  const quotas = allocate(voivodeships, existingCounts);
  const random = lcg(SEED);
  const fresh = playable.filter((gmina) => !takenTeryt.has(gmina.teryt));
  for (const gmina of fresh) Object.assign(gmina, classify(gmina, cuts));

  console.log(`Gminy z TERYT i powiatem na mapie: ${playable.length}. Już w zagadkach: ${takenTeryt.size}.`);
  console.log(`Progi: ludność p10 ${Math.round(cuts.popP10)}, p85 ${Math.round(cuts.popP85)}, obszar p90 ${Math.round(cuts.areaP90)} km2, wynagrodzenie p90 ${cuts.wageP90.toFixed(1)}, noclegi p90 ${Math.round(cuts.tourP90)}.`);
  console.log(`Nowe miejsca: ${[...quotas.slots.values()].reduce((sum, count) => sum + count, 0)} (popularna ${[...quotas.popular.values()].reduce((a, b) => a + b, 0)}, wyróżnik ${[...quotas.distinctive.values()].reduce((a, b) => a + b, 0)}, środek tabeli ${[...quotas.noName.values()].reduce((a, b) => a + b, 0)}).`);

  let wikiWrites = 0;
  async function persistWiki() {
    wikiWrites += 1;
    if (wikiWrites % 8 !== 0) return;
    await mkdir(path.dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, `${JSON.stringify(wikiCache)}\n`);
    await writeFile(wikiFile, `${JSON.stringify(wiki, null, 2)}\n`);
  }

  async function articleFor(gmina, tier) {
    const cached = wikiCache.byTeryt[gmina.teryt];
    if (cached?.miss) return null;
    if (cached?.extract) return cached;
    const existing = wiki[gmina.teryt];
    if (existing?.extract && existing.puzzleId && authoredIds.has(existing.puzzleId)) return null;
    const withPeople = tier !== "no-name";
    let article = null;
    try {
      article = await describeLocality(gmina.name, gmina.powiatName, voiName.get(gmina.voivodeshipId) ?? "", { withPeople });
    } catch (error) {
      console.warn(`  wikipedia ${gmina.name}: ${error.message}`);
      return null;
    }
    await sleep(120);
    if (!article) {
      wikiCache.byTeryt[gmina.teryt] = { miss: true };
      await persistWiki();
      return null;
    }
    let terc = "";
    try {
      terc = await tercFromWikitext(article.title);
    } catch (error) {
      console.warn(`  terc ${gmina.name}: ${error.message}`);
    }
    await sleep(80);
    if (terc && terc !== gmina.teryt) {
      wikiCache.byTeryt[gmina.teryt] = { miss: true, reason: `terc ${terc}` };
      await persistWiki();
      return null;
    }
    const interesting = article.extract.length >= 80 || article.people.length > 0 || article.places.length > 0;
    if (tier !== "no-name" && tier !== "ordinary" && !interesting) {
      wikiCache.byTeryt[gmina.teryt] = { miss: true, reason: "krótki opis" };
      await persistWiki();
      return null;
    }
    if (article.extract.length < 40) {
      wikiCache.byTeryt[gmina.teryt] = { miss: true, reason: "za krótki opis" };
      await persistWiki();
      return null;
    }
    const stored = { ...article, teryt: gmina.teryt };
    wikiCache.byTeryt[gmina.teryt] = stored;
    await persistWiki();
    return stored;
  }

  const usedIds = new Set(authoredIds);
  function makePuzzle(gmina, article, bucket, tier) {
    let id = slug(gmina.name);
    if (!id) return null;
    if (usedIds.has(id)) id = `${id}-${gmina.teryt.slice(-3)}`;
    if (usedIds.has(id)) return null;
    const hints = buildHints(gmina, article, cuts);
    const decoys = pickDecoys(gmina, playable);
    if (!hints || !decoys) return null;
    usedIds.add(id);
    const summary = tidy(article.extract.replace(/[—–]/g, "-")).slice(0, 280);
    return {
      id,
      gmina: gmina.name,
      type: gmina.type,
      voivodeshipId: gmina.voivodeshipId,
      powiatId: gmina.powiatId,
      lat: gmina.lat,
      lng: gmina.lng,
      population: Math.round(gmina.population),
      sizeLabel: sizeLabel(gmina.type, gmina.population),
      character: gmina.character,
      characterIcon: gmina.characterIcon,
      wealth: gmina.wealth,
      hints,
      decoys,
      summary,
      teryt: gmina.teryt,
      bucket,
      tier,
      article,
    };
  }

  async function fill(bucket, tier, quotaMap, pool) {
    const accepted = [];
    const left = new Map(voivodeships.map((id) => [id, pool.filter((gmina) => gmina.voivodeshipId === id)]));
    const weightOf = (gmina) => {
      if (tier === "popularna") return popularWeight(gmina);
      if (tier === "wyroznik") return distinctiveWeight(gmina, cuts);
      return gmina.coordsFrom === "teryt" ? 1.1 : 1;
    };
    let progress = true;
    while (progress) {
      progress = false;
      for (const voi of voivodeships) {
        const need = quotaMap.get(voi) ?? 0;
        if (accepted.filter((puzzle) => puzzle.voivodeshipId === voi).length >= need) continue;
        const items = left.get(voi) ?? [];
        if (!items.length) continue;
        progress = true;
        const choice = weightedPick(items, weightOf, random);
        left.set(voi, items.filter((gmina) => gmina.teryt !== choice.teryt));
        const article = await articleFor(choice, tier);
        if (!article) continue;
        const puzzle = makePuzzle(choice, article, bucket, tier);
        if (!puzzle) continue;
        accepted.push(puzzle);
        console.log(`${bucket}/${tier} ${accepted.length} ${puzzle.gmina} (${voi})`);
      }
    }
    return accepted;
  }

  const selected = [];
  const selectedTeryt = new Set();
  const takePool = (tier) => fresh.filter((gmina) => gmina.tier === tier && !selectedTeryt.has(gmina.teryt));
  for (const [bucket, tier, quotaMap] of [
    ["popularna", "popularna", quotas.popular],
    ["niszowa", "wyroznik", quotas.distinctive],
    ["niszowa", "no-name", quotas.noName],
  ]) {
    const batch = await fill(bucket, tier, quotaMap, takePool(tier));
    for (const puzzle of batch) selectedTeryt.add(puzzle.teryt);
    selected.push(...batch);
    const got = new Map(voivodeships.map((id) => [id, batch.filter((puzzle) => puzzle.voivodeshipId === id).length]));
    for (const voi of voivodeships) {
      const missing = (quotaMap.get(voi) ?? 0) - (got.get(voi) ?? 0);
      if (missing > 0) console.log(`  brak ${missing} w ${voi} dla ${tier}, uzupełniam z puli zapasowej`);
      quotaMap.set(voi, got.get(voi) ?? 0);
    }
  }

  const reserveQuota = new Map(voivodeships.map((id) => [id, Math.max(0, (quotas.slots.get(id) ?? 0) - selected.filter((puzzle) => puzzle.voivodeshipId === id).length)]));
  if ([...reserveQuota.values()].some((count) => count > 0)) {
    const reserve = fresh.filter((gmina) => !selectedTeryt.has(gmina.teryt));
    const extra = await fill("niszowa", "ordinary", reserveQuota, reserve);
    for (const puzzle of extra) selectedTeryt.add(puzzle.teryt);
    selected.push(...extra);
  }

  if (authored.length + selected.length < MIN_TOTAL) {
    throw new Error(`Za mało gmin po weryfikacji: ${authored.length + selected.length}.`);
  }

  const popularTarget = Math.round(selected.length * 0.35);
  const popularNow = () => selected.filter((puzzle) => puzzle.bucket === "popularna").length;
  const demote = selected
    .filter((puzzle) => puzzle.bucket === "popularna" && puzzle.type !== "miejska")
    .sort((a, b) => a.population - b.population);
  while (popularNow() > popularTarget + 3 && demote.length) {
    const puzzle = demote.shift();
    puzzle.bucket = "niszowa";
    puzzle.tier = "wyroznik";
  }
  const promote = selected
    .filter((puzzle) => puzzle.bucket === "niszowa")
    .sort((a, b) => b.population - a.population || (b.tier === "wyroznik" ? 1 : 0) - (a.tier === "wyroznik" ? 1 : 0));
  while (popularNow() < popularTarget - 3 && promote.length) {
    const puzzle = promote.shift();
    if (puzzle.bucket === "popularna") continue;
    puzzle.bucket = "popularna";
  }

  const puzzles = selected.map(({ article, ...puzzle }) => puzzle);
  for (const puzzle of selected) {
    if (wiki[puzzle.teryt]?.puzzleId && authoredIds.has(wiki[puzzle.teryt].puzzleId)) continue;
    wiki[puzzle.teryt] = {
      teryt: puzzle.teryt,
      puzzleId: puzzle.id,
      gmina: puzzle.gmina,
      type: puzzle.type,
      title: puzzle.article.title,
      extract: puzzle.article.extract,
      page: puzzle.article.page,
      wikidataId: puzzle.article.wikidataId,
      people: puzzle.article.people,
      places: puzzle.article.places,
      hint: puzzle.article.hint,
    };
  }

  const gusByTeryt = new Map(playable.map((gmina) => [gmina.teryt, gmina]));
  const pool = authored.map((puzzle) => {
    const teryt = [...authoredByTeryt.entries()].find(([, id]) => id === puzzle.id)?.[0] ?? "";
    const gmina = teryt ? gusByTeryt.get(teryt) : playable.find((item) => item.voivodeshipId === puzzle.voivodeshipId && fold(item.name) === fold(puzzle.gmina));
    const classified = gmina ? classify(gmina, cuts) : puzzle.population >= 15000 || /turyst|kurort|uzdrow/i.test(puzzle.character) ? { bucket: "popularna", tier: "popularna" } : { bucket: "niszowa", tier: "wyroznik" };
    return { id: puzzle.id, gmina: puzzle.gmina, voivodeshipId: puzzle.voivodeshipId, teryt: teryt || gmina?.teryt || "", bucket: classified.bucket, tier: classified.tier, origin: "authored" };
  });
  for (const puzzle of puzzles) {
    pool.push({ id: puzzle.id, gmina: puzzle.gmina, voivodeshipId: puzzle.voivodeshipId, teryt: puzzle.teryt, bucket: puzzle.bucket, tier: puzzle.tier, origin: "generated" });
  }

  const counts = {
    popularna: pool.filter((item) => item.bucket === "popularna").length,
    niszowa: pool.filter((item) => item.bucket === "niszowa").length,
    nowePopularna: puzzles.filter((item) => item.bucket === "popularna").length,
    noweNiszowa: puzzles.filter((item) => item.bucket === "niszowa").length,
    noweWyroznik: puzzles.filter((item) => item.tier === "wyroznik").length,
    noweNoName: puzzles.filter((item) => item.tier === "no-name").length,
  };
  const byVoi = Object.fromEntries(voivodeships.map((id) => [id, pool.filter((item) => item.voivodeshipId === id).length]));

  await mkdir(path.dirname(cacheFile), { recursive: true });
  await writeFile(cacheFile, `${JSON.stringify(wikiCache)}\n`);
  await writeFile(wikiFile, `${JSON.stringify(wiki, null, 2)}\n`);
  await writeFile(generatedFile, `${JSON.stringify({ generatedAt: new Date().toISOString(), seed: SEED, counts, puzzles }, null, 2)}\n`);
  await writeFile(poolFile, `${JSON.stringify({ generatedAt: new Date().toISOString(), seed: SEED, startDate: "2026-11-30", counts, byVoi, entries: pool }, null, 2)}\n`);

  console.log(`\nPula: ${pool.length} gmin. Popularna ${counts.popularna}, niszowa ${counts.niszowa}.`);
  console.log(`Nowe: ${puzzles.length} (popularna ${counts.nowePopularna}, niszowa ${counts.noweNiszowa}, w tym wyróżnik ${counts.noweWyroznik} i środek tabeli ${counts.noweNoName}).`);
  for (const [voi, count] of Object.entries(byVoi)) console.log(`  ${voi}: ${count}`);
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
