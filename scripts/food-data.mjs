// §6.4 makes src/data/bls-4.0.json, the food database inside Rack, from the official Excel file.
// Only needed again when a new BLS comes out: get the package from https://www.blsdb.de/download,
// unzip it, then: node scripts/food-data.mjs path/to/BLS_4_0_Daten_2025_DE.xlsx
import { openAsBlob, writeFileSync } from 'node:fs';
import { blsColumns, blsRow } from '../src/engine/bls.ts';
import { xlsxRows } from '../src/lib/xlsx.ts';

let cols;
const foods = [];
for await (const cells of xlsxRows(await openAsBlob(process.argv[2]))) {
  if (cols) foods.push(blsRow(cells, cols));
  else cols = blsColumns(cells);
}
const kept = foods.filter(Boolean);
const to = new URL('../src/data/bls-4.0.json', import.meta.url);
// One food per line, so a new version shows what changed.
writeFileSync(to, `[\n${kept.map((f) => JSON.stringify(f)).join(',\n')}\n]\n`);
console.log(`${kept.length} foods kept, ${foods.length - kept.length} rows left out`);
