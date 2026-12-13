import rawJson from "./gus-database.json";
import { fold, haversineKm } from "../lib/geo";
import { POWIAT_BY_ID as CATALOG_POWIAT } from "./powiaty";
import { VOIVODESHIPS as BASE_VOIVODESHIPS, type Voivodeship } from "./wojewodztwa";

export type GminaType = "miejska" | "miejsko-wiejska" | "wiejska";
export type WealthLevel = "skromny" | "sredni" | "bogaty" | "elita";

export interface GusVoivodeship {
  teryt: string;
  bdlId: string;
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface Powiat {
  teryt: string;
  bdlId: string;
  id: string;
  name: string;
  voivodeshipId: string;
  voivodeshipTeryt: string;
  kind: "land" | "city";
  lat: number;
  lng: number;
  population: number | null;
  areaKm2: number | null;
  wageIndex: number | null;
  touristNightsPer10k: number | null;
}

export interface GusGmina {
  teryt: string;
  bdlId: string;
  name: string;
  type: GminaType;
  powiatTeryt: string;
  powiatId: string;
  voivodeshipId: string;
  lat: number;
  lng: number;
  population: number | null;
  areaKm2: number | null;
  wageIndex: number | null;
  regonPer10k: number | null;
  touristNightsPer10k: number | null;
  wealth: WealthLevel;
  character: string;
  characterIcon: string;
  coordsFrom: "teryt" | "powiat";
}

interface Database {
  source: string;
  generatedAt: string;
  year: number | null;
  wojewodztwa: GusVoivodeship[];
  powiaty: Powiat[];
  gminy: GusGmina[];
}

const raw = rawJson as Database;

export const GUS_YEAR = raw.year;
export const GUS_SOURCE = raw.source;

export const VOIVODESHIPS: Voivodeship[] = BASE_VOIVODESHIPS.map((item) => {
  const official = raw.wojewodztwa.find((unit) => unit.id === item.id);
  return official ? { ...item, name: official.name, lat: official.lat, lng: official.lng } : item;
});

export const VOIVODESHIP_BY_ID = Object.fromEntries(VOIVODESHIPS.map((item) => [item.id, item]));

export const POWIATY: Powiat[] = raw.powiaty;
export const POWIAT_BY_ID = Object.fromEntries(POWIATY.map((item) => [item.id, item]));
export const GMINY: GusGmina[] = raw.gminy;
export const GMINA_BY_TERYT = new Map(GMINY.filter((item) => item.teryt).map((item) => [item.teryt, item]));

export function powiatyIn(voivodeshipId: string): Powiat[] {
  return POWIATY.filter((item) => item.voivodeshipId === voivodeshipId).sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

export function powiatLabel(powiat: Powiat): string {
  return powiat.kind === "city" ? `m. ${powiat.name}` : `powiat ${powiat.name}`;
}

export function foldPlace(value: string): string {
  return fold(value)
    .replace(/\s+od\s+\d{4}.*/g, "")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^m\.?\s*st\.?\s*/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function officialPowiatId(powiatId: string, voivodeshipId: string): string {
  if (GMINY.some((item) => item.powiatId === powiatId)) return powiatId;
  const catalog = CATALOG_POWIAT[powiatId];
  if (!catalog) return powiatId;
  const name = foldPlace(catalog.name);
  const sameVoivodeship = POWIATY.filter((item) => item.voivodeshipId === voivodeshipId && foldPlace(item.name) === name);
  return (sameVoivodeship.find((item) => item.kind === catalog.kind) ?? sameVoivodeship[0])?.id ?? powiatId;
}

export function gminasInPowiat(powiatId: string): GusGmina[] {
  return GMINY.filter((item) => item.powiatId === powiatId).sort((a, b) => a.name.localeCompare(b.name, "pl", { sensitivity: "base" }));
}

export function gminasFor(puzzle: { powiatId: string; voivodeshipId: string }): GusGmina[] {
  return gminasInPowiat(officialPowiatId(puzzle.powiatId, puzzle.voivodeshipId));
}

export function puzzleGmina(puzzle: { gmina: string; type: GminaType; powiatId: string; voivodeshipId: string }): GusGmina | undefined {
  const pool = gminasFor(puzzle);
  const name = foldPlace(puzzle.gmina);
  return pool.find((item) => foldPlace(item.name) === name && item.type === puzzle.type) ?? pool.find((item) => foldPlace(item.name) === name);
}

export function gminaByTeryt(teryt: string): GusGmina {
  const gmina = GMINA_BY_TERYT.get(teryt);
  if (!gmina) throw new Error(`Brak gminy TERYT ${teryt} w bazie GUS`);
  return gmina;
}

export function sizeLabel(type: GminaType, population: number): string {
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

const TYPE_WORD: Record<GminaType, string> = {
  miejska: "miejska",
  wiejska: "wiejska",
  "miejsko-wiejska": "miejsko-wiejska",
};

export function optionName(gmina: GusGmina, group: GusGmina[]): string {
  const sameName = group.filter((item) => item.name === gmina.name);
  if (sameName.length < 2) return gmina.name;
  const sameType = sameName.filter((item) => item.type === gmina.type);
  if (sameType.length < 2) return `${gmina.name} (${TYPE_WORD[gmina.type]})`;
  const powiat = POWIAT_BY_ID[gmina.powiatId];
  return `${gmina.name} (${powiat ? powiatLabel(powiat) : gmina.powiatTeryt})`;
}

export function decoyGminas(target: GusGmina): [GusGmina, GusGmina, GusGmina] {
  const nearest = (pool: GusGmina[]) =>
    pool
      .map((gmina) => ({ gmina, km: haversineKm(target.lat, target.lng, gmina.lat, gmina.lng) }))
      .sort((a, b) => a.km - b.km || a.gmina.name.localeCompare(b.gmina.name, "pl"))
      .map((item) => item.gmina);
  const siblings = nearest(GMINY.filter((gmina) => gmina.powiatId === target.powiatId && gmina.bdlId !== target.bdlId));
  const picked = siblings.slice(0, 3);
  if (picked.length < 3) {
    const used = new Set([target.bdlId, ...picked.map((gmina) => gmina.bdlId)]);
    picked.push(...nearest(GMINY.filter((gmina) => !used.has(gmina.bdlId))).slice(0, 3 - picked.length));
  }
  if (picked.length < 3) throw new Error(`Za mało gmin-zmyłek dla ${target.name}`);
  return [picked[0], picked[1], picked[2]];
}
