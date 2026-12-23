import { describe, expect, it } from "vitest";
import { createBattleSession } from "../../../../src/game/engine/battle/session";
import type { BattleSides, SideEntry } from "../../../../src/game/engine/battle/sides";
import type { ShipDesign, ShipGroup, Fleet } from "../../../../src/game/engine/ai/model";
import { makeShipDesign, makeShipGroup } from "../../../helpers/ships";

const design = (name: string, combat = true): ShipDesign =>
  makeShipDesign({
    health: 50,
    sizeIndex: 2,
    name,
    capacity: 1,
    range: 5,
    ...(combat
      ? {
          combat: {
            hullPoints: 400,
            armour: 5,
            shield: 20,
            shieldInterval: 4,
            shieldReload: 1,
            shieldPass: 0.5,
            speed: 3,
            mounts: [],
          },
        }
      : {}),
  });
const entry = (
  owner: number,
  name: string,
  count: number,
  canRetreat = false,
  carrier: ShipGroup | null = null,
  children: ShipGroup[] = [],
): SideEntry => {
  const group = makeShipGroup(design(name), { count, children });
  return {
    group,
    fleet: { owner } as Fleet,
    design: group.design,
    count,
    carrier,
    canRetreat,
  };
};
const rng = () => {
  let s = 7;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s & 0x7fff;
  };
};

describe("battle setup (batch a)", () => {
  const carrier = entry(6, "Carrier", 1);
  carrier.group.children = [makeShipGroup(design("Fighter"), { count: 12 })];
  const sides: BattleSides = {
    player: [carrier, entry(6, "Fighter", 12, false, carrier.group), entry(6, "Cruiser", 2, true)],
    enemy: [entry(2, "Raider", 5)],
  };
  const make = (canRetreat = true) => createBattleSession({ starName: "Sol", sides, rng: rng(), canRetreat });

  it("creates one ship per entry with the design's numbers", () => {
    const v = make().view();
    expect(v.ships).toHaveLength(4);
    const cruiser = v.ships.find((s) => s.name === "Cruiser")!;
    expect(cruiser).toMatchObject({
      side: "player",
      race: 6,
      hp: 2,
      maxHp: 50, // health 2 of a 50-health design: one damaged ship
      shield: 20,
      canRetreat: true,
      action: "idle",
    });
    expect(v.sides).toEqual({ player: [6], enemy: [2] });
    expect(v.result).toBeNull();
  });
  it("a new order shows at once while paused: the move destination (the order line) and the order kind, without a sim step", () => {
    const b = make();
    b.command({ type: "start" });
    b.command({ type: "pause", paused: true });
    const id = b.view().ships.find((s) => s.name === "Cruiser")!.id;
    b.command({ type: "move", ships: [id], to: { x: 300, y: 200 } });
    expect(b.view().ships.find((s) => s.id === id)).toMatchObject({ destination: { x: 300, y: 200 }, order: "move" });
    b.command({ type: "hold", ships: [id] });
    expect(b.view().ships.find((s) => s.id === id)).toMatchObject({ destination: null, order: "hold" });
  });
  it("an attack order shows its target at once while paused (the red order line), and a move order clears it", () => {
    const b = make();
    b.command({ type: "start" });
    b.command({ type: "pause", paused: true });
    const id = b.view().ships.find((s) => s.name === "Cruiser")!.id;
    const foe = b.view().ships.find((s) => s.side === "enemy")!.id;
    b.command({ type: "attack", ships: [id], target: foe });
    expect(b.view().ships.find((s) => s.id === id)).toMatchObject({ attackId: foe, destination: null, order: "attack" });
    b.command({ type: "move", ships: [id], to: { x: 300, y: 200 } });
    expect(b.view().ships.find((s) => s.id === id)).toMatchObject({ attackId: null, order: "move" });
  });
  it("starts the attacker in the left half facing right and the defender in the right half facing left (placement.ts)", () => {
    for (const attacker of ["player", "enemy"] as const) {
      const v = createBattleSession({ starName: "Sol", sides, rng: rng(), canRetreat: true, attacker }).view();
      for (const s of v.ships.filter((x) => x.carrierId === null)) {
        const attacks = s.side === attacker;
        expect(s.pos.x).toBeGreaterThanOrEqual(attacks ? 0 : v.arena.width / 2);
        expect(s.pos.x).toBeLessThan(attacks ? v.arena.width / 2 : v.arena.width);
        expect(s.pos.y).toBeGreaterThanOrEqual(0);
        expect(s.pos.y).toBeLessThan(v.arena.height);
        expect(s.facing).toBe(attacks ? 0 : Math.PI);
      }
    }
  });
  it("a defending AI starts with its hangars launched; an attacking one keeps them docked", () => {
    const enemyCarrier = entry(2, "Carrier", 1);
    enemyCarrier.group.children = [makeShipGroup(design("Fighter"), { count: 6 })];
    const withCarrier: BattleSides = {
      player: [entry(6, "Cruiser", 2)],
      enemy: [enemyCarrier, entry(2, "Fighter", 6, false, enemyCarrier.group)],
    };
    const fighter = (attacker: "player" | "enemy") =>
      createBattleSession({ starName: "Sol", sides: withCarrier, rng: rng(), canRetreat: false, attacker })
        .view()
        .ships.find((s) => s.side === "enemy" && s.carrierId !== null)!;
    expect(fighter("player").docked).toBe(false);
    expect(fighter("enemy").docked).toBe(true);
  });
  it("a hangar child names its carrier", () => {
    const v = make().view();
    const fighter = v.ships.find((s) => s.name === "Fighter")!;
    expect(fighter.carrierId).toBe(v.ships.find((s) => s.name === "Carrier")!.id);
  });
  it("selection only takes the player's ships", () => {
    const s = make();
    const v = s.view();
    s.command({ type: "select", ships: [v.ships[0].id, v.ships[3].id] });
    expect(s.view().selected).toEqual([v.ships[0].id]);
  });
  it("retreat: a ship that can retreat turns to the farthest corner and flies off the field gaining speed; the others stay", () => {
    const s = make();
    s.command({ type: "start" });
    s.command({ type: "pause", paused: true });
    const cruiser = () => s.view().ships.find((x) => x.name === "Cruiser")!;
    const from = { ...cruiser().pos };
    s.command({ type: "select", ships: [cruiser().id] });
    s.command({ type: "retreat" });
    expect(cruiser().order).toBe("retreat");
    const { width: W, height: H } = s.view().arena;
    const far = [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: 0, y: H },
      { x: W, y: H },
    ].reduce((a, c) => (Math.hypot(c.x - from.x, c.y - from.y) > Math.hypot(a.x - from.x, a.y - from.y) ? c : a));
    s.command({ type: "pause", paused: false });
    const speeds: number[] = [];
    for (let i = 0; i < 2000 && !cruiser().retreated; i++) {
      s.step(1);
      if (!cruiser().retreated) {
        speeds.push(cruiser().speed);
      }
    }
    expect(cruiser().retreated).toBe(true);
    const off = cruiser().facing - Math.atan2(far.y - from.y, far.x - from.x); // it turned to the heading on its turn radius
    expect(Math.abs(off - 2 * Math.PI * Math.round(off / (2 * Math.PI)))).toBeLessThan(1e-9);
    expect(speeds.length).toBeGreaterThan(2);
    for (let i = 1; i < speeds.length; i++) {
      expect(speeds[i]).toBeGreaterThan(speeds[i - 1]);
    }
    const p = cruiser().pos; // left the field without wrapping
    expect(p.x < 0 || p.y < 0 || p.x > W || p.y > H).toBe(true);
    expect(s.view().ships.find((x) => x.name === "Carrier")!.retreated).toBeFalsy(); // no retreat ability: stays
    expect(s.view().result).toBeNull();
    expect(s.view().selected).toEqual([]); // it left the selection when it left the field
    s.command({ type: "select", ships: [cruiser().id] });
    expect(s.view().selected).toEqual([]); // gone from the field: not selectable
  });
  it("the battle ends with retreated when every ship of the player's side has left, the survivors kept", () => {
    const s = createBattleSession({
      starName: "Sol",
      sides: { player: [entry(6, "Cruiser", 2, true), entry(6, "Scout", 3, true)], enemy: [entry(2, "Raider", 5)] },
      rng: rng(),
      canRetreat: true,
    });
    s.command({ type: "start" });
    s.command({ type: "retreat" });
    expect(s.view().result).toBeNull(); // they fly off first
    const r = s.step(3000).result!;
    expect(r.outcome).toBe("retreated");
    expect(r.playerSurvivors).toEqual(
      expect.arrayContaining([
        { name: "Cruiser", count: 2 },
        { name: "Scout", count: 3 },
      ]),
    );
    expect(s.view().canRetreat).toBe(false);
  });
  it("retreat is ignored when the player has no retreat link", () => {
    const s = make(false);
    s.command({ type: "retreat" });
    expect(s.view().result).toBeNull();
  });

  describe("the opponent retreats", () => {
    const gun = {
      hullSlot: 0,
      damage: 0,
      damage2: 0,
      range: 1,
      range2: 1,
      speed: 10,
      reload: 1000,
      count: 1,
      arcA: 0,
      arcB: 0x40,
      weaponKind: 0,
    };
    const armed = (e: SideEntry, attack: number, pos: { x: number; y: number }): SideEntry => {
      e.design.attack = attack;
      e.design.combat!.mounts = [{ ...gun }] as never;
      e.pos = pos;
      return e;
    };
    const fight = (player: SideEntry[], enemy: SideEntry[]) => {
      const s = createBattleSession({ starName: "Sol", sides: { player, enemy }, rng: rng(), canRetreat: false });
      s.command({ type: "start" });
      return s;
    };

    it("an unarmed opponent ship that can retreat leaves at once; with none left on the field the player has won, it a survivor", () => {
      const s = fight([armed(entry(6, "Cruiser", 2), 1, { x: 100, y: 288 })], [entry(2, "Freighter", 3, true)]);
      s.step(2); // ordered after the first frame, on its way from the next
      expect(s.view().ships.find((x) => x.name === "Freighter")!.order).toBe("retreat");
      const r = s.step(3000).result!;
      expect(r.outcome).toBe("won");
      expect(r.enemySurvivors).toEqual([{ name: "Freighter", count: 3 }]);
    });
    it("an unarmed opponent ship without the range to retreat stays", () => {
      const s = fight([armed(entry(6, "Cruiser", 2), 1, { x: 100, y: 288 })], [entry(2, "Freighter", 3)]);
      s.step(50);
      expect(s.view().ships.find((x) => x.name === "Freighter")!.order).not.toBe("retreat");
    });
    it("after 100 frames an opponent facing hopeless odds sends its ships with no player ship near off the field", () => {
      const s = fight(
        [armed(entry(6, "Cruiser", 2), 1000, { x: 100, y: 288 })],
        [armed(entry(2, "Raider", 2, true), 1, { x: 700, y: 288 })],
      );
      const raider = () => s.view().ships.find((x) => x.name === "Raider")!;
      s.step(100);
      expect(raider().order).not.toBe("retreat");
      s.step(2); // weighed after frame 101, on its way from the next
      expect(raider().order).toBe("retreat");
    });
    it.skip("the odds are weighed every frame after the 100th: the opponent retreats when they turn hopeless later in the fight", () => {
      const cruiser = armed(entry(6, "Cruiser", 2), 1000, { x: 100, y: 288 });
      cruiser.design.combat!.mounts = [{ ...gun, damage: 100, damage2: 100, range: 300, range2: 300, reload: 5 }] as never;
      const hulk = entry(2, "Hulk", 1); // unarmed, no retreat range, as strong as the cruiser: even odds while it lives
      hulk.design.attack = 1000;
      hulk.pos = { x: 600, y: 288 };
      const raider = armed(entry(2, "Raider", 2, true), 1, { x: 700, y: 100 });
      raider.design.combat!.hullPoints = 1e6; // outlives the hulk however the cruiser flies
      const s = fight([cruiser], [hulk, raider]);
      const ship = (name: string) => s.view().ships.find((x) => x.name === name)!;
      let hulkDiedAt = -1;
      for (let i = 0; i < 3000 && ship("Raider").order !== "retreat"; i++) {
        s.step(1);
        if (hulkDiedAt < 0 && ship("Hulk").action === "destroyed") {
          hulkDiedAt = s.view().tick;
        }
      }
      expect(hulkDiedAt).toBeGreaterThan(101);
      expect(ship("Raider").order).toBe("retreat");
    });
    it("even odds: the opponent stays and fights", () => {
      const s = fight(
        [armed(entry(6, "Cruiser", 2), 1, { x: 100, y: 288 })],
        [armed(entry(2, "Raider", 2, true), 1, { x: 700, y: 288 })],
      );
      s.step(200);
      expect(s.view().ships.find((x) => x.name === "Raider")!.order).not.toBe("retreat");
    });
  });
});
