/**
 * ETL: Rejestr zabytków nieruchomych (NID) z portalu dane.gov.pl.
 * Uruchomienie: npm run enrich-nid
 *
 * Szuka zbioru „Rejestr zabytków nieruchomych” w API instytucji NID,
 * pobiera plik CSV i zapisuje surowe bajty w scripts/cache/nid-raw.csv.
 * Kolejne uruchomienie używa tego pliku. NID_REFRESH=1 wymusza pobranie.
 *
 * CSV nie ma kolumny TERYT (Windows-1250, średnik). Wiersze łączymy
 * z zagadkami po województwie, powiecie i nazwie gminy, a kod TERYT
 * bierzemy z wiki-enrichment.json albo z generated-zagadki.json.
 *
 * Dla każdej gminy zostają najwyżej 3 tropy (zamek, pałac, zespół
 * dworsko-parkowy, drewniany kościół, wiatrak, młyn, cmentarz wojenny).
 * Treść tropu nie zawiera nazwy gminy ani powiatu.
 */
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rawFile = path.join(root, "scripts", "cache", "nid-raw.csv");
const outFile = path.join(root, "scripts", "cache", "nid-monuments.json");
const API = "https://api.dane.gov.pl/1.4";
const DATASET_TITLE = "rejestr zabytkow nieruchomych";
const SOURCE = "Rejestr Zabytków NID";
const MAX_HINTS = 3;

const FOLD = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
const RANK = {
  zamek: 1,
  palac: 2,
  zespol: 3,
  kosciol: 4,
  wiatrak: 5,
  mlyn: 6,
  cmentarz: 7,
  katedra: 8,
  klasztor: 9,
  ratusz: 10,
  synagoga: 11,
  latarnia: 12,
  mury: 13,
};

const HINT_FORM = {
  zamek: ["Zamek", "wpisany"],
  palac: ["Pałac", "wpisany"],
  zespol: ["Zespół dworsko-parkowy", "wpisany"],
  kosciol: ["Drewniany kościół", "wpisany"],
  wiatrak: ["Wiatrak", "wpisany"],
  mlyn: ["Młyn", "wpisany"],
  cmentarz: ["Cmentarz wojenny", "wpisany"],
  katedra: ["Katedra", "wpisana"],
  klasztor: ["Klasztor", "wpisany"],
  ratusz: ["Ratusz", "wpisany"],
  synagoga: ["Synagoga", "wpisana"],
  latarnia: ["Latarnia morska", "wpisana"],
  mury: ["Mury obronne", "wpisane"],
};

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
    .replace(/^gm\.\s*/i, "")
    .replace(/^powiat\s+/i, "")
    .replace(/^m\.\s*st\.\s*/i, "")
    .replace(/^m\.\s*/i, "")
    .trim();
}

function cleanGmina(value) {
  return cleanAdmin(String(value ?? "").replace(/\s+-\s+(miasto|obszar wiejski|gmina miejska|gmina wiejska)$/i, ""));
}

function decodeCsv(buffer) {
  const sample = buffer.subarray(0, 8000);
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample);
    return new TextDecoder("utf-8").decode(buffer);
  } catch {
    return new TextDecoder("windows-1250").decode(buffer);
  }
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ";") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      if (row.some((item) => item !== "")) rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field.length || row.length) {
    row.push(field);
    if (row.some((item) => item !== "")) rows.push(row);
  }
  return rows;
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
  try {
    const parsed = JSON.parse(await readFile(path.join(root, "src", "data", "generated-zagadki.json"), "utf8"));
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

function loadPowiats(source) {
  const text = source.replace(/\r\n/g, "\n");
  const map = new Map();
  let voivodeshipId = "";
  for (const line of text.split("\n")) {
    const section = line.match(/^  (?:"([a-z0-9-]+)"|([a-z0-9-]+)):\s*\[/);
    if (section) voivodeshipId = section[1] || section[2];
    const row = line.match(/^\s*\["([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"(land|city)"/);
    if (!row || !voivodeshipId) continue;
    map.set(`${voivodeshipId}-${row[1]}`, {
      voivodeshipId,
      name: row[2],
      seat: row[3],
      kind: row[4],
    });
  }
  return map;
}

async function findCsvResource() {
  const headers = { Accept: "application/json", "User-Agent": "GminozgadkaETL/1.0" };
  const list = await fetch(`${API}/institutions/64,narodowy-instytut-dziedzictwa/datasets?per_page=30`, { headers });
  if (!list.ok) throw new Error(`${list.status} lista zbiorów NID`);
  const datasets = await list.json();
  const dataset = (datasets.data ?? []).find((item) => fold(String(item.attributes?.title ?? "").replace(/<[^>]+>/g, "")) === fold(DATASET_TITLE));
  if (!dataset) throw new Error("API dane.gov.pl nie zwróciło zbioru „Rejestr zabytków nieruchomych”");
  const resourcesResponse = await fetch(dataset.relationships.resources.links.related, { headers });
  if (!resourcesResponse.ok) throw new Error(`${resourcesResponse.status} zasoby zbioru ${dataset.id}`);
  const resources = await resourcesResponse.json();
  const csv = (resources.data ?? []).find((item) => {
    const format = String(item.attributes?.format ?? "").toLowerCase();
    const media = String(item.attributes?.media_type ?? "");
    return format === "csv" && media === "file" && (item.attributes?.file_url || item.attributes?.download_url);
  });
  if (!csv) throw new Error(`Zbiór ${dataset.id} nie ma pliku CSV`);
  return {
    datasetId: dataset.id,
    title: String(dataset.attributes.title).replace(/<[^>]+>/g, ""),
    url: csv.attributes.file_url || csv.attributes.download_url,
  };
}

async function loadRawCsv() {
  if (process.env.NID_REFRESH !== "1") {
    try {
      const info = await stat(rawFile);
      if (info.size > 100_000) {
        console.log(`używam zapisanego CSV (${Math.round(info.size / 1024)} KB)`);
        return readFile(rawFile);
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  const resource = await findCsvResource();
  console.log(`pobieram ${resource.title} (${resource.datasetId})`);
  const response = await fetch(resource.url, { headers: { "User-Agent": "GminozgadkaETL/1.0" } });
  if (!response.ok) throw new Error(`${response.status} ${resource.url}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await mkdir(path.dirname(rawFile), { recursive: true });
  await writeFile(rawFile, buffer);
  console.log(`zapisano ${rawFile} (${Math.round(buffer.length / 1024)} KB)`);
  return buffer;
}

function columnIndex(header) {
  const names = header.map((name) => fold(name));
  const at = (...candidates) => {
    for (const candidate of candidates) {
      const index = names.indexOf(fold(candidate));
      if (index >= 0) return index;
    }
    return -1;
  };
  return {
    id: at("INSPIRE_ID", "ID"),
    name: at("NAZWA"),
    chronology: at("CHRONOLOGIA"),
    role: at("FUNKCJA"),
    material: at("MATERIAL_BUDOWY", "MATERIAL"),
    voivodeship: at("WOJEWODZTWO"),
    powiat: at("POWIAT"),
    gmina: at("GMINA"),
    locality: at("MIEJSCOWOSC"),
    teryt: at("TERYT", "TERYT_GMINY", "KOD_TERYT", "JPT_KOD_JE", "KOD_GMINY"),
  };
}

function classify(row) {
  const name = fold(row.name);
  const role = fold(row.role);
  const material = fold(row.material);
  const raw = `${row.name} ${row.role} ${row.chronology}`.toLowerCase();
  if (name.includes("zamek") || role.includes("zamek")) return "zamek";
  const palace = name.includes("palac") || role.includes("palac");
  const park = name.startsWith("park") || role === "park" || role.startsWith("park");
  if (palace && !park) return "palac";
  if (name.includes("dwor") || role.includes("dwor") || name.includes("zespol") || (park && (palace || name.includes("dwor") || role.includes("dwor")))) return "zespol";
  const church = name.includes("kosciol") || role.includes("kosciol") || name.includes("cerkiew") || role.includes("cerkiew");
  if (church && (material.includes("drewn") || name.includes("drewn") || role.includes("drewn"))) return "kosciol";
  if (name.includes("wiatrak") || role.includes("wiatrak")) return "wiatrak";
  if (name.includes("mlyn") || role.includes("mlyn")) return "mlyn";
  const war = /wojen|żołnier|zolnier|poległ|polegl|jeniec|jeńc|i wojny|ii wojny|pierwszej wojny|drugiej wojny|1914\s*[-–]\s*1918|1939\s*[-–]\s*1945/.test(raw);
  if ((name.includes("cmentarz") || role.includes("cmentarz") || name.includes("mogil")) && war) return "cmentarz";
  if (name.includes("katedr") || role.includes("katedr") || name.includes("bazylik") || role.includes("bazylik")) return "katedra";
  if (name.includes("klasztor") || role.includes("klasztor") || name.includes("opactw") || role.includes("opactw")) return "klasztor";
  if (name.includes("ratusz") || role.includes("ratusz")) return "ratusz";
  if (name.includes("synagog") || role.includes("synagog")) return "synagoga";
  if (name.includes("latarni") || role.includes("latarni")) return "latarnia";
  if (name.includes("muryobron") || name.includes("murymiejsk") || role.includes("muryobron") || name.includes("bramamiejsk")) return "mury";
  return "";
}

function mentionsPlace(text, tokens) {
  const folded = fold(text);
  return tokens.some((token) => token.length >= 3 && folded.includes(token));
}

function datingPhrase(chronology, tokens) {
  let text = String(chronology ?? "").replace(/\s+/g, " ").trim();
  if (!text || /nieznan|^brak\b/i.test(text)) return "";
  if (mentionsPlace(text, tokens)) return "";
  text = text.replace(/\bw\.(?=\s|,|$)/gi, "wieku");
  text = text.replace(/\bpoł\./gi, "połowy");
  text = text.replace(/^przełom\b/i, "przełomu");
  text = text.replace(/^pocz\./i, "początku");
  text = text.replace(/^początek\b/i, "początku");
  text = text.replace(/^kon\./i, "końca");
  text = text.replace(/^koniec\b/i, "końca");
  text = text.replace(/^ok\./i, "około");
  text = text.replace(/^lata\b/i, "lat");
  return text;
}

function warLabel(row) {
  const raw = `${row.name} ${row.role} ${row.chronology}`.toLowerCase();
  const second = /ii wojny|drugiej wojny|1939\s*[-–]\s*1945/.test(raw);
  const first = /(?:^|[^i])i wojny|pierwszej wojny|1914\s*[-–]\s*1918/.test(raw);
  if (second && !first) return "z czasów II wojny światowej";
  if (first && !second) return "z czasów I wojny światowej";
  return "";
}

function hintFor(category, row, tokens) {
  const [label, participle] = HINT_FORM[category];
  const when = datingPhrase(row.chronology, tokens);
  if (category === "cmentarz") {
    const period = warLabel(row);
    const extra = period || (when ? `z ${when}` : "");
    return `Cmentarz wojenny${extra ? ` ${extra}` : ""} wpisany do rejestru zabytków NID`;
  }
  const dated = when ? ` z ${when}` : "";
  return `${label}${dated} ${participle} do rejestru zabytków NID`;
}

function forbiddenTokens(puzzle, powiat) {
  const tokens = new Set();
  for (const value of [puzzle.gmina, powiat?.name, powiat?.seat]) {
    const whole = fold(cleanAdmin(value));
    if (whole.length >= 3) tokens.add(whole);
    for (const part of String(value ?? "").split(/[\s-]+/)) {
      const token = fold(part);
      if (token.length >= 4) tokens.add(token);
    }
  }
  return [...tokens];
}

function safeLocality(locality, puzzle, tokens) {
  const cleaned = cleanAdmin(locality);
  if (!cleaned) return null;
  if (fold(cleaned) === fold(puzzle.gmina)) return null;
  if (mentionsPlace(cleaned, tokens)) return null;
  return cleaned;
}

function selectHints(rows, puzzle, powiat) {
  const tokens = forbiddenTokens(puzzle, powiat);
  const ranked = rows
    .map((row) => ({ row, category: classify(row) }))
    .filter((item) => item.category)
    .sort((a, b) => RANK[a.category] - RANK[b.category] || String(b.row.chronology).length - String(a.row.chronology).length);
  const chosen = [];
  const usedCategories = new Set();
  const usedHints = new Set();
  const consider = (item, allowRepeat) => {
    if (chosen.length >= MAX_HINTS) return;
    if (!allowRepeat && usedCategories.has(item.category)) return;
    const hint = hintFor(item.category, item.row, tokens);
    if (mentionsPlace(hint, tokens) || usedHints.has(hint)) return;
    usedHints.add(hint);
    usedCategories.add(item.category);
    chosen.push({
      hint,
      category: item.category,
      chronology: String(item.row.chronology ?? "").trim() || null,
      locality: safeLocality(item.row.locality, puzzle, tokens),
    });
  };
  for (const item of ranked) consider(item, false);
  return chosen;
}

function matchKey(voivodeshipId, powiatName, gminaName) {
  return `${fold(voivodeshipId)}|${fold(cleanAdmin(powiatName))}|${fold(cleanGmina(gminaName))}`;
}

async function main() {
  const puzzles = await loadPuzzles();
  const powiats = loadPowiats(await readFile(path.join(root, "src", "data", "powiaty.ts"), "utf8"));
  const buffer = await loadRawCsv();
  const table = parseCsv(decodeCsv(buffer));
  const header = table[0] ?? [];
  const columns = columnIndex(header);
  if (columns.name < 0 || columns.gmina < 0) throw new Error(`Nieznany nagłówek CSV: ${header.join(" | ")}`);
  console.log(`wierszy w rejestrze: ${table.length - 1}`);

  const buckets = new Map(puzzles.filter((puzzle) => /^\d{7}$/.test(puzzle.teryt)).map((puzzle) => [puzzle.teryt, []]));
  const byKey = new Map();
  for (const puzzle of puzzles) {
    if (!buckets.has(puzzle.teryt)) continue;
    const powiat = powiats.get(puzzle.powiatId);
    if (!powiat) {
      console.warn(`brak powiatu ${puzzle.powiatId} dla ${puzzle.gmina}`);
      continue;
    }
    const names = [powiat.name];
    if (powiat.kind === "city") names.push(powiat.seat);
    for (const name of names) {
      const key = matchKey(puzzle.voivodeshipId, name, puzzle.gmina);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(puzzle);
    }
  }

  const seen = new Map();
  let matched = 0;
  for (const cells of table.slice(1)) {
    const row = {
      id: columns.id >= 0 ? cells[columns.id] ?? "" : "",
      name: cells[columns.name] ?? "",
      chronology: columns.chronology >= 0 ? cells[columns.chronology] ?? "" : "",
      role: columns.role >= 0 ? cells[columns.role] ?? "" : "",
      material: columns.material >= 0 ? cells[columns.material] ?? "" : "",
      locality: columns.locality >= 0 ? cells[columns.locality] ?? "" : "",
      teryt: columns.teryt >= 0 ? String(cells[columns.teryt] ?? "").replace(/\D/g, "") : "",
    };
    const targets = [];
    if (/^\d{7}$/.test(row.teryt) && buckets.has(row.teryt)) targets.push(...[...buckets.keys()].filter((teryt) => teryt === row.teryt).map((teryt) => puzzles.find((puzzle) => puzzle.teryt === teryt)));
    const key = matchKey(cells[columns.voivodeship] ?? "", cells[columns.powiat] ?? "", cells[columns.gmina] ?? "");
    for (const puzzle of byKey.get(key) ?? []) targets.push(puzzle);
    if (!targets.length) continue;
    matched += 1;
    for (const puzzle of targets) {
      if (!puzzle) continue;
      const stamp = `${puzzle.teryt}|${row.id}|${fold(row.name)}|${fold(row.locality)}`;
      if (!seen.has(puzzle.teryt)) seen.set(puzzle.teryt, new Set());
      if (seen.get(puzzle.teryt).has(stamp)) continue;
      seen.get(puzzle.teryt).add(stamp);
      buckets.get(puzzle.teryt).push(row);
    }
  }

  const byTeryt = {};
  const examples = [];
  for (const puzzle of puzzles) {
    if (!/^\d{7}$/.test(puzzle.teryt)) {
      console.warn(`pomijam ${puzzle.gmina}: brak 7-cyfrowego TERYT`);
      continue;
    }
    const rows = buckets.get(puzzle.teryt) ?? [];
    const hints = selectHints(rows, puzzle, powiats.get(puzzle.powiatId));
    byTeryt[puzzle.teryt] = {
      teryt: puzzle.teryt,
      puzzleId: puzzle.id,
      gmina: puzzle.gmina,
      source: SOURCE,
      monumentCount: rows.length,
      hints,
    };
    for (const item of hints) {
      if (examples.some((example) => example.category === item.category)) continue;
      examples.push({ gmina: puzzle.gmina, category: item.category, hint: item.hint });
    }
  }
  if (examples.length < 5) {
    for (const record of Object.values(byTeryt)) {
      for (const item of record.hints) {
        if (examples.some((example) => example.hint === item.hint)) continue;
        examples.push({ gmina: record.gmina, category: item.category, hint: item.hint });
        if (examples.length >= 5) break;
      }
      if (examples.length >= 5) break;
    }
  }

  await mkdir(path.dirname(outFile), { recursive: true });
  const payload = {
    source: SOURCE,
    dataset: "https://dane.gov.pl/pl/dataset/1130,rejestr-zabytkow-nieruchomych",
    generatedAt: new Date().toISOString(),
    byTeryt,
  };
  await writeFile(outFile, `${JSON.stringify(payload, null, 2)}\n`);
  const records = Object.values(byTeryt);
  const withHints = records.filter((record) => record.hints.length).length;
  const empty = records.filter((record) => record.monumentCount === 0).map((record) => record.gmina);
  console.log(`dopasowanych wpisów: ${matched}`);
  if (empty.length) console.log(`bez wpisu w rejestrze: ${empty.join(", ")}`);
  console.log(`zapisano ${outFile}: gminy ${Object.keys(byTeryt).length}, z tropami ${withHints}`);
  console.log("przykładowe tropy:");
  for (const example of examples.slice(0, 5)) console.log(`  ${example.gmina}: ${example.hint}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
