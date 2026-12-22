// The state snapshot of a running engine (RT-199): the object graphs a game is made of, written with the graph codec so shared references
// (a Star in the galaxy, in an economy planet and in the script's handle table) are one object again after a load.
import type { BattleSetup } from "../battle/pending";
import { EconPlanet } from "../economy/tickOutput";
import type { EngineCtx } from "../context";
import type { Galaxy, ShipDesign, ShipGroup } from "../ai/model";
import { fuelOf } from "../ai/equip";
import type { ResearchView } from "../types";
import type { TickOutTables } from "../economy/tickOutput";
import { scriptNodeTable } from "../ai/vm/interp";
import type { RtqGen } from "../ai/vm/rtqgen";
import type { ScriptNode } from "../nativeTypes";
import { decodeGraph, encodeGraph, type EncodedGraph, type GraphOpts } from "./graph";

/** Bump when a field of the state changes shape; a save of another version loads as a best-effort replay of its command log, if it carries one. */
export const SNAPSHOT_VERSION = 1;

export type Scalars = {
  tick: number;
  revision: number;
  paused: boolean;
  speed: number;
  bonusPlanet: number | undefined;
  gameOver: EngineCtx["gameOver"];
  contactChecks: number;
};

/** What `createEngine` takes instead of building the galaxy, the economy and the AI from the scenario. */
export type RestoredState = {
  /** The command log of the save, if it carried one (a save without a usable state), kept so the engine's log goes on from it. */
  commands: import("../types").Command[];
  galaxy: Galaxy;
  econPlanets: (EconPlanet | undefined)[];
  tables: TickOutTables | null;
  research: ResearchView | undefined;
  diplomacy: { attitude: number[]; changed: number[] };
  rng: { state: number; draws: number };
  scalars: Scalars;
  vm: { state: Record<string, unknown>; handles: object[]; gen: RtqGen } | undefined;
  /** The player's fight that was waiting when the save was made: the restore sets it up again from its start. */
  battle: BattleSetup | null;
  /** The fights queued behind it. */
  battleQueue: BattleSetup[];
};

export type StateSnapshot = { version: number; graph: EncodedGraph; hasVm: boolean };

/**
 * Keys of the script's nodes, stable across edits of other rules: `p<rule id>.<i>` is the i-th node (depth first) of rule <id>, `t<top>.<i>` the i-th node of
 * top node <top> outside every rule. A script edit then moves only the keys inside the edited rule. (Saves before this keyed every node by its index in the
 * whole script, `n<i>`: any edit of the script moved the keys of everything after it, and such a save loads only with the script it was made with.)
 */
export const scriptNodeKeys = (gen: RtqGen): Map<ScriptNode, string> => {
  const keys = new Map<ScriptNode, string>();
  const walk = (root: ScriptNode, prefix: string): void => {
    let i = 0;
    const visit = (n: ScriptNode): void => {
      if (keys.has(n)) {
        return;
      }
      keys.set(n, `${prefix}.${i++}`);
      n.children.forEach(visit);
    };
    visit(root);
  };
  gen.phrases.forEach((p, id) => p && walk(p, `p${id}`));
  gen.tops.forEach((t, i) => walk(t.node, `t${i}`));
  return keys;
};

const codec = (gen: RtqGen | null): GraphOpts => {
  const keys = gen ? scriptNodeKeys(gen) : new Map<ScriptNode, string>();
  let byKey: Map<string, ScriptNode> | undefined;
  let legacy: ScriptNode[] | undefined;
  return {
    classes: { EconPlanet },
    external: (o) => keys.get(o as ScriptNode),
    resolve: (key) => {
      if (key.startsWith("n")) {
        legacy ??= gen ? scriptNodeTable(gen) : [];
        return legacy[Number(key.slice(1))];
      }
      byKey ??= new Map([...keys].map(([n, k]) => [k, n]));
      return byKey.get(key) as ScriptNode;
    },
  };
};

/** Whether the state is plain data right now: no conversation parked in the script. A waiting interactive battle is saved as its setup (BattleSetup), not the fight in progress. */
export const canSnapshot = (ctx: EngineCtx): boolean => ctx.aiWorld?.()?.vm.idle ?? true;

export function dumpState(ctx: EngineCtx): StateSnapshot {
  const world = ctx.aiWorld?.();
  const roots: Record<string, unknown> = {
    galaxy: ctx.galaxy,
    econPlanets: ctx.econPlanets,
    tables: ctx.tables,
    research: ctx.research,
    diplomacy: ctx.diplomacy.dump(),
    rng: ctx.rng.dump(),
    scalars: {
      tick: ctx.tick,
      revision: ctx.revision,
      paused: ctx.paused,
      speed: ctx.speed,
      bonusPlanet: ctx.bonusPlanet,
      gameOver: ctx.gameOver,
      contactChecks: ctx.contactChecks,
    } satisfies Scalars,
  };
  if (ctx.battle.pending?.setup) {
    roots.battle = ctx.battle.pending.setup;
    if (ctx.battle.queue.length > 0) {
      roots.battleQueue = ctx.battle.queue.map((q) => q.setup);
    }
  }
  if (world) {
    roots.vm = world.vm.exportState();
    roots.handles = world.handles.list();
  }
  return {
    version: SNAPSHOT_VERSION,
    hasVm: !!world,
    graph: encodeGraph(roots, codec(world ? world.vm.gen : null)),
  };
}

/** A save made before a design's range was its tanks' volume (d795d54) keeps the map's link-length sum there (a Scout of 12 Fuel cell I read 12861, not 12000).
 *  Sets every design's range to its tanks' volume again (0 stays 0: no tanks, or a hull that has no range) and keeps each group's fuel within its tanks.
 *  A newer save already holds these values, so this changes nothing there. */
export const fixFuelRanges = (g: Galaxy): void => {
  const designs = new Set<ShipDesign>();
  const groups: ShipGroup[] = [];
  const walk = (grp: ShipGroup) => {
    groups.push(grp);
    designs.add(grp.design);
    grp.children.forEach(walk);
  };
  g.fleets.forEach((f) => f.groups.forEach(walk));
  for (const d of [...g.designs, ...(g.playerDesigns ?? [])]) {
    if (d) {
      designs.add(d);
    }
  }
  for (const d of designs) {
    if (d.range !== undefined && d.range > 0) {
      d.range = d.items ? fuelOf(d.items) : (d.fuelTank ?? d.range);
    }
  }
  for (const grp of groups) {
    if (grp.range !== undefined) {
      grp.range = Math.min(grp.range, grp.design.range ?? 0);
    }
  }
};

export function loadState(s: StateSnapshot, gen: RtqGen | null): Omit<RestoredState, "commands"> {
  const r = decodeGraph(s.graph, codec(gen)) as Record<string, never>;
  fixFuelRanges(r.galaxy);
  return {
    galaxy: r.galaxy,
    econPlanets: r.econPlanets,
    tables: r.tables ?? null,
    research: r.research,
    diplomacy: r.diplomacy,
    rng: r.rng,
    scalars: r.scalars,
    vm: s.hasVm && gen ? { state: r.vm, handles: r.handles, gen } : undefined,
    battle: r.battle ?? null,
    battleQueue: r.battleQueue ?? [],
  };
}
