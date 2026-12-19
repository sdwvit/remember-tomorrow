// Fills the design machinery's outside world from the galaxy: the body table, the per-race "is this tech researched" flags and the CreateEnv hooks of
// createDesign (00406240). The engine (wiring.ts) installs the result as `designContext` before every AI step.
import { designModeOf } from "./tuning";
import type { MsvcRng } from "../rng";
import { BODY_TECH_GLOBAL, type DesignWorld } from "./bodies";
import { BODY_TABLE } from "./bodyTable";
import type { CreateEnv } from "./createDesign";
import { EQUIPMENT } from "./equip";
import { fitValue } from "./fitmap";
import type { DesignContext } from "./designs";
import type { Empire, Galaxy } from "./model";

/** The tech whose researched flag unlocks each body type: the native globals DAT_005868xx hold these tech objects, set by name in 0048a930. */
const BODY_TECH_NAME: Readonly<Record<number, string>> = {
  0x5868d0: "INTERCEPTOR",
  0x5868e4: "HEAVYFIGHTER",
  0x5868e0: "SHUTTLE",
  0x5868c4: "LIGHTCRUISER",
  0x5868d8: "HEAVYCRUISER",
  0x5868e8: "LINEARCRUISER",
  0x5868c8: "DREDNOUGHT",
  0x5868dc: "BATTLEPLATFORM",
};

/** The tech that unlocks each body type number (types without one, 0, 4 and 9, are always available). */
export const BODY_TYPE_TECH: Readonly<Record<number, string>> = Object.fromEntries(
  Object.entries(BODY_TECH_GLOBAL).map(([type, global]) => [type, BODY_TECH_NAME[global]]),
);

/** What the engine's economy provides to the design creator. */
export type DesignHooks = {
  /** 00431620(1000, ...): the { min, max } time for the planets of the race to produce 1000 units. */
  buildTime: (race: Empire) => { min: number; max: number };
  /** 00422350(race): the race name part of a design name. */
  raceName: (race: Empire) => string;
};

/** Is the tech researched (native byte tech + 0xd8 + race)? The player's research is the economy's (g.playerResearch), the AI races' the science model.
 *  Unknown techs and an empty science model read as "not researched". */
export const isTechResearched = (g: Galaxy, techId: string, race: Empire): boolean =>
  race === g.player && g.playerResearch
    ? g.playerResearch.techs[techId]?.open === true
    : g.science.techs.find((t) => t.id === techId)?.open[race] === true;

/** Body table (DAT_005094c8) and tech flags of the galaxy's science model. */
export const makeDesignWorld = (g: Galaxy): DesignWorld => {
  for (const type of Object.keys(BODY_TECH_GLOBAL)) {
    if (BODY_TECH_NAME[BODY_TECH_GLOBAL[Number(type)]] === undefined) {
      throw new Error(`no tech name for body type ${type}`);
    }
  }
  return {
    bodies: BODY_TABLE.map((b) => (b === null ? null : { typeNo: b.typeNo })),
    techFlag: (global, race) => isTechResearched(g, BODY_TECH_NAME[global], race),
  };
};

/** The CreateEnv of createDesign over the galaxy: design mode = AISkill, item availability = the item's tech researched, ids and generations from the galaxy counters. */
export const makeCreateEnv = (g: Galaxy, rng: MsvcRng, hooks: DesignHooks): CreateEnv => ({
  mode: g.aiSkill,
  modeOf: (race) => designModeOf(g, race),
  items: EQUIPMENT,
  fit: (body, item) => fitValue(body, item.cellsWH[0], item.cellsWH[1]),
  available: (item, race) => isTechResearched(g, item.tech, race),
  rand: () => rng.rand(),
  alive: (race) => g.races[race].present,
  buildTime: hooks.buildTime,
  generation: (bodyIndex) => g.designGeneration[bodyIndex],
  nextId: () => g.nextDesignId++,
  raceName: hooks.raceName,
  // not native: the tanks set a ship's range, so the AI fits fuel cells holding at least the shortest plus the longest link (the native range), where they fit; a design
  // that gets no fuel cell still has range 0 (toShipDesign)
  fuelNeed: g.linkStats.min + g.linkStats.max,
});

/** The context `designFor` / `createDesignDirect` read. `scienceRace` (DAT_005b4517) is the race whose designs are being renewed (designrenewal.ts). */
export const makeDesignContext = (g: Galaxy, rng: MsvcRng, hooks: DesignHooks): DesignContext => ({
  rng,
  world: makeDesignWorld(g),
  env: makeCreateEnv(g, rng, hooks),
  scienceRace: () => g.science.designRace,
});
