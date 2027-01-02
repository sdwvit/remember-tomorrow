// Victory and failure (native 0049ffa0 verdict, main loop 004bf510 states 4 / 5): the engine records the outcome and stops time.
import { placeRelics } from "../../../src/game/engine/relics";
import { empireScores } from "../../../src/game/engine/score";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TEMPORAL, GATE_COST, TECH_TREE, isApplied } from "../../../src/game/engine/research";
import { RACES } from "../../../src/game/engine/races";
import { resetGate } from "../../../src/game/engine/tomorrowGate";
import { willingness, colonyCounts, trackConquest } from "../../../src/game/engine/ai/willingness";
import { kingEconomy } from "../../helpers/kingEconomy";
import { loadTables, loadPlannerData } from "../../../src/game/engine/economy/state";
import { changePlanetOwner } from "../../../src/game/engine/economy/colonize";
import { MsvcRng } from "../../../src/game/engine/rng";
import { createEngine, restoreEngine } from "../../../src/game/engine/index";
import { installScriptData } from "../../../src/game/engine/ai/vmhost";
import { type Galaxy, NO_EMPIRE } from "../../../src/game/engine/ai/model";
import { EMPIRE_COUNT } from "../../../src/game/engine/races";
import { validateWinConditions, type WinCondition } from "../../../src/game/engine/winConditions";
import { readScriptText } from "../../../src/game/engine/ai/vm/scriptFile";

const fresh = (winConditions?: WinCondition[], goals: { revealRelics?: boolean; scoreTarget?: number; scoreDeadline?: number } = {}) => {
  installScriptData({ text: readScriptText() });
  const e = createEngine({
    scenario: new Uint8Array(
      readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json")),
    ),
    seed: 5,
    ...goals,
    ai: true,
    ...(winConditions ? { winConditions } : {}),
  });
  return { e, g: e.debugGalaxy!()! };
};
const dropPresence = (g: Galaxy, keep: (empire: number) => boolean): void => {
  for (const star of g.stars) {
    for (let e = 0; e < EMPIRE_COUNT; e++) {
      if (!keep(e)) {
        star.presence.delete(e);
      }
    }
  }
};

describe("game over", () => {
  it("samples on scenario anniversaries and keeps midyear elimination markers", () => {
    const { e, g } = fresh();
    const start = e.snapshot().date.tick;
    const samples = g.empireHistory![g.player].samples;
    expect(samples[0][3]).toBe(empireScores(g)[g.player].total);
    runSteps(e, 119);
    expect(samples.map(([turn]) => turn)).toEqual([start]);
    runSteps(e, 1);
    expect(samples.map(([turn]) => turn)).toEqual([start, start + 120]);
    dropPresence(g, (race) => race === g.player);
    runSteps(e, 1);
    expect(samples.at(-1)?.[0]).toBe(start + 121);
    const rival = g.empireHistory!.find((series) => series.end === "Eliminated" && series.samples.length);
    expect(rival?.samples.at(-1)?.[0]).toBe(start + 121);
  });
  it("goes on while everyone has a presence", () => {
    const { e } = fresh();
    expect(e.gameOver!()).toBeNull();
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBeNull();
    expect(e.snapshot().gameOver).toBeUndefined();
  });
  it("failure: the player lost every star presence; time stops", () => {
    const { e, g } = fresh();
    dropPresence(g, (empire) => empire !== g.player);
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBe("failure");
    expect(e.snapshot().gameOver).toBe("failure");
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(false);
  });
  it("victory: the player is the only empire left", () => {
    const { e, g } = fresh();
    dropPresence(g, (empire) => empire === g.player);
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBe("victory");
    expect(e.snapshot().gameOver).toBe("victory");
    expect(e.snapshot().victorySummary).toMatchObject({
      survivors: [],
      merged: [],
      elapsedTurns: e.snapshot().date.tick - e.snapshot().victorySummary!.startTurn,
    });
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(false);
  });
  it("conquest is enabled by default and can be listed; with no condition the game is not won (non-native option)", () => {
    for (const list of [undefined, ["conquest" as const]]) {
      const { e, g } = fresh(list);
      dropPresence(g, (empire) => empire === g.player);
      e.dispatch({ type: "advanceTick" });
      expect(e.gameOver!()).toBe("victory");
    }
    const { e, g } = fresh([]);
    dropPresence(g, (empire) => empire === g.player);
    e.dispatch({ type: "advanceTick" });
    expect(e.gameOver!()).toBeNull();
    const lost = fresh([]);
    dropPresence(lost.g, (empire) => empire !== lost.g.player);
    lost.e.dispatch({ type: "advanceTick" });
    expect(lost.e.gameOver!()).toBe("failure"); // failure does not depend on the options
  });
  it("is validated and saved", () => {
    expect(validateWinConditions(["conquest", "conquest"])).toEqual({
      ok: true,
      conditions: ["conquest"],
    });
    expect(validateWinConditions(["alliance"]).ok).toBe(false);
    expect(() => fresh(["nope" as WinCondition])).toThrow(/winConditions/);
    expect(fresh([]).e.save().winConditions).toEqual([]);
    const { e } = fresh();
    expect(e.snapshot().victorySummary).toBeUndefined();
    expect(e.snapshot({ includeSummary: true }).victorySummary).toBeDefined();
    const saved = e.save();
    expect(saved.winConditions).toEqual(["conquest", "technology", "relics"]);
    expect(restoreEngine(saved).debugGalaxy!()!.temporal).toBeDefined();
    const legacy = fresh(["conquest"]).e.save();
    delete legacy.winConditions;
    const restored = restoreEngine(legacy);
    expect(restored.debugGalaxy!()!.temporal).toBeUndefined();
    expect(restored.save().winConditions).toEqual(["conquest"]);
  });
});

const runSteps = (e: ReturnType<typeof createEngine>, n = 48) => {
  for (let i = 0; i < n && !e.gameOver?.(); i++) {
    expect(e.dispatch({ type: "advanceStep" }).ok).toBe(true);
  }
};
describe("Tomorrow Gate", () => {
  it("keeps the field hidden without the rule or while a prerequisite is missing", () => {
    for (const rules of [[], ["technology"]] as WinCondition[][]) {
      const { g, e } = fresh(rules);
      const r = g.playerResearch!;
      for (const [id, t] of Object.entries(r.techs)) {
        if (isApplied(id)) {
          t.open = true;
        }
      }
      if (rules.length) {
        const last = Object.keys(r.techs).find(
          (id) => isApplied(id) && TECH_TREE.techs.find(([name]) => name === id)?.[1].some(([, n]) => n > 1000),
        )!;
        r.techs[last].open = false;
      }
      runSteps(e);
      expect(r.techs[TEMPORAL]).toBeUndefined();
    }
  });
  it("reveals the field immediately when a completed save gains technology victory", () => {
    const { g, e } = fresh(["conquest"]);
    for (const [id, tech] of Object.entries(g.playerResearch!.techs)) {
      if (isApplied(id)) {
        tech.open = true;
      }
    }
    const saved = e.save();
    saved.winConditions = ["conquest", "technology"];
    const loaded = restoreEngine(saved);
    expect(loaded.clock!()).toEqual(e.clock!());
    expect(loaded.snapshot().research?.techs[TEMPORAL]).toMatchObject({ open: true, weight: 0, points: 0 });
    const again = restoreEngine(loaded.save());
    expect(again.debugGalaxy!()!.messages.events.filter((event) => event.args[0] === TEMPORAL)).toHaveLength(1);
  });
  it("breaks simultaneous completions by empire slot", () => {
    const { g, e } = fresh(["technology"]);
    const contenders = g.races.flatMap((r, i) => (r.present && i !== g.player ? [i] : [])).slice(0, 2);
    expect(contenders).toHaveLength(2);
    for (const i of contenders) {
      g.temporal![i] = { open: true, points: GATE_COST - 1, weight: 0, scientists: 0 };
      g.planets.find((p) => p.owner === i)!.items.push({ type: 6, costs: [{ kind: -1, amt: 20 }] });
    }
    runSteps(e);
    expect(e.snapshot().victory).toEqual({ winner: contenders[0], condition: "technology" });
  });
  it("records the sole surviving rival in a combined game", () => {
    const { g, e } = fresh();
    const other = g.races.findIndex((r, i) => r.present && i !== g.player);
    dropPresence(g, (i) => i === other);
    runSteps(e, 1);
    expect(e.snapshot().victory).toEqual({ winner: other, condition: "conquest" });
  });
  it("reveals an unfunded field, preserves progress on reload and wins through applied research", () => {
    const { g, e } = fresh();
    g.planets.find((p) => p.owner === g.player)!.items.push({ type: 6, costs: [{ kind: -1, amt: 20 }] });
    const r = g.playerResearch!;
    for (const [id, t] of Object.entries(r.techs)) {
      if (isApplied(id)) {
        t.open = true;
      }
    }
    runSteps(e);
    expect(r.techs[TEMPORAL]).toMatchObject({ points: 0, weight: 0 });
    expect(e.dispatch({ type: "setScientistShare", share: 0 }).ok).toBe(true);
    expect(e.dispatch({ type: "setTechShare", techId: TEMPORAL, share: 1 }).ok).toBe(true);
    runSteps(e);
    const invested = r.techs[TEMPORAL].points;
    expect(g.empireHistory![g.player].unlocks?.flatMap(([, ids]) => ids)).toContain(TEMPORAL);
    expect(invested).toBeGreaterThan(0);
    expect(
      g.messages.events.filter((event) => event.text.includes("Temporal Engineering")).map((event) => event.text),
    ).toEqual([`${RACES[g.player].name} discovered Temporal Engineering.`]);
    expect(e.dispatch({ type: "setTechShare", techId: TEMPORAL, share: 0 }).ok).toBe(true);
    runSteps(e);
    expect(r.techs[TEMPORAL].points).toBe(invested);
    expect(e.dispatch({ type: "setTechShare", techId: TEMPORAL, share: 1 }).ok).toBe(true);
    r.techs[TEMPORAL].points = GATE_COST - 1;
    const loaded = restoreEngine(e.save());
    for (const engine of [e, loaded]) {
      runSteps(engine);
      expect(engine.snapshot().victory).toEqual({ winner: g.player, condition: "technology" });
    }
    const summary = e.snapshot().victorySummary!;
    expect(summary.technologies).toBeGreaterThan(0);
    expect(summary.population).toBeGreaterThan(0);
    expect(loaded.snapshot().victorySummary).toEqual(summary);
  });
  it("alerts once per AI race, resets and awards an AI win", () => {
    const { g, e } = fresh(["technology"]);
    const other = g.races.findIndex((r, i) => r.present && i !== g.player);
    g.planets.find((p) => p.owner === other)!.items.push({ type: 6, costs: [{ kind: -1, amt: 20 }] });
    for (const t of g.science.techs) {
      if (isApplied(t.id)) {
        t.open[other] = true;
      }
    }
    const name = RACES[other].name;
    const discovery = `${name} discovered Temporal Engineering and began research.\nDon't let them finish it or you lose!`;
    const alerts = (galaxy: Galaxy) => galaxy.messages.events.filter((x) => x.text === discovery);
    runSteps(e);
    expect(alerts(g)).toHaveLength(0);
    runSteps(e);
    expect(alerts(g)).toHaveLength(1);
    const loaded = restoreEngine(e.save());
    const restored = loaded.debugGalaxy!()!;
    expect(loaded.snapshot().raceScores).toEqual(e.snapshot().raceScores);
    expect(loaded.snapshot().raceScores?.find((row) => row.race === name)?.temporalPoints).toBe(
      restored.temporal![other].points,
    );
    runSteps(loaded);
    expect(alerts(restored)).toHaveLength(1);
    resetGate(restored, other, restored.stars[0], 0);
    expect(restored.temporal![other].points).toBe(0);
    runSteps(loaded);
    expect(restored.temporal![other].points).toBeGreaterThan(0);
    expect(alerts(restored)).toHaveLength(1);
    for (let percent = 5; percent < 100; percent += 5) {
      restored.temporal![other].points = (GATE_COST * percent) / 100 - 1;
      runSteps(loaded);
      runSteps(loaded);
      const message =
        percent === 95
          ? `${name} reached 95%! Tomorrow Gate nearly complete!`
          : `${name} reached ${percent}% in Temporal Engineering.`;
      expect(restored.messages.events.filter((event) => event.text === message)).toHaveLength(1);
    }
    restored.temporal![other].points = GATE_COST - 1;
    runSteps(loaded);
    expect(loaded.snapshot()).toMatchObject({
      gameOver: "failure",
      victory: { winner: other, condition: "technology" },
    });
  });
  it("only resets on an enemy takeover and names the captured planet", () => {
    const { g } = fresh(["technology"]);
    const star = g.stars.find((star) => star.slots.some((s) => s.owner !== g.player && g.races[s.owner]?.present))!;
    const slot = star.slots.findIndex((s) => s.owner !== g.player && g.races[s.owner]?.present);
    const owner = star.slots[slot].owner;
    const field = (g.temporal![owner] = { open: true, weight: 0, points: 300, scientists: 0 });
    const env = { g, tables: loadTables(kingEconomy), planner: loadPlannerData(kingEconomy)!, rng: new MsvcRng(1) };
    changePlanetOwner(env, slot, star, owner, true);
    expect(field.points).toBe(300);
    changePlanetOwner(env, slot, star, g.player, true);
    expect(field).toMatchObject({ points: 0, open: true });
    expect(g.messages.events.at(-1)?.text).toContain(star.name + "-" + (slot + 1));
  });
  it("reassesses conquest pressure silently when gaining and losing the lead", () => {
    const { g, e } = fresh(["conquest"]);
    const rival = g.races.findIndex((r, i) => r.present && i !== g.player);
    for (const planet of g.planets) {
      planet.owner = NO_EMPIRE;
    }
    g.planets[0].owner = rival;
    g.planets[1].owner = g.player;
    g.conquestStart = colonyCounts(g);
    g.planets[2].owner = g.player;
    trackConquest(g);
    expect(g.conquestLeader).toBeUndefined();
    const events = [...g.messages.events];
    for (const owner of [g.player, NO_EMPIRE]) {
      for (const ai of g.ai) {
        ai.due = false;
      }
      g.planets[3].owner = owner;
      trackConquest(g);
      expect(g.conquestLeader).toBe(owner === g.player ? g.player : undefined);
      expect(g.ai.every((ai) => ai.due)).toBe(true);
      expect(g.messages.events).toEqual(events);
    }
    expect(e.snapshot().victory).toBeUndefined();
  });
  it("combines pressure only after conquest expansion and removes it after loss", () => {
    const { g } = fresh(["technology", "conquest"]);
    const rival = g.races.findIndex((r, i) => r.present && i !== g.player);
    const counts = colonyCounts(g);
    const assess = () => willingness(g, rival, g.player, 5, 10, counts);
    expect(assess().factors.conquest).toBe(0);
    g.temporal![g.player] = { open: true, weight: 0, points: 1, scientists: 0 };
    const initial = assess();
    counts[g.player] += counts.reduce((a, b) => a + b, 0) * 4;
    expect(assess().score).toBeGreaterThan(initial.score);
    counts[g.player] = g.conquestStart![g.player];
    expect(assess()).toEqual(initial);
  });
  it("scores retained progress once, including against allies", () => {
    const { g } = fresh(["technology"]);
    const other = g.races.findIndex((r, i) => r.present && i !== g.player);
    g.races[other].allies.add(g.player);
    const score = () => willingness(g, other, g.player, 9, 10, colonyCounts(g)).score;
    const base = score();
    const field = (g.temporal![g.player] = { open: true, scientists: 0, weight: 0, points: 1 });
    expect(score()).toBeGreaterThan(base);
    field.points = GATE_COST - 1;
    expect(score()).toBeGreaterThanOrEqual(65);
    resetGate(g, g.player, g.stars[0], 0);
    expect(score()).toBe(base);
  });
});

describe("score victories", () => {
  // Make one unit of production worth one point and isolate it from other categories.
  function standings(g: Galaxy) {
    g.scoreReference = { production: 250, attack: 0, research: 0, population: 0, colonies: 0 };
    for (const p of g.planets) {
      p.production = 0;
    }
    const player = g.planets.find((p) => p.owner === g.player)!;
    const rival = g.planets.find((p) => p.owner !== g.player && g.races[p.owner]?.present)!;
    return { player, rival };
  }

  it("requires positive whole points and a future deadline only for enabled rules", () => {
    expect(() => fresh(["scoreTarget"], { scoreTarget: 0 })).toThrow(/positive/);
    expect(() => fresh(["scoreTarget"], { scoreTarget: 2.5 })).toThrow(/positive/);
    expect(() => fresh(["scoreDeadline"], { scoreDeadline: 0 })).toThrow(/deadline/);
    const { e } = fresh(undefined, { scoreTarget: 1, scoreDeadline: 1 });
    runSteps(e, 1);
    expect(e.gameOver?.()).toBeNull();
    expect(e.snapshot().scoreTarget).toBeUndefined();
    expect(e.snapshot().scoreDeadline).toBeUndefined();
  });

  it.each([99, 100, 101])("checks %i points against a target of 100", (points) => {
    const { e, g } = fresh(["scoreTarget"], { scoreTarget: 100 });
    standings(g).player.production = points;
    runSteps(e, 1);
    expect(e.snapshot().victory).toEqual(points < 100 ? undefined : { winner: g.player, condition: "scoreTarget" });
  });

  it("waits on a tied crossing and awards the higher score", () => {
    const { e, g } = fresh(["scoreTarget"], { scoreTarget: 100 });
    const { player, rival } = standings(g);
    player.production = rival.production = 110;
    runSteps(e, 1);
    expect(e.gameOver?.()).toBeNull();
    rival.production = 120;
    runSteps(e, 1);
    expect(e.snapshot().victory).toEqual({ winner: rival.owner, condition: "scoreTarget" });
  });

  it("uses the final step's leader after restoring immediately before the deadline", () => {
    const { e, g } = fresh(["scoreDeadline"], { scoreDeadline: 2 });
    standings(g).rival.production = 110;
    runSteps(e, 1);
    expect(e.gameOver?.()).toBeNull();
    const loaded = restoreEngine(e.save());
    expect(loaded.snapshot().scoreDeadline?.tick).toBe(2);
    standings(loaded.debugGalaxy!()!).player.production = 120;
    runSteps(loaded, 1);
    expect(loaded.snapshot().victory).toEqual({ winner: g.player, condition: "scoreDeadline" });
  });

  it("plays overtime until a unique leader emerges", () => {
    const { e, g } = fresh(["scoreDeadline"], { scoreDeadline: 1 });
    const { player } = standings(g);
    runSteps(e, 1);
    expect(e.gameOver?.()).toBeNull();
    player.production = 50;
    runSteps(e, 1);
    expect(e.snapshot().victory).toEqual({ winner: g.player, condition: "scoreDeadline" });
  });

  it("preserves conquest on the scoring step", () => {
    const { e, g } = fresh(["conquest", "scoreDeadline"], { scoreDeadline: 1 });
    dropPresence(g, (i) => i === g.player);
    runSteps(e, 1);
    expect(e.snapshot().victory?.condition).toBe("conquest");
  });
});

describe("Relics", () => {
  it("uses a single available neutral system only once", () => {
    const { g } = fresh();
    const star = g.stars.find(s => s.slots.length && s.slots.every(p => p.owner === NO_EMPIRE))!;
    g.stars = [star];
    g.planets = g.planets.filter(p => p.star === star);
    placeRelics(g, 5);
    expect(g.relics?.planets).toHaveLength(1);
  });

  it("randomizes systems and planet slots by seed on the same scenario", () => {
    const layout = (seed: number) => {
      const { g } = fresh();
      placeRelics(g, seed);
      return g.relics!.planets.map(p => ({
        star: p.star.id,
        slot: p.star.planets.findIndex(q => q.id === p.planetId),
      }));
    };
    const layouts = [1, 2, 3, 4, 5].map(layout);
    expect(layout(1)).toEqual(layouts[0]);
    expect(new Set(layouts.map(rows => rows.map(p => p.star).sort().join(","))).size).toBeGreaterThan(1);
    expect(layouts.flat().some(p => p.slot > 0)).toBe(true);
  });

  it("increases AI pressure at majority and full control", () => {
    const { g } = fresh(["relics"]);
    const rival = g.races.findIndex((r, i) => r.present && i !== g.player);
    const threat = () => willingness(g, rival, g.player, 5, 10, colonyCounts(g)).factors.relics;
    const planets = g.relics!.planets;
    expect(planets).toHaveLength(3);
    planets[0].owner = g.player;
    expect(threat()).toBe(0);
    planets[1].owner = g.player;
    expect(threat()).toBe(40);
    planets[2].owner = g.player;
    expect(threat()).toBe(80);
  });

  it("reveals distinct neutral systems only when enabled", () => {
    const disabled = fresh(["conquest", "technology"]);
    expect(disabled.g.relics).toBeUndefined();
    const hidden = fresh();
    expect(hidden.g.relics).toBeDefined();
    expect(hidden.e.snapshot().knownStars).toEqual(disabled.e.snapshot().knownStars);
    expect(restoreEngine(hidden.e.save()).snapshot().knownStars).toEqual(hidden.e.snapshot().knownStars);
    const { g, e } = fresh(["relics"], { revealRelics: true });
    const planets = g.relics!.planets;
    expect(planets.length).toBeGreaterThan(0);
    expect(planets.length).toBeLessThan(10);
    expect(new Set(planets.map(p => p.star)).size).toBe(planets.length);
    for (const p of planets) {
      expect(p.owner).toBe(NO_EMPIRE);
      expect(RACES.every(r => p.star.knownBy.has(r.slot))).toBe(true);
      expect(e.snapshot().knownStars).toContain(p.star.id);
    }
  });

  it("restores the countdown, resets on split control and awards uninterrupted control", () => {
    const { g, e } = fresh(["relics"]);
    for (const p of g.relics!.planets) {
      p.owner = g.player;
    }
    runSteps(e, 1);
    const loaded = restoreEngine(e.save());
    const state = loaded.debugGalaxy!()!.relics!;
    expect(state.held).toBe(1);
    state.planets[0].owner = (g.player + 1) % EMPIRE_COUNT;
    runSteps(loaded, 1);
    expect(state.held).toBe(0);
    state.planets[0].owner = g.player;
    runSteps(loaded, 1);
    expect(state.held).toBe(1);
    state.held = 100 * 120 - 2;
    runSteps(loaded, 1);
    expect(loaded.gameOver!()).toBeNull();
    runSteps(loaded, 1);
    expect(loaded.snapshot().victory).toEqual({ winner: g.player, condition: "relics" });
  });
});
