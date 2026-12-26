import { NO_EMPIRE, type Galaxy } from "./ai/model";

export type MergerHistory = {
  home: number;
  lost?: number;
  last?: number;
  absorbed: number[];
  allies: Map<number, number>;
  peace: Map<number, number>;
  broken: Set<number>;
  helped: Set<number>;
};

export function trackTreaties(g: Galaxy, tick: number) {
  g.mergers?.forEach((history, a) => {
    const row = g.races[a];
    for (const b of history.allies.keys()) {
      if (!row.allies.has(b) || row.enemies.has(b)) {
        history.allies.delete(b);
      }
    }
    for (const b of row.allies) {
      if (a !== b && !history.allies.has(b) && !row.enemies.has(b)) {
        history.allies.set(b, tick);
      }
    }
    for (const b of row.enemies) {
      history.peace.set(b, tick + 1);
    }
  });
}

export function recordAid(g: Galaxy, winner: number, enemy: number) {
  const history = g.mergers?.[winner];
  if (!history) {
    return;
  }
  for (const ally of g.races[winner].allies) {
    if (ally !== winner && g.races[ally].enemies.has(enemy)) {
      history.helped.add(ally);
    }
  }
}

export function recordBreach(g: Galaxy, a: number, b: number) {
  const row = g.races[a];
  if (row.allies.has(b) || row.scientific.has(b) || row.partners[b] > 0) {
    g.mergers?.[a].broken.add(b);
  }
}

export function recordTransfer(g: Galaxy, planetId: number, previous: number, newOwner: number) {
  const history = g.mergers?.[previous];
  if (history?.home === planetId && newOwner !== NO_EMPIRE) {
    history.lost = g.messages.tick;
  }
  const restored = g.mergers?.[newOwner];
  if (restored?.home === planetId) {
    delete restored.lost;
  }
}
