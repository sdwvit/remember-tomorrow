// node balance.mjs config.json > output/balanced.json
import { readFileSync, readdirSync } from "node:fs";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const dir = new URL("../../../public/json/design/cellinfo/", import.meta.url);
const hulls = readdirSync(dir).filter((file) => file.endsWith(".json")).flatMap((cells) => {
  const grid = read(new URL(cells, dir));
  return grid.hulls.map((h) => ({ ...h, cells, grid }));
});
if (!process.argv[2]) throw Error("Expected a hull configuration file");
const config = read(process.argv[2]);

function median(values) {
  const sorted = values.sort((a, b) => a - b);
  return Math.round((sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2);
}

// Keep integer sums exact, including when decks have different capacities.
function split(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) throw Error("Missing deck weights");
  let assigned = 0,
    cumulative = 0;
  return weights.map((weight) => {
    cumulative += weight;
    const target = Math.round((total * cumulative) / sum);
    const share = target - assigned;
    assigned = target;
    return share;
  });
}

function measure(hull) {
  const { layers, turrets } = hull.grid;
  const cells = layers.flat().join("");
  if (!cells.includes("1")) return null;
  const mounts = [0, 0, 0, 0],
    top = [0, 0, 0, 0];
  // A slot's b code alone doesn't identify its physical footprint.
  for (const { x, y, a } of turrets) {
    const rows = layers[a];
    const size = [6, 5, 4, 3].find(
      (s) => y + s <= rows.length && rows.slice(y, y + s).every((row) => row.slice(x, x + s) === "3".repeat(s)),
    );
    if (!size) throw Error("Unknown mount footprint in " + hull.cells);
    mounts[size - 3]++;
    if (!a) top[size - 3]++;
  }
  return {
    layers: layers.length,
    total: cells.replaceAll(" ", "").length,
    engines: cells.split("2").length - 1,
    mounts,
    top,
  };
}
const area = (deck) => Object.entries(deck.turrets).reduce((n, [c, k]) => n + (Number(c) + 2) ** 2 * k, 0);
for (const [id, hull] of Object.entries(config)) {
  const type = hull.typeNo ?? Number(id.at(-1)) - 1;
  if (![6, 7, 8].includes(type)) throw Error(id + ": expected heavy cruiser, battlecruiser or dreadnought");
  const peers = hulls
    .filter((h) => h.typeNo === type && h.race + h.step !== id.toUpperCase())
    .map(measure)
    .filter(Boolean);
  if (!peers.length) throw Error(id + ": no comparable hulls");
  const total = median(peers.map((p) => p.total)),
    engines = median(peers.map((p) => p.engines));
  const weights =
    hull.decks?.slice(1).map((d) => d.totalCells) ??
    Array.from({ length: median(peers.map((p) => p.layers)) - 1 }, (_, i) => 0.6 ** i);
  const top = { turrets: {} },
    inner = weights.map(() => ({ turrets: {} }));
  for (let i = 0; i < 4; i++) {
    const count = median(peers.map((p) => p.mounts[i]));
    const external = median(peers.map((p) => p.top[i]));
    if (external) top.turrets[i + 1] = external;
    split(count - external, weights).forEach((n, j) => {
      if (n) inner[j].turrets[i + 1] = n;
    });
  }
  const totals = split(total - area(top), weights);
  const engineCounts = split(engines, weights);
  inner.forEach((deck, j) => {
    deck.totalCells = totals[j];
    deck.engineCells = engineCounts[j];
    if (area(deck) + deck.engineCells > deck.totalCells)
      throw Error(id + ": insufficient room on inner deck " + (j + 1));
  });
  hull.decks = [top, ...inner];
  console.error(id, { peers: peers.length, total, engines, weaponCells: hull.decks.reduce((n, d) => n + area(d), 0) });
}
console.log(JSON.stringify(config, null, 2));
