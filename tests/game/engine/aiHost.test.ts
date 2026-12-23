import { beforeAll, describe, expect, it } from "vitest";
import { makeTurnHost } from "../../../src/game/engine/aiHost";
import { installScriptData, makeVmScriptHost } from "../../../src/game/engine/ai/vmhost";
import { emptyMessages } from "../../../src/game/engine/ai/messages";
import { newGameScienceModel } from "../../../src/game/engine/ai/science";
import type { Galaxy, RaceRow } from "../../../src/game/engine/ai/model";
import { readScriptText } from "../../../src/game/engine/ai/vm/scriptFile";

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
    player: 6,
    races: Array.from({ length: 9 }, row),
    science: newGameScienceModel(),
    ai: Array.from({ length: 9 }, () => ({ invasions: [] })),
    planets: [],
    stars: [],
    fleets: [],
    messages: emptyMessages(),
    rel: { stamp: Array(9).fill(0) },
  }) as unknown as Galaxy;

describe("turn host: start war", () => {
  beforeAll(() => installScriptData({ text: readScriptText() }));

  it("declares war on the player once while the announcement waits for the player's answer", () => {
    const g = newGalaxy();
    const script = makeVmScriptHost(g, undefined, () => 0.5);
    const host = makeTurnHost(script);
    while (script.pendingDialog?.()) {
      script.answerDialog?.(0);
    }
    for (const r of g.races) {
      r.knownBy.add(g.player);
    }
    const before = g.messages.count;
    host.startWar(g, 1, g.player);
    expect(script.pendingDialog?.()).not.toBeNull(); // the announcement parks the script
    host.startWar(g, 1, g.player);
    host.startWar(g, 1, g.player);
    expect(g.messages.count - before).toBe(1);
    while (script.pendingDialog?.()) {
      script.answerDialog?.(0);
    }
    expect(g.races[1].enemies.has(g.player)).toBe(true);
    host.startWar(g, 1, g.player);
    expect(g.messages.count - before).toBe(1);
  });
});
