/**
 * Zapisuje kaskadę tropów do pliku czytanego przez grę.
 * Uruchomienie: npm run generate-schedule
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expandAll } from "./expand-puzzles.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "src", "data", "enriched-hints.json");
const EXAMPLES = ["kleszczow", "goldap", "cisna"];

const rows = await expandAll();
const byId = Object.fromEntries(rows.map((row) => [row.puzzleId, row]));
await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, `${JSON.stringify({ generatedAt: new Date().toISOString(), byId }, null, 2)}\n`);
const short = rows.filter((row) => row.hints.length < 4);
console.log(`zapisano ${outFile}: ${rows.length - short.length}/${rows.length} gmin ma co najmniej 4 tropy`);

for (const id of EXAMPLES) {
  const row = byId[id];
  if (!row) {
    console.log(`brak ${id}`);
    continue;
  }
  console.log(`\n${row.gmina} (${row.hints.length} tropów)`);
  for (const hint of row.hints) console.log(`  ${hint}`);
  console.log(`  Źródła danych: ${row.sources.join(" · ")}`);
  if (row.hints.length < 4) console.log("  za mało tropów");
}
