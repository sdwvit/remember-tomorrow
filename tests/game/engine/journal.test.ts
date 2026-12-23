// The message journal: every posted message is an event; the per-kind pause setting stops the clock at the event that posted it.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngine } from "../../../src/game/engine/index";
import { BODY_TABLE } from "../../../src/game/engine/ai/bodyTable";
import { logMessage, MESSAGE_KIND, MESSAGE_KINDS } from "../../../src/game/engine/ai/messages";

const newEngine = () =>
  createEngine({
    scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    seed: 5,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
  });

describe("message journal", () => {
  it("every message becomes an event with its refs; read marks and clearing work; pause is on by default", () => {
    const e = newEngine();
    const g = e.debugGalaxy!()!;
    expect(Object.keys(e.snapshot().notifications).map(Number)).toEqual([...MESSAGE_KINDS]);
    expect(Object.values(e.snapshot().notifications).every((on) => on)).toBe(true);
    logMessage(g, MESSAGE_KIND.planetCaptured, g.stars[3], `Планета захвачена: ${g.stars[3].name}`, [g.stars[3].name]);
    const [ev] = e.snapshot().events;
    expect(ev).toMatchObject({
      kind: MESSAGE_KIND.planetCaptured,
      starId: g.stars[3].id,
      args: [g.stars[3].name],
      read: false,
    });
    expect(e.snapshot().pausedByEvent).toBeNull();
    expect(e.dispatch({ type: "markEventsRead", upToId: ev.id }).ok).toBe(true);
    expect(e.snapshot().events[0].read).toBe(true);
    expect(e.dispatch({ type: "clearEvents" }).ok).toBe(true);
    expect(e.snapshot().events).toEqual([]);
  });

  it("setNotification validates the kind and flips one kind", () => {
    const e = newEngine();
    expect(e.dispatch({ type: "setNotification", kind: 1, pause: true }).ok).toBe(false); // kinds 1 and 2 are never posted
    expect(
      e.dispatch({
        type: "setNotification",
        kind: MESSAGE_KIND.war,
        pause: false,
      }).ok,
    ).toBe(true);
    const n = e.snapshot().notifications;
    expect(n[MESSAGE_KIND.war]).toBe(false);
    expect(n[MESSAGE_KIND.alliance]).toBe(true);
  });

  it("the clock stops after the step that posted an event of a pause kind and names the event", () => {
    const e = newEngine();
    const g = e.debugGalaxy!()!;
    const id = g.planets.find((p) => p.owner === g.player)!.planetId;
    e.dispatch({
      type: "projectChoose",
      planetId: id,
      item: "cancelAutomaton",
    });
    const body = BODY_TABLE.find((b) => b && b.race === g.player && b.class >= 2 && b.typeNo <= 8)!;
    e.dispatch({
      type: "saveDesign",
      draft: {
        name: "Flyer",
        bodyId: body.id,
        layers: Array.from({ length: body.layers }, () => []),
      },
    });
    e.dispatch({
      type: "projectChoose",
      planetId: id,
      item: "ship",
      choice: e.projectChoices!(id, "ship").find((r) => r.label === "Flyer")!.id,
    });
    // without the setting the ship is built and only a log row appears
    const quiet = newEngine();
    for (const k of MESSAGE_KINDS) {
      quiet.dispatch({ type: "setNotification", kind: k, pause: false });
    }
    const gq = quiet.debugGalaxy!()!;
    const idq = gq.planets.find((p) => p.owner === gq.player)!.planetId;
    quiet.dispatch({
      type: "projectChoose",
      planetId: idq,
      item: "cancelAutomaton",
    });
    quiet.dispatch({
      type: "saveDesign",
      draft: {
        name: "Flyer",
        bodyId: body.id,
        layers: Array.from({ length: body.layers }, () => []),
      },
    });
    quiet.dispatch({
      type: "projectChoose",
      planetId: idq,
      item: "ship",
      choice: quiet.projectChoices!(idq, "ship").find((r) => r.label === "Flyer")!.id,
    });
    for (let i = 0; i < 240 && !quiet.snapshot().events.some((ev) => ev.kind === MESSAGE_KIND.fleetBuilt); i++) {
      quiet.dispatch({ type: "advanceStep" });
    }
    expect(quiet.snapshot().events.some((ev) => ev.kind === MESSAGE_KIND.fleetBuilt)).toBe(true);
    expect(quiet.snapshot().pausedByEvent).toBeNull();
    // with the setting the clock stops at that step
    for (const k of MESSAGE_KINDS) {
      e.dispatch({ type: "setNotification", kind: k, pause: false });
    }
    e.dispatch({
      type: "setNotification",
      kind: MESSAGE_KIND.fleetBuilt,
      pause: true,
    });
    e.dispatch({ type: "setPaused", paused: false });
    let steps = 0;
    while (e.snapshot().pausedByEvent === null && steps++ < 2400) {
      e.dispatch({ type: "advanceStep" });
    }
    const s = e.snapshot();
    expect(s.clock.paused).toBe(true);
    const ev = s.events.find((x) => x.id === s.pausedByEvent)!;
    expect(ev.kind).toBe(MESSAGE_KIND.fleetBuilt);
    expect(ev.text).toMatch(/^Fleet built: /);
    e.dispatch({ type: "setPaused", paused: false });
    e.dispatch({ type: "advanceStep" });
    expect(e.snapshot().pausedByEvent).toBeNull(); // the next run clears the mark
  });
});
