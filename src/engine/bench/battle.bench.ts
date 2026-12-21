// Tactical battle speed benchmarks, to catch slowdowns: `npm run bench`. A battle of 3000 ships (1500 a side, with carriers and their fighters),
// set up from the same side lists and the same random seed every time, so each sample plays the same fight.
import { bench, describe } from "vitest";
import { createBattleSession } from "../battle/session";
import type { BattleSides, SideEntry } from "../battle/sides";
import type { DesignCombat, WeaponMount } from "../battle/combat";
import type { BattleSession } from "../battle/types";
import type { Fleet, ShipDesign, ShipGroup } from "../ai/model";

const SHIPS_A_SIDE = 1500;
const SAMPLES = 5;
const OPTIONS = { iterations: SAMPLES, time: 0, warmupIterations: 1, warmupTime: 0 };

// Rockets (heavy hits) are kind 100, beams (fast shots) kind 0, the rest kind 1.
const weaponKindOf = (damage: number, speed: number): number => {
  if (damage >= 20) {
    return 100;
  }
  return speed >= 1000 ? 0 : 1;
};

const mount = (damage: number, range: number, speed: number, reload: number, count = 1): WeaponMount => ({
  hullSlot: 0,
  damage,
  damage2: 0,
  range,
  range2: 0,
  speed,
  reload,
  count,
  arcA: 0,
  arcB: 0,
  weaponKind: weaponKindOf(damage, speed),
});
const LASER = mount(3, 600, 20, 40, 2);
const ROCKET = mount(30, 700, 25, 250);
const BEAM = mount(2, 600, 3000, 15);

const design = (name: string, sizeIndex: number, health: number, shield: number, mounts: WeaponMount[]): ShipDesign => {
  const combat: DesignCombat = { hullPoints: 300, armour: 5, shield, shieldInterval: 40, shieldReload: 1, shieldPass: 0.5, speed: 3, mounts };
  return {
    id: 1,
    invasionModules: 0,
    health,
    shipClass: 2,
    sizeIndex,
    attack: 1,
    defence: 1,
    name,
    capacity: 1,
    costs: [0, 0, 0, 0, 0],
    range: 5,
    combat,
  } as ShipDesign;
};

/** One side: every 10th entry a carrier with two fighter stacks in its hangar, the rest cruisers and frigates. */
const sideOf = (owner: number): SideEntry[] => {
  const fleet = { owner } as Fleet;
  const cruiser = design("Cruiser", 6, 60, 40, [LASER, ROCKET, BEAM]);
  const frigate = design("Frigate", 2, 20, 0, [LASER]);
  const carrier = design("Carrier", 7, 80, 60, [BEAM]);
  const fighter = design("Fighter", 0, 5, 0, [LASER]);
  const out: SideEntry[] = [];
  while (out.length < SHIPS_A_SIDE) {
    const i = out.length;
    if (i % 10 === 0 && out.length + 3 <= SHIPS_A_SIDE) {
      const children = [0, 1].map(() => ({ design: fighter, count: 3, children: [] }) as unknown as ShipGroup);
      const group = { design: carrier, count: 1, children } as unknown as ShipGroup;
      out.push({ group, fleet, design: carrier, count: 1, carrier: null, canRetreat: true });
      for (const child of children) {
        out.push({ group: child, fleet, design: fighter, count: 3, carrier: group, canRetreat: false });
      }
    } else {
      const d = i % 3 === 0 ? cruiser : frigate;
      const group = { design: d, count: 2, children: [] } as unknown as ShipGroup;
      out.push({ group, fleet, design: d, count: 2, carrier: null, canRetreat: true });
    }
  }
  return out;
};

const SIDES: BattleSides = { player: sideOf(6), enemy: sideOf(2) };

const newBattle = (): BattleSession => {
  let seed = 7;
  const rng = () => (seed = (seed * 1103515245 + 12345) & 0x7fff);
  return createBattleSession({ starName: "Bench", sides: SIDES, rng, canRetreat: true });
};

/** A bench that runs `run` on a fresh battle each sample (the battles are made before the timed runs). */
const onBattle = (name: string, run: (s: BattleSession) => void) => {
  let ready: BattleSession[] = [];
  bench(name, () => run(ready.pop() ?? newBattle()), {
    ...OPTIONS,
    setup: () => {
      ready = Array.from({ length: SAMPLES + 1 }, newBattle);
    },
  });
};

describe(`battle of ${2 * SHIPS_A_SIDE} ships`, () => {
  bench("set up", () => void newBattle(), OPTIONS);
  // the screen asks for a view every frame: one tick per call
  onBattle("100 ticks, a view each tick", (s) => {
    for (let i = 0; i < 100; i++) {
      s.step(1);
    }
  });
  onBattle("1000 ticks in one call", (s) => void s.step(1000));
});
