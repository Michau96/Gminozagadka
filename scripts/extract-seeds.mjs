import { readFile, writeFile, mkdir } from "node:fs/promises";

const text = await readFile(new URL("../src/data/zagadki.ts", import.meta.url), "utf8");
const blocks = [...text.matchAll(/id: "([^"]+)",\s*gmina: "([^"]+)",\s*type: "([^"]+)",\s*voivodeshipId: "([^"]+)",[\s\S]*?hints: \[([\s\S]*?)\],/g)];
const seeds = blocks.map((match) => ({
  name: match[2],
  type: match[3],
  voivodeshipId: match[4],
  hints: [...match[5].matchAll(/"((?:\\.|[^"])*)"/g)].map((hint) => hint[1].replace(/\\"/g, '"')),
}));
await mkdir(new URL("../.cache", import.meta.url), { recursive: true });
await writeFile(new URL("../.cache/puzzle-seeds.json", import.meta.url), JSON.stringify(seeds, null, 2));
console.log(seeds.length);
for (const seed of seeds) console.log(seed.voivodeshipId, seed.type, seed.name, seed.hints.length);
