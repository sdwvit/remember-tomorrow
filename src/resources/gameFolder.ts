import { scenarioRow } from "../game/scenario";
import { parseTech, parseUkTable } from "../game/tech";
import type { ResourceSource } from "./source";

const ci = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The original game folder (TECH.ALL, lang/*.tsv, SCENARIO/*.scn.json, PTN77F.ttf), possibly picked one or two levels above, answered as the /api data and the font the game fetches.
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
  const enPath = find("lang/en.tsv");
  const en = enPath ? parseUkTable(await (await source.get(enPath))!.text()) : undefined;
  out.set(
    "json/TECH.json",
    new Blob([JSON.stringify(parseTech(new TextEncoder().encode(techText), en))], { type: "application/json" }),
  );
  for (const code of ["en", "uk"]) {
    const p = find(`lang/${code}.tsv`);
    if (p) {
      out.set(`api/lang/${code}`, (await source.get(p))!);
    }
  }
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
