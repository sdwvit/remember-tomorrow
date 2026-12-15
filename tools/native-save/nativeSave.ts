// Reads a save of the original game (a SAVE1..8 slot folder) into engine input. All files but version.num are stream-ciphered (seed 0x82549171, see decryptNative).
// Every file is decoded (decoders in native/, one per file):
//   GALAXY.SCN  scenario text (stars, owners, visited, tunnels, header Time, PlayerRace) and the [Fleets] section -> init.fleets, state.fleets
//   ecosav.11   planet economy records (text written by native FUN_004300b0) -> init.economy.planets
//   science.dat research of all nine races -> init.economy.research (the player's race) and state.science (all races)
//   aistate.dat the AI's designs, invasion plans and queued ships -> state.ai          monitor.st the message log -> state.monitor
//   version.num the save format version -> state.version
//   dipsav.11   diplomacy: rooms, script world (race Relations cells), task lists -> state.dipsav, stored as is (mapping onto engine relations waits for the VM object model)
//   (designs.dat is decoded by its own module, see NativeSlot)
// The one thing a native save does not hold is the random seed: native srand() is only ever called with DAT_005a9f28, a 64-bit frame
// counter that starts at 0 when the program starts and grows by 1 per frame (set at 0x4bc6ad, incremented at 0x4bc88b; srand callers: start_new_game
// 004bebb0 and the UI rebuilds 004a26f0 / 004a27d0 / 004a28b0), and no save file contains it. So a load draws a fresh seed from the host.
import { economyBase } from "../../src/engine/economy/economyBase";
import type { EconItemJson, EconPlanetJson, EconSnapshot } from "../../src/engine/economy/state";
import type { EngineInit, FleetInit, GroupInit, ResearchView } from "../../src/engine";
import { buildGalaxy } from "../../src/engine/ai/galaxy";
import techTree from "../../src/engine/data/tech_tree.json";
import { decryptNative } from "../../src/game/designs";
import { parseAiState, type NativeAiState } from "./native/aistate";
import { parseFleets, type NativeFleet, type NativeShip } from "./native/fleets";
import { parseNativeDesigns } from "./native/designs";
import type { Design } from "../../src/game/designs";
import type { Equip } from "../../src/game/equip";
import { parseDipsav, type Dipsav } from "./native/dipsav";
import { parseMonitor, type MonitorState } from "./native/monitor";
import { parseScience, type ScienceState } from "./native/science";
import { parseVersion } from "./native/version";
import type { ScnFull } from "../../src/game/scenarioFull";
import { parseNativeScenario, scnToJson } from "./legacyScn";
import { englishDeep } from "./russian";

import { EMPIRE_RACES } from "../../src/engine/races";

type Files = Record<string, ArrayBuffer | Uint8Array>;
const bytesOf = (f: ArrayBuffer | Uint8Array) => (f instanceof Uint8Array ? f : new Uint8Array(f));
const find = (files: Files, name: string) => {
  const k = Object.keys(files).find((x) => x.toLowerCase() === name.toLowerCase());
  if (!k) {
    throw new Error(`native save: ${name} is missing`);
  }
  return bytesOf(files[k]);
};
const findOpt = (files: Files, name: string) => {
  const k = Object.keys(files).find((x) => x.toLowerCase() === name.toLowerCase());
  return k ? bytesOf(files[k]) : undefined;
};
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

const nums = (line: string) => line.trim().split(/\s+/).map(Number);

type Block = { name: string; rec: string; items: EconItemJson[] };
/** The planet blocks of ecosav.11 (FUN_004300b0), in file order. Record offsets as in tick_output.h. */
export const parseEcosav = (text: string): Block[] => {
  const L = text.split(/\r?\n/); // the Windows build writes CRLF, the native Linux build LF
  let i = 0;
  const next = () => {
    if (i >= L.length) {
      throw new Error("ecosav.11: unexpected end");
    }
    return L[i++];
  };
  const count = Number(next());
  if (!Number.isInteger(count) || count < 0) {
    throw new Error("ecosav.11: the planet count line is not a number");
  }
  const out: Block[] = [];
  for (let k = 0; k < count; k++) {
    const rec = new DataView(new ArrayBuffer(0x100));
    const f = (o: number, v: number) => rec.setFloat32(o, v, true);
    const n = (o: number, v: number) => rec.setInt32(o, v, true);
    const name = next().replace(/^`|`$/g, "");
    const [type, owner] = nums(next());
    n(8, type);
    n(0xc, owner);
    nums(next()).forEach((v, j) => f(0x10 + 4 * j, v));
    nums(next()).forEach((v, j) => f(0x34 + 4 * j, v));
    const items: EconItemJson[] = [];
    while (L[i].trim() !== "-111") {
      const h = nums(next()); // type [extra if >= 1000] w8 +0xc
      const t = h[0],
        w8 = h[h.length - 2];
      const itemName = next().replace(/^`|`$/g, ""); // a ship order's design name; empty for buildings
      const list = (): [number, number][] => {
        const r: [number, number][] = [];
        while (L[i].trim() !== "-111") {
          const [a, b] = nums(next());
          r.push([a, b]);
        }
        i++;
        return r;
      };
      const costs = list(),
        sub = list();
      items.push({
        type: t,
        costs: costs.length ? costs : null,
        ...(w8 ? { w8 } : {}),
        ...(sub.length ? { sub } : {}),
        ...(t >= 1000 && itemName ? { shipName: itemName } : {}),
      });
    }
    i++; // list end
    const pop = nums(next());
    f(0x5c, pop[0]);
    f(0x60, pop[1]);
    n(0x64, pop[2]);
    n(0x68, pop[3]);
    n(0x70, pop[4]);
    n(0x74, pop[5]);
    next(); // star name
    next(); // counts of type 5 / type 9 items (derived from the queue)
    nums(next())
      .slice(0, 12)
      .forEach((v, j) => n(0x7c + 4 * j, v));
    const m = nums(next());
    f(0xac, m[0]);
    f(0xb0, m[1]);
    f(0xb4, m[2]);
    out.push({
      name,
      rec: hex(new Uint8Array(rec.buffer).subarray(0, 0xb8)),
      items,
    });
  }
  return out;
};

/** What the other files of a slot hold, decoded one to one (nothing derived, nothing defaulted). The engine takes what it models from `init`; the
 *  rest (all races' research, the AI state, the message log) is here for the AI / research / Monitor ports to consume. */
export type NativeSlot = {
  version: number;
  science: ScienceState;
  ai: NativeAiState;
  monitor: MonitorState;
  dipsav: Dipsav;
  fleets: NativeFleet[];
  /** designs.dat in file order; empty when the caller gave no equipment catalogue or the file is missing. */
  designs: Design[];
};

export type NativeLoad = {
  init: EngineInit;
  scenarioFile: string;
  race: string;
  state: NativeSlot;
};

const DISCIPLINE_IDS = ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"] as const;
const TECH_IDS = (techTree as { techs: [string, unknown][] }).techs.map((t) => t[0]); // TECH.ALL order = the order of the blocks in science.dat

/** The research view of one race from science.dat. Weights follow the native AppTechWindow rule (0 off, 1 reads as 10, 2..20, above 20 clamps to 20; parse_app_tech_window_state 0048f070). */
export function researchOf(sci: ScienceState, slot: number): ResearchView {
  if (sci.techs.length !== TECH_IDS.length) {
    throw new Error(`native save: science.dat has ${sci.techs.length} techs, TECH.ALL has ${TECH_IDS.length}`);
  }
  const nativeWeight = (w: number) => {
    if (w <= 0) {
      return 0;
    }
    return w === 1 ? 10 : Math.min(w, 20);
  };
  const weight = new Map(sci.appTechWindow.rows.map((r) => [TECH_IDS[r.tech], nativeWeight(r.weight)]));
  const techs: ResearchView["techs"] = {};
  TECH_IDS.forEach((id, i) => {
    const t = sci.techs[i];
    techs[id] = {
      open: t.open[slot],
      scientists: t.scientists[slot],
      points: t.points[slot],
      weight: weight.get(id) ?? 0,
    };
  });
  const disciplines = Object.fromEntries(
    DISCIPLINE_IDS.map((d) => [d, { points: techs[d].points, scientists: techs[d].scientists }]),
  ) as ResearchView["disciplines"];
  const bars = sci.baseTechWindow; // BIOLOGY, CHEMISTRY, MATHEMATICS, PHYSICS order of the bars (the order of DISCIPLINES in research.ts)
  return {
    disciplines,
    techs,
    share: sci.saBar / 10000,
    disciplineShares: bars.map((v) => v / 10000),
    scientistsTotal: sci.scientists[slot].count,
    locks: [false, false, false, false], // the bar locks are not part of the file
  };
}

/** The native fleets as engine fleets. A fleet in transit sits at its first route star; progress = distance travelled / length of the first hop (native +0x44 / +0x48). */
export function fleetInits(fleets: NativeFleet[], scn: ScnFull): FleetInit[] {
  const starOf = new Map(scn.stars.map((s, i) => [s.name, i]));
  const star = (name: string): number => {
    const i = starOf.get(name);
    if (i === undefined) {
      throw new Error(`native save: fleet star "${name}" is not in the scenario`);
    }
    return i;
  };
  const galaxy = buildGalaxy(scn);
  return fleets.map((f, id): FleetInit => {
    const owner = EMPIRE_RACES.indexOf(f.race);
    if (owner < 0) {
      throw new Error(`native save: fleet ${f.name}: unknown race ${f.race}`);
    }
    const counts = new Map<number, number>();
    for (const s of f.ships) {
      counts.set(s.designId, (counts.get(s.designId) ?? 0) + 1);
    }
    const groupOf = (x: NativeShip): GroupInit => ({
      designId: x.designId,
      designName: x.design,
      kind: x.b0,
      state: x.b2,
      targetStarId: x.target === null ? null : star(x.target),
      dpn: x.b8,
      count: x.n24,
      range: x.fuel,
      colonyModules: x.colony,
      descentModules: x.descent,
      fighters: x.fighters.map(groupOf),
    });
    const groups = f.ships.map(groupOf);
    const ships = [...counts].map(([designId, count]) => ({
      class: designId,
      count,
    })); // class = design id (record +0x40)
    const p = f.position;
    if (p.kind === "orbit") {
      return { id, owner, starId: star(p.star), ships, groups, name: f.name };
    }
    const from = p.kind === "move" ? p.route[0] : p.from;
    const to = p.kind === "move" ? p.route[1] : p.to;
    const a = star(from),
      b = star(to);
    const hop = galaxy.stars[a].links.find((l) => l.star === galaxy.stars[b])?.dist ?? 0;
    const progress = p.kind === "move" && p.distance !== null && hop > 0 ? p.distance / hop : 0;
    return {
      id,
      owner,
      starId: null,
      fromStarId: a,
      destStarId: b,
      progress,
      ships,
      groups,
      name: f.name,
    };
  });
}

/** Files of a native save slot to engine input. GALAXY.SCN and ecosav.11 are needed; the other files are decoded when present (a fixture may hold only some). Throws with a readable message when a file cannot be read.
 *  `seed`: the random seed of the loaded game (the original game stores none, the host passes a fresh one). */
export function loadNativeSave(files: Files, seed: number = Date.now() >>> 0, equip?: Equip[]): NativeLoad {
  const scenario = decryptNative(find(files, "GALAXY.SCN"));
  const eco = new TextDecoder("windows-1251").decode(decryptNative(find(files, "ecosav.11")));
  const scn = parseNativeScenario(scenario);
  if (!scn.stars.length) {
    throw new Error("native save: GALAXY.SCN has no stars");
  }
  const blocks = parseEcosav(eco);
  const slotOf = new Map<string, EconPlanetJson>();
  const byName = new Map<string, number>();
  scn.stars.forEach((s, si) => s.planets.forEach((_, pi) => byName.set(`${s.name}-${pi + 1}`, si * 100 + pi)));
  blocks.forEach((b, k) => {
    const id = byName.get(b.name);
    if (id === undefined) {
      throw new Error(`native save: economy planet ${b.name} is not in the scenario`);
    }
    slotOf.set(b.name, {
      star: Math.floor(id / 100),
      slot: id % 100,
      index: k,
      rec: b.rec,
      items: b.items,
    }); // native array order = file order
  });
  const planets = [...slotOf.values()];
  if (planets.length !== blocks.length) {
    throw new Error("native save: duplicate planet names");
  }
  const race = scn.playerRace ?? "";
  const local = EMPIRE_RACES.indexOf(race);
    const version = parseVersion(findOpt(files, "version.num")); // plain text, a missing file reads as 0x66 (native 004bf180)
  const science = parseScience(decryptNative(find(files, "science.dat")));
  const ai = parseAiState(decryptNative(find(files, "aistate.dat")));
  const monitor = parseMonitor(decryptNative(find(files, "monitor.st")));
  const dipsav = parseDipsav(find(files, "dipsav.11")); // raw bytes: the parser deciphers itself
  const nativeFleets = englishDeep(parseFleets(scenario));
  const designFile = findOpt(files, "designs.dat");
  const designs = equip && designFile ? parseNativeDesigns(designFile, equip).designs : []; // the equipment catalogue says which items are turret mounts
  if (local < 0) {
    throw new Error(`native save: the player race "${race}" is not one of the empires`);
  }
  // constants of the economy (tables, planner inputs) come from the bundled snapshot; the research is the player's race out of science.dat
  const economy: EconSnapshot = {
    ...economyBase,
    planets,
    localEmpire: local,
    rngDraws: 0,
    research: researchOf(science, local),
    provTotals: science.scientists.map((x) => x.count),
  };
  const init: EngineInit = {
    scenario: scnToJson(scn),
    seed,
    economy,
    newGameTick: false,
    fleets: fleetInits(nativeFleets, scn),
    aiSave: { science, ai, designs, dipsav },
  };
  return {
    init,
    scenarioFile: "GALAXY.SCN",
    race,
    state: {
      version,
      science,
      ai,
      monitor,
      dipsav,
      fleets: nativeFleets,
      designs,
    },
  };
}
