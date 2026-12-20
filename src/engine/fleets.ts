import type { FleetInit } from "./types";

// Later-game initial fleets from rt-w2's native dump (native-save/fixtures/king/king_fleets.json). New game has no fleets; use
// fleetsFromDump(dump, "end") as createEngine({ fleets }) for dev/tests. Dump order is native (reverse creation), ids = array order.
// Moving fleets: the dump has no destination, so they are in transit (starId null) from the star they were last at.
type DumpShip = { design: number };
type DumpFleet = {
  name: string;
  owner: number;
  star: number;
  moving: boolean;
  ships: DumpShip[];
};
export type FleetsDump = { snapshots: { when: string; fleets: DumpFleet[] }[] };

export function fleetsFromDump(dump: FleetsDump, when: "afterNewGame" | "first" | "end" = "end"): FleetInit[] {
  let idx = 0;
  if (when === "end") {
    idx = dump.snapshots.length - 1;
  } else if (when === "first") {
    idx = 1;
  }
  const snap = dump.snapshots[idx];
  if (!snap) {
    return [];
  }
  return snap.fleets.map((f, i) => {
    const counts = new Map<number, number>();
    for (const s of f.ships) {
      counts.set(s.design, (counts.get(s.design) ?? 0) + 1);
    }
    return {
      id: i,
      owner: f.owner,
      starId: f.moving ? null : f.star,
      fromStarId: f.star,
      destStarId: null,
      ships: [...counts].map(([c, count]) => ({ class: c, count })),
      name: f.name,
    };
  });
}
