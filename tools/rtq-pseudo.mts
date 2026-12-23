// Converts the native AI script (rtq.gen + rtq.pht) into the text form the VM reads (public/script/rtq.rtq) and proves the text reads back to the identical tree.
// The native files are not in the repo; pass the game's own rtq.gen and rtq.pht:
//   npx esbuild tools/rtq-pseudo.mts --bundle --platform=node --format=esm --outfile=tools/.rtq-pseudo.mjs && node tools/.rtq-pseudo.mjs <rtq.gen> <rtq.pht> [out = public/script/rtq.rtq]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseRtqGen } from "../src/game/engine/ai/vm/rtqgen";
import {
  parseRtqText,
  printRtqText,
  sameNode,
} from "../src/game/engine/ai/vm/rtqtext";

const dir = resolve(import.meta.dirname, "../public/script");
const [
  genPath = resolve(dir, "rtq.gen"),
  phtPath = resolve(dir, "rtq.pht"),
  outPath = resolve(dir, "rtq.rtq"),
] = process.argv.slice(2);
const gen = parseRtqGen(
  new Uint8Array(readFileSync(genPath)),
  new Uint8Array(readFileSync(phtPath)),
);
const text = printRtqText(gen);
const back = parseRtqText(text);
const problems: string[] = [];
if (JSON.stringify(back.header) !== JSON.stringify(gen.header)) {
  problems.push("header differs");
}
if (back.tops.length !== gen.tops.length) {
  problems.push("top-level tree count differs");
}
gen.tops.forEach((t, i) => {
  if (!sameNode(t.node, back.tops[i].node)) {
    problems.push(`top-level tree ${i} differs`);
  }
});
if (back.phrases.length !== gen.phrases.length) {
  problems.push("phrase count differs");
}
gen.phrases.forEach((n, i) => {
  if (!sameNode(n, back.phrases[i])) {
    problems.push(`phrase ${i} differs`);
  }
});
if (problems.length) {
  console.error("round trip FAILED:", problems.join("; "));
  process.exit(1);
}
writeFileSync(outPath, text);
console.log(
  `wrote ${outPath} (${text.split("\n").length} lines); parse(text) equals the tree of ${genPath}`,
);
