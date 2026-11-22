import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seeds = JSON.parse(await readFile(path.join(root, ".cache", "puzzle-seeds.json"), "utf8"));
const extra = [
  {
    name: "Krynica-Zdrój",
    voivodeshipId: "malopolskie",
    type: "miejsko-wiejska",
    hints: [
      "Nad deptakiem pachnie wodą mineralną, a nie morzem.",
      "Kurort leży w Beskidzie Sądeckim, w powiecie, którego stolicą jest większe miasto z deptakiem.",
      "Zimą zjeżdża się tu na nartach, a latem pije wodę ze źródła, od którego miasto wzięło drugi człon nazwy.",
    ],
  },
  {
    name: "Frombork",
    voivodeshipId: "warminsko-mazurskie",
    type: "miejsko-wiejska",
    hints: [
      "To małe miasto nad zalewem, nie nad otwartym morzem.",
      "Leży w powiecie braniewskim, tuż przy dawnej granicy z obwodem, którego nie ma już na mapie Polski.",
      "Na wzgórzu stoi katedra, w której pracował astronom, który zatrzymał Słońce i ruszył Ziemię.",
    ],
  },
  {
    name: "Malbork",
    voivodeshipId: "pomorskie",
    type: "miejska",
    hints: [
      "Miasto leży nad Nogatem, a nie nad samym morzem, choć do zatoki nie jest daleko.",
      "Powiat nosi tę samą nazwę co miasto.",
      "Z cegły zbudowano tu największy gotycki zamek na świecie, siedzibę wielkich mistrzów.",
    ],
  },
  {
    name: "Zamość",
    voivodeshipId: "lubelskie",
    type: "miejska",
    hints: [
      "To miasto na prawach powiatu, więc nie szukaj go w otaczającym powiecie ziemskim.",
      "Rynek jest regularnym czworobokiem, a ulice rozchodzą się jak na desce kreślarskiej.",
      "Włoski architekt ułożył je dla kanclerza, a całość do dziś figuruje na liście UNESCO.",
    ],
  },
  {
    name: "Augustów",
    voivodeshipId: "podlaskie",
    type: "miejska",
    hints: [
      "Miasto leży wśród jezior, ale bliżej mu do puszczy niż do Mazur.",
      "Przez okolicę płynie kanał, którym pływano, zanim powstały koleje.",
      "Powiat nazywa się tak samo jak miasto, a wakacje spędza się tu na kajaku.",
    ],
  },
  {
    name: "Łańcut",
    voivodeshipId: "podkarpackie",
    type: "miejska",
    hints: [
      "Miasto jest niewielkie, za to rezydencja zajmuje pół horyzontu.",
      "Leży we własnym powiecie, na wschód od Rzeszowa, nie w górach.",
      "W pałacu Potockich stoi jedna z najsłynniejszych powozowni w Polsce.",
    ],
  },
  {
    name: "Wadowice",
    voivodeshipId: "malopolskie",
    type: "miejsko-wiejska",
    hints: [
      "Miasto leży nad Skawą, między Krakowem a Bielskiem, nie w Tatrach.",
      "Powiat nosi nazwę miasta, a kremówka jest tu ważniejsza niż oscypek.",
      "Przy rynku stoi dom, w którym urodził się papież.",
    ],
  },
  {
    name: "Supraśl",
    voivodeshipId: "podlaskie",
    type: "miejsko-wiejska",
    hints: [
      "To nie stolica województwa, choć leży tuż obok niej, już w puszczy.",
      "Gmina jest miejsko-wiejska w powiecie białostockim.",
      "Prawosławny monaster i dawna drukarnia są tu starsze niż niejeden ratusz.",
    ],
  },
  {
    name: "Giżycko",
    voivodeshipId: "warminsko-mazurskie",
    type: "miejska",
    hints: [
      "Miasto siedzi między jeziorami, a twierdza patrzy na kanał.",
      "To siedziba powiatu, nie gmina wiejska o tej samej nazwie.",
      "Stąd najkrócej wypływa się na największe jezioro w Polsce.",
    ],
  },
  {
    name: "Szklarska Poręba",
    voivodeshipId: "dolnoslaskie",
    type: "miejska",
    hints: [
      "Miasto leży wyżej niż większość dolnośląskich miasteczek, tuż pod grzbietem.",
      "Powiat nazywa się od pasma gór, nie od Jeleniej Góry.",
      "Zimą kolejki na wyciągi bywają dłuższe niż deptak, a wodospad szumi obok dworca.",
    ],
  },
  {
    name: "Szczyrk",
    voivodeshipId: "slaskie",
    type: "miejska",
    hints: [
      "To beskidzkie miasto w dolinie, nie nad morzem.",
      "Leży w powiecie bielskim, między dwoma grzbietami.",
      "Najwyższy szczyt Beskidu Śląskiego widać stąd bez mapy, a zimą miasto pracuje na nartach.",
    ],
  },
  {
    name: "Niepołomice",
    voivodeshipId: "malopolskie",
    type: "miejsko-wiejska",
    hints: [
      "Gmina leży na wschód od Krakowa, w powiecie wielickim, nie w samym mieście.",
      "Obok jest puszcza, w której polowali królowie, i zamek na jej skraju.",
      "Dziś obok żubra stoi strefa przemysłowa, a do Wieliczki jest rzut beretem.",
    ],
  },
  {
    name: "Puck",
    voivodeshipId: "pomorskie",
    type: "miejska",
    hints: [
      "Małe miasto nad zatoką, nie na otwartym morzu i nie na końcu mierzei.",
      "Powiat zaczyna się właśnie tutaj, zanim droga wejdzie na Hel.",
      "W 1920 roku odbyły się tu zaślubiny Polski z morzem.",
    ],
  },
  {
    name: "Świeradów-Zdrój",
    voivodeshipId: "dolnoslaskie",
    type: "miejska",
    hints: [
      "Uzdrowisko w Górach Izerskich, nie w Karkonoszach, choć sąsiedzi są blisko.",
      "Leży w powiecie lubańskim, przy samej granicy z Czechami.",
      "Kolej gondolowa wwozi ludzi nad miasto, które żyje z wód i nart.",
    ],
  },
  {
    name: "Hrubieszów",
    voivodeshipId: "lubelskie",
    type: "miejska",
    hints: [
      "Miasto leży nad Huczwą, bliżej Bugu niż Wisły.",
      "To siedziba powiatu w lubelskim, przy samej wschodniej granicy.",
      "Stąd najbliżej do przejścia na Ukrainę, a nie do Tatr.",
    ],
  },
];

const db = JSON.parse(await readFile(path.join(root, "src", "data", "gus-database.json"), "utf8"));
const all = [...seeds, ...extra];

function quote(value) {
  return JSON.stringify(value);
}

const lines = [];
for (const seed of all) {
  let hits = db.gminy.filter((gmina) => gmina.voivodeshipId === seed.voivodeshipId && gmina.name === seed.name && gmina.teryt);
  const typed = hits.filter((gmina) => gmina.type === seed.type);
  if (typed.length) hits = typed;
  if (hits.length !== 1) {
    console.error("niejednoznaczna gmina", seed.name, hits.map((gmina) => `${gmina.teryt} ${gmina.type} ${gmina.powiatId}`));
    process.exitCode = 1;
    continue;
  }
  const gmina = hits[0];
  lines.push(`  {\n    teryt: ${quote(gmina.teryt)},\n    hints: [\n      ${quote(seed.hints[0])},\n      ${quote(seed.hints[1])},\n      ${quote(seed.hints[2])},\n    ],\n  },`);
  console.log(gmina.teryt, gmina.type, gmina.name, gmina.powiatId);
}

if (process.exitCode) process.exit(process.exitCode);

const file = `import { decoyGminas, gminaByTeryt, GUS_YEAR, optionName, POWIAT_BY_ID, sizeLabel, VOIVODESHIP_BY_ID } from "./gus";
export type { GminaType, WealthLevel } from "./gus";

export interface Puzzle {
  id: string;
  teryt: string;
  gmina: string;
  type: import("./gus").GminaType;
  voivodeshipId: string;
  powiatId: string;
  lat: number;
  lng: number;
  population: number;
  sizeLabel: string;
  character: string;
  characterIcon: string;
  wealth: import("./gus").WealthLevel;
  hints: [string, string, string];
  decoys: [string, string, string];
  summary: string;
}

const SEEDS: Array<{ teryt: string; hints: [string, string, string] }> = [
${lines.join("\n")}
];

const WEALTH = { skromny: "skromny", sredni: "średni", bogaty: "bogaty", elita: "elita" } as const;

function build(seed: { teryt: string; hints: [string, string, string] }): Puzzle {
  const unit = gminaByTeryt(seed.teryt);
  const powiat = POWIAT_BY_ID[unit.powiatId];
  const voivodeship = VOIVODESHIP_BY_ID[unit.voivodeshipId];
  if (!powiat || !voivodeship) throw new Error(\`Zagadka \${seed.teryt} nie ma powiatu w bazie GUS\`);
  const decoyUnits = decoyGminas(unit);
  const group = [unit, ...decoyUnits];
  const population = unit.population ?? 0;
  const label = sizeLabel(unit.type, population);
  const year = GUS_YEAR ?? "ostatni dostępny";
  return {
    id: unit.teryt,
    teryt: unit.teryt,
    gmina: optionName(unit, group),
    type: unit.type,
    voivodeshipId: unit.voivodeshipId,
    powiatId: unit.powiatId,
    lat: unit.lat,
    lng: unit.lng,
    population,
    sizeLabel: label,
    character: unit.character,
    characterIcon: unit.characterIcon,
    wealth: unit.wealth,
    hints: seed.hints,
    decoys: decoyUnits.map((item) => optionName(item, group)) as [string, string, string],
    summary: \`\${unit.name} — \${label.toLowerCase()} w \${powiat.kind === "city" ? "mieście na prawach powiatu" : "powiecie"} \${powiat.name} (woj. \${voivodeship.name}). Według BDL GUS za \${year} rok: \${population.toLocaleString("pl-PL")} mieszkańców, charakter \${unit.character.toLowerCase()}, budżet powiatu \${WEALTH[unit.wealth]}.\`,
  };
}

export const ZAGADKI: Puzzle[] = SEEDS.map(build);

const covered = new Set(ZAGADKI.map((puzzle) => puzzle.voivodeshipId));
if (ZAGADKI.length < 50 || covered.size !== 16) {
  throw new Error(\`Zagadki: \${ZAGADKI.length}, województwa: \${covered.size}\`);
}
for (const puzzle of ZAGADKI) {
  if (!/^\\d{7}$/.test(puzzle.teryt)) throw new Error(\`Zagadka \${puzzle.id} nie ma 7-cyfrowego TERYT\`);
  const powiat = POWIAT_BY_ID[puzzle.powiatId];
  if (!powiat || powiat.voivodeshipId !== puzzle.voivodeshipId) {
    throw new Error(\`Zagadka \${puzzle.id} wskazuje zły powiat \${puzzle.powiatId}\`);
  }
}

export function puzzleById(id: string): Puzzle {
  const puzzle = ZAGADKI.find((item) => item.id === id);
  if (!puzzle) throw new Error(\`Brak zagadki \${id}\`);
  return puzzle;
}
`;

await writeFile(path.join(root, "src", "data", "zagadki.ts"), file);
console.log("zapisano zagadki", all.length);
