import { scenarioRow } from "../game/scenarios/scenario";
import { assetUrl } from "./assetUrl";
import { parseLang, parseTech } from "../game/tech/tech";
import type { ResourceSource } from "./source";

const ci = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The original game folder (TECH.ALL, SCENARIO/*.scn.json, PTN77F.ttf), possibly picked one or two levels above, answered as the /api data and the font the game fetches.
 * Returns null when the folder has no TECH.ALL (it is answered as TECH.json).
 */
export const gameFolderSource = async (source: ResourceSource): Promise<ResourceSource | null> => {
  const paths = source.list();
  const tech = paths.filter((p) => ci(p.split("/").pop()!, "TECH.ALL")).sort((a, b) => a.length - b.length)[0];
  if (!tech) {
    return null;
  }
  const prefix = tech.slice(0, tech.length - "TECH.ALL".length);
  const rel = (p: string) => (p.startsWith(prefix) ? p.slice(prefix.length) : null);
  const find = (name: string) =>
    paths.find((p) => {
      const r = rel(p);
      return r !== null && ci(r, name);
    });

  const out = new Map<string, Blob>();
  // The original file is cp1251 text; the app reads it as JSON.
  const techText = new TextDecoder("windows-1251").decode(await (await source.get(tech))!.arrayBuffer());
  // The English tech names are the bundled json/lang/en.json; without it a tech keeps the name the game wrote.
  const en = await fetch(assetUrl("/json/lang/en.json"))
    .then(async (r) => (r.ok ? parseLang(await r.text()) : undefined))
    .catch(() => undefined);
  out.set(
    "json/TECH.json",
    new Blob([JSON.stringify(parseTech(new TextEncoder().encode(techText), en))], { type: "application/json" }),
  );
  const font = find("PTN77F.ttf");
  if (font) {
    out.set("fonts/PTN77F.ttf", (await source.get(font))!);
  }
  const rows = [];
  for (const p of paths.filter((p) => /^scenario\/[^/]+\.scn(\.json)?$/i.test(rel(p) ?? "")).sort()) {
    const file = p.split("/").pop()!.replace(/\.scn(\.json)?$/i, ".SCN");
    const blob = (await source.get(p))!;
    out.set(`api/scenario/${file}`, blob);
    rows.push(scenarioRow(file, new Uint8Array(await blob.arrayBuffer())));
  }
  out.set("api/scenarios", new Blob([JSON.stringify(rows)], { type: "application/json" }));
  return {
    list: () => [...out.keys()],
    has: (p) => out.has(p),
    get: async (p) => out.get(p) ?? null,
  };
};
