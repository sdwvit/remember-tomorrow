// A design on disk: the Constructor's Export writes one as JSON, Import reads it back. Pure helpers, no React.
import type { Draft, DraftItem } from "./designData";
import { hullById } from "../engine/ai/designeditor";
import { BODY_TYPE_NAMES } from "../engine/bodyTypes";
import { EMPIRE_RACES } from "../engine/races";

export const DESIGN_FILE_FORMAT = "remember-tomorrow-design";
const VERSION = 1;

type DesignFile = { format: typeof DESIGN_FILE_FORMAT; version: number } & Draft;

export const designToFile = (d: Draft): string =>
  JSON.stringify({ format: DESIGN_FILE_FORMAT, version: VERSION, name: d.name, bodyId: d.bodyId, layers: d.layers } satisfies DesignFile, null, 2);

/** A file name for the design: "<race> - <hull class> - <design name>.json" (e.g. "Humans - Corvette - Battle corvette.json"), without characters file systems refuse. */
export const designFileName = (d: Draft): string => {
  const body = hullById(d.bodyId);
  const parts = [
    body && EMPIRE_RACES[body.race],
    body && (BODY_TYPE_NAMES[body.typeNo] ?? `Class ${body.typeNo}`),
    d.name.trim() || "Design",
  ].filter((x): x is string => !!x);
  return `${parts.join(" - ").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_")}.json`;
};

const isInt = (v: unknown): v is number => Number.isInteger(v);
const isRef = (v: unknown): v is { tech: string; forClass: number } =>
  !!v && typeof v === "object" && typeof (v as { tech?: unknown }).tech === "string" && isInt((v as { forClass?: unknown }).forClass);

/** Why a file is not a design ("bad-*"), or the design it holds, rebuilt from the known fields only. */
export type ParsedDesign = { ok: true; draft: Draft } | { ok: false; error: "bad-json" | "bad-format" | "bad-version" | "bad-design"; where?: string };

export const parseDesignFile = (text: string): ParsedDesign => {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return { ok: false, error: "bad-json" };
  }
  if (!j || typeof j !== "object" || (j as { format?: unknown }).format !== DESIGN_FILE_FORMAT) {
    return { ok: false, error: "bad-format" };
  }
  const f = j as Partial<DesignFile>;
  if (f.version !== VERSION) {
    return { ok: false, error: "bad-version" };
  }
  if (typeof f.name !== "string") {
    return { ok: false, error: "bad-design", where: "name" };
  }
  if (!isInt(f.bodyId)) {
    return { ok: false, error: "bad-design", where: "bodyId" };
  }
  if (!Array.isArray(f.layers) || !f.layers.every(Array.isArray)) {
    return { ok: false, error: "bad-design", where: "layers" };
  }
  const layers: DraftItem[][] = [];
  for (const [l, deck] of f.layers.entries()) {
    const out: DraftItem[] = [];
    for (const [i, it] of (deck as unknown[]).entries()) {
      const where = `layers[${l}][${i}]`;
      if (!isRef(it) || !isInt((it as DraftItem).x) || !isInt((it as DraftItem).y)) {
        return { ok: false, error: "bad-design", where };
      }
      const { x, y, tech, forClass, rot, turret } = it as DraftItem;
      if (rot !== undefined && typeof rot !== "boolean") {
        return { ok: false, error: "bad-design", where: `${where}.rot` };
      }
      if (turret !== undefined && (!turret || !isRef(turret.weapon) || !isInt(turret.count))) {
        return { ok: false, error: "bad-design", where: `${where}.turret` };
      }
      out.push({
        x,
        y,
        tech,
        forClass,
        ...(rot ? { rot } : {}),
        ...(turret ? { turret: { weapon: { tech: turret.weapon.tech, forClass: turret.weapon.forClass }, count: turret.count } } : {}),
      });
    }
    layers.push(out);
  }
  return { ok: true, draft: { name: f.name, bodyId: f.bodyId, layers } };
};
