import { describe, expect, it } from "vitest";
import { formationOffsets } from "../../../../src/game/engine/battle/formation";
import { createBattleSession } from "../../../../src/game/engine/battle/session";
import { wrapDist } from "../../../../src/game/engine/battle/ship";
import { TURN_RADIUS } from "../../../../src/game/engine/battle/sim";
import type { BattleSides, SideEntry } from "../../../../src/game/engine/battle/sides";
import type { BattleFormation, BattleSession } from "../../../../src/game/engine/battle/types";
import type { Fleet, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";
import type { WeaponMount } from "../../../../src/game/engine/battle/combat";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

const rocket: WeaponMount = {
  hullSlot: 0,
  damage: 30,
  damage2: 0,
  range: 4000,
  range2: 0,
  speed: 20,
  reload: 8,
  count: 1,
  arcA: 0,
  arcB: 0x40,
  weaponKind: 100,
};
const design = (name: string, speed: number, mounts: WeaponMount[] = []): ShipDesign =>
  makeShipDesign({
    health: 200,
    sizeIndex: name === "Fighter" ? 0 : 5,
    name,
    capacity: 1,
    hangarLimit: name === "Carrier" ? 300 : 0,
    range: 5,
    combat: {
      hullPoints: speed * 10,
      armour: 5,
      shield: 0,
      shieldInterval: 4,
      shieldReload: 1,
      shieldPass: 1,
      speed: 3,
      mounts,
    },
  });
const entry = (
  owner: number,
  name: string,
  count: number,
  speed = 40,
  mounts: WeaponMount[] = [],
  carrier: ShipGroup | null = null,
  children: ShipGroup[] = [],
): SideEntry => {
  const group = makeShipGroup(design(name, speed, mounts), { count, children });
  return {
    group,
    fleet: { owner } as Fleet,
    design: group.design,
    count,
    carrier,
    canRetreat: false,
  };
};
const seeded = () => {
  let s = 11;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s & 0x7fff;
  };
};

const make = (deployment: boolean, mounts: WeaponMount[] = [], enemies = 1): BattleSession => {
  const carrier = entry(6, "Carrier", 1);
  carrier.group.children = [makeShipGroup(design("Fighter", 80), { count: 2 })];
  const sides: BattleSides = {
    player: [
      carrier,
      entry(6, "Fighter", 2, 80, [], carrier.group),
      entry(6, "Cruiser", 1, 20, mounts),
      entry(6, "Cruiser", 1, 60),
    ],
    enemy: Array.from({ length: enemies }, () => entry(2, "Raider", 1, 30, mounts)),
  };
  return createBattleSession({
    starName: "Sol",
    sides,
    rng: seeded(),
    canRetreat: true,
    deployment,
    attacker: deployment ? "enemy" : "player", // the player deploys when attacked: it defends the right half
  });
};
const idOf = (s: BattleSession, name: string, nth = 0): number => s.view().ships.filter((x) => x.name === name)[nth].id;

describe("deployment phase", () => {
  it("starts paused, does not run the clock, and ends with start", () => {
    const s = make(true);
    expect(s.view().deployment).toBe(true);
    expect(s.view().paused).toBe(true);
    s.step(50);
    expect(s.view().tick).toBe(0);
    s.command({ type: "start" });
    expect(s.view().deployment).toBe(false);
    s.step(5);
    expect(s.view().tick).toBe(5);
  });
  it("a move places the ship at once, wrapped into the arena", () => {
    const s = make(true);
    const cruiser = idOf(s, "Cruiser");
    s.command({ type: "move", ships: [cruiser], to: { x: 700, y: 9999 } });
    const ship = s.view().ships.find((x) => x.id === cruiser)!;
    expect(ship.pos).toEqual({ x: 700, y: 9999 % s.view().arena.height });
  });
  it("the defender's ships go only into its half of the field, which the view names until start", () => {
    const s = make(true);
    const w = s.view().arena.width;
    expect(s.view().deployZone).toEqual({ x0: w / 2, x1: w });
    const cruiser = idOf(s, "Cruiser");
    s.command({ type: "move", ships: [cruiser], to: { x: 100, y: 200 } });
    expect(s.view().ships.find((x) => x.id === cruiser)!.pos.x).toBe(w / 2);
    s.command({ type: "start" });
    expect(s.view().deployZone).toBeNull();
  });
  it("ships placed on one spot are pushed apart, but may overlap once the fight runs", () => {
    const s = make(true);
    const ids = [idOf(s, "Cruiser", 0), idOf(s, "Cruiser", 1), idOf(s, "Carrier")];
    const to = { x: 600, y: 300 };
    s.command({ type: "move", ships: ids, to });
    const placed = s.view().ships.filter((x) => ids.includes(x.id));
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const d = Math.hypot(placed[i].pos.x - placed[j].pos.x, placed[i].pos.y - placed[j].pos.y);
        expect(d).toBeGreaterThanOrEqual(placed[i].radius! + placed[j].radius! - 1e-6);
      }
    }
    // docked fighters stay in their carrier
    const carrier = placed.find((x) => x.name === "Carrier")!;
    for (const f of s.view().ships.filter((x) => x.docked)) {
      expect(f.pos).toEqual(carrier.pos);
    }
    s.command({ type: "start" });
    s.command({ type: "hold", ships: ids });
    s.command({ type: "move", ships: ids, to });
    for (let i = 0; i < 800; i++) {
      s.step(1); // the ships turn on their turn radius (sim TURN_RADIUS) before they head for the point
    }
    const near = s
      .view()
      .ships.filter((x) => ids.includes(x.id))
      .every((x) => Math.hypot(x.pos.x - to.x, x.pos.y - to.y) <= 3);
    expect(near).toBe(true);
  });
  it("the field wraps: a move across the edge goes the short way round and comes in at the other side", () => {
    const s = make(true);
    const cruiser = idOf(s, "Cruiser");
    const w = s.view().arena.width;
    s.command({ type: "move", ships: [cruiser], to: { x: w - 2, y: 100 } });
    s.command({ type: "start" });
    s.command({ type: "hold", ships: [cruiser] });
    s.command({ type: "move", ships: [cruiser], to: { x: 30, y: 100 } });
    for (let i = 0; i < 400; i++) {
      s.step(1);
      const x = s.view().ships.find((v) => v.id === cruiser)!.pos.x;
      const loop = 2 * TURN_RADIUS * s.view().fieldScale!; // turning round on its turn radius takes it up to one turning circle past either end
      expect(x >= w - 2 - loop || x <= 30 + loop).toBe(true); // never back across the middle
    }
    expect(Math.abs(s.view().ships.find((v) => v.id === cruiser)!.pos.x - 30)).toBeLessThanOrEqual(2); // a move stops 2 units short
  });
  it("keeps interceptors docked even with a nearby enemy until ordered to launch", () => {
    const carrier = entry(6, "Carrier", 1);
    const interceptor = entry(6, "Interceptor", 1, 80, [], carrier.group);
    interceptor.design.sizeIndex = 1;
    carrier.group.children = [interceptor.group];
    carrier.pos = { x: 200, y: 200 };
    const enemy = entry(2, "Raider", 1);
    enemy.pos = { x: 240, y: 200 };
    const s = createBattleSession({
      starName: "Sol",
      sides: { player: [carrier, interceptor], enemy: [enemy] },
      rng: seeded(),
      canRetreat: true,
      deployment: false,
      attacker: "player",
    });
    const docked = () => s.view().ships.find((ship) => ship.name === "Interceptor")!.docked;
    s.step(400);
    expect(docked()).toBe(true);
    s.command({ type: "launchFighters", ships: [idOf(s, "Carrier")] });
    expect(docked()).toBe(false);
  });

  it("exposes constructor ratings on both sides before ships move", () => {
    const { ships } = make(true).view();
    expect(ships.find((ship) => ship.name === "Carrier")).toMatchObject({ designSpeed: 400, hangarLimit: 300 });
    expect(ships.find((ship) => ship.side === "enemy")).toMatchObject({ designSpeed: 300, speed: 0 });
  });
  it("hangar fighters start docked and launch on command at the carrier", () => {
    const s = make(true);
    const fighters = s.view().ships.filter((x) => x.name === "Fighter");
    expect(fighters.every((f) => f.docked)).toBe(true);
    s.command({ type: "launchFighters", ships: [idOf(s, "Carrier")] });
    expect(
      s
        .view()
        .ships.filter((x) => x.name === "Fighter")
        .every((f) => !f.docked),
    ).toBe(true);
  });
  it("a fighter can be put into another carrier's hangar slot only while deploying", () => {
    const s = make(true);
    const fighter = idOf(s, "Fighter");
    const carrier = idOf(s, "Carrier");
    s.command({ type: "assignHangar", fighter, carrier });
    expect(s.view().ships.find((x) => x.id === fighter)!.carrierId).toBe(carrier);
  });
});

describe("selection and groups", () => {
  it("selects small craft through shuttles and large ships from corvettes up", () => {
    const player = ["Fighter", "Interceptor", "Heavy fighter", "Shuttle", "Corvette", "Cruiser"].map((name, type) => {
      const ship = entry(6, name, 1);
      ship.design.sizeIndex = type;
      return ship;
    });
    const s = createBattleSession({
      starName: "Sol",
      sides: { player, enemy: [entry(2, "Raider", 1)] },
      rng: seeded(),
      canRetreat: true,
      deployment: false,
      attacker: "player",
    });
    s.command({ type: "selectKind", kind: "fighters" });
    expect(s.view().selected).toEqual(["Fighter", "Interceptor", "Heavy fighter", "Shuttle"].map((name) => idOf(s, name)));
    s.command({ type: "selectKind", kind: "large" });
    expect(s.view().selected).toEqual([idOf(s, "Corvette"), idOf(s, "Cruiser")]);
  });

  it("toggles a whole group while preserving other selected ships", () => {
    const s = make(false);
    s.command({ type: "selectKind", kind: "large" });
    const [a, b, other] = s.view().selected;
    s.command({ type: "createGroup", slot: 4, ships: [a, b] });
    s.command({ type: "select", ships: [other, a] });
    const toggle = () => s.command({ type: "selectGroup", slot: 4, toggle: true });
    toggle();
    expect(s.view().selected).toEqual([other, a, b]);
    toggle();
    expect(s.view().selected).toEqual([other]);
    toggle();
    expect(s.view().selected).toEqual([other, a, b]);
    s.command({ type: "selectGroup", slot: 4 });
    toggle();
    expect(s.view().selected).toEqual([]);
  });

  it("selects by kind, adds, and recalls control groups", () => {
    const s = make(false);
    s.command({ type: "launchFighters", ships: [] });
    s.command({ type: "selectKind", kind: "fighters" });
    expect(s.view().selected).toHaveLength(1); // one stack of fighters
    s.command({ type: "selectKind", kind: "large", add: true });
    expect(s.view().selected).toHaveLength(4);
    s.command({ type: "createGroup", slot: 3, ships: [idOf(s, "Cruiser")] });
    s.command({ type: "select", ships: [] });
    s.command({ type: "selectGroup", slot: 3 });
    expect(s.view().selected).toEqual([idOf(s, "Cruiser")]);
    expect(s.view().groups![2]).toEqual([idOf(s, "Cruiser")]);
  });

  it("enemy ships can be selected, but a selection mixing the sides keeps only the player's ships", () => {
    const s = make(false);
    const side = (k: "player" | "enemy") =>
      s
        .view()
        .ships.filter((x) => x.side === k && x.action !== "destroyed")
        .map((x) => x.id);
    const [p1] = side("player"),
      [e1] = side("enemy");
    s.command({ type: "select", ships: [e1] });
    expect(s.view().selected).toEqual([e1]);
    s.command({ type: "select", ships: [e1, p1] });
    expect(s.view().selected).toEqual([p1]);
  });
});

describe("orders", () => {
  it("formations line the selected ships up around their centre", () => {
    const s = make(true);
    const ids = [idOf(s, "Cruiser", 0), idOf(s, "Cruiser", 1), idOf(s, "Carrier")];
    s.command({ type: "formation", ships: ids, formation: "front" });
    const ys = s
      .view()
      .ships.filter((x) => ids.includes(x.id))
      .map((x) => x.pos.y)
      .sort((a, b) => a - b);
    expect(new Set(ys.map((y) => y.toFixed(3))).size).toBe(3); // three distinct lateral slots
  });
  it("match speed limits every ship to the slowest, normal speed frees them", () => {
    const s = make(false);
    const slow = idOf(s, "Cruiser", 0);
    const fast = idOf(s, "Cruiser", 1);
    s.command({ type: "move", ships: [slow, fast], to: { x: 700, y: 300 } });
    s.command({ type: "matchSpeed", ships: [slow, fast] });
    s.step(1);
    const speeds = s
      .view()
      .ships.filter((x) => x.id === slow || x.id === fast)
      .map((x) => x.speed);
    expect(speeds[0]).toBeCloseTo(speeds[1], 5);
    s.command({ type: "normalSpeed", ships: [slow, fast] });
    s.step(1);
    const after = s
      .view()
      .ships.filter((x) => x.id === slow || x.id === fast)
      .map((x) => x.speed);
    expect(after[1]).toBeGreaterThan(after[0]);
  });
  it("acting independently abandons queued movement and a distant target to attack the closest enemy", () => {
    const s = make(false, [{ ...rocket, range: 10 }], 2);
    const id = idOf(s, "Cruiser");
    const cruiser = () => s.view().ships.find((x) => x.id === id)!;
    const enemies = s.view().ships.filter((x) => x.name === "Raider");
    const distance = (p: typeof enemies[number]) => wrapDist(cruiser().pos, p.pos);
    const [near, far] = enemies.sort((a, b) => distance(a) - distance(b));
    s.command({ type: "move", ships: [id], to: { x: 300, y: 200 } });
    s.command({ type: "attack", ships: [id], target: far.id, push: true });
    s.step(1);
    expect(cruiser().targetId).toBe(far.id);
    s.command({ type: "continueStraight", ships: [id] });
    expect(cruiser().continueStraight).toBe(true);
    s.command({ type: "autonomy", ships: [id], mode: "independent" });
    s.step(1);
    expect(cruiser().continueStraight).toBe(false);
    expect(cruiser()).toMatchObject({ targetId: near.id, action: "attacking", order: "none", destination: null });
    expect(cruiser().speed).toBeGreaterThan(0);
  });
  it.each(["wait", "hold"] as const)("independent ships pursue distant enemies after %s", (type) => {
    const s = make(false, [{ ...rocket, range: 10 }]);
    const id = idOf(s, "Cruiser");
    s.command({ type, ships: [id] });
    s.command({ type: "autonomy", ships: [id], mode: "independent" });
    s.step(1);
    const ship = s.view().ships.find((x) => x.id === id)!;
    expect(ship.targetId).toBe(idOf(s, "Raider"));
    expect(ship.action).toBe("attacking");
    expect(ship.speed).toBeGreaterThan(0);
  });
  it("pursues an explicit attack target after waiting without enabling independent movement", () => {
    const s = make(false, [{ ...rocket, range: 10 }]);
    const id = idOf(s, "Cruiser");
    const target = idOf(s, "Raider");
    s.command({ type: "wait", ships: [id] });
    s.step(1);
    s.command({ type: "attack", ships: [id], target });
    s.step(1);
    const ship = s.view().ships.find((x) => x.id === id)!;
    expect(ship).toMatchObject({ targetId: target, autonomy: "on-command", action: "attacking" });
    expect(ship.speed).toBeGreaterThan(0);
  });
  it("wait holds position and switches to on-command; forbidden missiles are not launched", () => {
    const s = make(false, [rocket]);
    const waiting = idOf(s, "Cruiser", 0);
    s.command({ type: "wait", ships: [waiting] });
    const start = s.view().ships.find((x) => x.id === waiting)!.pos;
    s.step(30);
    expect(s.view().ships.find((x) => x.id === waiting)!.pos).toEqual(start);
    expect(s.view().ships.find((x) => x.id === waiting)!.autonomy).toBe("on-command");
    const t = make(false, [rocket]);
    t.command({
      type: "missiles",
      ships: [idOf(t, "Cruiser", 0)],
      mode: "forbid",
    });
    t.step(200);
    expect(t.view().projectiles.every((p) => p.kind !== "rocket" || p.side === "enemy")).toBe(true);
  });
  it("allow one missile becomes forbid after the first shot", () => {
    const s = make(false, [rocket]);
    const c = idOf(s, "Cruiser", 0);
    s.command({ type: "missiles", ships: [c], mode: "allow-one" });
    s.step(1600);
    expect(s.view().ships.find((x) => x.id === c)!.missiles).toBe("forbid");
  });
  it("to hangars sends a launched fighter back into its carrier", () => {
    const s = make(false);
    s.command({ type: "launchFighters", ships: [] });
    const f = idOf(s, "Fighter");
    s.command({ type: "toHangars", ships: [f] });
    s.step(400);
    expect(s.view().ships.find((x) => x.id === f)!.docked).toBe(true);
  });
  it("keeps an interceptor project on launch and defends its moving group under fire", () => {
    const carrier = entry(6, "Carrier", 1);
    const interceptor = entry(6, "Swift", 1, 80, [{ ...rocket, weaponName: "Custom", count: 2 }], carrier.group);
    interceptor.design.sizeIndex = 1;
    carrier.group.children = [interceptor.group];
    const raider = entry(2, "Raider", 1, 30, [rocket]);
    carrier.pos = { x: 300, y: 300 };
    raider.pos = { x: 230, y: 300 };
    const decoy = entry(2, "Decoy", 1);
    decoy.pos = { x: 340, y: 330 };
    const s = createBattleSession({
      starName: "Sol", sides: { player: [carrier, interceptor], enemy: [decoy, raider] },
      rng: seeded(), canRetreat: false, deployment: false, attacker: "player",
    });
    const target = idOf(s, "Carrier");
    const guard = idOf(s, "Swift");
    const ships = [target, guard];
    s.command({ type: "launchFighters", ships: [target] });
    s.command({ type: "escort", ships, target });
    s.command({ type: "move", ships, to: { x: 500, y: 300 } });
    s.step(1);
    expect(s.view().ships.find((x) => x.id === guard)?.targetId).toBe(idOf(s, "Decoy"));
    s.step(1);
    expect(s.view().ships.find((x) => x.id === guard)).toMatchObject({
      name: "Swift", docked: false, weapons: [{ name: "Custom", count: 2 }],
      order: "escort", action: "attacking", targetId: idOf(s, "Raider"),
    });
    s.command({ type: "cancelEscort", ships });
    expect(s.view().ships.find((x) => x.id === guard)).toMatchObject({ order: "none", targetId: null });
    expect(s.view().ships.find((x) => x.id === target)?.order).toBe("move");
  });

  it("shows escort toggles during deployment", () => {
    const s = make(true);
    const guard = idOf(s, "Fighter");
    const ships = [guard];
    s.command({ type: "launchFighters", ships: [] });
    s.command({ type: "escort", ships, target: idOf(s, "Cruiser", 0) });
    expect(s.view().ships.find((x) => x.id === guard)?.order).toBe("escort");
    s.command({ type: "cancelEscort", ships });
    expect(s.view().ships.find((x) => x.id === guard)?.order).toBe("none");
  });

  it("keeps circling a stationary cruiser while nobody fires", () => {
    const centre = { x: 300, y: 300 };
    const cruiser = { ...entry(6, "Cruiser", 1), pos: centre };
    const fighter = { ...entry(6, "Fighter", 1), pos: { x: 320, y: 300 } };
    const s = createBattleSession({
      starName: "Sol", sides: { player: [cruiser, fighter], enemy: [entry(2, "Scout", 1)] },
      rng: seeded(), canRetreat: false, deployment: false, attacker: "player",
    });
    const guard = idOf(s, "Fighter");
    s.command({ type: "escort", ships: [guard], target: idOf(s, "Cruiser") });
    let previous = 0;
    let rotation = 0;
    for (let i = 0; i < 1200; i++) {
      const ship = s.step(1).ships.find((x) => x.id === guard)!;
      expect(ship.speed).toBeGreaterThan(0);
      const angle = Math.atan2(ship.pos.y - centre.y, ship.pos.x - centre.x);
      const change = angle - previous;
      rotation += Math.atan2(Math.sin(change), Math.cos(change));
      previous = angle;
    }
    expect(Math.abs(rotation)).toBeGreaterThan(4 * Math.PI);
  });

  it("escort follows a friendly ship", () => {
    const s = make(true);
    const guard = idOf(s, "Fighter");
    const charge = idOf(s, "Cruiser", 0);
    s.command({ type: "launchFighters", ships: [] });
    s.command({ type: "move", ships: [guard], to: { x: 50, y: 50 } });
    s.command({ type: "move", ships: [charge], to: { x: 600, y: 500 } });
    s.command({ type: "start" });
    s.command({ type: "escort", ships: [guard], target: charge });
    const d0 = Math.hypot(
      ...(["x", "y"] as const).map(
        (k) => s.view().ships.find((x) => x.id === guard)!.pos[k] - s.view().ships.find((x) => x.id === charge)!.pos[k],
      ),
    );
    s.step(300);
    const v = s.view();
    const d1 = Math.hypot(
      ...(["x", "y"] as const).map(
        (k) => v.ships.find((x) => x.id === guard)!.pos[k] - v.ships.find((x) => x.id === charge)!.pos[k],
      ),
    );
    expect(d1).toBeLessThan(d0);
  });
});

describe("order queue", () => {
  const posOf = (s: BattleSession, id: number) => s.view().ships.find((x) => x.id === id)!;
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 3;
  it("flies to the clicked copy past the nearer waypoint and repeats in the same direction", () => {
    const s = make(false);
    const c = idOf(s, "Cruiser", 0);
    const start = posOf(s, c).pos;
    const to = { x: start.x + 500, y: start.y };
    s.command({ type: "move", ships: [c], to, origins: { [c]: start } });
    s.command({ type: "continueStraight", ships: [c] });
    expect(posOf(s, c).moveDelta?.x).toBe(500);
    for (let i = 0; i < 1500 && posOf(s, c).moveDelta!.x <= 500; i++) {
      s.step(1);
    }
    expect(posOf(s, c).moveDelta?.x).toBeGreaterThan(500);
    expect(near(posOf(s, c).pos, { ...to, x: to.x % s.view().arena.width })).toBe(true);
  });
  it("repeats the original displacement only after arrival and stays enabled through hold", () => {
    const s = make(false);
    const c = idOf(s, "Cruiser", 1);
    const start = posOf(s, c).pos;
    const point = (n: number) => ({ x: start.x + 100 * n, y: start.y + 20 * n });
    s.command({ type: "move", ships: [c], to: point(1) });
    s.step(2);
    s.command({ type: "continueStraight", ships: [c] });
    expect(posOf(s, c)).toMatchObject({ destination: point(1), continueStraight: true });
    for (const n of [2, 3]) {
      for (let i = 0; i < 400 && posOf(s, c).destination?.x !== point(n).x; i++) {
        s.step(1);
      }
      expect(posOf(s, c)).toMatchObject({ destination: point(n), action: "moving" });
    }
    s.command({ type: "hold", ships: [c] });
    expect(posOf(s, c)).toMatchObject({ order: "hold", continueStraight: true });
  });
  it("applies S to future moves and synchronizes mixed selections", () => {
    const s = make(false);
    const ships = [idOf(s, "Cruiser"), idOf(s, "Cruiser", 1)];
    s.command({ type: "continueStraight", ships: [ships[0]] });
    s.command({ type: "continueStraight", ships });
    s.command({ type: "matchSpeed", ships });
    s.command({ type: "move", ships, to: { x: 400, y: 200 } });
    expect(ships.map((id) => posOf(s, id).continueStraight)).toEqual([true, true]);
    expect(ships.map((id) => posOf(s, id).autonomy)).toEqual(["on-command", "on-command"]);
    s.command({ type: "continueStraight", ships });
    expect(ships.map((id) => posOf(s, id).continueStraight)).toEqual([false, false]);
  });
  it("a pushed move goes first, then the ship resumes the order it had", () => {
    const s = make(false);
    const c = idOf(s, "Cruiser", 1);
    s.command({ type: "move", ships: [c], to: { x: 700, y: 300 } });
    s.command({ type: "continueStraight", ships: [c] });
    s.command({ type: "move", ships: [c], to: { x: 300, y: 500 }, push: true });
    let reached = false;
    for (let i = 0; i < 400 && !reached; i++) {
      s.step(1);
      reached = near(posOf(s, c).pos, { x: 300, y: 500 });
    }
    expect(reached).toBe(true);
    expect(posOf(s, c).continueStraight).toBe(true);
    s.command({ type: "continueStraight", ships: [c] });
    expect(posOf(s, c).continueStraight).toBe(false);
    reached = false; // then it gets to the first move's point (after which it may go off to fight by itself)
    for (let i = 0; i < 400 && !reached; i++) {
      s.step(1);
      reached = near(posOf(s, c).pos, { x: 700, y: 300 });
    }
    expect(reached).toBe(true);
  });
  it("a pushed attack takes the place of the current order, which waits behind it", () => {
    const s = make(false);
    const c = idOf(s, "Cruiser", 1);
    s.command({ type: "move", ships: [c], to: { x: 700, y: 300 } });
    s.command({ type: "attack", ships: [c], target: idOf(s, "Raider"), push: true });
    s.step(1);
    expect(posOf(s, c).order).toBe("attack");
  });
  it("a plain order drops the queued ones", () => {
    const s = make(false);
    const c = idOf(s, "Cruiser", 1);
    s.command({ type: "move", ships: [c], to: { x: 700, y: 300 } });
    s.command({ type: "move", ships: [c], to: { x: 300, y: 500 }, push: true });
    s.command({ type: "move", ships: [c], to: { x: 400, y: 400 } });
    s.step(600);
    expect(near(posOf(s, c).pos, { x: 400, y: 400 })).toBe(true);
    expect(posOf(s, c).order).toBe("none");
  });
});

describe("formation shapes (004773f0)", () => {
  it("front alternates left and right with growing offsets", () => {
    expect(formationOffsets("front", 4, 10).map((o) => o.y)).toEqual([10, -15, 20, -25]);
  });
  it("hammer ranks grow, wedge ranks shrink, phalanx is rectangular", () => {
    const rankSizes = (f: BattleFormation, n: number) => {
      const counts = new Map<number, number>();
      for (const o of formationOffsets(f, n, 10)) {
        counts.set(o.x, (counts.get(o.x) ?? 0) + 1);
      }
      return [...counts.entries()].sort((a, b) => b[0] - a[0]).map(([, c]) => c);
    };
    const hammer = rankSizes("hammer", 12);
    expect(hammer[0]).toBeLessThan(hammer[1]);
    const wedge = rankSizes("wedge", 12);
    expect(wedge[0]).toBeGreaterThan(wedge[wedge.length - 1]);
    for (const f of ["phalanx", "reinforcedPhalanx", "tripleHammer", "scatter"] as const) {
      expect(formationOffsets(f, 9, 10)).toHaveLength(9);
    }
  });
});
