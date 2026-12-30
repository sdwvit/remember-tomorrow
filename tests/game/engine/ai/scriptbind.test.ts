import { designIndex } from "../../../../src/game/engine/ai/designs";
import { makeShipDesign } from "../../../helpers/ships";
import { describe, expect, it } from "vitest";
import { makeGalaxyScriptState } from "../../../../src/game/engine/ai/scriptbind";
import { newGameScienceModel } from "../../../../src/game/engine/ai/science";
import type { Galaxy, RaceRow } from "../../../../src/game/engine/ai/model";

const row = (): RaceRow => ({
  enemies: new Set(),
  allies: new Set(),
  partners: Array(9).fill(0),
  knownBy: new Set(),
  scientific: new Set(),
  present: true,
  room: 0,
});
const galaxy = () =>
  ({
    races: Array.from({ length: 9 }, row),
    science: newGameScienceModel(),
    messages: { tick: 5 },
    ai: Array.from({ length: 9 }, () => ({ invasions: [] })),
  }) as unknown as Galaxy;

describe("script state bound to the galaxy race rows", () => {
  it("declare war: contact and war both ways, alliance / level / proposal cleared", () => {
    const g = galaxy();
    const s = makeGalaxyScriptState(g);
    s.makeAlliance(1, 2);
    s.setProposalPending(1, 2);
    expect([s.isAllied(1, 2), s.partnershipLevel(2, 1), s.hasProposalPending(2, 1)]).toEqual([true, 3, true]);
    s.declareWar(1, 2);
    expect([
      s.isAtWar(1, 2),
      s.isAtWar(2, 1),
      s.isAllied(1, 2),
      s.partnershipLevel(1, 2),
      s.hasProposalPending(1, 2),
      s.hasContact(2, 1),
    ]).toEqual([true, true, false, 0, false, true]);
    s.makePeace(2, 1);
    expect(s.isAtWarWithAnyone(1)).toBe(false);
  });
  it("clearing a race removes it from every row", () => {
    const g = galaxy();
    const s = makeGalaxyScriptState(g);
    s.declareWar(3, 4);
    s.makeAlliance(3, 5);
    s.clearRaceFromAllTables(3);
    expect(g.races.every((r) => r.enemies.size + r.allies.size + r.knownBy.size === 0)).toBe(true);
    expect(g.races[4].partners[3]).toBe(0);
  });
  it("research goal and technology check use the tech ids", () => {
    const g = galaxy();
    const s = makeGalaxyScriptState(g);
    expect(s.hasTechnology(0, "PHYSICS")).toBe(true); // core sciences are open from the start
    expect(s.hasTechnology(0, "NOSUCHTECH")).toBe(false);
    s.setResearchGoal(2, "physics");
    expect(g.science.target[2]?.id).toBe("PHYSICS");
    s.setResearchGoal(2, "NONE");
    expect(g.science.target[2]).toBeNull();
    s.setNoHeavyShips(4, true);
    expect(g.races[4].noHeavyShips).toBe(true);
  });

  it("a script's joint-research proposal stamps the signing tick and a war clears the date", () => {
    const g = galaxy();
    const s = makeGalaxyScriptState(g);
    s.setProposalPending(1, 2);
    expect(g.races[1].scientificSigned?.get(2)).toBe(5);
    s.declareWar(1, 2);
    expect(g.races[1].scientificSigned?.has(2)).toBeFalsy();
    expect(g.races[2].scientificSigned?.has(1)).toBeFalsy();
  });
});

describe("political duel", () => {
  it.each([false, true])("uses the player's strongest small ship with Constructor designs present = %s", (custom) => {
    const g = galaxy();
    g.player = 3;
    g.designs = [];
    const opponent = makeShipDesign({ attack: 100 });
    const stock = makeShipDesign({ attack: 2 });
    const fighter = makeShipDesign({ attack: 5 });
    g.designs[designIndex(0, 0, 1)] = opponent;
    g.designs[designIndex(g.player, 0, 1)] = stock;
    g.designs[designIndex(g.player, 3, 0)] = makeShipDesign({ sizeIndex: 4, attack: 50 });
    if (custom) {
      g.playerDesigns = [fighter];
    }
    const state = makeGalaxyScriptState(g, {
      random: () => 0,
      colonize: () => {},
      duel: (first, second) => {
        expect(first).toBe(custom ? fighter : stock);
        expect(second).toBe(opponent);
        return true;
      },
    });
    expect(state.startStrongestDesignBattle(0, () => {})).toBeNull();
  });
});
