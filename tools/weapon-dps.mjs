import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const { equipFromJson } = await server.ssrLoadModule("/src/game/engine/ai/equip.ts");
  const { simulateDps, testMount } = await server.ssrLoadModule("/src/game/engine/battle/weaponDps.ts");
  const items = JSON.parse(await readFile("public/json/design/equip.json", "utf8"));
  const results = {};
  for (const item of items.filter((item) => item.stats?.ReloadTime)) {
    const mount = testMount(equipFromJson(item));
    const values = [2, 4].map((type) => Number(simulateDps(mount, type).toFixed(3)));
    (results[item.tech] ??= {})[item.forClass] = values;
  }
  const rows = Object.entries(results).map(([key, value]) => '  "' + key + '": ' + JSON.stringify(value));
  await writeFile("src/game/engine/battle/weaponDps.json", "{\n" + rows.join(",\n") + "\n}\n");
} finally {
  await server.close();
}
