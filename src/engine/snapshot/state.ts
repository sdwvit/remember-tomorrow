// The state snapshot of a running engine (RT-199): the object graphs a game is made of, written with the graph codec so shared references
// (a Star in the galaxy, in an economy planet and in the script's handle table) are one object again after a load.
import { EconPlanet } from "../economy/tickOutput";
import type { EngineCtx } from "../context";
import type { Galaxy } from "../ai/model";
import type { ResearchView } from "../types";
import type { TickOutTables } from "../economy/tickOutput";
import { scriptNodeTable } from "../ai/vm/interp";
import type { RtqGen } from "../ai/vm/rtqgen";
import { decodeGraph, encodeGraph, type EncodedGraph, type GraphOpts } from "./graph";

/** Bump when a field of the state changes shape; a save of another version restores from its command log. */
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
  /** The command log of the save, kept so a later save still carries the fallback. */
  commands: import("../types").Command[];
  galaxy: Galaxy;
  econPlanets: (EconPlanet | undefined)[];
  tables: TickOutTables | null;
  research: ResearchView | undefined;
  diplomacy: { attitude: number[]; changed: number[] };
  rng: { state: number; draws: number };
  scalars: Scalars;
  vm: { state: Record<string, unknown>; handles: object[]; gen: RtqGen } | undefined;
};

export type StateSnapshot = { version: number; graph: EncodedGraph; hasVm: boolean };

const codec = (nodes: ReturnType<typeof scriptNodeTable>): GraphOpts => {
  const index = new Map(nodes.map((n, i) => [n, i]));
  return {
    classes: { EconPlanet },
    external: (o) => {
      const i = index.get(o as never);
      return i === undefined ? undefined : `n${i}`;
    },
    resolve: (key) => nodes[Number(key.slice(1))],
  };
};

/** Whether the state is plain data right now: no conversation parked in the script, no interactive battle waiting. */
export const canSnapshot = (ctx: EngineCtx): boolean => !ctx.battle.pending && (ctx.aiWorld?.()?.vm.idle ?? true);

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
  if (world) {
    roots.vm = world.vm.exportState();
    roots.handles = world.handles.list();
  }
  return {
    version: SNAPSHOT_VERSION,
    hasVm: !!world,
    graph: encodeGraph(roots, codec(world ? world.vm.nodeTable() : [])),
  };
}

export function loadState(s: StateSnapshot, gen: RtqGen | null): Omit<RestoredState, "commands"> {
  const r = decodeGraph(s.graph, codec(gen ? scriptNodeTable(gen) : [])) as Record<string, never>;
  return {
    galaxy: r.galaxy,
    econPlanets: r.econPlanets,
    tables: r.tables ?? null,
    research: r.research,
    diplomacy: r.diplomacy,
    rng: r.rng,
    scalars: r.scalars,
    vm: s.hasVm && gen ? { state: r.vm, handles: r.handles, gen } : undefined,
  };
}
