import { describe, expect, it } from "vitest";
import { switchFleetsToNewDesigns } from "../../../../src/game/engine/ai/designrenewal";
import { designIndex } from "../../../../src/game/engine/ai/designs";
import {} from "../../../../src/game/engine/ai/model";
import type { Fleet, ShipDesign, ShipGroup } from "../../../../src/game/engine/ai/model";

const design = (
  id: number,
  health: number,
  hangarLimit: number,
  refs: number,
): ShipDesign => ({
  id,
  health,
  hangarLimit,
  refs,
  invasionModules: 0,
  shipClass: 2,
  attack: 1,
  defence: 1,
  name: `d${id}`,
  capacity: 1,
  costs: [0, 0, 0, 0, 0],
  sizeIndex: 0,
});
const group = (
  d: ShipDesign,
  count: number,
  loaded: number,
  kind = 4,
  children: ShipGroup[] = [],
): ShipGroup => ({
  kind,
  state: 0,
  target: null,
  design: d,
  count,
  modules: 0,
  loaded,
  children,
});
const fleet = (
  owner: number,
  groups: ShipGroup[],
  over: Partial<Fleet> = {},
): Fleet => ({
  id: 1,
  name: "f",
  groups,
  star: null,
  dest: null,
  route: [],
  progress: 0,
  hopLength: 0,
  owner,
  owners: new Set([owner]),
  ...over,
});

describe("switchFleetsToNewDesigns (00496250)", () => {
  const race = 3;
  const setup = () => {
    const oldD = design(1, 10, 40, 2);
    const newD = design(2, 6, 20, 0);
    const designs: (ShipDesign | null)[] = Array(9 * 42).fill(null);
    designs[designIndex(race, 4, 1)] = newD; // the renewed slot already holds the replacement
    const child = group(oldD, 9, 0);
    const top = group(oldD, 10, 35, 4, [child]);
    const other = group(oldD, 10, 0, 5); // other design type: untouched
    const g = {
      player: 0,
      designs,
      fleets: [fleet(race, [top, other])],
    } as never;
    return { g, oldD, newD, top, child, other };
  };
  it("moves idle groups of the type to the new design: health, hangar clamp, reference counts", () => {
    const { g, oldD, newD, top, child, other } = setup();
    switchFleetsToNewDesigns(g, race, 4, [null, oldD]);
    expect(top.design).toBe(newD);
    expect(top.count).toBe(6); // top-level group takes the new health
    expect(top.loaded).toBe(20); // clamped to the hangar limit
    expect(child.design).toBe(newD);
    expect(child.count).toBe(6); // child: min(count, health)
    expect(newD.refs).toBe(2);
    expect(oldD.refs).toBe(0);
    expect(other.design).toBe(oldD);
  });
  it("leaves moving fleets, fleets seen by the player and the player's own fleets alone", () => {
    for (const [mutate, r] of [
      [
        (f: Fleet) => {
          f.route = [{} as never];
        },
        race,
      ],
      [
        (f: Fleet) => {
          f.owners.add(0);
        },
        race,
      ],
      [() => undefined, 0],
    ] as const) {
      const { g, oldD, top } = setup();
      mutate((g as unknown as { fleets: Fleet[] }).fleets[0]);
      switchFleetsToNewDesigns(g, r, 4, [null, oldD]);
      expect(top.design).toBe(oldD);
    }
  });
});
