import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const dir = path.resolve("..", ".cache", "gus");
const files = await readdir(new URL("../.cache/gus/", import.meta.url));
const units = [];
for (const file of files) {
  if (!file.endsWith(".json") || file === "gminy.json") continue;
  const text = await readFile(new URL(`../.cache/gus/${file}`, import.meta.url), "utf8");
  if (!text.includes('"level":6') && !text.includes('"level": 6')) continue;
  let json;
  try { json = JSON.parse(text); } catch { continue; }
  if (!Array.isArray(json.results) || json.results[0]?.level !== 6) continue;
  units.push(...json.results);
}
const kinds = {};
for (const unit of units) kinds[String(unit.kind)] = (kinds[String(unit.kind)] ?? 0) + 1;
console.log("level6 pages rows", units.length, kinds);
const odd = units.filter((unit) => ["1", "2", "3"].includes(String(unit.kind)));
const names = new Map();
for (const unit of odd) {
  const key = `${unit.name}|${unit.kind}`;
  names.set(key, (names.get(key) ?? 0) + 1);
}
const dups = [...names.entries()].filter(([, count]) => count > 1).slice(0, 15);
console.log("duplikaty nazwa+rodzaj", dups.length);
console.log(dups.slice(0, 8));
console.log("przykłady", odd.slice(0, 3).map((unit) => `${unit.id} ${unit.kind} ${unit.name} parent ${unit.parentId}`));
