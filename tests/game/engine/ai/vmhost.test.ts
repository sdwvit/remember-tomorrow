import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { installScriptData, makeVmScriptHost } from "../../../../src/game/engine/ai/vmhost";
import { newGameScienceModel } from "../../../../src/game/engine/ai/science";
import type { Galaxy, RaceRow } from "../../../../src/game/engine/ai/model";
import { readScriptText } from "../../../../src/game/engine/ai/vm/scriptFile";

const row = (): RaceRow => ({
  enemies: new Set(),
  allies: new Set(),
  partners: Array(9).fill(0),
  knownBy: new Set(),
  scientific: new Set(),
  present: true,
  room: 0,
});
const newGalaxy = () =>
  ({
    races: Array.from({ length: 9 }, row),
    science: newGameScienceModel(),
    ai: Array.from({ length: 9 }, () => ({ invasions: [] })),
    planets: [],
    stars: [],
    fleets: [],
  }) as unknown as Galaxy;

describe("VM script host", () => {
  beforeAll(() => installScriptData({ text: readScriptText() }));
  it("registers the races and answers a statement", () => {
    const host = makeVmScriptHost(newGalaxy(), undefined, () => 0);
    expect(host.ask("GET RELATIONS VALUE 4")).toBe(5);
  });
});
