// Converts a save folder of the original game (SAVEn: GALAXY.SCN, ecosav.11, science.dat, ...) into a slot file the browser game imports (Shift+click on a slot).
//   npx esbuild tools/native-save/cli.mts --bundle --platform=node --format=esm --outfile=tools/.convert.mjs && node tools/.convert.mjs <SAVEn folder> [out = <folder name>.json] [seed]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { convertNativeSave } from "./convert";

const [dir, out = `${basename(resolve(dir ?? "."))}.json`, seed] = process.argv.slice(2);
if (!dir) {
  console.error("usage: convert <SAVEn folder> [out.json] [seed]");
  process.exit(1);
}
const files: Record<string, Uint8Array> = {};
for (const f of readdirSync(dir)) {
  files[f] = new Uint8Array(readFileSync(resolve(dir, f)));
}
const slot = convertNativeSave(files, seed === undefined ? undefined : Number(seed));
writeFileSync(out, JSON.stringify(slot));
console.log(`${out}: ${slot.scenarioFile}, race ${slot.race}`);
