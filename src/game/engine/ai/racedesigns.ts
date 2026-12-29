// The AI's race design table (DAT_005e13a0, 7 types x 6 subs per race) as rows the custom-difficulty form lists, and the overrides that replace slots of it at game start.
import { fuelOf } from "./equip";
import { RACES } from "../races";
import { DESIGN_TYPES, DESIGNS_PER_TYPE, designIndex, setDesign } from "./designs";
import type { Galaxy, ShipDesign } from "./model";
import { designFromDraft, draftOf, type DesignDraft } from "./playerdesign";

/** One slot of the race design table. `draft` is null for a design whose hull or items are unknown to the editor. */
export type RaceDesignRow = {
  stage?: "Mid" | "Late"; // absent for the actual starting slots
  race: string; // race name
  type: number; // 0..6, the table row (the AI role the design serves)
  sub: number; // 0..5
  name: string;
  bodyId: number | undefined;
  attack: number;
  defence: number;
  health: number;
  shields: number;
  speed: number | undefined;
  range: number | undefined;
  costs: ShipDesign["costs"];
  draft: DesignDraft | null;
};
/** Replaces the design of one slot of a race's table. The hull may be any race's. */
export type AiDesignOverride = {
  type: number;
  sub: number;
  draft: DesignDraft;
  extra?: boolean;
  previewEdit?: boolean; // Show this variant in place of its preview in the editor.
  previewStage?: RaceDesignRow["stage"];
};
/** Race name -> overrides. */
export type AiDesigns = Record<string, AiDesignOverride[]>;

export const designRow = (
  d: ShipDesign,
  race: string,
  type: number,
  sub: number,
  stage?: RaceDesignRow["stage"],
): RaceDesignRow => {
  // Grid sorting only needs stats. Cache both successful and failed layouts on first access.
  let draft: DesignDraft | null | undefined;
  return {
    ...(stage && { stage }),
    race,
    type,
    sub,
    name: d.name,
    bodyId: d.bodyId,
    attack: d.attack,
    defence: d.defence,
    health: d.health,
    shields: d.combat?.shield ?? 0,
    speed: d.speed,
    range: d.items ? fuelOf(d.items) : d.range,
    costs: d.costs,
    get draft() {
      if (draft === undefined) {
        draft = draftOf(d);
      }
      return draft;
    },
  };
};

/** The designs the table holds for the races now (a new game fills the table lazily: slots nobody asked for are not listed). */
export const raceDesignRows = (g: Galaxy, raceName?: string): RaceDesignRow[] => {
  const rows: RaceDesignRow[] = [];
  RACES.forEach((r, race) => {
    if (raceName !== undefined && r.name !== raceName) {
      return;
    }
    for (let type = 0; type < DESIGN_TYPES; type++) {
      for (let sub = 0; sub < DESIGNS_PER_TYPE; sub++) {
        const d = g.designs[designIndex(race, type, sub)];
        if (d) {
          rows.push(designRow(d, r.name, type, sub));
        }
      }
    }
  });
  return rows;
};

/** Checks the overrides without a galaxy: returns the first problem or null. */
export const validateAiDesigns = (o: AiDesigns): string | null => {
  for (const [race, list] of Object.entries(o)) {
    if (!RACES.some((r) => r.name === race)) {
      return `unknown race ${race}`;
    }
    for (const x of list) {
      if (!Number.isInteger(x.type) || x.type < 0 || x.type >= DESIGN_TYPES) {
        return `${race}: type ${x.type} is outside 0..${DESIGN_TYPES - 1}`;
      }
      if (!Number.isInteger(x.sub) || x.sub < 0 || x.sub >= DESIGNS_PER_TYPE) {
        return `${race}: sub ${x.sub} is outside 0..${DESIGNS_PER_TYPE - 1}`;
      }
    }
  }
  return null;
};

/** Builds every override and puts it in its slot; throws on the first draft the engine cannot build. */
export const applyAiDesigns = (g: Galaxy, o: AiDesigns): void => {
  const problem = validateAiDesigns(o);
  if (problem) {
    throw new Error(`aiDesigns: ${problem}`);
  }
  for (const [raceName, list] of Object.entries(o)) {
    const race = RACES.findIndex((r) => r.name === raceName);
    for (const x of list) {
      const made = designFromDraft(g, x.draft, {
        race,
        type: x.type,
        anyRace: true,
      });
      if (!made.ok) {
        throw new Error(`aiDesigns: ${raceName} type ${x.type} sub ${x.sub}: ${made.message}`);
      }
      if (x.extra) {
        const variants = (g.designVariants ??= {});
        const slot = (variants[designIndex(race, x.type, x.sub)] ??= { extras: [], next: 0 });
        slot.extras.push(made.design);
      } else {
        setDesign(g, race, x.type, x.sub, made.design);
      }
    }
  }
};
