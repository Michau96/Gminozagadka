/**
 * Jednorazowy audyt zagadek z harmonogramu i bazy GUS.
 * Uruchomienie: node scripts/audit-data.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
const GENERIC = new Set(["dolny", "dolna", "dolne", "gorny", "gorna", "gorne", "wielki", "wielka", "maly", "mala", "nowy", "nowa", "stary", "stara"]);
const PERSON = /związan\p{L}*\s+jest\s+(?:osoba|postać):\s*([^,.(]+)/iu;

function readJson(relative) {
  return JSON.parse(readFileSync(path.join(root, relative), "utf8"));
}

function fold(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char)
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

function compact(value) {
  return fold(value).replace(/[^a-z0-9]+/g, "");
}

function personKey(line) {
  const match = String(line ?? "").match(PERSON);
  return match ? compact(match[1]) : "";
}

function nameTokens(value) {
  const tokens = new Set();
  const add = (raw) => {
    const token = compact(String(raw ?? "").replace(/^powiat\s+/i, "").replace(/^m\.\s*/i, ""));
    if (token.length < 4 || GENERIC.has(token)) return;
    tokens.add(token);
    if (token.length >= 6) tokens.add(token.slice(0, 5));
    else if (token.length >= 5) tokens.add(token.slice(0, 4));
  };
  add(value);
  for (const part of String(value ?? "").split(/[\s-]+/)) add(part);
  return [...tokens];
}

function leak(text, tokens) {
  const words = fold(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4);
  const hit = tokens.find((token) => words.some((word) => word === token || (token.length >= 5 && word.startsWith(token))));
  return hit ?? "";
}

function words(line) {
  return fold(line)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);
}

function nearDuplicate(left, right) {
  if (compact(left) === compact(right)) return "identyczne";
  const personLeft = personKey(left);
  const personRight = personKey(right);
  if (personLeft && personLeft === personRight) return "ta sama osoba";
  const a = new Set(words(left));
  const b = new Set(words(right));
  if (a.size < 5 || b.size < 5) return "";
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  const union = a.size + b.size - shared;
  return shared / union >= 0.72 ? "podobne zdania" : "";
}

function blankNumber(value) {
  if (value == null) return "null";
  if (typeof value === "number" && Number.isNaN(value)) return "NaN";
  if (value === 0) return "0";
  if (typeof value === "string" && (value === "" || value === "undefined" || value === "NaN")) return value || "puste";
  return "";
}

function parseAuthored(source) {
  const start = source.indexOf("const AUTHORED");
  const end = source.indexOf("const authoredIds");
  const body = source.slice(start, end).replace(/\r\n/g, "\n");
  const puzzles = [];
  for (const chunk of body.split(/\n  \},\n/)) {
    const id = chunk.match(/id:\s*"([^"]+)"/)?.[1];
    const gmina = chunk.match(/gmina:\s*"((?:\\.|[^"])*)"/)?.[1];
    if (!id || !gmina) continue;
    const hints = [...(chunk.match(/hints:\s*\[([\s\S]*?)\]/)?.[1] ?? "").matchAll(/"((?:\\.|[^"])*)"/g)].map((item) =>
      item[1].replace(/\\"/g, '"'),
    );
    puzzles.push({
      id,
      gmina: gmina.replace(/\\"/g, '"'),
      type: chunk.match(/type:\s*"([^"]+)"/)?.[1] ?? "",
      voivodeshipId: chunk.match(/voivodeshipId:\s*"([^"]+)"/)?.[1] ?? "",
      powiatId: chunk.match(/powiatId:\s*"([^"]+)"/)?.[1] ?? "",
      lat: Number(chunk.match(/lat:\s*(-?\d+(?:\.\d+)?)/)?.[1]),
      lng: Number(chunk.match(/lng:\s*(-?\d+(?:\.\d+)?)/)?.[1]),
      population: Number(chunk.match(/population:\s*(-?\d+(?:\.\d+)?)/)?.[1]),
      sizeLabel: chunk.match(/sizeLabel:\s*"((?:\\.|[^"])*)"/)?.[1]?.replace(/\\"/g, '"') ?? "",
      character: chunk.match(/character:\s*"((?:\\.|[^"])*)"/)?.[1]?.replace(/\\"/g, '"') ?? "",
      wealth: chunk.match(/wealth:\s*"([^"]+)"/)?.[1] ?? "",
      summary: chunk.match(/summary:\s*"((?:\\.|[^"])*)"/)?.[1]?.replace(/\\"/g, '"') ?? "",
      hints,
      source: "authored",
    });
  }
  return puzzles;
}

function parseCatalog(source) {
  const catalog = new Map();
  for (const section of source.matchAll(/build\(\s*"([^"]+)"\s*,\s*\[([\s\S]*?)\]\s*\)/g)) {
    const voivodeshipId = section[1];
    for (const row of section[2].matchAll(/\["([^"]+)",\s*"([^"]+)",\s*"([^"]+)"/g)) {
      catalog.set(`${voivodeshipId}-${row[1]}`, { name: row[2], seat: row[3], voivodeshipId });
    }
  }
  return catalog;
}

function shownHints(puzzle, enrichment) {
  const enriched = (enrichment?.hints ?? []).filter(Boolean);
  return enriched.length >= 4 ? enriched.slice(0, 5) : puzzle.hints.filter(Boolean);
}

const schedule = readJson("src/data/schedule.json");
const generated = readJson("src/data/generated-zagadki.json");
const enrichmentFile = readJson("src/data/enriched-hints.json");
const gus = readJson("src/data/gus-database.json");
const authored = parseAuthored(readFileSync(path.join(root, "src/data/zagadki.ts"), "utf8"));
const catalog = parseCatalog(readFileSync(path.join(root, "src/data/powiaty.ts"), "utf8"));
const byId = new Map();
for (const puzzle of [...authored, ...generated.puzzles]) byId.set(puzzle.id, puzzle);
const enriched = enrichmentFile.byId ?? {};

const scheduledIds = new Set(schedule.schedule.map((day) => day.puzzleId));
const missingPuzzle = schedule.schedule.filter((day) => !byId.has(day.puzzleId));
const puzzles = [...scheduledIds].map((id) => byId.get(id)).filter(Boolean);

const spoilerExact = [];
const spoilerStem = [];
const shortHints = [];
const hintBands = { zero: 0, one: 0, two: 0, three: 0, four: 0, fivePlus: 0 };
const duplicateGroups = [];
const puzzleBlanks = [];

for (const puzzle of puzzles) {
  const pack = enriched[puzzle.id];
  const hints = shownHints(puzzle, pack);
  const steps = hints.slice(0, 4);
  const profile = [puzzle.sizeLabel, puzzle.character].filter(Boolean);
  const powiat = catalog.get(puzzle.powiatId);
  const tokens = [...new Set([...nameTokens(puzzle.gmina), ...nameTokens(powiat?.name), ...nameTokens(powiat?.seat)])];
  const fullNames = [compact(puzzle.gmina), compact(powiat?.name), compact(powiat?.seat)].filter((token) => token.length >= 4);

  if (hints.length >= 5) hintBands.fivePlus += 1;
  else if (hints.length === 4) hintBands.four += 1;
  else if (hints.length === 3) hintBands.three += 1;
  else if (hints.length === 2) hintBands.two += 1;
  else if (hints.length === 1) hintBands.one += 1;
  else hintBands.zero += 1;
  if (hints.length < 3) shortHints.push({ id: puzzle.id, gmina: puzzle.gmina, count: hints.length });

  const fields = [
    ["ludność", puzzle.population],
    ["szerokość", puzzle.lat],
    ["długość", puzzle.lng],
  ];
  if (!puzzle.wealth) fields.push(["budżet", null]);
  for (const [label, value] of fields) {
    const problem = blankNumber(value);
    if (problem) puzzleBlanks.push({ id: puzzle.id, gmina: puzzle.gmina, field: label, problem });
  }

  for (const [kind, lines] of [
    ["trop", steps],
    ["profil", profile],
  ]) {
    for (const line of lines) {
      const folded = compact(line);
      const exact = fullNames.find((token) => folded.includes(token));
      if (exact) {
        spoilerExact.push({ id: puzzle.id, gmina: puzzle.gmina, kind, token: exact, line });
        continue;
      }
      const stem = leak(line, tokens);
      if (stem) spoilerStem.push({ id: puzzle.id, gmina: puzzle.gmina, kind, token: stem, line });
    }
  }

  const corpus = [...hints, ...(pack?.extras ?? [])].filter(Boolean);
  const hits = [];
  for (let left = 0; left < corpus.length; left += 1) {
    for (let right = left + 1; right < corpus.length; right += 1) {
      const reason = nearDuplicate(corpus[left], corpus[right]);
      if (reason) hits.push({ reason, left: corpus[left], right: corpus[right] });
    }
  }
  if (hits.length) duplicateGroups.push({ id: puzzle.id, gmina: puzzle.gmina, hits });
}

const gusBlanks = { population: [], areaKm2: [], lat: [], lng: [], wageIndex: [] };
for (const gmina of gus.gminy) {
  for (const field of ["population", "areaKm2", "lat", "lng", "wageIndex"]) {
    const problem = blankNumber(gmina[field]);
    if (problem) gusBlanks[field].push({ name: gmina.name, teryt: gmina.teryt || "", powiatId: gmina.powiatId, problem });
  }
}

const report = {
  scheduleDays: schedule.schedule.length,
  uniqueScheduled: scheduledIds.size,
  puzzlesResolved: puzzles.length,
  authoredParsed: authored.length,
  enrichmentRecords: Object.keys(enriched).length,
  missingPuzzle: missingPuzzle.slice(0, 12),
  hintBands,
  hintsAtLeast4: hintBands.four + hintBands.fivePlus,
  hintsUnder3: hintBands.zero + hintBands.one + hintBands.two,
  shortHints: shortHints.slice(0, 20),
  spoilerExactCount: spoilerExact.length,
  spoilerStemCount: spoilerStem.length,
  spoilerExact: spoilerExact.slice(0, 25),
  spoilerStem: spoilerStem.slice(0, 15),
  duplicateGminas: duplicateGroups.length,
  duplicateReasons: duplicateGroups.reduce((sum, group) => {
    for (const hit of group.hits) sum[hit.reason] = (sum[hit.reason] ?? 0) + 1;
    return sum;
  }, {}),
  duplicateExamples: duplicateGroups.slice(0, 12).map((group) => ({
    id: group.id,
    gmina: group.gmina,
    reason: group.hits[0].reason,
    left: group.hits[0].left,
    right: group.hits[0].right,
    pairs: group.hits.length,
  })),
  puzzleBlanks,
  gusCounts: {
    gminy: gus.gminy.length,
    powiaty: gus.powiaty.length,
    wojewodztwa: gus.wojewodztwa.length,
    year: gus.year,
  },
  gusBlankCounts: Object.fromEntries(Object.entries(gusBlanks).map(([field, rows]) => [field, rows.length])),
  gusBlankExamples: Object.fromEntries(Object.entries(gusBlanks).map(([field, rows]) => [field, rows.slice(0, 8)])),
};

console.log(JSON.stringify(report, null, 2));
