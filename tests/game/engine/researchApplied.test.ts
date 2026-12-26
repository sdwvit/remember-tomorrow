import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHT, monthlyResearch, spreadTechScientists, TECH_TREE, unlockTechs } from "../../../src/game/engine/research";
import type { ResearchView } from "../../../src/game/engine/types";

const disc = (scientists: number) => ({ scientists, points: 1000 });
const view = (): ResearchView =>
  ({
    disciplines: { PHYSICS: disc(25), BIOLOGY: disc(25), CHEMISTRY: disc(25), MATHEMATICS: disc(25) },
    techs: {
      MINIM: { open: true, scientists: 0, points: 0, weight: DEFAULT_WEIGHT },
      CONSTENG: { open: true, scientists: 0, points: 0, weight: DEFAULT_WEIGHT },
      INTERCEPTOR: { open: true, scientists: 0, points: 0, weight: DEFAULT_WEIGHT }, // a result tech (a hull), weighted by an old unlock
    },
    share: 0.5,
    locks: [false, false, false, false],
    scientistsTotal: 300,
  }) as unknown as ResearchView;

describe("applied research funds only the applied sciences (native 0048b310: kind +0x10 == 0)", () => {
  it("the scientists outside the core go to the open applied techs, none to a result tech", () => {
    const r = view();
    spreadTechScientists(r);
    expect([r.techs.MINIM.scientists, r.techs.CONSTENG.scientists, r.techs.INTERCEPTOR.scientists]).toEqual([
      100, 100, 0,
    ]);
    monthlyResearch(r);
    expect([r.techs.MINIM.points, r.techs.CONSTENG.points, r.techs.INTERCEPTOR.points]).toEqual([100, 100, 0]);
  });
  it("an unlocked result tech gets no quota weight, an applied one does", () => {
    expect(TECH_TREE.techs.length).toBeGreaterThan(0);
    const r = view();
    r.techs.INTERCEPTOR = { open: false, scientists: 0, points: 0, weight: 0 } as any;
    r.techs.FASTCALC = { open: false, scientists: 0, points: 0, weight: 0 } as any;
    r.techs.MINIM.points = 1e6;
    r.techs.MATHEMATICS = { open: true, scientists: 0, points: 1e6, weight: 0 } as any;
    unlockTechs(r, TECH_TREE);
    expect([r.techs.INTERCEPTOR.open, r.techs.INTERCEPTOR.weight]).toEqual([true, 0]);
    expect([r.techs.FASTCALC.open, r.techs.FASTCALC.weight]).toEqual([true, DEFAULT_WEIGHT]);
  });
});

it("stops funding a field once its last requirement is met, even while another field blocks the unlock", () => {
  const r = view();
  r.techs.INTERCEPTOR.open = false;
  const tree: typeof TECH_TREE = {
    techs: [
      ["MINIM", []],
      ["CONSTENG", []],
      ["INTERCEPTOR", [["MINIM", 100], ["CONSTENG", 300]]],
    ],
  };
  spreadTechScientists(r);
  expect(monthlyResearch(r, tree)).toEqual([]);
  expect(r.techs.MINIM).toMatchObject({ open: true, points: 100, weight: 0, scientists: 0 });
  expect(r.techs.CONSTENG).toMatchObject({ weight: DEFAULT_WEIGHT, scientists: 200 });
  expect(monthlyResearch(r, tree)).toEqual(["INTERCEPTOR"]);
  expect(r.techs.MINIM.points).toBe(100);
  expect(r.techs.CONSTENG).toMatchObject({ points: 300, weight: 0 });
});

it("splits released scientists equally if the finished field had the entire quota", () => {
  const r = view();
  r.techs.INTERCEPTOR.open = false;
  r.techs.CONSTENG.weight = 0;
  r.techs.FASTCALC = { ...r.techs.CONSTENG };
  monthlyResearch(r, {
    techs: [["INTERCEPTOR", [["MINIM", 200], ["CONSTENG", 300], ["FASTCALC", 300]]]],
  });
  expect(r.techs.MINIM.scientists).toBe(0);
  expect(r.techs.CONSTENG.scientists).toBe(100);
  expect(r.techs.FASTCALC.scientists).toBe(100);
});

it("recovers an already unallocated pool before the next research gain", () => {
  const r = view();
  r.techs.INTERCEPTOR.open = false;
  r.techs.MINIM.weight = r.techs.CONSTENG.weight = 0;
  monthlyResearch(r, { techs: [["INTERCEPTOR", [["CONSTENG", 300]]]] });
  expect(r.techs.CONSTENG.points).toBe(200);
  expect(r.techs.MINIM.weight).toBe(0);
});
