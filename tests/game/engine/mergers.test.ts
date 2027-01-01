import { makeShipDesign, makeShipGroup } from "../../helpers/ships";
import { createFleet } from "../../../src/game/engine/ai/fleetops";
import { recordTransfer, recordAid } from "../../../src/game/engine/mergerHistory";
import { readFileSync } from "node:fs";
import { expect, it, afterEach } from "vitest";
import { createEngine, restoreEngine } from "../../../src/game/engine";
import { installScriptData } from "../../../src/game/engine/ai/vmhost";
import { readScriptText } from "../../../src/game/engine/ai/vm/scriptFile";
import { makeGalaxyScriptState } from "../../../src/game/engine/ai/scriptbind";
import { RACES } from "../../../src/game/engine/races";

afterEach(() => installScriptData(null));
function start() {
  const e = createEngine({
    scenario: new Uint8Array(
      readFileSync(new URL("../../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url)),
    ),
    seed: 5,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
  });
  const g = e.debugGalaxy!()!;
  const a = g.player;
  const [b, c] = g.races.map((_, i) => i).filter((i) => i !== a && g.planets.some((p) => p.owner === i));
  const race = RACES[b].name;
  const state = makeGalaxyScriptState(g);
  state.markContact(a, b);
  expect(e.dispatch({ type: "proposeAlliance", race }).ok).toBe(true);
  const home = g.planets.find((p) => p.owner === b)!;
  g.planets.find((p) => p.owner === a)!.population = 1000000;
  const view = () => e.snapshot().diplomacy!.entries.find((r) => r.race === race)!.merger!;
  return { e, g, a, b, c, race, state, home, view, h: g.mergers![a] };
}

it("marks an eliminated empire even with stale contact", () => {
  const { e, state, b, race } = start();
  state.setRaceActive(b, false);
  expect(e.snapshot().diplomacy!.entries.find((r) => r.race === race)).toMatchObject({ fate: "Eliminated", met: false });
});

it("requires an actual economic treaty in the script world", () => {
  installScriptData({ text: readScriptText() });
  const { view } = start();
  expect(view().missing).toContain("Economic treaty");
});

it("keeps proposals deterministic and overcomes permanent penalties with time", () => {
  const { e, a, b, c, g, h, view, state, race, home } = start();
  expect(view().missing).toContain("Alliance for 24 consecutive ticks");
  expect(e.dispatch({ type: "proposeMerger", race, terms: "union" }).ok).toBe(false);
  h.broken.add(b);
  h.absorbed = [2, 4, 8];
  h.allies.set(b, -1300);
  state.declareWar(b, c);
  state.makeAlliance(a, c);
  expect(view()).toEqual(view());
  expect(view().missing).toEqual([]);
  expect(view().conflicts).toContain(RACES[c].name);
  expect(view().score).toBeGreaterThanOrEqual(80);
  const tech = g.science.techs.find((t) => g.playerResearch!.techs[t.id] && !g.playerResearch!.techs[t.id].open)!;
  tech.open[b] = true;
  const population = home.population;
  expect(e.dispatch({ type: "proposeMerger", race, terms: "union" }).ok).toBe(true);
  expect(home.owner).toBe(a);
  expect(home.population).toBe(population);
  expect(home.integration?.until).toBe(24);
  expect(g.playerResearch!.techs[tech.id].open).toBe(true);
  expect(g.races[b].present).toBe(false);
  expect(e.snapshot().diplomacy!.entries.find((r) => r.race === race)).toMatchObject({ fate: "Merged", met: false });
  expect(g.races[c].enemies.has(a)).toBe(true);
  expect(g.races[a].allies.has(c)).toBe(false);
  const back = restoreEngine(JSON.parse(JSON.stringify(e.save()))).debugGalaxy!()!;
  expect(back.mergers![a].last).toBe(0);
  expect(back.mergers![a].absorbed).toContain(b);
  expect(back.planets.find((p) => p.planetId === home.planetId)?.integration?.until).toBe(24);
});

it.each(["compensation", "autonomy"] as const)("negotiates %s only in the middle band", (terms) => {
  const { e, g, a, b, h, view, race, home } = start();
  const planet = g.planets.find((p) => p.owner === a)!;
  planet.setStock(2, 3000);
  h.allies.set(b, -100);
  h.broken.add(b);
  h.allies.set(b, -100 - Math.max(0, 60 - view().score) * 5);
  expect(view().score).toBeLessThan(80);
  expect(e.dispatch({ type: "proposeMerger", race, terms: "union" }).ok).toBe(false);
  const cost = view().compensation;
  expect(e.dispatch({ type: "proposeMerger", race, terms }).ok).toBe(true);
  expect(home.integration?.until).toBe(terms === "autonomy" ? 48 : 24);
  expect(planet.stock(2)).toBe(terms === "autonomy" ? 3000 : 3000 - cost);
});

it("offers AI unions only to AI allies", () => {
  const { e, g, a, b, c, state, h } = start();
  state.makeAlliance(b, c);
  state.setProposalPending(b, c);
  for (const owner of [b, c]) {
    const star = g.stars.find((s) => s.presence.has(owner))!;
    createFleet(g, [makeShipGroup(makeShipDesign({ range: 100 }), { owner })], star);
  }
  for (const [i, j] of [
    [a, b],
    [b, a],
    [b, c],
    [c, b],
  ]) {
    g.mergers![i].allies.set(j, -1000);
  }
  expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
  expect(h.absorbed).toEqual([]);
  const survivor = g.races[b].present ? b : c;
  const fleets = e.snapshot().fleets.filter((f) => f.owner === b || f.owner === c);
  expect(fleets.map((f) => f.owner)).toEqual([survivor, survivor]);
  expect(fleets.map((f) => f.shipCount)).toEqual([1, 1]);
  expect(g.races[a].present).toBe(true);
  expect([g.races[b].present, g.races[c].present].filter(Boolean)).toHaveLength(1);
});

it("preserves the original homeworld and enforces the 50-tick occupation window", () => {
  const { g, a, b, c, view, home } = start();
  const colony = g.planets.find((p) => !g.races[p.owner])!;
  colony.owner = b;
  const history = g.mergers![b];
  expect(history.home).toBe(home.planetId);
  recordTransfer(g, colony.planetId, b, c);
  expect(history.lost).toBeUndefined();
  g.messages.tick = -49;
  recordTransfer(g, home.planetId, b, c);
  home.owner = c;
  expect(history.lost).toBe(-49);
  expect(view().factors).toContainEqual(["Homeworld occupied", 20]);
  recordTransfer(g, home.planetId, c, b);
  home.owner = b;
  expect(history.lost).toBeUndefined();
  expect(view().factors).not.toContainEqual(["Homeworld occupied", 20]);
  recordTransfer(g, home.planetId, b, c);
  home.owner = a;
  expect(view().factors).toContainEqual(["Homeworld occupied", 20]);
  history.lost = -50;
  expect(view().factors).not.toContainEqual(["Homeworld occupied", 20]);
});

it("uses independent peace, alliance and integration timers", () => {
  const { a, b, h, state, view } = start();
  state.declareWar(a, b);
  state.makePeace(a, b);
  state.makeAlliance(a, b);
  state.setProposalPending(a, b);
  h.allies.set(b, -23);
  h.last = -49;
  h.peace.set(b, -99);
  expect(view().missing).toEqual([
    "Alliance for 24 consecutive ticks",
    "100 ticks of peace after war",
    "50 ticks since the previous merger",
  ]);
  h.allies.set(b, -24);
  h.last = -50;
  h.peace.set(b, -100);
  expect(view().missing).toEqual([]);
  expect(view().factors).toContainEqual(["Broken treaty", -20]);
});

it("completes a scripted civilization transfer and survives the next turn", () => {
  installScriptData({
    text: readScriptText().replace(
      "attr Class1.EconomicalTreaty: int = FALSE",
      "attr Class1.EconomicalTreaty: int = TRUE",
    ),
  });
  const { e, h, b, race, view } = start();
  h.allies.set(b, -1000);
  expect(e.dispatch({ type: "talkTo", race: b }).ok).toBe(true);
  expect(e.dispatch({ type: "proposeMerger", race, terms: "union" }).ok).toBe(false);
  expect(e.dispatch({ type: "answerDialog", choice: 2 }).ok).toBe(true);
  expect(e.snapshot().dialog?.options.some((o) => o.label === "in_the_favorable")).toBe(true);
  expect(view().missing).toEqual([]);
  expect(e.dispatch({ type: "proposeMerger", race, terms: "union" }).ok).toBe(true);
  expect(e.snapshot().dialog).toBeNull();
  const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
  expect(back.debugGalaxy!()!.races[b].present).toBe(false);
  expect(back.dispatch({ type: "advanceTick" }).ok).toBe(true);
});

it("counts a victory against an ally's enemy once", () => {
  const { g, a, b, c, state, view } = start();
  recordAid(g, a, c);
  expect(view().factors).not.toContainEqual(["Wartime assistance", 15]);
  state.declareWar(b, c);
  recordAid(g, a, c);
  recordAid(g, a, c);
  expect(view().factors.filter(([label]) => label === "Wartime assistance")).toEqual([["Wartime assistance", 15]]);
});

it("ends standard integration after exactly 24 steps", () => {
  const { e, h, b, race, home } = start();
  h.allies.set(b, -1000);
  expect(e.dispatch({ type: "proposeMerger", race, terms: "union" }).ok).toBe(true);
  for (let step = 1; step <= 24; step++) {
    expect(home.integration).toBeDefined();
    expect(e.dispatch({ type: "advanceStep" }).ok).toBe(true);
  }
  expect(home.integration).toBeUndefined();
});
