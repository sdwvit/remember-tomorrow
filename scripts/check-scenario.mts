// node-runnable check: node scripts/check-scenario.mts
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { scenarioRow } from "../src/game/scenario.ts";

const dir = resolve(import.meta.dirname, "../../game/SCENARIO");
const rows = readdirSync(dir)
  .filter((f) => /\.scn$/i.test(f))
  .sort()
  .map((f) => scenarioRow(f, readFileSync(resolve(dir, f))));
console.table(
  rows.map((r) => ({
    ...r,
    races: r.races.join(","),
    time: r.time?.join(" "),
  })),
);
const bad = rows.filter((r) => r.ru === r.file || !r.races.length || !r.time);
if (rows.length !== 9 || bad.length) {
  console.error(
    "FAIL",
    rows.length,
    bad.map((r) => r.file),
  );
  process.exit(1);
}
console.log("ok", rows.length);
