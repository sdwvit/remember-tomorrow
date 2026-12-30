import { describe, expect, it } from "vitest";
import { BATTLE_MS, createBattleSession, STALEMATE_MS } from "../../../../src/game/engine/battle/session";
import type { BattleSides, SideEntry } from "../../../../src/game/engine/battle/sides";
import type { DesignCombat, WeaponMount } from "../../../../src/game/engine/battle/combat";
import type { Fleet } from "../../../../src/game/engine/ai/model";
import { EQUIP_WEAPON, findEquip } from "../../../../src/game/engine/ai/equip";
import { testMount } from "../../../../src/game/engine/battle/weaponDps";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

const laser: WeaponMount = {
  hullSlot: 0,
  damage: 3,
  damage2: 0,
  range: 600,
  range2: 0,
  speed: 20,
  reload: 40,
  count: 2,
  arcA: 0,
  arcB: 0x40, // all round
  weaponKind: 1,
};
const rocket: WeaponMount = {
  hullSlot: 0,
  damage: 30,
  damage2: 0,
  range: 700,
  range2: 0,
  speed: 25,
  reload: 250,
  count: 1,
  arcA: 0,
  arcB: 0x40,
  weaponKind: 100,
};
const beam: WeaponMount = {
  hullSlot: 0,
  damage: 2,
  damage2: 0,
  range: 600,
  range2: 0,
  speed: 3000,
  reload: 15,
  count: 1,
  arcA: 0,
  arcB: 0x40,
  weaponKind: 0,
};

const entry = (
  owner: number,
  name: string,
  count: number,
  mounts: WeaponMount[],
  health = 20,
  shield = 0,
): SideEntry => {
  const combat: DesignCombat = {
    hullPoints: 40,
    armour: 5,
    shield,
    shieldInterval: 40,
    shieldReload: 1,
    shieldPass: 0.5,
    speed: 3,
    mounts,
  };
  const design = makeShipDesign({
    health,
    sizeIndex: 2,
    scannerRange: 10000, // Keep weapon tests within fleet radar coverage.
    name,
    capacity: 1,
    range: 5,
    combat,
  });
  const group = makeShipGroup(design, { count });
  return {
    group,
    fleet: { owner } as Fleet,
    design,
    count,
    carrier: null,
    canRetreat: true,
  };
};
const fight = (player: SideEntry[], enemy: SideEntry[], now?: () => number, roll?: () => number) => {
  let seed = 7;
  const rng = () => (seed = (seed * 1103515245 + 12345) & 0x7fff);
  const sides = { player, enemy: enemy.map((e) => ({ ...e, canRetreat: false })) } as BattleSides; // the opponent has no retreat link here
  return createBattleSession({
    starName: "Test",
    sides,
    rng: roll ?? rng,
    canRetreat: true,
    now,
  });
};

describe("battle sim", () => {
  it.each([false, true])("requires fleet radar to shoot a fighter (scout present %s)", (scout) => {
    const gun = entry(6, "Gun", 1, [laser]);
    gun.design.scannerRange = 0;
    const s = fight(
      [{ ...gun, pos: { x: 100, y: 200 } },
        ...(scout ? [{ ...entry(6, "Scout", 1, []), pos: { x: 180, y: 200 } }] : [])],
      [{ ...entry(2, "Fighter", 1, []), pos: { x: 190, y: 200 } }],
    );
    expect(s.step(1).projectiles.length > 0).toBe(scout);
  });

  it.each([2, 6])("closes inside radar range before firing on a fighter (type %i)", (type) => {
    const gun = entry(6, "Gun", 1, [{ ...laser, range: 2000 }]);
    gun.design.sizeIndex = type;
    gun.design.scannerRange = 250;
    const s = fight(
      [{ ...gun, pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Fighter", 1, []), pos: { x: 220, y: 200 } }],
    );
    expect(s.step(1).projectiles).toHaveLength(0);
    for (let i = 0; i < 300 && !s.view().projectiles.length; i++) {
      s.step(1);
    }
    expect(s.view().projectiles.length).toBeGreaterThan(0);
  });

  it.each([0, 16, 32])("turns a stationary large hull to bring mount %i to bear", (arcA) => {
    const gun = entry(6, "Gun", 1, [{ ...laser, arcA, arcB: 1 }]);
    gun.design.sizeIndex = 6;
    const pos = { x: 200, y: 200 };
    const s = fight(
      [{ ...gun, pos: { ...pos } }],
      [{ ...entry(2, "Target", 1, []), pos: { x: 230, y: 230 } }],
    );
    for (let i = 0; i < 200 && !s.view().projectiles.length; i++) {
      s.step(1);
    }
    expect(s.view().ships[0].pos).toEqual(pos);
    expect(s.view().projectiles.length).toBeGreaterThan(0);
  });

  it.each([0, 1, 2, 3, 4, 9])("moves small craft at design speed inside firing range (type %i)", (type) => {
    const craft = entry(6, "Craft", 1000, [laser]);
    craft.design.sizeIndex = type;
    const s = fight(
      [{ ...craft, pos: { x: 200, y: 200 } }],
      [{ ...entry(2, "Target", 1000, []), pos: { x: 230, y: 200 } }],
    );
    const expected = type < 4 ? 4 * s.view().fieldScale! : 0;
    for (let i = 0; i < 40; i++) {
      const before = s.view().ships[0].pos;
      const ship = s.step(1).ships[0];
      expect(ship.action).toBe("attacking");
      expect(ship.speed).toBeCloseTo(expected);
      expect(Math.hypot(ship.pos.x - before.x, ship.pos.y - before.y)).toBeCloseTo(expected);
    }
  });

  it.each([
    ["Auto blaster", 3],
    ["Antimezon gun", 10],
    ["Auto antimezon gun", 15],
  ] as const)("%s fires independent components from every barrel", (name, components) => {
    const mount = testMount(findEquip(EQUIP_WEAPON, name, 1)!);
    const s = fight(
      [{ ...entry(6, "Gun", 1, [{ ...mount, count: 2 }]), pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Target", 1000, []), pos: { x: 190, y: 200 } }],
    );
    const shots = s.step(1).projectiles;
    expect(new Set(shots.map((p) => p.id)).size).toBe(components * 2);
    expect(shots.every((p) => p.kind === "bolt")).toBe(true);
    if (mount.scatter) {
      const spread = s.step(50).projectiles;
      expect(new Set(spread.map((p) => p.facing)).size).toBeGreaterThan(3);
    }
  });

  it.each([0, 8])("shares volley damage across components and plays each sound once (Damage2 %i)", (damage2) => {
    const mount = {
      ...laser, bolts: 4, damage: 6, damage2, range: 1200, range2: 100, speed: 1000,
      sound: "launch", sound1: "split", count: 2,
    };
    const s = fight(
      [{ ...entry(6, "Gun", 1, [mount]), pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Target", 100, []), pos: { x: 200, y: 200 } }],
    );
    const v = s.step(1);
    expect(v.ships[1].hp).toBe(100 - 2 * (damage2 || mount.damage));
    expect(v.sounds?.map((sound) => sound.name)).toEqual(damage2 ? ["launch", "split"] : ["launch"]);
  });

  it("Bozon kills send two homing bolts to separate survivors", () => {
    const gun = testMount(findEquip(EQUIP_WEAPON, "Bozon gun", 2)!);
    const foe = (x: number, y: number, hp: number) => ({ ...entry(2, "Target", hp, []), pos: { x, y } });
    const s = fight(
      [{ ...entry(6, "Gun", 1, [gun]), pos: { x: 100, y: 200 } }],
      [foe(150, 200, 20), foe(190, 240, 100), foe(190, 160, 100)],
    );
    expect(s.step(240).ships.slice(1).map((ship) => ship.hp)).toEqual([0, 50, 50]);
  });

  it.each([3, 4])("type %i spends one rocket per launch and only large hulls refill", (size) => {
    const gun = entry(6, "Launcher", 1, [{ ...rocket, count: 2, reload: 2, range: 2000, speed: 2000, homing: true, damage: 5 }]);
    gun.design.sizeIndex = size;
    const s = fight(
      [{ ...gun, pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Target", 100, []), pos: { x: 210, y: 200 } }],
    );
    const [shooter, target] = s.view().ships;
    s.command({ type: "attack", ships: [shooter.id], target: target.id });
    expect(s.step(1).ships[1].hp).toBe(target.hp - 5);
    expect(s.step(2).ships[1].hp).toBe(target.hp - 10);
    expect(s.step(29).ships[1].hp).toBe(target.hp - 10);
    expect(s.step(1).ships[1].hp).toBe(target.hp - (size === 4 ? 15 : 10));
  });

  it.each([2, 4])("a type %i shooter hits the first enemy along the bolt's path", (size) => {
    const gun = entry(6, "Gun", 1, [{ ...laser, count: 1, range: 1200, speed: 1000, damage: 10 }]);
    gun.design.sizeIndex = size;
    const at = (e: SideEntry, x: number) => ({ ...e, pos: { x, y: 200 } });
    const s = fight(
      [at(gun, 100), at(entry(6, "Ally", 1, []), 135)],
      [at(entry(2, "Target", 1, []), 250), at(entry(2, "Blocker", 1, []), 185)],
    );
    const [shooter, ally, target, blocker] = s.view().ships;
    s.command({ type: "attack", ships: [shooter.id], target: target.id });
    const v = s.step(1);
    expect(v.ships[0].targetId).toBe(target.id);
    expect(v.ships[3].hp).toBeLessThan(blocker.hp);
    expect(v.ships[1].hp).toBe(ally.hp);
    expect(v.ships[2].hp).toBe(target.hp);
    expect(v.projectiles).toHaveLength(0);
  });

  it.each([2, 4])("a type %i shooter hits the first enemy along the rocket's path", (size) => {
    const gun = entry(6, "Gun", 1, [{ ...rocket, range: 1200, speed: 1000, damage: 10 }]);
    gun.design.sizeIndex = size;
    const at = (e: SideEntry, x: number) => ({ ...e, pos: { x, y: 200 } });
    const s = fight(
      [at(gun, 100), at(entry(6, "Ally", 1, []), 135)],
      [at(entry(2, "Target", 1, []), 250), at(entry(2, "Blocker", 1, []), 185)],
    );
    const [shooter, ally, target, blocker] = s.view().ships;
    s.command({ type: "attack", ships: [shooter.id], target: target.id });
    const v = s.step(1);
    expect(v.ships[0].targetId).toBe(target.id);
    expect.soft(v.ships[3].hp).toBeLessThan(blocker.hp);
    expect.soft(v.ships[1].hp).toBe(ally.hp);
    expect.soft(v.ships[2].hp).toBe(target.hp);
    expect.soft(v.projectiles).toHaveLength(0);
  });

  it.each([true, false])("after a kill only guided rockets turn to the nearer survivor (homing %s)", (homing) => {
    const launcher = entry(6, "Launcher", 1, [
      { ...rocket, homing, speed: 10, range: 3000, reload: 1e6 },
      { ...beam, damage: 1000, range: 3000, reload: 1e6 },
    ]);
    const foe = (x: number, y: number) => ({ ...entry(2, "Target", 1, []), pos: { x, y } });
    const s = fight([{ ...launcher, pos: { x: 100, y: 200 } }], [foe(180, 200), foe(300, 100), foe(220, 280)]);
    const first = s.step(1);
    expect(first.ships[1].hp).toBe(0);
    const shot = first.projectiles.find((p) => p.kind === "rocket")!;
    const later = s.step(10).projectiles.find((p) => p.id === shot.id)!;
    if (homing) {
      expect(later.pos.y).toBeGreaterThan(shot.pos.y + 1);
    } else {
      expect(later.pos.y).toBeCloseTo(shot.pos.y, 1);
    }
  });

  it("a laser claim prevents a same-frame rocket hit before the delayed impact", () => {
    const s = fight(
      [{ ...entry(6, "Launcher", 1, [{ ...rocket, range: 1200, speed: 1000 }]), pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Defender", 1, [{ ...beam, range: 1200 }]), pos: { x: 200, y: 200 } }],
    );
    const hp = s.view().ships[1].hp;
    const first = s.step(1);
    expect(first.projectiles.some((p) => p.kind === "beam")).toBe(true);
    expect(first.ships[1].hp).toBe(hp);
    const next = s.step(1);
    expect(next.projectiles.some((p) => p.kind === "rocket")).toBe(false);
    expect(next.ships[1].hp).toBe(hp);
  });

  it("the next beam targets the ship after the first claims the only rocket this tick", () => {
    const turret = { ...beam, range: 1200 };
    const s = fight(
      [{ ...entry(6, "Launcher", 1, [{ ...rocket, range: 1200, speed: 1000 }]), pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Defender", 1, [turret, turret]), pos: { x: 200, y: 200 } }],
    );
    const [launcher, defender] = s.view().ships;
    const first = s.step(1);
    expect(first.projectiles.filter((p) => p.kind === "beam")).toHaveLength(2);
    expect(first.ships[0].hp).toBeLessThan(launcher.hp);
    expect(first.ships[1].hp).toBe(defender.hp);
  });

  it("a short-range turret does not hide a rocket from a longer-range turret on the same ship", () => {
    const turrets = [{ ...beam, range: 10 }, { ...beam, range: 1200 }];
    const s = fight(
      [{ ...entry(6, "Launcher", 1, [{ ...rocket, range: 1200, speed: 1000 }]), pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Defender", 1, turrets), pos: { x: 200, y: 200 } }],
    );
    const hp = s.view().ships.map((ship) => ship.hp);
    const first = s.step(1);
    expect(first.projectiles.filter((p) => p.kind === "beam")).toHaveLength(1);
    expect(first.ships.map((ship) => ship.hp)).toEqual(hp);
    expect(s.step(1).projectiles.some((p) => p.kind === "rocket")).toBe(false);
  });

  const rocketTurn = (mount: WeaponMount) => {
    const s = fight(
      [{ ...entry(6, "Target", 1, []), pos: { x: 100, y: 200 } }],
      [{ ...entry(2, "Launcher", 1, [{ ...mount, range: 3000, speed: 5 }]), pos: { x: 250, y: 200 } }],
    );
    const first = s.step(1);
    const target = first.ships[0];
    const shot = first.projectiles[0];
    expect(shot?.kind).toBe("rocket");
    s.command({ type: "move", ships: [target.id], to: { x: 100, y: 400 } });
    const second = s.step(1).projectiles[0];
    const later = s.step(90); // Allow the target to cross a native heading boundary.
    expect(later.ships[0].pos.y).toBeGreaterThan(target.pos.y);
    const last = later.projectiles[0];
    expect(second.id).toBe(shot.id);
    expect(last.id).toBe(shot.id);
    const heading = (from: typeof shot, to: typeof shot) =>
      Math.atan2(to.pos.y - from.pos.y, from.pos.x - to.pos.x);
    return heading(second, last) - heading(shot, second);
  };

  it("a rocket without explicit homing keeps its heading when the target moves sideways", () => {
    expect(rocketTurn(rocket)).toBeCloseTo(0, 6);
  });

  it("an explicitly homing rocket turns toward a target moving sideways", () => {
    expect(rocketTurn({ ...rocket, homing: true })).toBeGreaterThan(0.001);
  });

  it.each([
    { kind: "bolt", mount: laser },
    { kind: "rocket", mount: rocket },
  ])("a $kind keeps flying after a faster shot kills its target", ({ kind, mount }) => {
    const gun = entry(6, "Gun", 1, [
      { ...mount, range: 1200, speed: 5 },
      { ...laser, hullSlot: 1, range: 1200, speed: 100, damage: 100 },
    ]);
    gun.design.sizeIndex = 4;
    const at = (e: SideEntry, x: number) => ({ ...e, pos: { x, y: 200 } });
    const s = fight(
      [at(gun, 100)],
      [at(entry(2, "Target", 1, []), 250), at(entry(2, "Survivor", 1, []), 400)],
    );
    const [shooter, target] = s.view().ships;
    s.command({ type: "attack", ships: [shooter.id], target: target.id });
    let view = s.step(1);
    expect(view.ships[1].hp).toBeGreaterThan(0);
    const shot = view.projectiles[0];
    expect(shot.kind).toBe(kind);
    for (let i = 0; i < 10 && view.ships[1].hp > 0; i++) {
      view = s.step(1);
    }
    expect(view.ships[1].hp).toBe(0);
    const nextPosition = () => {
      const projectile = s.step(1).projectiles.find((p) => p.id === shot.id);
      expect(projectile, "the original projectile should still be in flight").toBeDefined();
      return projectile!.pos.x;
    };
    const x = nextPosition();
    expect(nextPosition()).toBeGreaterThan(x);
  });

  it("the stronger side wins and the loser has no ships left", () => {
    const s = fight(
      [entry(6, "Cruiser", 3, [laser, rocket, beam], 60)],
      [entry(2, "Scout", 1, [laser], 10)],
    );
    const v = s.step(6000);
    expect(v.result?.outcome).toBe("won");
    expect(v.result?.enemySurvivors).toEqual([]);
    expect(v.result!.playerSurvivors[0].name).toBe("Cruiser");
    expect(v.ships.find((x) => x.name === "Scout")!.action).toBe("destroyed");
  });
  it("the result reports each ship's fate, shots, damage and kills", () => {
    const v = fight(
      [entry(6, "Cruiser", 3, [laser, rocket, beam], 60)],
      [entry(2, "Scout", 1, [laser], 10)],
    ).step(6000);
    const stats = v.result!.stats!;
    const cruiser = stats.find((x) => x.name === "Cruiser")!,
      scout = stats.find((x) => x.name === "Scout")!;
    expect(scout).toMatchObject({ side: "enemy", start: 1, left: 0, fate: "destroyed", killedBy: cruiser.id });
    expect(scout.taken.hull).toBe(1); // the group's whole health
    expect(cruiser).toMatchObject({ side: "player", start: 1, hull: { start: 60 }, kills: 1 }); // health 3 of a 60-health design: one damaged ship, hull out of 60
    expect(["intact", "damaged"]).toContain(cruiser.fate);
    for (const k of ["beam", "bolt", "rocket"] as const) {
      expect(cruiser.shots[k].hit).toBeLessThanOrEqual(cruiser.shots[k].fired);
    }
    const hits = (x: typeof cruiser) => x.shots.beam.hit + x.shots.bolt.hit + x.shots.rocket.hit;
    expect(hits(cruiser)).toBeGreaterThan(0);
    expect(cruiser.dealt).toEqual(scout.taken);
    expect(scout.dealt).toEqual(cruiser.taken);
  });
  it("the report counts ships as the group's health over the design's health", () => {
    const v = fight(
      [entry(6, "Pair", 120, [laser, rocket, beam], 60)], // two full 60-health ships' worth
      [entry(2, "Scout", 1, [laser], 10)],
    ).step(6000);
    expect(v.result!.stats!.find((x) => x.name === "Pair")).toMatchObject({ start: 2, hull: { start: 120 } });
  });
  it("a design with no speed (a combat satellite: no engines) stays where it was placed", () => {
    const sat = entry(3, "Sat", 30, [laser], 30);
    sat.design.sizeIndex = 9;
    sat.design.combat!.hullPoints = 0; // design +0x44 = 0: no engines
    const s = fight([entry(6, "Cruiser", 3, [laser], 60)], [sat]);
    const at = () => s.step(0).ships.find((x) => x.name === "Sat")!.pos;
    const start = { ...at() };
    s.step(2000);
    expect(at()).toEqual(start);
  });
  it("the weaker player loses", () => {
    const v = fight(
      [entry(6, "Scout", 1, [laser], 10)],
      [entry(2, "Cruiser", 3, [laser, rocket, beam], 60)],
    ).step(6000);
    expect(v.result?.outcome).toBe("lost");
    expect(v.result?.playerSurvivors).toEqual([]);
  });
  it.each([
    [149, 20, 20, 10],
    [150, 20, 10, 20],
    [150, 2, 0, 12],
  ])("resolves a rocket at 50%% bypass with roll %i and shield %i", (roll, shield, left, hp) => {
    const gun = entry(6, "Gun", 1, [{ ...rocket, range: 1200, speed: 1000, damage: 10 }]);
    const target = entry(2, "Target", 20, [], 20, shield);
    const s = fight(
      [{ ...gun, pos: { x: 100, y: 200 } }],
      [{ ...target, pos: { x: 185, y: 200 } }],
      undefined,
      () => roll,
    );
    expect(s.step(1).ships[1]).toMatchObject({ shield: left, hp });
  });
  it("shield absorbs damage before the hull", () => {
    const hullAfter = (shield: number) =>
      fight(
        [entry(6, "Target", 1, [], 1, shield)],
        [entry(2, "Raider", 1, [beam], 10)],
      )
        .step(600)
        .ships.find((x) => x.name === "Target")!;
    expect(hullAfter(0).action).toBe("destroyed");
    expect(hullAfter(1000)).toMatchObject({
      hp: 1,
      action: expect.not.stringMatching("destroyed"),
    });
  });
  it("a design saved before combat carried the shield reload still goes down (its shield does not turn NaN)", () => {
    const target = entry(6, "Target", 1, [], 1, 5);
    delete (target.design.combat as Partial<DesignCombat>).shieldReload;
    const v = fight([target], [entry(2, "Raider", 1, [beam], 10)]).step(600);
    expect(v.ships.find((x) => x.name === "Target")!.action).toBe("destroyed");
  });
  it("a move order sends the ship to the spot and then idles", () => {
    const s = fight(
      [entry(6, "Mover", 1, [], 20)],
      [entry(2, "Far", 1, [], 20)],
    );
    const id = s.view().ships[0].id;
    s.command({ type: "move", ships: [id], to: { x: 300, y: 300 } });
    s.step(2);
    expect(s.view().ships[0].action).toBe("moving");
    s.step(3000);
    const ship = s.view().ships[0];
    expect(Math.hypot(ship.pos.x - 300, ship.pos.y - 300)).toBeLessThan(3);
    expect(ship.action).toBe("idle");
  });
  it("hold keeps a ship in place while it fires at what is in range", () => {
    const s = fight(
      [entry(6, "Gun", 1, [laser], 20)],
      [entry(2, "Target", 1, [], 5)],
    );
    const gun = s.view().ships[0];
    s.command({ type: "hold", ships: [gun.id] });
    const before = { ...gun.pos };
    s.step(50);
    expect(s.view().ships[0].pos).toEqual(before);
  });
  it("hold turns the ship on the spot to its target; wait leaves its facing and drops its target", () => {
    const make = () => fight([entry(6, "Gun", 1, [laser], 20)], [entry(2, "Target", 1, [], 5)]);
    const off = (v: ReturnType<ReturnType<typeof make>["view"]>) => {
      const [gun, foe] = v.ships;
      let d = Math.atan2(foe.pos.y - gun.pos.y, foe.pos.x - gun.pos.x) - gun.facing;
      d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      return Math.abs(d);
    };
    const held = make();
    expect(off(held.view())).toBeGreaterThan(0.1); // it does not face the target at the start
    held.command({ type: "hold", ships: [held.view().ships[0].id] });
    held.step(200);
    expect(off(held.view())).toBeLessThan(1e-6);
    expect(held.view().ships[0].order).toBe("hold");
    const waiting = make();
    const facing = waiting.view().ships[0].facing;
    waiting.command({ type: "wait", ships: [waiting.view().ships[0].id] });
    expect(waiting.view().ships[0].targetId).toBeNull();
    waiting.step(200);
    expect(waiting.view().ships[0].facing).toBe(facing);
    expect(waiting.view().ships[0].order).toBe("wait");
  });
  it("pause stops the sim; no tick cap; 5 real minutes of fighting without damage is a stalemate, paused time not counted", () => {
    let clock = 0;
    const s = fight([entry(6, "A", 1, [], 20)], [entry(2, "B", 1, [], 20)], () => clock);
    s.command({ type: "pause", paused: true });
    clock += BATTLE_MS; // paused: does not count
    expect(s.step(100).tick).toBe(0);
    s.command({ type: "pause", paused: false });
    expect(s.step(70000).result).toBeNull(); // far past the old tick caps
    clock += STALEMATE_MS - 1;
    const v = s.step(10);
    expect(v.result).toBeNull();
    expect(v.timeLeft).toBe(1); // the stalemate clock is the sooner of the two
    clock += 1;
    expect(s.step(1).result?.outcome).toBe("retreated");
  });
  it("small craft with bolts only hit each other (bolts home while no big ship with guns is on the field)", () => {
    const small = (owner: number, name: string, mounts: WeaponMount[]) => {
      const e = entry(owner, name, 1, mounts, 20);
      e.design.sizeIndex = 2;
      return e;
    };
    const v = fight([small(6, "A", [laser])], [small(2, "B", [laser])], () => 0).step(3000);
    expect(v.result?.outcome).toMatch(/won|lost/); // straight bolts: both at full health after 3000 ticks
  });
  it("a fight that keeps doing damage is no stalemate and ends after 20 real minutes", () => {
    let clock = 0;
    const s = fight([entry(6, "A", 1e9, [beam])], [entry(2, "B", 1e9, [beam])], () => clock); // beams always hit, 1e9 hit points each
    let v = s.step(1);
    for (; clock < BATTLE_MS - 1000 && v.result === null; clock += 1000) {
      v = s.step(10); // a real second per step, hits all along
    }
    expect(v.result).toBeNull();
    expect(v.timeLeft).toBe(2000); // the 20-minute cap, not the stalemate clock, is the sooner now
    clock = BATTLE_MS;
    expect(s.step(1).result?.outcome).toBe("retreated");
  });
  it("a beam stays drawn for its native life, and hits leave hit flashes, shield flashes and a death explosion", () => {
    const watch = (health: number, shield: number) => {
      const s = fight([entry(6, "Raider", 1, [beam], 10)], [entry(2, "Target", 1, [], health, shield)]);
      const beams: number[] = [];
      const kinds = new Set<number>();
      for (let i = 0; i < 400 && !s.view().result; i++) {
        const v = s.step(100);
        for (const p of v.projectiles) {
          if (p.kind === "beam") {
            expect(p.life).toBe(5);
            beams.push(p.left!);
          }
        }
        for (const e of v.effects ?? []) {
          kinds.add(e.kind);
          expect(e.age).toBeGreaterThan(0);
        }
        expect(v.fieldScale).toBeGreaterThan(0);
      }
      return { beams, kinds: [...kinds].sort() };
    };
    const bare = watch(3, 0);
    expect(bare.beams.length).toBeGreaterThan(0);
    expect(Math.min(...bare.beams)).toBeGreaterThan(0);
    expect(bare.kinds).toEqual([1, 4]); // small hull hit, explosion
    expect(watch(1, 3).kinds).toContain(2); // shield flash
  });
  it("a ready laser whose turret faces it shoots down a rocket aimed at its ship (native 00457d40 / 00453b50); shots play their weapon's sound, a destroyed ship an explosion", () => {
    const run = (mounts: WeaponMount[]) => {
      const s = fight(
        [entry(6, "Defender", 1, mounts, 1000)],
        [entry(2, "Launcher", 1, [{ ...rocket, damage: 1, sound: "nuke" }], 1000)],
      );
      const names = new Set<string>();
      for (let i = 0; i < 100; i++) {
        for (const x of s.step(100).sounds ?? []) {
          names.add(x.name);
          expect(Number.isFinite(x.pos.x)).toBe(true);
        }
      }
      return { names, hp: s.view().ships.find((x) => x.name === "Defender")!.hp };
    };
    const bare = run([]);
    const guarded = run([{ ...beam, damage: 0, reload: 1, arcB: 0x40, sound: "laser" }]); // all round
    const blind = run([{ ...beam, damage: 0, reload: 1, arcA: 0x20, arcB: 0, sound: "laser" }]); // faces backwards only
    expect([...bare.names].filter((n) => !n.startsWith("expl"))).toEqual(["nuke"]);
    expect(bare.hp).toBe(0);
    expect([...bare.names].some((n) => /^expl\d?$/.test(n))).toBe(true); // a small craft's death: expl3..expl9
    expect(guarded.names).toEqual(new Set(["nuke", "laser"]));
    expect(guarded.hp).toBeGreaterThan(bare.hp); // rockets were shot down before they hit
    expect(blind.hp).toBeLessThan(guarded.hp); // the turret could not face them
  });
  it("a one-damage bolt destroys the first launched rocket even across grid cells", () => {
    const at = (e: SideEntry, x: number) => ({ ...e, pos: { x, y: 200 } });
    const gun = { ...laser, count: 1, damage: 1, halfX: 400, halfY: 100 };
    const s = fight(
      [at(entry(6, "Gun", 1, [gun]), 290)],
      [at(entry(2, "First", 1, [rocket]), 330), at(entry(2, "Second", 1, [rocket]), 310)],
    );
    const remaining = s.step(1).projectiles;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].kind).toBe("rocket");
    expect(remaining[0].pos.x).toBeLessThan(320);
  });

  it("bolts flying through enemy rockets destroy them, 1 damage per rocket (native 0047f9f0)", () => {
    const run = (mounts: WeaponMount[]) => {
      const s = fight([entry(6, "Defender", 1, mounts, 1000)], [entry(2, "Launcher", 1, [{ ...rocket, damage: 1, reload: 20 }], 1e6)]);
      s.step(3000);
      return s.view().ships.find((x) => x.name === "Defender")!.hp;
    };
    expect(run([{ ...laser, damage: 0, count: 1, reload: 2, halfX: 20, halfY: 20 }])).toBeGreaterThan(run([]));
  });
  it("a laser shoots down enemy rockets aimed at another ship of its side (not native)", () => {
    const run = (mounts: WeaponMount[]) => {
      const s = fight(
        [entry(6, "Escort", 1, mounts, 1000), entry(6, "Ward", 3, [], 1000)],
        [entry(2, "Launcher", 1, [{ ...rocket, damage: 5, reload: 20 }], 1e6)],
      );
      s.step(3000);
      return s.view().ships.filter((x) => x.side === "player").reduce((a, x) => a + x.hp, 0);
    };
    expect(run([{ ...beam, damage: 0, reload: 1, range: 1500 }])).toBeGreaterThan(run([]));
  });
  it("an impulse gun with no ship to shoot fires at enemy rockets in range (not native)", () => {
    const run = (mounts: WeaponMount[]) => {
      const s = fight([entry(6, "Defender", 1, mounts, 1000)], [entry(2, "Launcher", 1, [{ ...rocket, damage: 1, reload: 20, range: 3000 }], 1e6)]);
      const v = s.step(20000),
        me = v.result!.stats!.find((x) => x.name === "Defender")!;
      return { fired: me.shots.bolt.fired };
    };
    const guarded = run([{ ...laser, damage: 1, count: 1, reload: 2, range: 300, arcB: 0x40 }]), // the launcher holds beyond its range
      bare = run([]);
    expect(guarded.fired).toBeGreaterThan(0); // every bolt went at a rocket: the launcher was never in reach
    expect(bare.fired).toBe(0);
  });
  it("a warhead coasts at quarter speed then adds an eighth per tick up to its speed cap", () => {
    const mirv = { ...rocket, range: 400, range2: 600, reload: 1e6, warheads: 4 };
    const s = fight([entry(6, "Launcher", 1, [mirv], 1000)], [entry(2, "Target", 3, [], 1000)]);
    const distances: number[] = [];
    let id: number | undefined;
    for (let i = 0; i < 400 && distances.length < 22; i++) {
      const shots = s.step(1).projectiles;
      if (shots.length === 4) {
        id ??= shots[0].id;
      }
      const shot = shots.find((p) => p.id === id);
      const prev = shot?.trail?.[0];
      if (shot && prev) {
        distances.push(Math.hypot(shot.pos.x - prev.x, shot.pos.y - prev.y));
      }
    }
    const top = distances[0] * 4;
    const start = distances.findIndex((d) => d > top * 0.26);
    expect(start).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 7; i++) {
      expect(distances[start + i]).toBeCloseTo(top * Math.min(1, (3 + i) / 8), 6);
    }
  });

  it("a MIRV splits into its warheads at the end of its range, playing Sound1 (native 00465450 / 00465170)", () => {
    const mirv: WeaponMount = { ...rocket, damage: 1, damage2: 1, range: 400, range2: 600, reload: 1e6, warheads: 4, sound1: "amez1" };
    const s = fight([entry(6, "Launcher", 1, [mirv], 1000)], [entry(2, "Target", 3, [], 1000)]);
    let most = 0,
      heard = false;
    for (let i = 0; i < 400; i++) {
      const v = s.step(1);
      heard ||= (v.sounds ?? []).some((x) => x.name === "amez1");
      most = Math.max(most, v.projectiles.filter((p) => p.kind === "rocket").length);
    }
    expect(heard).toBe(true);
    expect(most).toBe(4);
  });
  it("a gun fires at a ship only while its turret can face it", () => {
    const fired = (mount: WeaponMount) => {
      const s = fight([entry(6, "Gunner", 1, [mount], 1000)], [entry(2, "Target", 1, [], 1000)]);
      const ids = new Set<number>();
      for (let i = 0; i < 2000; i++) {
        s.step(1).projectiles.forEach((p) => p.kind === "beam" && ids.add(p.id));
      }
      return ids.size;
    };
    const all = fired({ ...beam, damage: 0 }),
      rear = fired({ ...beam, damage: 0, arcA: 0x20, arcB: 2 }); // a narrow arc facing backwards
    expect(all).toBeGreaterThan(0);
    expect(rear).toBeLessThan(all);
  });
  it("leaves a stationary hull at the point of destruction", () => {
    const s = fight([entry(6, "Raider", 1, [beam], 10)], [entry(2, "Target", 1, [], 3)]);
    const end = s.step(2000);
    const wreck = end.ships.find((ship) => ship.action === "destroyed")!;
    expect(s.step(10).effects?.find((e) => e.kind === 4)?.pos).toEqual(wreck.pos);
  });

  it("keeps the explosion on the coasting hull after the final kill", () => {
    const s = fight([entry(6, "Raider", 1, [beam], 10)], [entry(2, "Target", 1, [{ ...laser, range: 50 }], 1)]);
    const end = s.step(2000);
    const wreck = end.ships.find((ship) => ship.action === "destroyed")!;
    const after = (ticks: number) => {
      const view = s.step(ticks);
      const pos = view.ships.find((ship) => ship.id === wreck.id)!.pos;
      expect(view.effects?.find((e) => e.kind === 4)?.pos).toEqual(pos);
      return pos;
    };
    const first = after(1);
    expect(first).not.toEqual(wreck.pos);
    const stopped = after(16);
    expect(stopped).not.toEqual(first);
    expect(after(3)).toEqual(stopped);
  });

  it("a destroyed ship's explosion is heard the tick after it shows (native 0047a330)", () => {
    const s = fight([entry(6, "Raider", 1, [beam], 10)], [entry(2, "Target", 1, [], 3)]);
    let shown = -1,
      heard = -1;
    for (let i = 0; i < 2000 && heard < 0; i++) {
      const v = s.step(1);
      if (heard < 0 && (v.sounds ?? []).some((x) => /^expl/.test(x.name))) {
        heard = i;
      }
      if (shown < 0 && (v.effects ?? []).some((e) => e.kind === 4)) {
        shown = i;
      }
    }
    expect(shown).toBeGreaterThanOrEqual(0);
    expect(heard).toBe(shown + 1);
  });
});
