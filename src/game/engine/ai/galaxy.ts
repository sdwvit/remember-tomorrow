// Builds the AI's galaxy (model.ts) from a parsed scenario: the star list and the tunnel links.
// Native sources: the star list DAT_005b456c (next +0x78) is in FILE order (VERIFIED against the native dump king_galaxy.json, tick 0).
// [Tonnels] lines `connect "A", "B", cost` are read by g_004b1600 -> g_004b1480, which calls g_00492910 (insert_galaxy_object) twice, A->B then B->A.
// g_00492910(star, other, cost): skip when `star` already links to `other`; otherwise a 12-byte node {next, star, dist} is pushed at the HEAD of star+0x80.
// The raw link cost is stored first and Star::Normalize (g_004941c0 = g_00493d40 + g_00494130, run by start_new_game after Technology::resetAll) rescales it:
// dist = trunc(cost * f), f = 2000 / mean(cost over all 184 link entries) (or FixMin / (minNonzero + 1) with integer division when the [Settings] FixMin is 2 or more).
// VERIFIED: trunc(cost * 2000/3999.652..) equals the native dump's dist for every link of KING (2347 -> 1173, 3959 -> 1979); round-to-nearest would give 1174 / 1980.
import { scenarioRaceRows } from "../diplomacy";
import type { ScnFull } from "../../scenarios/scenarioFull";
import { EMPIRE_COUNT, EMPIRE_RACES } from "../races";
import type { FleetInit, GroupInit } from "../types";
import { emptyMessages } from "./messages";
import { emptyScienceModel } from "./science";
import {
  NO_EMPIRE,
  type AiEmpire,
  type Fleet,
  type Galaxy,
  type RaceRow,
  type ShipDesign,
  type ShipGroup,
  type Star,
  type StarLink,
} from "./model";
import { PLANET_TYPE } from "../nativeWords";

/** x87 fistp with the default rounding mode: round half to even. */
export const roundEven = (v: number): number => {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};

/** g_00492910: one directed link with the raw file cost (rescaled later by normalizeStars). */
export const insertLink = (a: Star, b: Star, cost: number): void => {
  if (a.links.some((l) => l.star === b)) {
    return;
  } // the loop over +0x80 comparing node+4 with the other star
  const link: StarLink = { star: b, dist: cost >>> 0 };
  a.links.unshift(link); // *node = star[0x80]; star[0x80] = node
};

/** g_004941c0 Star::Normalize = g_00493d40 (link lengths and centring) then g_00494130 (radius 5000). Returns the link statistics (DAT_005a9510 mean, DAT_005a727c min, DAT_005a950c max).
 *  The design coordinate table shifted by the same centre (DAT_005e19c0.., c17 ship designs) is not part of this model. */
export const normalizeStars = (stars: Star[], fixMin: number): { mean: number; min: number; max: number } => {
  let sum = 0,
    count = 0,
    max = 0,
    min = 100000000;
  const lo = [1e10, 1e10, 1e10],
    hi = [-1e10, -1e10, -1e10];
  for (const s of stars) {
    for (const l of s.links) {
      sum += l.dist;
      if (max < l.dist) {
        max = l.dist;
      }
      if (l.dist < min && l.dist !== 0) {
        min = l.dist;
      }
      count++;
    }
    const c = [s.x, s.y, s.z];
    for (let i = 0; i < 3; i++) {
      if (c[i] < lo[i]) {
        lo[i] = c[i];
      }
      if (hi[i] < c[i]) {
        hi[i] = c[i];
      }
    }
  }
  let mean = 0,
    f = 0;
  if (count !== 0) {
    mean = sum / count;
    f = fixMin < 2 ? 2000 / mean : Math.trunc(fixMin / (min + 1));
  }
  if (stars.length !== 0) {
    const cx = (hi[0] + lo[0]) * 0.5,
      cy = (hi[1] + lo[1]) * 0.5,
      cz = (hi[2] + lo[2]) * 0.5;
    for (const s of stars) {
      s.x -= cx;
      s.y -= cy;
      s.z -= cz;
      for (const l of s.links) {
        l.dist = Math.trunc(l.dist * f) >>> 0;
      }
    }
  }
  // g_00494130: scale so the farthest star is at radius 5000
  let r2 = 0;
  for (const s of stars) {
    const v = s.z * s.z + s.x * s.x + s.y * s.y;
    if (r2 < v) {
      r2 = v;
    }
  }
  if (r2 > 0) {
    const k = 5000 / Math.sqrt(r2);
    for (const s of stars) {
      s.x *= k;
      s.y *= k;
      s.z *= k;
    }
  }
  return { mean: mean * f, min: Math.trunc(min * f), max: Math.trunc(max * f) };
};

/** +0xac of a slot: the quality class of the planet type (game/PLANTYPE.INI: VeryGood Rich, VeryBad Poor, Normal Normal / Normal1..3). */
const planetQuality = (type: string): number => {
  if (type === PLANET_TYPE.rich) {
    return 0;
  }
  if (type === PLANET_TYPE.poor) {
    return 4;
  }
  return 2;
};

const emptyStar = (id: number, s: ScnFull["stars"][number]): Star => {
  const slots = s.planets.map((p) => ({
    owner: EMPIRE_RACES.indexOf(p.owner) < 0 ? NO_EMPIRE : EMPIRE_RACES.indexOf(p.owner),
    quality: planetQuality(p.type),
    value: 0,
  }));
  // VERIFIED against the native dump (king_galaxy.json, tick 0, all 41 stars): +0x94 = OR of 1<<owner over the slots (neutral = empire 9 = 0x200),
  // +0x84 = the same without the neutral bit, +0x90 = 0 until the AI's first passes.
  const presence = new Set(slots.map((x) => x.owner));
  return {
    id,
    name: s.name,
    x: s.x,
    y: s.y,
    z: s.z,
    defence: 0,
    sortNode: null,
    links: [],
    knownBy: new Set(slots.filter((x) => x.owner !== NO_EMPIRE).map((x) => x.owner)),
    fleets: [],
    transit: [],
    fleetOwners: new Set(),
    presence,
    planets: [], // filled by registerPlanets (index.ts) once the planet ids are known
    slots,
    force: new Float32Array(12),
    routeLen: 0,
    routePrev: null,
  };
};

/** Race table rows of a scenario (see scenarioRaceRows). */
export const raceRows = (scn: ScnFull): RaceRow[] => scenarioRaceRows(scn.races);

const emptyAi = (): AiEmpire => ({
  cooldown: 0,
  due: false,
  strength: 0,
  plans: { q0: [], q1: [], q2: [], q3: [] },
  invasions: [],
  intel: 0,
});

/** Gives the fleets of `buildGalaxy` (same order as `fleetInit`) their ship groups, now that the designs are known, and marks the stars their resident fleets stand at. Returns the groups whose design is unknown (dropped). */
export const installFleetGroups = (
  g: Galaxy,
  fleetInit: readonly FleetInit[],
  designOf: (designId: number, designName?: string) => ShipDesign | undefined,
): GroupInit[] => {
  const dropped: GroupInit[] = [];
  const starOf = (id: number | null): Star | null => (id === null ? null : g.stars[id]);
  const groupOf = (init: GroupInit, owner: number): ShipGroup | null => {
    // 004b02e0 finds the design by its name first, then lets the id override it; an id with no design is only logged there ("Wrong designId (%d)") and
    // leaves a group without a design. We take the design by name instead, and drop a group that has neither (reported to the caller, never silent).
    const design = designOf(init.designId, init.designName);
    if (design === undefined) {
      dropped.push(init);
      return null;
    }
    design.refs = (design.refs ?? 0) + 1;
    return {
      kind: init.kind,
      state: init.state,
      target: starOf(init.targetStarId),
      design,
      count: init.count,
      modules: init.colonyModules,
      descent: init.descentModules,
      dpn: init.dpn,
      range: Math.min(init.range, design.range ?? 0), // the scenario's fuel left, at most what the tanks hold (the design range is the tanks' volume, toShipDesign)
      owner,
      loaded: 0,
      // the native list is the reverse of the file order (every record is pushed at the head)
      children: [...init.fighters]
        .reverse()
        .map((c) => groupOf(c, owner))
        .filter((c): c is ShipGroup => c !== null),
    };
  };
  fleetInit.forEach((init, i) => {
    const fleet = g.fleets[i];
    fleet.groups = [...(init.groups ?? [])]
      .reverse()
      .map((x) => groupOf(x, init.owner))
      .filter((x): x is ShipGroup => x !== null);
    fleet.owners = new Set(fleet.groups.map((x) => x.owner as number));
    if (fleet.route.length === 0 && fleet.star !== null) {
      fleet.star.fleetOwners.add(fleet.owner);
    }
  });
  return dropped;
};

/** The galaxy of a scenario at game start. Fleets come from the engine's init fleets (native dump order = list order). */
/** The fleets of a scenario, placed at their stars (a moving fleet keeps its destination as a one-star route); groups come later from installFleetGroups. */
const placeFleets = (fleetInit: readonly FleetInit[], byFile: Star[]): Fleet[] => {
  const inTransit = new Set<number>(); // fleet indexes the dump lists with no star (starId null): they have left their star (fromStarId) and sit in its transit list
  const fleets: Fleet[] = fleetInit.map((f, i) => {
    if (f.starId == null) {
      inTransit.add(i);
    }
    const moving = f.destStarId != null;
    const at = byFile[(f.starId ?? f.fromStarId) as number] ?? null;
    const dest = moving ? (byFile[f.destStarId as number] ?? null) : null;
    const hop = at !== null && dest !== null ? (at.links.find((l) => l.star === dest)?.dist ?? 0) : 0; // length of the first hop; the init progress is a fraction of it
    return {
      id: f.id ?? i,
      name: f.name ?? "",
      groups: [], // filled by installFleetGroups once the design table exists
      star: at,
      dest,
      route: dest ? [dest] : [],
      progress: (f.progress ?? 0) * hop,
      hopLength: hop,
      owners: new Set(),
      owner: f.owner,
    };
  });
  fleets.forEach((f, i) => {
    if (f.star === null) {
      return;
    }
    (f.route.length === 0 && !inTransit.has(i) ? f.star.fleets : f.star.transit).push(f);
  });
  return fleets;
};

const emptyReachState = (): Galaxy["reach"] => ({
  empire: 0,
  dest: null,
  limit: 0,
  blocked: new Set(),
  stamp: 0,
  cache: Array.from({ length: 10 }, () => ({
    a: null,
    b: null,
    e: 0,
    ok: false,
  })),
});

export const buildGalaxy = (
  scn: ScnFull,
  fleetInit: readonly FleetInit[] = [],
  player = 6,
  races: RaceRow[] = scenarioRaceRows(scn.races), // DAT_00608c80: pass the diplomacy's rows to share them
): Galaxy => {
  const byFile = scn.stars.map((s, id) => emptyStar(id, s));
  for (const t of scn.tunnels) {
    // g_004b1480: A->B, then B->A, in file order
    const a = byFile[t.a], b = byFile[t.b];
    // Preserve explicit costs (KING dump above). For unset costs use the native
    // new-game calculation (00492967): truncate the 3D length before normalization.
    const cost = t.cost || Math.trunc(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
    insertLink(a, b, cost);
    insertLink(b, a, cost);
  }
  const linkStats = normalizeStars(byFile, Number(scn.settings["FixMin"] ?? 0) || 0); // g_004941c0 (in file order; the order of the star list does not change the sums)
  return {
    stars: [...byFile], // VERIFIED against the native dump (king_galaxy.json): the list DAT_005b456c is in FILE order (not reversed)
    fleets: placeFleets(fleetInit, byFile),
    races,
    ai: Array.from({ length: EMPIRE_COUNT }, emptyAi),
    player,
    serial: 0,
    starList: null,
    valueList: null,
    distCache: [],
    lastListHead: null,
    aiSkill: 1,
    partnerMode: true,
    planets: [],
    valueTick: -1,
    designs: Array(EMPIRE_COUNT * 0x2a).fill(null),
    linkStats,
    messages: emptyMessages(),
    science: emptyScienceModel(),
    nextDesignId: 1,
    designGeneration: Array(EMPIRE_COUNT * 11).fill(0),
    fleetCounter: 11,
    loading: false,
    reach: emptyReachState(),
    rel: {
      stamp: Array(EMPIRE_COUNT).fill(-1),
      value: Array(EMPIRE_COUNT).fill(5),
    },
  };
};
