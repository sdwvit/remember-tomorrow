import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine, restoreEngine } from "../../../../src/game/engine/index";
import { previewAiSetup } from "../../../../src/game/engine/preview";
import type { AiCtx } from "../../../../src/game/engine/ai/aictx";
import { takeShipToBuild } from "../../../../src/game/engine/economy/shiporders";
import { EconPlanet } from "../../../../src/game/engine/economy/tickOutput";
import { fuelOf } from "../../../../src/game/engine/ai/equip";
import { designIndex } from "../../../../src/game/engine/ai/designs";
import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";
import { RACES } from "../../../../src/game/engine/races";
import { validateAiDesigns } from "../../../../src/game/engine/ai/racedesigns";
import * as playerDesign from "../../../../src/game/engine/ai/playerdesign";
import { validateDecks } from "../../../../src/game/engine/ai/designeditor";

const scenario = () =>
  new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));

describe("race designs (custom difficulty)", () => {
  it("builds later layouts only on demand and reuses them across tab switches", () => {
    const preview = previewAiSetup(scenario(), { playerRace: "Humans" });
    const race = preview.designs[0].race;
    const layout = vi.spyOn(playerDesign, "draftOf");
    try {
      const rows = preview.laterDesigns(race, 1);
      expect(rows.length).toBeGreaterThan(0);
      expect(layout).not.toHaveBeenCalled();
      const draft = rows[0].draft;
      expect(preview.laterDesigns(race, 1)[0].draft).toBe(draft);
      expect(layout).toHaveBeenCalledTimes(1);
    } finally {
      layout.mockRestore();
    }
  });
  it("the preview gives defaults for every race and the starting designs as editable drafts", () => {
    const p = previewAiSetup(scenario(), { playerRace: "Humans" });
    expect(Object.keys(p.tuning)).toHaveLength(RACES.length);
    expect(p.params.map((x) => x.key)).toContain("skill");
    expect(p.designs.length).toBeGreaterThan(0);
    const withDraft = p.designs.filter((d) => d.draft);
    expect(withDraft.some((d) => (d.range ?? 0) > 0)).toBe(true);
    expect(withDraft.length).toBeGreaterThan(0);
    for (const d of withDraft) {
      expect(d.range).toBe(fuelOf(d.draft!.layers.flat()));
      expect(d.draft!.layers.length).toBe(BODY_TABLE.find((b) => b?.id === d.bodyId)!.layers);
    }
    expect(
      p.designs.every(
        (d) => RACES.some((r) => r.name === d.race) && d.type >= 0 && d.type < 7 && d.sub >= 0 && d.sub < 6,
      ),
    ).toBe(true);
  });
  it("an override replaces the slot of the race table and survives save / restore", () => {
    const row = previewAiSetup(scenario(), { playerRace: "Humans" }).designs.find(
      (d) => d.draft && d.race !== "Humans",
    )!;
    const draft = { ...row.draft!, name: "Custom-Hull" };
    const aiDesigns = { [row.race]: [{ type: row.type, sub: row.sub, draft }] };
    const e = createEngine({
      scenario: scenario(),
      seed: 1,
      newGameTick: true,
      ai: true,
      playerRace: "Humans",
      aiDesigns,
    });
    const g = e.debugGalaxy!()!;
    const race = RACES.findIndex((r) => r.name === row.race);
    expect(g.designs[designIndex(race, row.type, row.sub)]?.name).toBe("Custom-Hull");
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(back.debugGalaxy!()!.designs[designIndex(race, row.type, row.sub)]?.name).toBe("Custom-Hull");
  });
  it("rotates added designs on actual orders and remembers the next variant after loading", () => {
    const row = previewAiSetup(scenario(), { playerRace: "Humans" }).designs.find(
      (d) => d.draft && d.race !== "Humans",
    )!;
    const { type, sub } = row;
    const race = RACES.findIndex((r) => r.name === row.race);
    const aiDesigns = {
      [row.race]: ["Original", "Extra"].map((name, i) => ({ type, sub, extra: i > 0, draft: { ...row.draft!, name } })),
    };
    const engine = createEngine({
      scenario: scenario(),
      seed: 1,
      newGameTick: true,
      ai: true,
      playerRace: "Humans",
      aiDesigns,
    });
    const build = (e: typeof engine) => {
      const g = e.debugGalaxy!()!;
      const planet = new EconPlanet({ empire: race });
      planet.star = g.stars[0];
      g.ai[race].plans.q0 = [
        { key: planet.star, nodes: [{ empire: race, kind: type, sub, target: null, flag: 0, serial: 1 }] },
      ];
      expect(takeShipToBuild({ g, ctx: () => ({ g }) as AiCtx }, planet)).toBe(true);
      return planet.items[0].shipName;
    };
    expect(build(engine)).toBe("Original");
    const restored = restoreEngine(JSON.parse(JSON.stringify(engine.save())));
    expect(build(restored)).toBe("Extra");
    expect(build(restored)).toBe("Original");
  });
  it("another race's hull is allowed for the AI; a bad slot, race or deck count is refused", () => {
    expect(validateAiDesigns({ nobody: [] })).toMatch(/unknown race/);
    const race = RACES[1].name;
    const body = BODY_TABLE.find((b) => b && b.race === 0)!;
    const draft = {
      name: "X",
      bodyId: body.id,
      layers: Array.from({ length: body.layers }, () => []),
    };
    expect(validateAiDesigns({ [race]: [{ type: 9, sub: 0, draft }] })).toMatch(/type/);
    expect(validateAiDesigns({ [race]: [{ type: 0, sub: 6, draft }] })).toMatch(/sub/);
    const make = (d: typeof draft) => () =>
      createEngine({
        scenario: scenario(),
        seed: 1,
        newGameTick: true,
        ai: true,
        playerRace: "Humans",
        aiDesigns: { [race]: [{ type: 0, sub: 0, draft: d }] },
      });
    expect(make(draft)).not.toThrow(); // a hull of another race
    expect(make({ ...draft, layers: [] })).toThrow(/aiDesigns/);
    expect(make({ ...draft, name: " " })).toThrow(/aiDesigns/);
  });
});

describe("editable drafts of the AI's designs", () => {
  it("every start design that has a draft is a legal layout that builds again", () => {
    const rows = previewAiSetup(scenario(), { playerRace: "Humans" }).designs;
    const drafts = rows.filter((d) => d.draft);
    const unplaced = rows.filter((d) => d.bodyId !== undefined && !d.draft);
    expect(drafts.length).toBeGreaterThan(0);
    expect(unplaced.length).toBeLessThanOrEqual(Math.ceil(rows.length * 0.15)); // the AI packs by fit counts, not geometry: a few crowded designs (many engines on a small hull, big modules) have no legal layout and stay read-only
    for (const d of drafts) {
      expect(validateDecks(d.draft!.bodyId, d.draft!.layers).ok).toBe(true);
    }
  });
  it("an override with overlapping items is refused", () => {
    const row = previewAiSetup(scenario(), { playerRace: "Humans" }).designs.find(
      (d) => d.draft && d.draft.layers[0].length > 0,
    )!;
    const first = row.draft!.layers[0][0];
    const layers = row.draft!.layers.map((l, i) => (i === 0 ? [...l, { ...first }] : l));
    const make = () =>
      createEngine({
        scenario: scenario(),
        seed: 1,
        newGameTick: true,
        ai: true,
        playerRace: "Humans",
        aiDesigns: {
          [row.race]: [{ type: row.type, sub: row.sub, draft: { ...row.draft!, layers } }],
        },
      });
    expect(make).toThrow(/overlap|items/);
  });
});
