import { DEFAULT_WEIGHT, isApplied } from "../../../src/game/engine/research";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine, restoreEngine } from "../../../src/game/engine/index";
import type { Command } from "../../../src/game/engine/types";
import { kingEconomy } from "../../helpers/kingEconomy";

const king = readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"));

// Native start states have 0 scientists (no Laboratory). Tests that need scientists build Laboratories (kind -1 cost nodes) on the local planet.
type LabItem = { type: number; costs: [number, number][] | null };
const kingWithLabs = (n: number) => {
  const econ = structuredClone(kingEconomy) as unknown as {
    planets: { index: number; items: LabItem[] }[];
  };
  for (let i = 0; i < n; i++) {
    econ.planets.find((p) => p.index === 25)!.items.push({ type: 6, costs: [[-1, 2]] });
  }
  return econ;
};
/** An engine whose total scientists is exactly `total` (the number of Laboratories is searched; the science modifier is not a round number). */
const labCounts = new Map<number, number>();
const mkWithTotal = (scn: Uint8Array, total: number) => {
  const make = (n: number) =>
    createEngine({
      scenario: scn,
      seed: 1,
      newGameTick: true,
      economy: kingWithLabs(n) as never,
    });
  const known = labCounts.get(total);
  if (known !== undefined) {
    return make(known);
  }
  for (let n = 1; n < 80; n++) {
    const e = make(n);
    if (e.snapshot().research!.scientistsTotal === total) {
      labCounts.set(total, n);
      return e;
    }
  }
  throw new Error("no Laboratory count gives total " + total);
};

describe("engine stub", () => {
  it("snapshot carries the header and seed", () => {
    const s = createEngine({ scenario: king, seed: 7 }).snapshot();
    expect(s).toMatchObject({
      revision: 0,
      seed: 7,
      scenario: { en: "The King On a Hill", races: ["HUMAN"] },
    });
  });
  it("save is JSON-serialisable and restores to the same snapshot", () => {
    const e = createEngine({ scenario: king, seed: 7 });
    const saved = JSON.parse(JSON.stringify(e.save()));
    expect(saved.version).toBe(1);
    expect(restoreEngine(saved).snapshot()).toEqual(e.snapshot());
  });
  it("TheKingOnAHill.SCN gets the bundled economy by itself", () => {
    const e = createEngine({ scenario: king, seed: 1 });
    expect(e.snapshot().planets[0].econ).toBeDefined();
    expect(e.dispatch({ type: "advanceTick" })).toMatchObject({
      ok: true,
      revision: 1,
    });
  });
  it("KING snapshot carries the New-game research state, other scenarios none", () => {
    const r = createEngine({ scenario: king, seed: 1 }).snapshot().research!;
    expect(r.share).toBe(0.5);
    expect(r.disciplines.BIOLOGY).toEqual({ points: 0, scientists: 0 }); // no Laboratory at the start: total 0
    expect(Object.values(r.techs).filter((t) => t.open)).toHaveLength(20);
    expect(createEngine({ scenario: king, seed: 1, economy: false }).snapshot().research).toBeUndefined();
  });
  it("economy:false has no economy: no-economy reject, revision unchanged", () => {
    const other = new Uint8Array([...king, 10]);
    for (const e of [
      createEngine({
        scenario: other,
        seed: 1,
        economy: false,
        extraPlanets: [],
      }),
      createEngine({
        scenario: king,
        seed: 1,
        economy: false,
        extraPlanets: [],
      }),
    ]) {
      expect(e.snapshot().planets.every((p) => p.econ === undefined)).toBe(true);
      expect(e.dispatch({ type: "tickOutput", planetId: 0 })).toMatchObject({
        ok: false,
        revision: 0,
        error: { code: "no-economy" },
      });
      expect(e.dispatch({ type: "setScientistShare", share: 0.5 })).toMatchObject({
        ok: false,
        error: { code: "no-economy" },
      });
      // advanceTick only moves the calendar: one month, no planets, no research; the log replays on restore
      const d0 = e.snapshot().date;
      expect(e.dispatch({ type: "advanceTick" })).toMatchObject({
        ok: true,
        revision: 1,
        effects: [{ type: "economyTick", planetIds: [] }],
      });
      for (let i = 0; i < 49; i++) {
        e.dispatch({ type: "advanceTick" });
      }
      expect(e.snapshot().date.tick).toBe(d0.tick + 500);
      expect(e.snapshot().planets.every((p) => p.econ === undefined)).toBe(true);
      expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
    }
  });
});

describe("start economy of a scenario without a native dump (PEPTIDE)", () => {
  const peptide = new Uint8Array(
    readFileSync(new URL("../../../public/json/scenarios/Polypeptide.scn.json", import.meta.url)),
  );
  it("every planet has an economy, the chosen race owns its planet, ticks run, save/restore regenerates", () => {
    const e = createEngine({
      scenario: peptide,
      seed: 7,
      playerRace: "Sharatars",
      newGameTick: true,
    });
    const s = e.snapshot();
    expect(s.planets.length).toBeGreaterThan(600);
    expect(s.planets.every((p) => p.econ !== undefined)).toBe(true);
    const own = s.planets.filter((p) => p.econ?.empire === 0); // Sharatars
    expect(own).toHaveLength(1);
    expect(own[0].econ?.queue.length).toBeGreaterThan(0);
    expect(s.planets.filter((p) => p.econ?.empire === 9).length).toBe(s.planets.length - 9); // one planet per empire
    expect(e.dispatch({ type: "advanceTick" })).toMatchObject({ ok: true });
    expect(e.dispatch({ type: "advanceTick" })).toMatchObject({ ok: true });
    const saved = JSON.parse(JSON.stringify(e.save()));
    expect(saved.economy).toBeUndefined();
    expect(saved.playerRace).toBe("Sharatars");
    expect(restoreEngine(saved).snapshot()).toEqual(e.snapshot());
    // same seed and race: same start; another seed: another neutral world
    expect(
      createEngine({
        scenario: peptide,
        seed: 7,
        playerRace: "Sharatars",
        newGameTick: true,
      }).snapshot(),
    ).toEqual(s);
  });
});

it("snapshot lists the stars and planets of TheKingOnAHill.SCN", () => {
  const e = createEngine({
    scenario: new Uint8Array(
      readFileSync(new URL("../../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url)),
    ),
    seed: 1,
  });
  const s = e.snapshot();
  expect(s.stars).toHaveLength(41);
  expect(s.planets).toHaveLength(50);
  expect(s.planets[0]).toMatchObject({ id: 0, starId: 0 });
  expect(s.stars[0].planetIds).toEqual([0]);
});

describe("fleets", () => {
  it("exposes fleets in the snapshot and keeps them across save/restore", async () => {
    const { readFileSync } = await import("node:fs");
    const scn = new Uint8Array(
      readFileSync(new URL("../../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url)),
    );
    const fleets = [
      { owner: 6, starId: 0, ships: [{ class: 1, count: 3 }] },
      {
        owner: 2,
        starId: null,
        fromStarId: 0,
        destStarId: 1,
        progress: 0.5,
        ships: [
          { class: 0, count: 2 },
          { class: 4, count: 1 },
        ],
      },
    ];
    const e = createEngine({ scenario: scn, seed: 1, fleets });
    const f = e.snapshot().fleets;
    expect(f).toHaveLength(2);
    expect(f[0].shipCount).toBe(3);
    expect(f[1].shipCount).toBe(3);
    const s = e.snapshot().stars;
    expect(f[1].x).toBeCloseTo((s[0].x + s[1].x) / 2);
    expect(restoreEngine(e.save()).snapshot().fleets).toEqual(f);
  });
});

describe("applied quota bars sum to 100% (setTechShare)", () => {
  it("moving one bar redistributes the other open ones; closed techs take no share; production uses only the ratios; replay equal", () => {
    const e = createEngine({ scenario: king, seed: 1 });
    const open = () => Object.entries(e.snapshot().research!.techs).filter(([id, t]) => t.open && isApplied(id));
    const sum = () => open().reduce((a, [, t]) => a + t.weight, 0);
    const [first, second] = open().map(([id]) => id);
    expect(e.dispatch({ type: "setTechShare", techId: first, share: 0.4 }).ok).toBe(true);
    const total = DEFAULT_WEIGHT * open().length; // each open tech counts DEFAULT_WEIGHT, equal shares are the start weights
    expect(sum()).toBe(total);
    expect(e.snapshot().research!.techs[first].weight).toBe(0.4 * total);
    expect(e.dispatch({ type: "setTechShare", techId: second, share: 0.1 }).ok).toBe(true);
    expect(sum()).toBe(total);
    const n = e.commandLog!().length;
    e.dispatch({ type: "setTechShare", techId: second, share: 0.2 }); // a drag coalesces
    expect(e.commandLog!().length).toBe(n);
    expect(e.snapshot().research!.techs[second].weight).toBe(0.2 * total);
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot().research).toEqual(e.snapshot().research);
    const closed = Object.entries(e.snapshot().research!.techs).find(([id, t]) => !t.open && isApplied(id))?.[0];
    if (closed) {
      expect(e.dispatch({ type: "setTechShare", techId: closed, share: 0.5 }).ok).toBe(false);
    }
    expect(e.dispatch({ type: "setTechShare", techId: "NOPE", share: 0.5 }).ok).toBe(false);
    expect(e.dispatch({ type: "setTechShare", techId: first, share: 2 }).ok).toBe(false);
  });
});

describe("research commands", () => {
  it("set share, weight and lock; replay on restore; reject bad input", () => {
    const e = createEngine({ scenario: king, seed: 1 });
    expect(e.dispatch({ type: "setScientistShare", share: 0.25 }).ok).toBe(true);
    expect(e.dispatch({ type: "setTechWeight", techId: "MINIM", weight: 5 }).ok).toBe(true);
    expect(e.dispatch({ type: "setTechLock", index: 2, locked: true }).ok).toBe(true);
    const r = e.snapshot().research!;
    expect([r.share, r.techs.MINIM.weight, r.locks]).toEqual([0.25, 5, [false, false, true, false]]);
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot().research).toEqual(r);
    const rev = e.snapshot().revision;
    const code = (c: Parameters<typeof e.dispatch>[0]) => {
      const x = e.dispatch(c);
      return x.ok ? "ok" : x.error.code;
    };
    expect(code({ type: "setScientistShare", share: 1.5 })).toBe("invalid-command");
    expect(code({ type: "setTechWeight", techId: "MINIM", weight: 21 })).toBe("invalid-command");
    expect(code({ type: "setTechWeight", techId: "NOPE", weight: 1 })).toBe("unknown-entity");
    expect(code({ type: "setTechLock", index: 4, locked: true })).toBe("invalid-command");
    expect(e.snapshot().revision).toBe(rev);
    expect(code.call(null, { type: "setScientistShare", share: 0.5 })).toBe("ok");
    const off = createEngine({ scenario: king, seed: 1, economy: false });
    expect(off.dispatch({ type: "setScientistShare", share: 0.5 })).toMatchObject({
      ok: false,
      error: { code: "no-economy" },
    });
  });
});

describe("clock", () => {
  it("starts paused at step 3, sets pause and speed, replays on restore, rejects bad steps", () => {
    const e = createEngine({ scenario: king, seed: 1 });
    expect(e.snapshot().clock).toEqual({
      paused: true,
      speed: 3,
      ticksPerSecond: 180 / 11,
    }); // native: 180 counter units a second, a fire every 10 + 1 units
    expect(e.dispatch({ type: "setPaused", paused: false }).ok).toBe(true);
    expect(e.dispatch({ type: "setSpeed", step: 7 }).ok).toBe(true);
    const c = e.snapshot().clock;
    expect(c).toEqual({ paused: false, speed: 7, ticksPerSecond: 90 });
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot().clock).toEqual(c);
    expect(e.dispatch({ type: "setSpeed", step: 8 })).toMatchObject({
      ok: false,
      error: { code: "invalid-command" },
    });
  });
});

describe("discipline bars (native FUN_0048de90 rules)", () => {
  const king = new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")));
  const mk = () => mkWithTotal(king, 20);
  const R = (e: ReturnType<typeof mk>) => e.snapshot().research!;
  const sci = (e: ReturnType<typeof mk>) =>
    (["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"] as const).map((d) => R(e).disciplines[d].scientists);
  const v = (e: ReturnType<typeof mk>) => R(e).disciplineShares!.map((x) => Math.round(x * 10000));
  const core = (e: ReturnType<typeof mk>) => Math.round(R(e).share * R(e).scientistsTotal!);
  it("starts from the KING scientists: bars sum to 10000, scientists sum to core", () => {
    const e = mk();
    expect(v(e).reduce((a, b) => a + b, 0)).toBe(10000);
    expect(sci(e)).toEqual([3, 3, 2, 2]);
    expect(core(e)).toBe(10);
  });
  it("one bar change recalculates the other three and the scientists still sum to core", () => {
    const e = mk();
    const before = sci(e);
    expect(e.dispatch({ type: "setDisciplineShare", index: 0, share: 0.7 }).ok).toBe(true);
    expect(v(e)[0]).toBe(7000);
    expect(v(e).reduce((a, b) => a + b, 0)).toBe(10000);
    const after = sci(e);
    expect(after[0]).toBe(7); // floor(7000*10/10000) = 7 (the equal start bars leave no rounding remainder)
    expect(after.slice(1)).not.toEqual(before.slice(1));
    expect(after.reduce((a, b) => a + b, 0)).toBe(core(e));
    expect(R(e).techs.BIOLOGY.scientists).toBe(7);
  });
  it("first unlocked other bar gets the remainder, the others scale in proportion", () => {
    const e = mk(); // 2500 2500 2500 2500 -> bar 3 to 9990: rest 10
    e.dispatch({ type: "setDisciplineShare", index: 3, share: 0.999 });
    expect(v(e)[3]).toBe(9990);
    expect(v(e).slice(0, 3)).toEqual([4, 3, 3]); // bars 1,2 scale 2500:2500 of the rest 10, bar 0 (first unlocked) gets the remainder
    expect(v(e).reduce((a, b) => a + b, 0)).toBe(10000);
  });
  it("locked bars are untouched and cap the dragged bar", () => {
    const e = mk();
    e.dispatch({ type: "setTechLock", index: 1, locked: true });
    e.dispatch({ type: "setTechLock", index: 2, locked: true });
    e.dispatch({ type: "setDisciplineShare", index: 0, share: 1 });
    expect(v(e)).toEqual([4999, 2500, 2500, 1]);
    e.dispatch({ type: "setTechLock", index: 3, locked: true });
    e.dispatch({ type: "setDisciplineShare", index: 0, share: 0.1 }); // everything else locked: the bar holds the rest
    expect(v(e)).toEqual([4999, 2500, 2500, 1]);
    expect(v(e)[0]).toBe(4999);
    expect(v(e)[1]).toBe(2500);
  });
  it("the minimum of 1 for the other bars", () => {
    const e = mk();
    e.dispatch({ type: "setDisciplineShare", index: 3, share: 0.9999 });
    expect(v(e)[1]).toBe(1);
    expect(v(e)[2]).toBe(1);
    expect(v(e)).toEqual([1, 1, 1, 9997]); // the dragged bar is capped so the others keep 1 each
  });
  it("on every snapshot the four scientist counts add up to the core and the four bars to 100%", () => {
    const check = (e: ReturnType<typeof mk>) => {
      expect(sci(e).reduce((a, b) => a + b, 0)).toBe(core(e));
      expect(v(e).reduce((a, b) => a + b, 0)).toBe(10000);
      (["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"] as const).forEach((d) =>
        expect(R(e).techs[d].scientists).toBe(R(e).disciplines[d].scientists),
      );
    };
    const e = mk();
    check(e);
    const cmds: Command[] = [];
    for (const share of [0, 0.13, 0.5, 0.77, 1]) {
      cmds.push({ type: "setScientistShare", share });
    }
    for (const i of [0, 1, 2, 3]) {
      for (const share of [0, 0.01, 0.333, 0.5, 0.9, 1]) {
        cmds.push({ type: "setDisciplineShare", index: i, share });
      }
    }
    for (const lockSet of [[0], [1, 2], [0, 1, 2], [0, 1, 2, 3], []]) {
      for (let i = 0; i < 4; i++) {
        cmds.push({
          type: "setTechLock",
          index: i,
          locked: lockSet.includes(i),
        });
      }
      for (const share of [0.25, 0.6]) {
        cmds.push(
          { type: "setDisciplineShare", index: 3, share },
          { type: "setScientistShare", share },
          { type: "setDisciplineShare", index: 0, share: 1 - share },
        );
      }
    }
    for (const c of cmds) {
      e.dispatch(c);
      check(e);
    }
    check(restoreEngine(JSON.parse(JSON.stringify(e.save()))));
  });
  it("property: any sequence of drags, locks and shares keeps the four bars at exactly 10000 and locked bars untouched", () => {
    let seed = 12345;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
    for (let run = 0; run < 40; run++) {
      const e = mk();
      for (let step = 0; step < 60; step++) {
        const locks = R(e).locks.slice();
        const before = v(e);
        const r = rnd();
        if (r < 0.25) {
          e.dispatch({
            type: "setTechLock",
            index: Math.floor(rnd() * 4),
            locked: rnd() < 0.5,
          });
        } else if (r < 0.35) {
          e.dispatch({
            type: "setScientistShare",
            share: rnd() < 0.2 ? [0, 1][Math.floor(rnd() * 2)] : rnd(),
          });
        } else {
          const i = Math.floor(rnd() * 4);
          e.dispatch({
            type: "setDisciplineShare",
            index: i,
            share: rnd() < 0.3 ? [0, 1, 0.9999, 0.0001][Math.floor(rnd() * 4)] : rnd(),
          });
          const after = v(e);
          locks.forEach((l, j) => {
            if (l && j !== i) {
              expect(after[j]).toBe(before[j]);
            }
          });
        }
        expect(v(e).reduce((a, b) => a + b, 0)).toBe(10000);
        expect(Math.min(...v(e))).toBeGreaterThanOrEqual(0);
        expect(sci(e).reduce((a, b) => a + b, 0)).toBe(core(e));
      }
    }
  }, 30_000); // fixed LCG seed, ~4 s alone: the 5 s default timed out in loaded full runs (no counterexample exists)
  it("setScientistShare reruns the scientists with the fixup", () => {
    const e = mk();
    e.dispatch({ type: "setScientistShare", share: 0.9 }); // core 18
    expect(sci(e).reduce((a, b) => a + b, 0)).toBe(18);
    e.dispatch({ type: "setDisciplineShare", index: 2, share: 0.5 });
    expect(sci(e).reduce((a, b) => a + b, 0)).toBe(18);
  });
  it("rejects bad input and survives save/restore (replay)", () => {
    const e = mk();
    expect(e.dispatch({ type: "setDisciplineShare", index: 4, share: 0.5 }).ok).toBe(false);
    expect(e.dispatch({ type: "setDisciplineShare", index: 0, share: 2 }).ok).toBe(false);
    e.dispatch({ type: "setTechLock", index: 3, locked: true });
    e.dispatch({ type: "setDisciplineShare", index: 1, share: 0.4 });
    const r = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(R(r)).toEqual(R(e));
  });
});

describe("extra planets (web-only overlay)", () => {
  const scn = new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")));
  const extra = Array.from({ length: 3 }, () => ({
    star: "Sun",
    type: "Normal" as const,
    n: 2,
  }));
  it("Sol gets 6 planets, appended after the file's 50, generated neutral with economy that ticks", () => {
    const e = createEngine({
      scenario: scn,
      seed: 1,
      newGameTick: true,
      extraPlanets: extra,
    });
    const s = e.snapshot();
    const sol = s.stars.find((x) => x.name === "Sun")!;
    expect(sol.planetIds).toHaveLength(6);
    expect(sol.planetIds.slice(3)).toEqual([50, 51, 52]);
    expect(s.planets).toHaveLength(53);
    for (const id of [50, 51, 52]) {
      expect(s.planets[id].econ?.empire).toBe(9);
    }
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    expect(e.snapshot().planets[50].econ).toBeDefined();
  });
  it("the file's planets are unchanged by the extras (same economy as without)", () => {
    const a = createEngine({ scenario: scn, seed: 1, newGameTick: true });
    const b = createEngine({
      scenario: scn,
      seed: 1,
      newGameTick: true,
      extraPlanets: extra,
    });
    for (let i = 0; i < 3; i++) {
      a.dispatch({ type: "advanceTick" });
      b.dispatch({ type: "advanceTick" });
    }
    expect(b.snapshot().planets.slice(0, 50)).toEqual(a.snapshot().planets);
  });
  it("save and restore rebuild the extras", () => {
    const e = createEngine({
      scenario: scn,
      seed: 7,
      newGameTick: true,
      extraPlanets: extra,
    });
    e.dispatch({ type: "advanceTick" });
    const r = restoreEngine(e.save());
    expect(r.snapshot().planets).toEqual(e.snapshot().planets);
    expect(r.snapshot().stars.find((x) => x.name === "Sun")!.planetIds).toHaveLength(6);
  });
  it("an old save (no extraPlanets field) stays as it was: Sol keeps its 3 planets; a save carrying extras restores them", () => {
    const old = createEngine({ scenario: scn, seed: 3, newGameTick: true });
    old.dispatch({ type: "advanceTick" });
    const saved = old.save();
    delete (saved as { extraPlanets?: unknown }).extraPlanets; // a save from before the overlay
    const r = restoreEngine(saved);
    const sol = (e: typeof r) => e.snapshot().stars.find((x) => x.name === "Sun")!.planetIds;
    expect(sol(r)).toHaveLength(3);
    expect(r.snapshot().planets).toHaveLength(50);
    const withExtras = createEngine({
      scenario: scn,
      seed: 3,
      newGameTick: true,
      extraPlanets: extra,
    });
    const again = restoreEngine(restoreEngine(withExtras.save()).save());
    expect(sol(again)).toHaveLength(6);
    expect(again.snapshot().planets).toHaveLength(53);
  });
});

describe("total scientists follows the native formula (Laboratory kind -1 nodes, FUN_0048dcf0)", () => {
  const kingScn = new Uint8Array(
    readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")),
  );
  const SCI = ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"] as const;
  type Item = { type: number; costs: [number, number][] | null };
  /** KING economy with extra items on the local planet (index 25). */
  const withItems = (items: Item[]) => {
    const econ = structuredClone(kingEconomy) as unknown as {
      planets: { index: number; items: Item[] }[];
    };
    econ.planets.find((p) => p.index === 25)!.items.push(...items);
    return econ;
  };
  const mk = (econ?: unknown) =>
    createEngine({
      scenario: kingScn,
      seed: 1,
      newGameTick: true,
      ...(econ ? { economy: econ as never } : {}),
    });
  const check = (e: ReturnType<typeof mk>) => {
    const r = e.snapshot().research!;
    const core = Math.round(r.share * r.scientistsTotal!);
    expect(SCI.reduce((n, d) => n + r.disciplines[d].scientists, 0)).toBe(core);
    expect(r.disciplineShares!.reduce((n, x) => n + Math.round(x * 10000), 0)).toBe(10000);
    return r;
  };
  const lab: Item = { type: 6, costs: [[-1, 2]] };
  it("a start state without Laboratories has 0 scientists (native), nothing is non-finite", () => {
    const r = check(mk());
    expect(r.scientistsTotal).toBe(0);
    for (const d of SCI) {
      expect(r.disciplines[d].scientists).toBe(0);
    }
    expect(r.disciplineShares).toEqual([0.25, 0.25, 0.25, 0.25]); // equal at the start
  });
  it("only kind -1 nodes count: Laboratories do, Academy and others do not; no fallback base then", () => {
    const e = mk(withItems([lab, lab, lab, { type: 10, costs: null }, { type: 11, costs: [[8, 0.5]] }]));
    const sci = e.snapshot().planets[e.snapshot().planets.findIndex((p) => p.econ?.empire === 6)].econ!.sciMod ?? 1;
    const r = check(e);
    expect(r.scientistsTotal).toBe(Math.trunc(sci * 6));
    expect(r.scientistsTotal).toBeGreaterThan(0);
  });
  it("Academies alone give nothing", () => {
    expect(
      check(
        mk(
          withItems([
            { type: 10, costs: null },
            { type: 10, costs: null },
          ]),
        ),
      ).scientistsTotal,
    ).toBe(0);
  });
  it("total 0: commands are accepted and replayable, months add nothing, every number stays finite", () => {
    const e = mk();
    const cmds: Command[] = [
      { type: "setScientistShare", share: 0.8 },
      { type: "setDisciplineShare", index: 1, share: 0.7 },
      { type: "setTechLock", index: 0, locked: true },
      { type: "setTechWeight", techId: "MINIM", weight: 4 },
      { type: "setDisciplineShare", index: 3, share: 0.2 },
      { type: "advanceTick" },
      { type: "advanceTick" },
    ];
    for (const c of cmds) {
      expect(e.dispatch(c).ok).toBe(true);
    }
    const r = check(e);
    const nums = [
      r.share,
      r.scientistsTotal!,
      ...r.disciplineShares!,
      ...SCI.flatMap((d) => [r.disciplines[d].points, r.disciplines[d].scientists]),
      ...Object.values(r.techs).flatMap((t) => [t.points, t.scientists]),
    ];
    for (const x of nums) {
      expect(Number.isFinite(x)).toBe(true);
    }
    expect(r.scientistsTotal).toBe(0);
    expect(
      SCI.reduce((n, d) => n + r.disciplines[d].points, 0) + Object.values(r.techs).reduce((n, t) => n + t.points, 0),
    ).toBe(2 * SCI.length * 0 + SCI.reduce((n, d) => n + r.techs[d].points, 0)); // only the mirrored root rows
    expect(SCI.every((d) => r.disciplines[d].points === 0)).toBe(true);
    expect(r.disciplineShares!.reduce((n, x) => n + Math.round(x * 10000), 0)).toBe(10000);
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
  });
  it("sums stay consistent after the total changes, and a restore gives the same state", () => {
    const e = mk(withItems(Array.from({ length: 10 }, () => lab)));
    check(e);
    e.dispatch({ type: "setScientistShare", share: 0.3 });
    e.dispatch({ type: "setDisciplineShare", index: 2, share: 0.6 });
    e.dispatch({ type: "advanceTick" });
    check(e);
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
  });
});

describe("command log coalescing", () => {
  const scn = new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")));
  const mk = () => createEngine({ scenario: scn, seed: 1 });
  const round = (e: ReturnType<typeof mk>) => restoreEngine(JSON.parse(JSON.stringify(e.save())));
  it("a drag of many commands logs one entry and a restore equals the live state", () => {
    const e = mk();
    for (let i = 1; i <= 60; i++) {
      e.dispatch({ type: "setDisciplineShare", index: 1, share: i / 100 });
    }
    const saved = e.save();
    expect(e.commandLog!()).toEqual([{ type: "setDisciplineShare", index: 1, share: 0.6 }]);
    expect(saved.revision).toBe(60);
    expect(round(e).snapshot()).toEqual(e.snapshot());
  });
  it("runs of different kinds and bars stay apart; any other command ends a run", () => {
    const e = mk();
    const d = (index: number, share: number): Command => ({
      type: "setDisciplineShare",
      index,
      share,
    });
    for (const c of [
      d(0, 0.5),
      d(0, 0.6),
      d(2, 0.4),
      d(2, 0.2),
      { type: "setScientistShare", share: 0.4 },
      { type: "setScientistShare", share: 0.7 },
      { type: "setTechLock", index: 3, locked: true },
      d(2, 0.1),
      d(2, 0.3),
      { type: "advanceTick" },
      d(2, 0.35),
    ] as Command[]) {
      expect(e.dispatch(c).ok).toBe(true);
    }
    expect(e.commandLog!().map((c) => c.type)).toEqual([
      "setDisciplineShare",
      "setDisciplineShare",
      "setScientistShare",
      "setTechLock",
      "setDisciplineShare",
      "advanceTick",
      "setDisciplineShare",
    ]);
    expect(round(e).snapshot()).toEqual(e.snapshot());
  });
  it("random drags and edits: restore always equals the live state, with locks", () => {
    let seed = 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let run = 0; run < 25; run++) {
      const e = mk();
      for (let i = 0; i < 80; i++) {
        const r = rnd();
        let c: Command;
        if (r < 0.6) {
          c = {
            type: "setDisciplineShare",
            index: Math.floor(rnd() * 4),
            share: rnd(),
          };
        } else if (r < 0.75) {
          c = { type: "setScientistShare", share: rnd() };
        } else if (r < 0.9) {
          c = {
            type: "setTechLock",
            index: Math.floor(rnd() * 4),
            locked: rnd() < 0.5,
          };
        } else {
          c = { type: "advanceTick" };
        }
        e.dispatch(c);
        if (i % 20 === 19) {
          expect(round(e).snapshot()).toEqual(e.snapshot());
        }
      }
      expect(round(e).snapshot()).toEqual(e.snapshot());
    }
  });
});

describe("monthly research", () => {
  const scn = new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")));
  const mk = () => mkWithTotal(scn, 20);
  const sumPoints = (e: ReturnType<typeof mk>) => {
    const r = e.snapshot().research!;
    const roots = ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"];
    return (
      Object.entries(r.techs).reduce((n, [id, t]) => (roots.includes(id) ? n : n + t.points), 0) +
      Object.values(r.disciplines).reduce((n, d) => n + d.points, 0)
    );
  };
  const runResearch = (e: ReturnType<typeof mk>) => {
    for (let i = 0; i < 0x30; i++) {
      e.dispatch({ type: "advanceStep" });
    }
  }; // native 0048bf50 runs on every 0x30th tick
  it("every research run (0x30 ticks) adds exactly the total scientists as points, and a restore replays it", () => {
    const e = mk();
    expect(sumPoints(e)).toBe(0);
    for (let i = 1; i <= 3; i++) {
      if (i === 1) {
        for (let k = 0; k < 0x2f; k++) {
          e.dispatch({ type: "advanceStep" });
        }
        expect(sumPoints(e)).toBe(0);
        e.dispatch({ type: "advanceStep" });
      } else {
        runResearch(e);
      }
      expect(sumPoints(e)).toBe(20 * i);
    }
    const r = e.snapshot().research!;
    expect(r.disciplines.CHEMISTRY.points).toBe(9); // 3 scientists x 3 runs
    expect(r.techs.CHEMISTRY.points).toBe(9); // the root tech row mirrors it
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
  });
  it("a tech opens when every parent has its points, and the step reports it", async () => {
    const tree = (await import("../../../src/game/engine/research")).TECH_TREE.techs;
    const e = mk();
    const need = (
      r: NonNullable<ReturnType<typeof mk>["snapshot"] extends () => infer S ? S : never>["research"],
      id: string,
    ) => tree.find(([t]) => t === id)![1].every(([p, n]) => r!.techs[p].points >= n);
    const r0 = e.snapshot().research!;
    const closed = tree.filter(([id]) => !r0.techs[id].open).map(([id]) => id);
    expect(closed.length).toBeGreaterThan(0);
    const seen: string[] = [];
    for (let i = 0; i < 60; i++) {
      const res = e.dispatch({ type: "advanceTick" });
      if (res.ok) {
        for (const f of res.effects) {
          if (f.type === "techAvailable") {
            seen.push(f.techId);
          }
        }
      }
    }
    const r = e.snapshot().research!;
    expect(seen.length).toBeGreaterThan(0);
    for (const id of seen) {
      expect(closed).toContain(id);
      expect(r.techs[id].open).toBe(true);
      expect(need(r, id)).toBe(true);
    }
    for (const id of closed) {
      expect(r.techs[id].open).toBe(need(r, id));
    }
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
  });
  it("snapshot carries the scientists of each applied tech (weight share of the non-core scientists)", () => {
    const e = mk();
    const r0 = e.snapshot().research!;
    const roots = ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"];
    const open = Object.entries(r0.techs)
      .filter(([id, t]) => t.open && !roots.includes(id))
      .map(([id]) => id);
    for (const id of open) {
      e.dispatch({ type: "setTechWeight", techId: id, weight: 0 });
    }
    e.dispatch({ type: "setTechWeight", techId: open[0], weight: 3 });
    e.dispatch({ type: "setTechWeight", techId: open[1], weight: 1 });
    const r = e.snapshot().research!;
    expect([r.techs[open[0]].scientists, r.techs[open[1]].scientists, r.techs[open[2]].scientists]).toEqual([7, 2, 0]);
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
  });
  it("missingNeeds lists unmet parents with the remaining points", async () => {
    const { missingNeeds } = await import("../../../src/game/engine/research");
    const tree = (await import("../../../src/game/engine/research")).TECH_TREE;
    const e = mk();
    e.dispatch({ type: "advanceTick" });
    const r = e.snapshot().research!;
    const m = missingNeeds(r, tree, "CONSTENG"); // needs MATHEMATICS 10
    const have = r.techs.MATHEMATICS.points;
    expect(m).toEqual(have >= 10 ? [] : [{ parent: "MATHEMATICS", remaining: 10 - have }]);
    const f = missingNeeds(r, tree, "FORCEFIELDS");
    expect(f.map((x) => x.parent)).toEqual(["MATHEMATICS", "PHYSICS"]);
    expect(f[1].remaining).toBe(10000 - r.techs.PHYSICS.points);
    expect(missingNeeds(r, tree, "PHYSICS")).toEqual([]);
  });
  it("totals: core scientists, sum of the four points, scientists outside the core", () => {
    const e = mk();
    for (let i = 0; i < 3; i++) {
      e.dispatch({ type: "advanceTick" });
    }
    const r = e.snapshot().research!;
    const roots = ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"] as const;
    expect(r.totals).toEqual({
      scientists: roots.reduce((n, d) => n + r.disciplines[d].scientists, 0),
      points: roots.reduce((n, d) => n + r.disciplines[d].points, 0),
      others: 10,
    });
  });
  it("after an unlock research goes on; only the new tech ramps up over RESEARCH_RAMP_RUNS runs (not native)", async () => {
    const { monthlyResearch, RESEARCH_RAMP_RUNS } = await import("../../../src/game/engine/research");
    const tree = {
      techs: [["MINIM", [["PHYSICS", 1]]], ["INTERCEPTOR", [["MINIM", 100]]]] as [string, [string, number][]][],
    };
    const r = structuredClone(mk().snapshot().research!);
    for (const t of Object.values(r.techs)) {
      t.weight = 0;
    }
    r.techs.MINIM = { open: false, points: 0, weight: 0, scientists: 0 } as typeof r.techs.MINIM;
    for (const d of ["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"] as const) {
      r.disciplines[d].scientists = 0;
      r.disciplines[d].points = 0;
    }
    r.disciplines.PHYSICS.scientists = 5;
    r.scientistsTotal = 19; // 14 outside the core, all on MINIM (an applied tech) once it opens
    r.techs.INTERCEPTOR = { ...r.techs.MINIM };
    r.pause = 3; // a save of the native rule: the pause is dropped
    expect(monthlyResearch(r, tree)).toEqual(["MINIM"]);
    expect(r.pause).toBeUndefined();
    expect(r.techs.MINIM).toMatchObject({ ramp: RESEARCH_RAMP_RUNS });
    const gains: number[] = [];
    for (let i = 0; i <= RESEARCH_RAMP_RUNS; i++) {
      const [p, x] = [r.disciplines.PHYSICS.points, r.techs.MINIM.points];
      monthlyResearch(r, tree);
      expect(r.disciplines.PHYSICS.points - p).toBe(5); // the other techs keep growing at full speed
      gains.push(r.techs.MINIM.points - x);
    }
    expect(gains).toEqual([2, 4, 6, 8, 10, 12, 14]); // floor(14 * k / 7), then all 14
    expect(r.techs.MINIM.ramp).toBeUndefined();
  });
  it("above the soft cap every scientist researches less (not native)", async () => {
    const { researchEfficiency, researchGain, RESEARCH_SOFT_CAP, RESEARCH_EXPONENT } = await import("../../../src/game/engine/research");
    expect(researchEfficiency(RESEARCH_SOFT_CAP)).toBe(1);
    expect(researchEfficiency(RESEARCH_SOFT_CAP * 4)).toBeCloseTo(4 ** (RESEARCH_EXPONENT - 1));
    expect(researchEfficiency(100, 1.25)).toBe(1.25);
    expect(researchGain(1000, 0.5)).toBe(500);
    expect(researchGain(7, 1)).toBe(7);
  });
  it("the non-core scientists are shared by weight among the funded techs", () => {
    const e = mk();
    const open = Object.entries(e.snapshot().research!.techs)
      .filter(([id, t]) => t.open && !["BIOLOGY", "CHEMISTRY", "MATHEMATICS", "PHYSICS"].includes(id))
      .map(([id]) => id);
    for (const id of open) {
      e.dispatch({ type: "setTechWeight", techId: id, weight: 0 });
    }
    e.dispatch({ type: "setTechWeight", techId: open[0], weight: 3 });
    e.dispatch({ type: "setTechWeight", techId: open[1], weight: 1 });
    runResearch(e);
    const r = e.snapshot().research!;
    // total 20, core 10, 10 left: 3:1 gives floor(7.5) = 7 and floor(2.5) = 2, the leftover 1 goes to BIOLOGY (3 + 1)
    expect([r.techs[open[0]].points, r.techs[open[1]].points, r.disciplines.BIOLOGY.points]).toEqual([7, 2, 4]);
  });
});

describe("queue phase 3/4: a finished order item becomes a building", () => {
  it("the type-8 order (119) of a planet turns into a type-8 item with its cost node, and the next order follows", () => {
    const e = createEngine({
      scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
      seed: 1,
      newGameTick: true,
    });
    const queue = (i: number) => e.debugDump!().planets[i].queue;
    expect(queue(0)).toEqual([7, 7, 8, 9, 5, 1, 2, 3, 4, 119]);
    for (let m = 0; m < 22; m++) {
      e.dispatch({ type: "advanceTick" });
    }
    expect(queue(0)).toEqual([7, 7, 8, 9, 5, 1, 2, 3, 4, 8, 119]); // the finished order 119 is now a real type-8 item at the end
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).debugDump!().planets[0].queue).toEqual(queue(0));
  });
});
