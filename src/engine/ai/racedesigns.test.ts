import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine, restoreEngine } from "../index";
import { previewAiSetup } from "../preview";
import { designIndex } from "./designs";
import { BODY_TABLE } from "./bodyTable";
import { RACES } from "../races";
import { validateAiDesigns } from "./racedesigns";
import { validateDecks } from "./designeditor";

const scenario = () =>
  new Uint8Array(
    readFileSync(resolve(__dirname, "../../../../game/SCENARIO/KING.SCN")),
  );

describe("race designs (custom difficulty)", () => {
  it("the preview gives defaults for every race and the starting designs as editable drafts", () => {
    const p = previewAiSetup(scenario(), { playerRace: "Люди" });
    expect(Object.keys(p.tuning)).toHaveLength(RACES.length);
    expect(p.params.map((x) => x.key)).toContain("skill");
    expect(p.designs.length).toBeGreaterThan(0);
    const withDraft = p.designs.filter((d) => d.draft);
    expect(withDraft.length).toBeGreaterThan(0);
    for (const d of withDraft)
      expect(d.draft!.layers.length).toBe(
        BODY_TABLE.find((b) => b?.id === d.bodyId)!.layers,
      );
    expect(
      p.designs.every(
        (d) =>
          RACES.some((r) => r.nativeName === d.race) &&
          d.type >= 0 &&
          d.type < 7 &&
          d.sub >= 0 &&
          d.sub < 6,
      ),
    ).toBe(true);
  });
  it("an override replaces the slot of the race table and survives save / restore", () => {
    const row = previewAiSetup(scenario(), { playerRace: "Люди" }).designs.find(
      (d) => d.draft && d.race !== "Люди",
    )!;
    const draft = { ...row.draft!, name: "Custom-Hull" };
    const aiDesigns = { [row.race]: [{ type: row.type, sub: row.sub, draft }] };
    const e = createEngine({
      scenario: scenario(),
      seed: 1,
      newGameTick: true,
      ai: true,
      playerRace: "Люди",
      aiDesigns,
    });
    const g = e.debugGalaxy!()!;
    const race = RACES.findIndex((r) => r.nativeName === row.race);
    expect(g.designs[designIndex(race, row.type, row.sub)]?.name).toBe(
      "Custom-Hull",
    );
    const back = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(
      back.debugGalaxy!()!.designs[designIndex(race, row.type, row.sub)]?.name,
    ).toBe("Custom-Hull");
  });
  it("another race's hull is allowed for the AI; a bad slot, race or deck count is refused", () => {
    expect(validateAiDesigns({ nobody: [] })).toMatch(/unknown race/);
    const race = RACES[1].nativeName;
    const body = BODY_TABLE.find((b) => b && b.race === 0)!;
    const draft = {
      name: "X",
      bodyId: body.id,
      layers: Array.from({ length: body.layers }, () => []),
    };
    expect(validateAiDesigns({ [race]: [{ type: 9, sub: 0, draft }] })).toMatch(
      /type/,
    );
    expect(validateAiDesigns({ [race]: [{ type: 0, sub: 6, draft }] })).toMatch(
      /sub/,
    );
    const make = (d: typeof draft) => () =>
      createEngine({
        scenario: scenario(),
        seed: 1,
        newGameTick: true,
        ai: true,
        playerRace: "Люди",
        aiDesigns: { [race]: [{ type: 0, sub: 0, draft: d }] },
      });
    expect(make(draft)).not.toThrow(); // a hull of another race
    expect(make({ ...draft, layers: [] })).toThrow(/aiDesigns/);
    expect(make({ ...draft, name: " " })).toThrow(/aiDesigns/);
  });
});

describe("editable drafts of the AI's designs", () => {
  it("every start design that has a draft is a legal layout that builds again", () => {
    const rows = previewAiSetup(scenario(), { playerRace: "Люди" }).designs;
    const drafts = rows.filter((d) => d.draft);
    const unplaced = rows.filter((d) => d.bodyId !== undefined && !d.draft);
    expect(drafts.length).toBeGreaterThan(0);
    expect(unplaced.length).toBeLessThanOrEqual(Math.ceil(rows.length * 0.15)); // the AI packs by fit counts, not geometry: a few crowded designs (many engines on a small hull, big modules) have no legal layout and stay read-only
    for (const d of drafts)
      expect(validateDecks(d.draft!.bodyId, d.draft!.layers).ok).toBe(true);
  });
  it("an override with overlapping items is refused", () => {
    const row = previewAiSetup(scenario(), { playerRace: "Люди" }).designs.find(
      (d) => d.draft && d.draft.layers[0].length > 0,
    )!;
    const first = row.draft!.layers[0][0];
    const layers = row.draft!.layers.map((l, i) =>
      i === 0 ? [...l, { ...first }] : l,
    );
    const make = () =>
      createEngine({
        scenario: scenario(),
        seed: 1,
        newGameTick: true,
        ai: true,
        playerRace: "Люди",
        aiDesigns: {
          [row.race]: [
            { type: row.type, sub: row.sub, draft: { ...row.draft!, layers } },
          ],
        },
      });
    expect(make).toThrow(/overlap|items/);
  });
});
