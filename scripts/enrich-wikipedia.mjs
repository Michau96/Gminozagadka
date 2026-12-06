/**
 * Ciekawostki z polskiej Wikipedii i Wikidanych dla zagadek Gminozgadki.
 * Uruchomienie: npm run enrich-wiki
 *
 * Czyta nazwę, typ i powiat z src/data/zagadki.ts. Kod TERYT bierze z
 * src/data/gus-database.json, a gdy go tam nie ma — z Wikidanych (P1653).
 * Wynik dopisuje przyrostowo do src/data/wiki-enrichment.json.
 * Gminy już zapisane pod swoim TERYT są pomijane.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const puzzlesFile = path.join(root, "src", "data", "zagadki.ts");
const powiatyFile = path.join(root, "src", "data", "powiaty.ts");
const voivodeshipsFile = path.join(root, "src", "data", "wojewodztwa.ts");
const gusFile = path.join(root, "src", "data", "gus-database.json");
const outFile = path.join(root, "src", "data", "wiki-enrichment.json");

const USER_AGENT = "GminozgadkaApp/1.0";
const SPARQL_GAP_MS = 350;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fold(value) {
  return String(value)
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => ({ ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" })[char] ?? char);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function loadPuzzles(source) {
  const chunks = source.replace(/\r\n/g, "\n").split(/\n  \{\n/).slice(1);
  return chunks.flatMap((chunk) => {
    const id = chunk.match(/id:\s*"([^"]+)"/)?.[1];
    const gmina = chunk.match(/gmina:\s*"([^"]+)"/)?.[1];
    const type = chunk.match(/type:\s*"([^"]+)"/)?.[1];
    const voivodeshipId = chunk.match(/voivodeshipId:\s*"([^"]+)"/)?.[1];
    const powiatId = chunk.match(/powiatId:\s*"([^"]+)"/)?.[1];
    if (!id || !gmina || !type || !powiatId || !voivodeshipId) return [];
    return [{ id, gmina, type, powiatId, voivodeshipId }];
  });
}

function loadVoivodeshipNames(source) {
  const names = new Map();
  const text = source.replace(/\r\n/g, "\n");
  for (const match of text.matchAll(/id:\s*"([^"]+)"\s*,\s*name:\s*"([^"]+)"/g)) names.set(match[1], match[2]);
  return names;
}

function loadPowiatNames(source) {
  const names = new Map();
  let voivodeship = null;
  for (const line of source.replace(/\r\n/g, "\n").split("\n")) {
    const head = line.match(/^  ([a-z-]+): \[$/);
    if (head) {
      voivodeship = head[1];
      continue;
    }
    if (line.startsWith("  ],")) voivodeship = null;
    const row = line.match(/^\s+\["([^"]+)", "([^"]+)"/);
    if (voivodeship && row) names.set(`${voivodeship}-${row[1]}`, row[2]);
  }
  return names;
}

async function loadGusTeryt() {
  try {
    const database = JSON.parse(await readFile(gusFile, "utf8"));
    const byName = new Map();
    for (const gmina of database.gminy ?? []) {
      if (gmina?.name && gmina?.teryt) byName.set(fold(gmina.name), String(gmina.teryt));
    }
    return byName;
  } catch {
    return new Map();
  }
}

async function loadCache() {
  try {
    const parsed = JSON.parse(await readFile(outFile, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function saveCache(cache) {
  const ordered = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b, "pl")));
  await writeFile(outFile, `${JSON.stringify(ordered, null, 2)}\n`, "utf8");
}

async function fetchJson(url, options = {}, attempt = 0) {
  const timeout = options.timeout ?? 12000;
  const { timeout: _timeout, ...rest } = options;
  const response = await fetch(url, {
    ...rest,
    signal: AbortSignal.timeout(timeout),
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(rest.headers ?? {}) },
  });
  if ((response.status === 429 || response.status >= 500) && attempt < 3) {
    const retryAfter = Number(response.headers.get("retry-after"));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * (attempt + 1));
    return fetchJson(url, options, attempt + 1);
  }
  return response;
}

async function wikiSummary(title) {
  const url = `https://pl.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`;
  const response = await fetchJson(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Wikipedia ${response.status} dla ${title}`);
  const data = await response.json();
  if (data.type === "disambiguation" || /może odnosić się do/i.test(data.extract ?? "")) return null;
  return data;
}

function isLocality(summary) {
  const description = `${summary?.description ?? ""} ${summary?.extract ?? ""}`.toLowerCase();
  if (/ujednoznaczniaj|może odnosić się/.test(description)) return false;
  if (/\brzeka\b|\bpotok\b|\bjezioro\b|\bszczyt\b|\bpasmo\b/.test(description) && !/\bmiasto\b|\bwieś\b|\bgmina\b|\bosada\b/.test(description)) return false;
  return Boolean(summary?.extract && summary?.wikibase_item);
}

async function resolveArticle(gmina) {
  const titles = [gmina, `${gmina} (miasto)`, `Gmina ${gmina}`];
  let fallback = null;
  for (const title of titles) {
    const summary = await wikiSummary(title);
    if (!summary?.extract || !summary.wikibase_item) continue;
    const description = (summary.description ?? "").toLowerCase();
    const former = /dawna gmina/.test(description);
    if (isLocality(summary) && !former) return summary;
    fallback ??= summary;
    await sleep(150);
  }
  return fallback;
}

async function sparql(query) {
  await sleep(SPARQL_GAP_MS);
  try {
    const response = await fetchJson("https://query.wikidata.org/sparql", {
      method: "POST",
      timeout: 25000,
      headers: { "Content-Type": "application/sparql-query", Accept: "application/sparql-results+json" },
      body: query,
    });
    if (!response.ok) throw new Error(`Wikidata ${response.status}`);
    const payload = await response.json();
    return payload.results?.bindings ?? [];
  } catch (error) {
    console.warn(`  sparql: ${error.message}`);
    return [];
  }
}

export async function tercFromWikitext(title) {
  const url = `https://pl.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(title)}&prop=wikitext&format=json&formatversion=2`;
  const response = await fetchJson(url);
  if (!response.ok) return "";
  const data = await response.json();
  return data.parse?.wikitext?.match(/\|\s*TERC\s*=\s*(\d{7})/i)?.[1] ?? "";
}

function qidOf(summary) {
  const id = summary?.wikibase_item;
  return /^Q\d+$/.test(id) ? id : null;
}

async function enrichItem(qid, { teryt = true } = {}) {
  let terytRows = [];
  if (teryt) {
    terytRows = await sparql(`SELECT ?teryt WHERE { wd:${qid} wdt:P1653 ?teryt. } LIMIT 1`);
    if (!terytRows.length) {
      terytRows = await sparql(`SELECT ?teryt WHERE { ?gmina wdt:P36 wd:${qid}; wdt:P1653 ?teryt. } LIMIT 1`);
    }
  }
  const personRows = await sparql(`
SELECT ?item ?itemLabel ?desc WHERE {
  ?item wdt:P19 wd:${qid}; wdt:P31 wd:Q5.
  FILTER(?item != wd:${qid})
  OPTIONAL { ?item schema:description ?desc. FILTER(LANG(?desc) = "pl") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "pl". }
} LIMIT 2`);
  const placeRows = await sparql(`
SELECT ?item ?itemLabel ?article WHERE {
  ?item wdt:P131 wd:${qid}.
  FILTER(?item != wd:${qid})
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q5 }
  ?article schema:about ?item; schema:isPartOf <https://pl.wikipedia.org/>.
  SERVICE wikibase:label { bd:serviceParam wikibase:language "pl". }
} LIMIT 2`);
  return { terytRows, personRows, placeRows };
}

function value(binding, key) {
  return binding[key]?.value?.trim() ?? "";
}

function unique(items, key, limit) {
  const seen = new Set();
  const picked = [];
  for (const item of items) {
    const id = item[key];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    picked.push(item);
    if (picked.length === limit) break;
  }
  return picked;
}

function stemsOf(name) {
  const stems = new Set();
  const clean = name.trim();
  if (clean.length >= 3) stems.add(clean);
  const shortened = clean.replace(/(owski|owska|owskie|ski|ska|skie|cki|cka|ów|ew|ek|ka|ki)$/i, "");
  if (shortened.length >= 4 && shortened.length < clean.length) stems.add(shortened);
  if (clean.length >= 6) stems.add(clean.slice(0, -1));
  return [...stems].sort((a, b) => b.length - a.length);
}

function maskText(text, gmina, powiatName, voivodeshipName) {
  let masked = text;
  const voiStem = voivodeshipName.replace(/ie$/i, "").replace(/e$/i, "");
  if (voiStem.length >= 4) {
    masked = masked.replace(new RegExp(`województw\\p{L}*\\s+${escapeRegExp(voiStem)}\\p{L}*`, "giu"), "tym województwie");
    masked = masked.replace(new RegExp(`(?<![\\p{L}])${escapeRegExp(voiStem)}\\p{L}*`, "giu"), "to województwo");
  }
  let powiatStem = powiatName.replace(/(ski|cki|dzki)$/i, "");
  if (powiatStem.length < 4) powiatStem = powiatName.replace(/i$/i, "");
  if (powiatStem.length >= 4) {
    masked = masked.replace(new RegExp(`powiat\\p{L}*\\s+${escapeRegExp(powiatStem)}\\p{L}*`, "giu"), (match) => {
      const lower = match.toLowerCase();
      if (lower.startsWith("powiecie")) return "tym powiecie";
      if (lower.startsWith("powiatu")) return "tego powiatu";
      if (lower.startsWith("powiatem")) return "tym powiatem";
      return "ten powiat";
    });
    masked = masked.replace(new RegExp(`(?<![\\p{L}])${escapeRegExp(powiatStem)}\\p{L}*`, "giu"), "tutejszy");
  }
  if (/śląsk/i.test(voivodeshipName)) {
    masked = masked.replace(/doln\p{L}*\s+śląsk\p{L}*/giu, "tym regionie");
    masked = masked.replace(/górn\p{L}*\s+śląsk\p{L}*/giu, "tym regionie");
  }
  for (const stem of stemsOf(gmina)) {
    masked = masked.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(stem)}\\p{L}*`, "giu"), (match, offset, source) => {
      const capital = offset === 0 || /[.!?]\s*$/.test(source.slice(0, offset));
      return capital ? "Ta gmina" : "ta gmina";
    });
  }
  return masked.replace(/\s+/g, " ").replace(/\s+([,.])/g, "$1").trim();
}

function clip(text, max = 200) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const stop = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("? "));
  return `${(stop > 70 ? slice.slice(0, stop + 1) : slice).trim()}`.replace(/[;,:\s]+$/, "");
}

function isLocator(sentence) {
  return /województw|siedziba powiat|powiatu |powiecie |w polsce|położon|gmina (wiejska|miejska|miejsko)/i.test(sentence);
}

export async function describeLocality(gmina, powiatName, voivodeshipName, { withPeople = false } = {}) {
  const summary = await resolveArticle(gmina);
  const qid = qidOf(summary);
  if (!summary?.extract || !qid || !isLocality(summary)) return null;
  if (/dawna gmina/i.test(summary.description ?? "")) return null;
  const extract = summary.extract.replace(/\s+/g, " ").trim();
  let people = [];
  let places = [];
  if (withPeople && extract.length < 160) {
    try {
      const enriched = await enrichItem(qid, { teryt: false });
      people = pickedPeople(enriched.personRows);
      places = pickedPlaces(enriched.placeRows, gmina);
    } catch (error) {
      console.warn(`  wikidata ${gmina}: ${error.message}`);
    }
  }
  return {
    title: summary.title ?? gmina,
    extract,
    page: summary.content_urls?.desktop?.page ?? `https://pl.wikipedia.org/wiki/${encodeURIComponent(summary.title ?? gmina)}`,
    wikidataId: qid,
    people,
    places,
    hint: buildHint(extract, people, places, gmina, powiatName, voivodeshipName),
  };
}

function buildHint(extract, people, places, gmina, powiatName, voivodeshipName) {
  const person = people[0];
  if (person) {
    const sentence = `Z tutejszą miejscowością związana jest postać: ${person.name}${person.description ? `, ${person.description}` : ""}.`;
    return clip(maskText(sentence, gmina, powiatName, voivodeshipName));
  }
  const sentences = extract.split(/(?<=[.!?])\s/).filter((sentence) => sentence.trim());
  const factual = sentences.find((sentence) => !isLocator(sentence));
  const maskedFact = factual ? clip(maskText(factual, gmina, powiatName, voivodeshipName)) : "";
  const place = places[0];
  if (place && (!maskedFact || /ta gmina/i.test(maskedFact))) {
    return clip(maskText(`W okolicy opisany jest obiekt: ${place.name}.`, gmina, powiatName, voivodeshipName));
  }
  if (maskedFact) return maskedFact;
  const fallback = sentences.find((sentence) => !/gmina\s+(wiejska|miejska|miejsko)/i.test(sentence)) || extract;
  return clip(maskText(fallback, gmina, powiatName, voivodeshipName));
}

function pickedPeople(personRows) {
  return unique(
    personRows
      .map((row) => ({ name: value(row, "itemLabel"), description: value(row, "desc") }))
      .filter((person) => person.name && !/^Q\d+$/.test(person.name)),
    "name",
    2,
  );
}

function pickedPlaces(placeRows, gmina) {
  return unique(
    placeRows
      .map((row) => ({ name: value(row, "itemLabel"), article: value(row, "article") }))
      .filter((place) => place.name && place.article && fold(place.name) !== fold(gmina)),
    "name",
    2,
  );
}

async function main() {
  const puzzles = loadPuzzles(await readFile(puzzlesFile, "utf8"));
  const powiatNames = loadPowiatNames(await readFile(powiatyFile, "utf8"));
  const voivodeshipNames = loadVoivodeshipNames(await readFile(voivodeshipsFile, "utf8"));
  const gusTeryt = await loadGusTeryt();
  const cache = await loadCache();
  const knownPuzzles = new Set(Object.values(cache).map((item) => item.puzzleId));
  console.log(`Zagadki: ${puzzles.length}. W cache: ${Object.keys(cache).length}.`);

  for (const puzzle of puzzles) {
    const powiatName = powiatNames.get(puzzle.powiatId) ?? "";
    const voivodeshipName = voivodeshipNames.get(puzzle.voivodeshipId) ?? "";
    const cached = Object.values(cache).find((item) => item.puzzleId === puzzle.id);
    if (cached?.extract && (cached.people?.length || cached.places?.length)) {
      cached.hint = buildHint(cached.extract, cached.people, cached.places, puzzle.gmina, powiatName, voivodeshipName);
      console.log(`pomijam ${puzzle.gmina} (już w cache)`);
      continue;
    }
    if (cached?.extract) {
      console.log(`uzupełniam ${puzzle.gmina}`);
      try {
        const { personRows, placeRows } = await enrichItem(cached.wikidataId, { teryt: false });
        cached.people = pickedPeople(personRows);
        cached.places = pickedPlaces(placeRows, puzzle.gmina);
        cached.hint = buildHint(cached.extract, cached.people, cached.places, puzzle.gmina, powiatName, voivodeshipName);
        await saveCache(cache);
        console.log(`uzupełniono ${puzzle.gmina} · osoby ${cached.people.length} · obiekty ${cached.places.length}`);
      } catch (error) {
        console.warn(`błąd ${puzzle.gmina}: ${error.message}`);
      }
      continue;
    }
    console.log(`→ ${puzzle.gmina}`);
    try {
      const summary = await resolveArticle(puzzle.gmina);
      const qid = qidOf(summary);
      if (!summary?.extract || !qid) {
        console.warn(`brak artykułu: ${puzzle.gmina}`);
        continue;
      }
      const enriched = await enrichItem(qid);
      let { terytRows, personRows, placeRows } = enriched;
      let teryt = gusTeryt.get(fold(puzzle.gmina)) || terytRows.map((row) => value(row, "teryt")).find((code) => /^\d{7}$/.test(code));
      if (!teryt) {
        const commune = await wikiSummary(`Gmina ${puzzle.gmina}`);
        const communeQid = qidOf(commune);
        if (communeQid) {
          const rows = await sparql(`SELECT ?teryt WHERE { wd:${communeQid} wdt:P1653 ?teryt. } LIMIT 5`);
          teryt = rows.map((row) => value(row, "teryt")).find((code) => /^\d{7}$/.test(code));
          if (communeQid !== qid) {
            const extra = await enrichItem(communeQid, { teryt: false });
            personRows = [...personRows, ...extra.personRows];
            placeRows = [...placeRows, ...extra.placeRows];
          }
        }
        if (!teryt && commune?.title) teryt = await tercFromWikitext(commune.title);
      }
      if (!teryt) {
        console.warn(`brak TERYT: ${puzzle.gmina} (${qid})`);
        continue;
      }
      if (cache[teryt]) {
        console.log(`pomijam ${puzzle.gmina} (TERYT ${teryt} już zapisany)`);
        knownPuzzles.add(puzzle.id);
        continue;
      }
      const people = pickedPeople(personRows);
      const places = pickedPlaces(placeRows, puzzle.gmina);
      const extract = summary.extract.replace(/\s+/g, " ").trim();
      cache[teryt] = {
        teryt,
        puzzleId: puzzle.id,
        gmina: puzzle.gmina,
        type: puzzle.type,
        title: summary.title ?? puzzle.gmina,
        extract,
        page: summary.content_urls?.desktop?.page ?? `https://pl.wikipedia.org/wiki/${encodeURIComponent(summary.title ?? puzzle.gmina)}`,
        wikidataId: qid,
        people,
        places,
        hint: buildHint(extract, people, places, puzzle.gmina, powiatName, voivodeshipName),
      };
      knownPuzzles.add(puzzle.id);
      await saveCache(cache);
      console.log(`zapisano ${puzzle.gmina} · TERYT ${teryt} · ${qid}`);
    } catch (error) {
      console.warn(`błąd ${puzzle.gmina}: ${error.message}`);
    }
    await sleep(150);
  }

  await saveCache(cache);
  console.log(`Gotowe. Rekordów: ${Object.keys(cache).length}.`);
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
