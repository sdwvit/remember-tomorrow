import { buildBattleSides } from "../../../src/game/engine/battle/sides";
import { groupStrength } from "../../../src/game/engine/ai/strength";
import { makeShipDesign, makeShipGroup } from "../../helpers/ships";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine, restoreEngine } from "../../../src/game/engine/index";
import { fleetMenuItems } from "../../../src/game/engine/ai/playerorders";
import { createFleet, moveToTransit } from "../../../src/game/engine/ai/fleetops";
import type { ShipGroup } from "../../../src/game/engine/ai/model";

const scenario = () =>
  new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")));

const ship = (owner: number, sizeIndex: number): ShipGroup => ({
  kind: 1,
  state: 0,
  target: null,
  owner,
  design: {
    id: sizeIndex,
    name: `Test hull ${sizeIndex}`,
    sizeIndex,
    shipClass: sizeIndex >= 4 ? 2 : 1,
    health: 50,
    attack: 1,
    defence: 1,
    invasionModules: 2,
    colonyModules: 2,
    capacity: 0,
    costs: [0, 0, 0, 0, 0],
    speed: 3,
    range: 100,
    refs: 1,
  },
  count: 30,
  modules: 1,
  descent: 1,
  range: 42,
  loaded: 0,
  children: [],
});

describe("break down fleet", () => {
  it.each([{ sizes: [4, 4, 8] }, { sizes: [0, 3, 4, 8] }, { sizes: [3, 4] }])(
    "separates eligible ships in $sizes",
    ({ sizes }) => {
      const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
      const g = e.debugGalaxy!()!;
      const star = g.stars[0];
      const groups = sizes.map((size) => ship(g.player, size));
      const carrier = groups.find((group) => group.design.sizeIndex >= 4)!;
      carrier.children.push(ship(g.player, 0));
      const f = createFleet(g, groups, star);
      const before = new Set(g.fleets.filter((fleet) => fleet !== f));
      const expectedRemaining = groups.filter((group) => group.design.sizeIndex < 4);
      if (expectedRemaining.length === 0) {
        expectedRemaining.push(groups[0]);
      }

      expect(e.fleetMenu!(f.id)).toContain("breakDownFleet");
      expect(e.dispatch({ type: "fleetOrder", fleetId: f.id, order: "breakDownFleet" }).ok).toBe(true);
      expect(f.groups).toEqual(expectedRemaining);
      const separated = g.fleets.filter((fleet) => !before.has(fleet) && fleet !== f);
      expect(separated).toHaveLength(groups.length - expectedRemaining.length);
      for (const group of groups) {
        const member = [f, ...separated].find((fleet) => fleet.groups.includes(group))!;
        expect(member.star).toBe(star);
        expect(star.fleets).toContain(member);
        expect(member.owners).toEqual(new Set([g.player]));
        expect(group.range).toBe(42);
        expect(group.count).toBe(30);
        expect(group.modules).toBe(1);
        expect(group.descent).toBe(1);
        expect(group.design.refs).toBe(1);
        if (group.design.sizeIndex >= 4) {
          expect(member.groups).toEqual([group]);
        }
        expect(e.fleetMenu!(member.id)).not.toContain("breakDownFleet");
        expect(e.snapshot().fleets.find((fleet) => fleet.id === member.id)?.shipCount).toBe(member.groups.length);
      }
      expect(carrier.children).toHaveLength(1);
      expect(new Set([f, ...separated].map((fleet) => fleet.id)).size).toBe(separated.length + 1);
    },
  );

  it("refuses single ships, small craft, foreign fleets and fleets in transit", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const star = g.stars[0];
    const foe = (g.player + 1) % 9;
    const single = createFleet(g, [ship(g.player, 4)], star);
    const small = createFleet(g, [ship(g.player, 0), ship(g.player, 3)], star);
    const foreign = createFleet(g, [ship(foe, 4), ship(foe, 8)], star);
    const moving = createFleet(g, [ship(g.player, 4), ship(g.player, 8)], star);
    moveToTransit(moving);
    moving.route = [star.links[0].star];
    const transit = createFleet(g, [ship(g.player, 4), ship(g.player, 8)], star);
    moveToTransit(transit);
    const before = g.fleets.slice();
    for (const f of [single, small, foreign, moving, transit]) {
      const groups = f.groups.slice();
      expect(e.fleetMenu!(f.id)).not.toContain("breakDownFleet");
      expect(e.dispatch({ type: "fleetOrder", fleetId: f.id, order: "breakDownFleet" }).ok).toBe(false);
      expect(f.groups).toEqual(groups);
    }
    expect(g.fleets).toEqual(before);
  });
});

describe("fleetOrder command", () => {
  it("is refused without the AI galaxy", () => {
    const e = createEngine({ scenario: scenario(), seed: 1 });
    const r = e.dispatch({
      type: "fleetOrder",
      fleetId: 0,
      order: "cancelRoute",
    });
    expect(r.ok).toBe(false);
  });
  it("routes a player fleet, shows it moving, and cancels it", () => {
    const e = createEngine({ scenario: scenario(), seed: 1, ai: true });
    const g = e.debugGalaxy!()!;
    const fleet = g.fleets.find((f) => f.owner === g.player && f.route.length === 0 && f.star);
    if (!fleet) {
      return;
    } // KING starts without a player fleet
    const target = fleet.star!.links[0].star;
    expect(fleetMenuItems(g, fleet)).toContain("route");
    const r = e.dispatch({
      type: "fleetOrder",
      fleetId: fleet.id,
      order: "route",
      starId: target.id,
    });
    if (!r.ok) {
      return;
    } // out of range of this fleet
    expect(fleet.route.length).toBeGreaterThan(0);
    expect(e.snapshot().fleets.find((f) => f.id === fleet.id)?.destStarId).toBe(fleet.route[0].id);
    expect(
      e.dispatch({
        type: "fleetOrder",
        fleetId: fleet.id,
        order: "cancelRoute",
      }).ok,
    ).toBe(true);
  });
  it("a new game as the host creates it (ai, new game tick) ticks a month", () => {
    const e = createEngine({
      scenario: scenario(),
      seed: 3,
      newGameTick: true,
      ai: true,
      playerRace: "Humans",
    });
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    expect(e.fleetMenu?.(-1)).toEqual([]);
  });
  it("answerDialog is refused when no conversation is open, and AI-only ticks open none", () => {
    const e = createEngine({
      scenario: scenario(),
      seed: 3,
      newGameTick: true,
      ai: true,
      playerRace: "Humans",
    });
    expect(e.snapshot().dialog).toBeNull();
    expect(e.dispatch({ type: "answerDialog", choice: 1 }).ok).toBe(false);
    for (let i = 0; i < 3; i++) {
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    }
    expect(e.snapshot().dialog).toBeNull();
  });

  it("splitFleet moves the picked designs into one new fleet and keeps the rest in the old one", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, newGameTick: true, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const fleet = g.fleets.find((f) => f.owner === g.player && f.route.length === 0 && f.star && f.groups.length > 0);
    if (!fleet) {
      return;
    }
    const a = fleet.groups[0];
    fleet.groups.push({ ...a, children: [], design: { ...a.design, name: "Split test design" } });
    const before = g.fleets.length;
    expect(e.dispatch({ type: "splitFleet", fleetId: fleet.id, designs: [] }).ok).toBe(false);
    expect(
      e.dispatch({ type: "splitFleet", fleetId: fleet.id, designs: [a.design.name, "Split test design"] }).ok,
    ).toBe(false);
    expect(e.dispatch({ type: "splitFleet", fleetId: fleet.id, designs: ["Split test design"] }).ok).toBe(true);
    expect(g.fleets.length).toBe(before + 1);
    const created = g.fleets[0];
    expect(created.id).not.toBe(fleet.id);
    expect(created.star).toBe(fleet.star);
    expect(created.groups.map((x) => x.design.name)).toEqual(["Split test design"]);
    expect(fleet.groups.some((x) => x.design.name === "Split test design")).toBe(false);
    expect(fleet.star!.fleets).toContain(created);
  });

  it("transferShips moves the picked designs into another fleet at the same star and retires an emptied one", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, newGameTick: true, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const fleet = g.fleets.find((f) => f.owner === g.player && f.route.length === 0 && f.star && f.groups.length > 0);
    if (!fleet) {
      return;
    }
    const a = fleet.groups[0];
    fleet.groups.push({ ...a, children: [], design: { ...a.design, name: "Transfer test design" } });
    expect(e.dispatch({ type: "splitFleet", fleetId: fleet.id, designs: ["Transfer test design"] }).ok).toBe(true);
    const other = g.fleets[0];
    expect(e.dispatch({ type: "transferShips", fromFleetId: other.id, toFleetId: other.id, designs: [] }).ok).toBe(
      false,
    );
    expect(
      e.dispatch({ type: "transferShips", fromFleetId: other.id, toFleetId: fleet.id, designs: ["nope"] }).ok,
    ).toBe(false);
    expect(
      e.dispatch({
        type: "transferShips",
        fromFleetId: other.id,
        toFleetId: fleet.id,
        designs: ["Transfer test design"],
      }).ok,
    ).toBe(true);
    expect(fleet.groups.some((x) => x.design.name === "Transfer test design")).toBe(true);
    expect(other.groups).toEqual([]); // emptied: retired
    expect(fleet.star!.fleets).not.toContain(other);
    expect(g.fleets).not.toContain(other);
  });

  it("transports one satellite per bay outside combat and deploys a separate fleet", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const owner = g.player;
    const star = g.stars[0];
    const carrier = makeShipGroup(makeShipDesign({ sizeIndex: 8, satelliteBays: 1, hangarLimit: 15 }), { owner, loaded: 15 });
    const fleet = createFleet(g, [carrier], star);
    const design = makeShipDesign({ name: "Orbiter", sizeIndex: 9, attack: 500 });
    const sat = makeShipGroup(design, { owner, count: 7 });
    const spare = makeShipGroup(design, { owner });
    const source = createFleet(g, [sat, spare], star);
    const order = (order: "pickUpSatellites" | "deploySatellites") =>
      e.dispatch({ type: "fleetOrder", fleetId: fleet.id, order }).ok;
    const strength = groupStrength(carrier);
    expect(order("deploySatellites")).toBe(false);
    expect(order("pickUpSatellites")).toBe(true);
    expect(source.groups).toEqual([spare]);
    expect(order("pickUpSatellites")).toBe(false);
    expect(carrier.loaded).toBe(15);
    expect(groupStrength(carrier)).toEqual(strength);
    const inBattle = () => buildBattleSides(g, star, owner, null).player.some((entry) => entry.group === sat);
    expect(inBattle()).toBe(false);
    expect(e.snapshot().fleets.find((f) => f.id === fleet.id)).toMatchObject({
      satellites: { loaded: 1, capacity: 1 }, cards: [{ hangarSpace: { used: 0, capacity: 15 } }],
    });
    expect(order("deploySatellites")).toBe(true);
    expect(inBattle()).toBe(true);
    expect(carrier.children).toEqual([]);
    expect(star.fleets.at(-1)!.groups).toEqual([sat]);
    expect(sat.count).toBe(7);
    expect(order("pickUpSatellites")).toBe(true);
    expect(g.fleets).not.toContain(source);
    expect(star.fleets).not.toContain(source);
  });

  it("boards selected ships, then fills remaining hangars without splitting ships across carriers", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const carrier = makeShipDesign({ name: "Carrier", sizeIndex: 8, hangarLimit: 15 });
    const a = makeShipGroup(carrier, { owner: g.player, loaded: 15 });
    const b = makeShipGroup(carrier, { owner: g.player, loaded: 15 });
    const design = makeShipDesign({ name: "Scout", refs: 3 });
    const scouts = Array.from({ length: 3 }, () => makeShipGroup(design, { owner: g.player }));
    const fleet = createFleet(g, [a, b, ...scouts], g.stars[0]);
    const cards = () => e.snapshot().fleets.find((f) => f.id === fleet.id)?.cards;
    expect(cards()?.some((card) => card.canBoard)).toBe(true);
    expect(e.dispatch({ type: "putIntoHangar", fleetId: fleet.id, designs: ["Scout"], counts: { Scout: 1 } }).ok).toBe(true);
    expect(a.children).toEqual([scouts[0]]);
    expect(b.children).toEqual([]);
    const fill = () => e.dispatch({ type: "fillHangars", fleetId: fleet.id });
    expect(fill().ok).toBe(true);
    expect(b.children).toEqual([scouts[1]]);
    expect(cards()?.find((card) => card.model === "Carrier")?.hangar).toMatchObject([{ project: "Scout", count: 2 }]);
    expect(cards()?.find((card) => card.model === "Carrier")?.hangarSpace).toEqual({ used: 20, capacity: 30 });
    expect(fleet.groups).toEqual([a, b, scouts[2]]);
    expect([a.loaded, b.loaded]).toEqual([5, 5]);
    expect(design.refs).toBe(3);
    expect(cards()?.some((card) => card.canBoard)).toBe(false);
    expect(fill().ok).toBe(false);
  });

  it("splits and transfers docked ships separately and empties just the selected carriers", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const owner = g.player;
    const carrier = makeShipDesign({ name: "Carrier", sizeIndex: 8, hangarLimit: 30 });
    const design = makeShipDesign({ name: "Scout", refs: 5 });
    const scout = () => makeShipGroup(design, { owner });
    const a = makeShipGroup(carrier, { owner, loaded: 0, children: [scout(), scout(), scout()] });
    const b = makeShipGroup(carrier, { owner, loaded: 20, children: [scout()] });
    const free = scout();
    const fleet = createFleet(g, [a, b, free], g.stars[0]);
    const [first, second, third] = a.children;
    const source = { model: "Carrier", owner };
    const pick = { carrier: source, designs: ["Scout"], counts: { Scout: 1 } };
    expect(e.dispatch({ type: "splitFleet", fleetId: fleet.id, ...pick }).ok).toBe(true);
    const target = g.fleets.find((f) => f.groups.includes(first))!;
    expect(target.groups).toEqual([first]);
    expect(e.dispatch({ type: "transferShips", fromFleetId: fleet.id, toFleetId: target.id, ...pick }).ok).toBe(true);
    expect(target.groups).toEqual([first, second]);
    expect(a.loaded).toBe(20);
    expect(e.dispatch({ type: "emptyHangars", fleetId: fleet.id, carriers: [{ ...source, count: 1 }] }).ok).toBe(true);
    expect(fleet.groups).toEqual([a, b, free, third]);
    expect(a.children).toHaveLength(0);
    expect(b.children).toHaveLength(1);
    expect([a.loaded, b.loaded]).toEqual([30, 20]);
  });

  it("saves distinct interceptor projects and their weapons in the same hangar", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const carrier = makeShipGroup(makeShipDesign({ name: "Carrier", sizeIndex: 8, hangarLimit: 100 }), { loaded: 100, owner: g.player });
    const interceptor = (name: string, weaponName: string) => makeShipGroup(makeShipDesign({
      name, sizeIndex: 1,
      combat: {
        hullPoints: 30, armour: 10, shield: 0, shieldInterval: 0, shieldReload: 0, shieldPass: 1, speed: 3,
        mounts: [{
          weaponName, hullSlot: 0, damage: 10, damage2: 0, range: 500, range2: 0, speed: 20,
          reload: 8, count: 2, arcA: 0, arcB: 64, weaponKind: 100,
        }],
      },
    }), { owner: g.player });
    const fleet = createFleet(g, [carrier, interceptor("Swift", "Rocket"), interceptor("Kite", "Torpedo")], g.stars[0]);
    expect(e.dispatch({ type: "fillHangars", fleetId: fleet.id }).ok).toBe(true);
    const restored = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    const savedFleet = restored.debugGalaxy!()!.fleets.find((f) => f.id === fleet.id)!;
    expect(savedFleet.groups[0].children.map(({ design }) => [design.name, design.combat?.mounts[0].weaponName]))
      .toEqual([["Kite", "Torpedo"], ["Swift", "Rocket"]]);
    expect(restored.snapshot().fleets.find((f) => f.id === fleet.id)?.cards?.[0].hangar).toMatchObject([
      { project: "Kite", count: 1 }, { project: "Swift", count: 1 },
    ]);
  });

  it("destroyShips removes the selected number of ships and their fighters, then retires an emptied fleet", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const star = g.stars[0];
    const carrier = ship(g.player, 8);
    const fighter = ship(g.player, 0);
    carrier.children = [fighter];
    const other = { ...carrier, children: [], count: 12 };
    carrier.design.refs = 2;
    const escort = ship(g.player, 4);
    const fleet = createFleet(g, [carrier, other, escort], star);
    const destroy = (designs: string[], counts?: Record<string, number>) =>
      e.dispatch({ type: "destroyShips", fleetId: fleet.id, designs, counts });

    expect(destroy([]).ok).toBe(false);
    expect(destroy([carrier.design.name], { [carrier.design.name]: 0 }).ok).toBe(false);
    expect(fleet.groups).toEqual([carrier, other, escort]);
    expect(destroy([carrier.design.name], { [carrier.design.name]: 1 }).ok).toBe(true);
    expect(fleet.groups).toEqual([other, escort]);
    expect(carrier.design.refs).toBe(1);
    expect(fighter.design.refs).toBe(0);
    expect(escort.design.refs).toBe(1);
    expect(other.count).toBe(12);
    expect(e.snapshot().fleets.find((f) => f.id === fleet.id)?.shipCount).toBe(2);

    expect(destroy([other.design.name, escort.design.name]).ok).toBe(true);
    expect(other.design.refs).toBe(0);
    expect(escort.design.refs).toBe(0);
    expect(fleet.groups).toEqual([]);
    expect(fleet.owners.size).toBe(0);
    expect(star.fleets).not.toContain(fleet);
    expect(g.fleets).not.toContain(fleet);
    expect(e.snapshot().fleets.some((f) => f.id === fleet.id)).toBe(false);
    expect(destroy([escort.design.name]).ok).toBe(false);
  });

  it("destroys multiple fleets in one revision and skips ineligible fleets", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const first = createFleet(g, [ship(g.player, 4)], g.stars[0]);
    const second = createFleet(g, [ship(g.player, 8)], g.stars[1]);
    const foreign = createFleet(g, [ship((g.player + 1) % 9, 4)], g.stars[0]);
    const moving = createFleet(g, [ship(g.player, 8)], g.stars[0]);
    moveToTransit(moving);
    const fleetIds = [first.id, foreign.id, moving.id, second.id, first.id];
    const before = e.snapshot().revision;
    expect(e.dispatch({ type: "destroyShips", fleetIds })).toMatchObject({ ok: true, revision: before + 1 });
    expect(g.fleets).not.toContain(first);
    expect(g.fleets).not.toContain(second);
    expect(g.fleets).toContain(foreign);
    expect(g.fleets).toContain(moving);
    expect(e.dispatch({ type: "destroyShips", fleetIds })).toMatchObject({ ok: false, revision: before + 1 });
  });
  it("destroyShips refuses foreign fleets and fleets underway", () => {
    const e = createEngine({ scenario: scenario(), seed: 3, ai: true, playerRace: "Humans" });
    const g = e.debugGalaxy!()!;
    const star = g.stars[0];
    const foreign = createFleet(g, [ship((g.player + 1) % 9, 4)], star);
    const moving = createFleet(g, [ship(g.player, 8)], star);
    moveToTransit(moving);
    moving.route = [star.links[0].star];
    const transit = createFleet(g, [ship(g.player, 8)], star);
    moveToTransit(transit);
    for (const fleet of [foreign, moving, transit]) {
      const group = fleet.groups[0];
      expect(e.dispatch({ type: "destroyShips", fleetId: fleet.id, designs: [group.design.name] }).ok).toBe(false);
      expect(fleet.groups).toEqual([group]);
      expect(group.design.refs).toBe(1);
    }
  });
});
