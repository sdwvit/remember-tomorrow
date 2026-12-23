import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createEngine, restoreEngine } from "../../../../src/game/engine/index";
import { ACADEMY_KIND, LABORATORY_KIND, PROJECT_ORDER_TYPE } from "../../../../src/game/engine/economy/itemTypes";

const scenario = () => new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json")));
/** A new game starts every planet with automaton type 1 (the native dump); \`manual\` cancels it like the player's "Cancel automaton" click. */
const start = (manual = false) => {
  const e = createEngine({
    scenario: scenario(),
    seed: 3,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
  });
  const g = e.debugGalaxy!()!;
  const planet = g.planets.find((p) => p.owner === g.player)!;
  const id = planet.planetId;
  if (manual) {
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "cancelAutomaton",
      }).ok,
    ).toBe(true);
  }
  return { e, g, planet, id };
};

describe("project window rows (native 0042ab90 / 00429fa0)", () => {
  it("a new game's planet is automated: the rows are those of the screenshot", () => {
    const { e, id } = start();
    expect(e.projectMenu!(id).map((r) => r.label)).toEqual(["Ship", "Change automaton type", "Cancel automaton"]);
  });
  it("a manual planet lists the project kinds it can afford, then Ship and Automate", () => {
    const { e, id, planet } = start(true);
    const rows = e.projectMenu!(id);
    expect(rows.at(-2)).toEqual({
      id: "ship",
      label: "Ship",
      enabled: true,
    });
    expect(rows.at(-1)).toEqual({
      id: "automate",
      label: "Automate",
      enabled: true,
    });
    expect(rows.slice(0, -2).every((r) => /^kind:\d+$/.test(r.id))).toBe(true);
    expect(planet.getI(0x68)).toBe(0);
  });
  it("is empty for a planet that is not the player's", () => {
    const { e, g } = start();
    const other = g.planets.find((p) => p.owner !== g.player)!;
    expect(e.projectMenu!(other.planetId)).toEqual([]);
  });
  it("a project row pays its cost and queues the order item of that kind", () => {
    const { e, id, planet } = start(true);
    const row = e.projectMenu!(id).find((r) => r.id.startsWith("kind:"));
    if (!row) {
      return;
    } // nothing affordable on this start
    const kind = Number(row.id.slice(5));
    const before = planet.getF(0x50),
      items = planet.items.length;
    expect(e.dispatch({ type: "projectChoose", planetId: id, item: row.id }).ok).toBe(true);
    expect(planet.items.length).toBe(items + 1);
    expect(planet.items.at(-1)!.type).toBe(0x6f + kind);
    expect(planet.getF(0x50)).toBeLessThan(before);
    expect(
      e.projectMenu!(id).some((r) => r.id === row.id) &&
        planet.items.filter((i) => i.type === 0x6f + kind || i.type === kind).length >= planet.getI(0x7c + 4 * kind),
    ).toBe(false);
  });
  it("a row that is not offered is refused and changes nothing", () => {
    const { e, id, planet } = start(true);
    const items = planet.items.length;
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "cancelAutomaton",
      }).ok,
    ).toBe(false); // already manual
    expect(e.dispatch({ type: "projectChoose", planetId: id, item: "kind:99" }).ok).toBe(false);
    expect(planet.items.length).toBe(items);
  });
  it("automaton: pick a type, the menu changes, change it, cancel it", () => {
    const { e, id, planet } = start(true);
    expect(e.projectChoices!(id, "automate").map((r) => r.label)).toEqual([
      "Balanced",
      "Scientific",
      "Agrarian",
      "Industrial",
    ]);
    expect(e.dispatch({ type: "projectChoose", planetId: id, item: "automate" }).ok).toBe(false); // no type picked
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "automate",
        choice: "automaton:3",
      }).ok,
    ).toBe(true);
    expect([planet.getI(0x68), planet.getI(0x6c)]).toEqual([3, 0]);
    expect(e.projectMenu!(id).map((r) => r.label)).toEqual(["Ship", "Change automaton type", "Cancel automaton"]); // the screenshot's rows
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "changeAutomaton",
        choice: "automaton:2",
      }).ok,
    ).toBe(true);
    expect(planet.getI(0x68)).toBe(2);
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "cancelAutomaton",
      }).ok,
    ).toBe(true);
    expect([planet.getI(0x68), planet.getI(0x6c), planet.getI(0x70)]).toEqual([0, 0, 0]);
  });
  it("an automaton plans by itself on the economy tick, a manual planet builds nothing", () => {
    const manual = start(true),
      auto = start(true);
    expect(
      auto.e.dispatch({
        type: "projectChoose",
        planetId: auto.id,
        item: "automate",
        choice: "automaton:1",
      }).ok,
    ).toBe(true);
    for (let i = 0; i < 24; i++) {
      manual.e.dispatch({ type: "advanceTick" });
      auto.e.dispatch({ type: "advanceTick" });
    }
    expect(manual.planet.items.length).toBe(10);
    expect(auto.planet.items.length).toBeGreaterThan(10);
  });
  it("the ship picker lists New prototype first; a design is queued count times as ship orders", () => {
    const { e, g, id, planet } = start(true);
    const choices = e.projectChoices!(id, "ship");
    expect(choices[0].id).toBe("newPrototype");
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "ship",
        choice: "newPrototype",
      }).ok,
    ).toBe(false);
    const design = choices[1];
    if (!design) {
      return;
    } // a new game has no designs of its own yet
    const before = planet.items.length;
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "ship",
        choice: design.id,
        count: 2,
      }).ok,
    ).toBe(true);
    expect(planet.items.length).toBe(before + 2);
    expect(planet.items.at(-1)!.type).toBeGreaterThanOrEqual(1000);
    void g;
  });
});

describe("planet buildings and the info panel", () => {
  it("constructs one academy per planet using laboratory costs, and preserves it in a save", () => {
    const { e, id, planet } = start(true);
    for (const row of e.planetQueue!(id)!.slice().reverse()) {
      expect(e.dispatch({ type: "cancelProject", planetId: id, index: row.index }).ok).toBe(true);
    }
    const academy = `kind:${ACADEMY_KIND}`;
    const lab = e.projectInfo!(id, `kind:${LABORATORY_KIND}`)!;
    expect(lab.output).toEqual({ heading: "Production", rates: [{ label: "Research", amount: expect.any(String) }] });
    expect(e.projectInfo!(id, academy)).toMatchObject({
      costs: lab.costs,
      months: lab.months,
      output: { heading: "Enables boarding troops and colonists", rates: [] },
    });
    const workers = planet.freeStock;
    expect(e.dispatch({ type: "projectChoose", planetId: id, item: academy }).ok).toBe(true);
    expect(planet.freeStock).toBe(workers - lab.costs.find((c) => c.label === "Workers")!.amount);
    expect(e.projectMenu!(id).some((r) => r.id === academy)).toBe(false);
    expect(e.planetBuildings!(id)!.buildings.find((b) => b.kind === ACADEMY_KIND)).toMatchObject({ built: 0 });
    for (let k = 0; k < 6; k++) {
      planet.setStock(k, 30000);
    }
    planet.production = 1000;
    for (let i = 0; i < 3; i++) {
      expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    }
    expect(planet.items.find((it) => it.type === ACADEMY_KIND)?.costs).toEqual([{ kind: -1, amt: 0 }]);
    expect(planet.research).toBe(0);
    expect(e.projectMenu!(id).some((r) => r.id === academy)).toBe(false);
    const saved = restoreEngine(e.save());
    expect(saved.planetBuildings!(id)!.buildings.find((b) => b.kind === ACADEMY_KIND)).toMatchObject({ built: 1 });
    expect(saved.dispatch({ type: "buildingAction", planetId: id, kind: ACADEMY_KIND, action: "destroy" }).ok).toBe(true);
    expect(saved.projectMenu!(id).some((r) => r.id === academy)).toBe(true);
  });
  it.each([
    { name: "rich", type: 0, factoryCap: 6, target: 5 },
    { name: "normal", type: 2, factoryCap: 3, target: 2 },
  ])("automatically queues an academy after $target factories on a $name planet", ({ type, factoryCap, target }) => {
    const { e, id, planet } = start(true);
    for (const row of e.planetQueue!(id)!.slice().reverse()) {
      expect(e.dispatch({ type: "cancelProject", planetId: id, index: row.index }).ok).toBe(true);
    }
    planet.type = type;
    planet.setKindCap(7, planet.items.filter((it) => it.type === 7).length);
    planet.setKindCap(8, factoryCap);
    const factory = planet.items.find((it) => it.type === 8)!;
    planet.items = planet.items.filter((it) => it.type !== 8);
    planet.items.push(...Array.from({ length: target - 1 }, () => ({ ...factory })));
    planet.freeStock = 3000;
    expect(e.dispatch({ type: "projectChoose", planetId: id, item: "automate", choice: "automaton:1" }).ok).toBe(true);
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    const order = planet.items.find((it) => it.type === PROJECT_ORDER_TYPE + 8);
    expect(order).toBeDefined();
    expect(planet.items.some((it) => it.type === PROJECT_ORDER_TYPE + ACADEMY_KIND)).toBe(false);
    order!.sub = []; // The factory has been fully paid; the next tick completes it.
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    expect(planet.items.filter((it) => it.type === 8)).toHaveLength(target);
    expect(planet.items.some((it) => it.type === PROJECT_ORDER_TYPE + ACADEMY_KIND)).toBe(true);
  });
  it("skips automatic academy construction on poor planets", () => {
    const { e, id, planet } = start(true);
    for (const row of e.planetQueue!(id)!.slice().reverse()) {
      expect(e.dispatch({ type: "cancelProject", planetId: id, index: row.index }).ok).toBe(true);
    }
    planet.type = 1;
    planet.setKindCap(7, planet.items.filter((it) => it.type === 7).length);
    planet.setKindCap(8, 1);
    planet.freeStock = 3000;
    expect(e.dispatch({ type: "projectChoose", planetId: id, item: "automate", choice: "automaton:1" }).ok).toBe(true);
    expect(e.dispatch({ type: "advanceTick" }).ok).toBe(true);
    expect(planet.items.some((it) => it.type === PROJECT_ORDER_TYPE + ACADEMY_KIND)).toBe(false);
    expect(e.planetQueue!(id)!.length).toBeGreaterThan(0);
  });
  it("lists built kinds and queued orders; a paid project shows up as a queued order", () => {
    const { e, id, planet } = start(true);
    const before = e.planetBuildings!(id)!;
    expect(before.buildings.every((b) => b.built + b.queued.length > 0)).toBe(true);
    const row = e.projectMenu!(id).find((r) => r.id.startsWith("kind:"));
    if (!row) {
      return;
    }
    const kind = Number(row.id.slice(5));
    const info = e.projectInfo!(id, row.id)!;
    expect(info.name).toBe(e.projectMenu!(id).find((r) => r.id === row.id)!.label);
    expect(info.costs.every((c) => c.amount > 0)).toBe(true);
    e.dispatch({ type: "projectChoose", planetId: id, item: row.id });
    const after = e.planetBuildings!(id)!.buildings.find((b) => b.kind === kind)!;
    expect(after.queued.length).toBe((before.buildings.find((b) => b.kind === kind)?.queued.length ?? 0) + 1);
    expect(planet.items.at(-1)!.type).toBe(0x6f + kind);
  });
  it("has no info for rows that are not kinds", () => {
    const { e, id } = start();
    expect(e.projectInfo!(id, "ship")).toBeNull();
  });
});

describe("building floating window (native 0042c760 / 0042c2a0)", () => {
  const builtKinds = (planet: ReturnType<typeof start>["planet"]) => [
    ...new Set(planet.items.filter((i) => i.type < 0x6f).map((i) => i.type)),
  ];
  it("lists Information plus one destroy row for a single building, and Destroy one / Destroy all for several", () => {
    const { e, id, planet } = start();
    const kind = builtKinds(planet)[0];
    const count = planet.items.filter((i) => i.type === kind).length;
    const ids = e.buildingMenu!(id, kind).map((r) => r.id);
    expect(ids).toEqual(count > 1 ? ["info", "destroyOne", "destroyAll"] : ["info", "destroy"]);
    expect(e.buildingMenu!(id, 5 + 0x100)).toEqual([]);
  });
  it("info is a no-op; the academy describes specialist training", () => {
    const { e, id, planet } = start();
    const kind = builtKinds(planet)[0];
    const n = planet.items.length;
    expect(e.dispatch({ type: "buildingAction", planetId: id, kind, action: "info" }).ok).toBe(true);
    expect(planet.items.length).toBe(n);
    expect(e.buildingInfo!(ACADEMY_KIND).title).toBe("ACADEMY");
    expect(e.buildingInfo!(ACADEMY_KIND).text).toContain("troops and colonists");
    expect(e.buildingInfo!(0).title).toContain("RIIDIUM");
  });
  it("destroying refunds the cost and removes the item; the last yard cannot go", () => {
    const { e, id, planet } = start();
    const yards = planet.items.filter((i) => [8, 9, 11].includes(i.type));
    if (yards.length === 1) {
      const kind = yards[0].type;
      expect(e.buildingMenu!(id, kind).find((r) => r.id.startsWith("destroy"))!.enabled).toBe(false);
      expect(
        e.dispatch({
          type: "buildingAction",
          planetId: id,
          kind,
          action: "destroy",
        }).ok,
      ).toBe(false);
    }
    const other = builtKinds(planet).find((k) => ![8, 9, 11].includes(k));
    if (other === undefined) {
      return;
    }
    const n = planet.items.length,
      stock = planet.getF(0x50);
    const row = e.buildingMenu!(id, other).find((r) => r.id.startsWith("destroy"))!;
    expect(
      e.dispatch({
        type: "buildingAction",
        planetId: id,
        kind: other,
        action: row.id as "destroy",
      }).ok,
    ).toBe(true);
    expect(planet.items.length).toBe(n - 1);
    expect(planet.getF(0x50)).toBeGreaterThanOrEqual(stock);
  });
});

describe("planet queue (native list 004a54a0 / click 00428bd0 / months 00427c70)", () => {
  const manualWithProject = () => {
    const x = start(true);
    const row = x.e.projectMenu!(x.id).find((r) => r.id.startsWith("kind:"));
    if (!row) {
      return null;
    }
    expect(x.e.dispatch({ type: "projectChoose", planetId: x.id, item: row.id }).ok).toBe(true);
    return x;
  };
  it("lists project orders first-on-top with the native text", () => {
    const x = manualWithProject();
    expect(x).not.toBeNull();
    if (!x) {
      return;
    }
    const q = x.e.planetQueue!(x.id)!;
    expect(q.length).toBeGreaterThan(0);
    expect(q[0].name).not.toBe("");
    expect(q[0].lacking || q[0].monthsLeft !== null).toBe(true);
    expect(
      q.every(
        (r, i) => r.index === x.planet.items.indexOf(x.planet.items[r.index]) && (i === 0 || q[i - 1].index < r.index),
      ),
    ).toBe(true);
  });
  it("cancelling removes the order and gives a project price back; unknown index is refused", () => {
    const x = manualWithProject();
    expect(x).not.toBeNull();
    if (!x) {
      return;
    }
    const q = x.e.planetQueue!(x.id)!;
    const stock = x.planet.getF(0x50),
      n = x.planet.items.length;
    expect(x.e.dispatch({ type: "cancelProject", planetId: x.id, index: q[0].index }).ok).toBe(true);
    expect(x.planet.items.length).toBe(n - 1);
    expect(x.planet.getF(0x50)).toBeGreaterThan(stock);
    expect(x.e.dispatch({ type: "cancelProject", planetId: x.id, index: 9999 }).ok).toBe(false);
  });
});

describe("Constructor designs as player designs", () => {
  it("saveDesign adds a design the ship picker lists, replaces by name, deleteDesign removes it", () => {
    const { e, g, id } = start();
    const body = BODY_TABLE.find((b) => b && b.race === g.player && b.typeNo <= 3)!;
    const draft = {
      name: "Test-1",
      bodyId: body.id,
      layers: Array.from({ length: body.layers }, () => []),
    };
    expect(e.dispatch({ type: "saveDesign", draft }).ok).toBe(true);
    expect(e.projectChoices!(id, "ship").map((r) => r.label)).toContain("Test-1");
    expect(e.dispatch({ type: "saveDesign", draft }).ok).toBe(true);
    expect(g.playerDesigns!.filter((d) => d.name === "Test-1")).toHaveLength(1);
    expect(e.dispatch({ type: "saveDesign", draft: { ...draft, bodyId: -5 } }).ok).toBe(false);
    expect(e.dispatch({ type: "saveDesign", draft: { ...draft, name: " " } }).ok).toBe(false);
    const pick = e.projectChoices!(id, "ship").find((r) => r.label === "Test-1")!;
    expect(
      e.dispatch({
        type: "projectChoose",
        planetId: id,
        item: "ship",
        choice: pick.id,
      }).ok,
    ).toBe(true);
    expect(e.planetQueue!(id)!.some((r) => r.ship && r.name === "Test-1")).toBe(true);
    expect(e.dispatch({ type: "deleteDesign", name: "Test-1" }).ok).toBe(true);
    expect(e.dispatch({ type: "deleteDesign", name: "Test-1" }).ok).toBe(false);
  });
});
