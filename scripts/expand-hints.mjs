/**
 * Składa tropy z cache GUS/PRG, NID, GDOŚ/PRNG, OSM i Wikipedii.
 * Wynik kaskady: scripts/cache/expanded-puzzles.json
 * Woła go scripts/generate-schedule.mjs.
 */
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "scripts", "cache", "expanded-puzzles.json");
const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
const GENERIC = new Set(["dolny", "dolna", "dolne", "gorny", "gorna", "gorne", "wielki", "wielka", "maly", "mala", "nowy", "nowa", "stary", "stara"]);
const SOURCE_ORDER = ["GUS BDL", "Rejestr TERYT", "Rejestr Zabytków NID", "GDOŚ / PRNG", "OpenStreetMap", "Wikipedia"];

function personKey(line) {
  const match = String(line ?? "").match(/związan\p{L}*\s+jest\s+(?:osoba|postać):\s*([^,.(]+)/iu);
  return match ? fold(match[1]) : "";
}

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "");
}

function parsePuzzles(source) {
  const puzzles = [];
  const pattern = /id:\s*"([^"]+)"[\s\S]*?gmina:\s*"((?:\\.|[^"])*)"[\s\S]*?type:\s*"(miejska|miejsko-wiejska|wiejska)"[\s\S]*?voivodeshipId:\s*"([^"]+)"[\s\S]*?powiatId:\s*"([^"]+)"[\s\S]*?population:\s*(\d+)[\s\S]*?hints:\s*\[([\s\S]*?)\]/g;
  for (const match of source.replace(/\r\n/g, "\n").matchAll(pattern)) {
    const hints = [...match[7].matchAll(/"((?:\\.|[^"])*)"/g)].map((item) => item[1].replace(/\\"/g, '"'));
    puzzles.push({
      id: match[1],
      gmina: match[2].replace(/\\"/g, '"'),
      type: match[3],
      voivodeshipId: match[4],
      powiatId: match[5],
      population: Number(match[6]),
      hints,
      teryt: "",
    });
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

async function readJson(relative) {
  try {
    return JSON.parse(await readFile(path.join(root, relative), "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

async function loadCaches() {
  const dir = path.join(root, "scripts", "cache");
  let names = [];
  try {
    names = await readdir(dir);
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
  const caches = [];
  for (const name of names) {
    if (!name.endsWith(".json") || name === "expanded-puzzles.json") continue;
    const json = await readJson(path.join("scripts", "cache", name));
    if (json?.byTeryt && typeof json.byTeryt === "object") caches.push(json);
  }
  return caches;
}

function cacheRow(caches, teryt, test) {
  for (const cache of caches) {
    const row = cache.byTeryt?.[teryt];
    if (row && test(row)) return row;
  }
  return null;
}

function developedArticle(article) {
  const extract = clean(article?.extract ?? "");
  const peopleCount = (article?.people ?? []).filter((person) => person?.name).length;
  if (extract.length >= 400) return true;
  return peopleCount > 0 && extract.length >= 200;
}

function tokensFor(puzzle, powiat) {
  const tokens = new Set();
  const add = (value, prefix) => {
    const token = fold(String(value ?? "").replace(/^powiat\s+/i, "").replace(/^m\.\s*/i, ""));
    if (token.length >= 4) tokens.add(token);
    if (!prefix || GENERIC.has(token) || token.length < 5) return;
    tokens.add(token.slice(0, token.length >= 6 ? 5 : 4));
  };
  add(puzzle.gmina, true);
  for (const part of puzzle.gmina.split(/[\s-]+/)) add(part, true);
  add(powiat?.name, true);
  add(powiat?.seat, true);
  for (const part of `${powiat?.name ?? ""} ${powiat?.seat ?? ""}`.split(/[\s-]+/)) add(part, true);
  return [...tokens];
}

function leaks(text, tokens) {
  const folded = fold(text);
  return tokens.some((token) => folded.includes(token));
}

function clean(text) {
  return String(text ?? "").replace(/[—–]/g, "-").replace(/\s+/g, " ").trim();
}

function keep(text, tokens) {
  let line = clean(text);
  if (line.length < 12 || leaks(line, tokens)) return "";
  if (!/[.!?]$/.test(line)) line = `${line}.`;
  return line;
}

function typePhrase(type) {
  if (type === "wiejska") return "gmina wiejska";
  if (type === "miejsko-wiejska") return "gmina miejsko-wiejska";
  return "gmina miejska";
}

function people(value) {
  return Math.round(value).toLocaleString("pl-PL");
}

function solectwoPhrase(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const noun = count === 1 ? "sołectwo" : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? "sołectwa" : "sołectw";
  return `W skład gminy wchodzi ${count} ${noun}`;
}

export async function expandAll() {
  const puzzles = parsePuzzles(await readFile(path.join(root, "src", "data", "zagadki.ts"), "utf8"));
  const powiats = loadPowiats(await readFile(path.join(root, "src", "data", "powiaty.ts"), "utf8"));
  const wiki = (await readJson("src/data/wiki-enrichment.json")) ?? {};
  const byPuzzle = new Map();
  for (const record of Object.values(wiki)) {
    if (record?.puzzleId) byPuzzle.set(record.puzzleId, record);
  }
  for (const puzzle of puzzles) puzzle.teryt = byPuzzle.get(puzzle.id)?.teryt ?? "";

  const caches = await loadCaches();

  return puzzles.map((puzzle) => {
    const powiat = powiats.get(puzzle.powiatId);
    const tokens = tokensFor(puzzle, powiat);
    const space = cacheRow(caches, puzzle.teryt, (row) => "neighborCount" in row || "forestPercent" in row);
    const monuments = cacheRow(caches, puzzle.teryt, (row) => "monumentCount" in row);
    const land = cacheRow(caches, puzzle.teryt, (row) => "reserveCount" in row || Array.isArray(row.parks));
    const roads = cacheRow(caches, puzzle.teryt, (row) => "stations" in row || Array.isArray(row.motorways));
    const article = byPuzzle.get(puzzle.id);
    const chosen = [];

    const remember = (line, source) => {
      const text = keep(line, tokens);
      const key = personKey(text);
      if (!text || chosen.some((item) => fold(item.text) === fold(text) || (key && personKey(item.text) === key))) return "";
      chosen.push({ text, source });
      return text;
    };

    const metrics = `To ${typePhrase(puzzle.type)} licząca około ${people(puzzle.population)} mieszkańców.`;
    let landscape = "";
    if (space?.forestHint) landscape = space.forestHint;
    else if (space?.solectwa && puzzle.type !== "miejska") landscape = `${solectwoPhrase(space.solectwa)}.`;
    else if (typeof space?.neighborCount === "number") landscape = `Gmina graniczy bezpośrednio z ${space.neighborCount} innymi gminami.`;
    remember(`${metrics} ${landscape}`.trim(), "GUS BDL");

    const natureLines = (land?.hints ?? []).map((line) => keep(line, tokens)).filter(Boolean);
    const roadLines = (roads?.hints ?? []).map((line) => keep(line, tokens)).filter(Boolean);
    const monumentLines = (monuments?.hints ?? []).map((item) => keep(item.hint ?? item, tokens)).filter(Boolean);
    const wikiLines = [];
    const pushWiki = (line) => {
      const key = personKey(line);
      if (!line || wikiLines.some((item) => fold(item) === fold(line) || (key && personKey(item) === key))) return;
      wikiLines.push(line);
    };
    for (const person of article?.people ?? []) {
      if (person?.name) pushWiki(`Z tą okolicą związana jest osoba: ${person.name}${person.description ? `, ${person.description}` : ""}.`);
    }
    if (article?.hint && !/^W okolicy opisany jest obiekt:/i.test(article.hint)) pushWiki(article.hint);
    for (const place of article?.places ?? []) {
      if (place?.name) wikiLines.push(`W okolicy opisany jest obiekt: ${place.name}.`);
    }
    const safeWiki = wikiLines.map((line) => keep(line, tokens)).filter(Boolean);
    const developed = developedArticle(article);

    const geography = [];
    if (typeof space?.distanceToCapitalKm === "number") geography.push(`Od stolicy województwa dzieli ją około ${Math.round(space.distanceToCapitalKm)} km.`);
    if (space?.bordersCountry) geography.push("Gmina leży przy granicy państwa.");
    if (space?.bordersVoivodeship) geography.push("Gmina leży przy granicy województwa.");
    if (typeof space?.neighborCount === "number") geography.push(`Gmina graniczy bezpośrednio z ${space.neighborCount} innymi gminami.`);
    const authored = puzzle.hints.map((line) => keep(line, tokens)).filter(Boolean);

    const step2 = natureLines[0] || roadLines[0] || geography.find((line) => line.startsWith("Gmina leży")) || "";
    remember(step2, natureLines[0] ? "GDOŚ / PRNG" : roadLines[0] ? "OpenStreetMap" : "GUS BDL");

    const step3 = monumentLines[0] || (developed ? safeWiki[0] : "") || authored[0] || "";
    remember(step3, monumentLines[0] ? "Rejestr Zabytków NID" : developed && safeWiki[0] ? "Wikipedia" : "");

    const wikiFinal = developed ? safeWiki.find((line) => line !== step3) : "";
    const step4 = wikiFinal || geography[0] || authored.find((line) => line !== step3) || "";
    remember(step4, wikiFinal ? "Wikipedia" : geography.includes(step4) ? "GUS BDL" : "");

    const step5 = [roadLines.find((line) => line !== step2), natureLines[1], monumentLines[1], geography.find((line) => line !== step4), authored.find((line) => line !== step3 && line !== step4)]
      .find((line) => line && !chosen.some((item) => item.text === line));
    const step5Source = roadLines.includes(step5) ? "OpenStreetMap" : natureLines.includes(step5) ? "GDOŚ / PRNG" : monumentLines.includes(step5) ? "Rejestr Zabytków NID" : geography.includes(step5) ? "GUS BDL" : "";
    remember(step5, step5Source);

    for (const line of [...authored, ...geography, ...natureLines, ...roadLines, ...monumentLines]) {
      if (chosen.length >= 4) break;
      const source = natureLines.includes(line) ? "GDOŚ / PRNG" : roadLines.includes(line) ? "OpenStreetMap" : monumentLines.includes(line) ? "Rejestr Zabytków NID" : geography.includes(line) ? "GUS BDL" : "";
      remember(line, source);
    }

    const hints = chosen.slice(0, 5);
    const used = new Set(hints.map((item) => fold(item.text)));
    const usedPeople = new Set(hints.map((item) => personKey(item.text)).filter(Boolean));
    const extras = [];
    for (const line of [...safeWiki, ...monumentLines, ...natureLines, ...roadLines, ...geography, ...authored]) {
      if (extras.length >= 4) break;
      const text = keep(line, tokens);
      const key = personKey(text);
      if (!text || used.has(fold(text)) || (key && usedPeople.has(key))) continue;
      const source = natureLines.includes(text) ? "GDOŚ / PRNG" : roadLines.includes(text) ? "OpenStreetMap" : monumentLines.includes(text) ? "Rejestr Zabytków NID" : safeWiki.includes(text) ? "Wikipedia" : geography.includes(text) ? "GUS BDL" : "";
      extras.push({ text, source });
      used.add(fold(text));
      if (key) usedPeople.add(key);
    }

    const sources = new Set();
    if (puzzle.teryt) sources.add("Rejestr TERYT");
    for (const item of [...hints, ...extras]) if (item.source) sources.add(item.source);

    return {
      teryt: puzzle.teryt,
      puzzleId: puzzle.id,
      gmina: puzzle.gmina,
      type: puzzle.type,
      hints: hints.map((item) => item.text),
      extras: extras.map((item) => item.text),
      sources: SOURCE_ORDER.filter((source) => sources.has(source)),
    };
  });
}

async function main() {
  const rows = await expandAll();
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, `${JSON.stringify({ generatedAt: new Date().toISOString(), puzzles: rows }, null, 2)}\n`);
  const ready = rows.filter((row) => row.hints.length >= 4).length;
  console.log(`zapisano ${outFile}: ${rows.length} gmin, z co najmniej 4 tropami ${ready}`);
}

if (process.argv[1]?.endsWith("expand-hints.mjs")) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
