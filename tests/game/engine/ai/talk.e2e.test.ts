// The player-initiated audience end to end: talkTo -> the race script's MainConv menu -> the economy dialogs (loan, payback, ship orders) move real planet stocks.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEngine } from "../../../../src/game/engine/index";
import { designIndex } from "../../../../src/game/engine/ai/designs";
import { makeShipDesign } from "../../../helpers/ships";
import { installScriptData, makeVmScriptHost } from "../../../../src/game/engine/ai/vmhost";
import type { Galaxy } from "../../../../src/game/engine/ai/model";
import type { ScriptHost } from "../../../../src/game/engine/ai/script";
import { readScriptText } from "../../../../src/game/engine/ai/vm/scriptFile";

const RESOURCE_BASE = 0x34; // planet +0x34 + 4 * resource (scriptbind.ts)
const BURMITON = 0;
const newEngine = () =>
  createEngine({
    scenario: new Uint8Array(readFileSync(resolve(__dirname, "../../../../public/json/scenarios/TheKingOnAHill.scn.json"))),
    seed: 5,
    newGameTick: true,
    ai: true,
    playerRace: "Humans",
  });
const stock = (g: Galaxy, race: number, resource = BURMITON) =>
  g.planets.filter((p) => p.owner === race).reduce((s, p) => s + p.getF(RESOURCE_BASE + 4 * resource), 0);
const END_TALK = -11103;

/** A script host over a fresh galaxy plus a partner race that likes the player and has an economic treaty (the Economy entry of the talk menu needs both). */
function setup(relations = 9) {
  const g = newEngine().debugGalaxy!()!;
  const host = makeVmScriptHost(g, undefined, () => 0.5);
  const partner = g.races.map((_, i) => i).find((i) => i !== g.player && g.planets.some((p) => p.owner === i))!;
  const attrs = (host.debugVm as any).scopes.get(partner + 2).attrs as Map<string, { value: number }>;
  attrs.get("RELATIONS")!.value = relations;
  attrs.get("ECONOMICALTREATY")!.value = -11111;
  g.planets.find((p) => p.owner === partner)!.setF(RESOURCE_BASE + 4 * BURMITON, 5000); // a partner with reserves worth lending
  return { g, host, partner, attrs };
}
const open = (host: ScriptHost) => host.pendingDialog!()!;
const labelsOf = (host: ScriptHost) => open(host).options.map((o) => o.label);
/** Close every open (sub)menu: ending a sub-menu returns to the talk menu, ending that one closes the audience. */
const hangUp = (host: ScriptHost) => {
  for (let i = 0; i < 5 && host.pendingDialog?.(); i++) {
    host.answerDialog!(END_TALK);
  }
};
const choose = (host: ScriptHost, label: string | RegExp) => {
  const option = open(host).options.find((o) => (typeof label === "string" ? o.label === label : label.test(o.label)));
  if (!option) {
    throw new Error(`no option ${label} in ${labelsOf(host).join(" | ")}`);
  }
  host.answerDialog!(option.value);
};

describe("player audience", () => {
  beforeAll(() => installScriptData({ text: readScriptText() }));
  afterAll(() => installScriptData(null));

  it("the engine command opens the talk menu of a met race and the options lead back to it", () => {
    const e = newEngine();
    const g = e.debugGalaxy!()!;
    const other = g.races.map((_, i) => i).find((i) => i !== g.player)!;
    expect(e.dispatch({ type: "talkTo", race: other }).ok).toBe(true);
    const menu = e.snapshot().dialog!;
    expect(menu.speakerRace).toBe(other);
    expect(menu.options.map((o) => o.label)).toEqual(["military_attach", "politics", "end_the_negotiations"]); // no Economy: relations 5 and no economic treaty
    expect(e.dispatch({ type: "answerDialog", choice: 2 }).ok).toBe(true); // Politics
    expect(e.dispatch({ type: "talkTo", race: other }).ok).toBe(false); // a conversation is already open
    expect(e.dispatch({ type: "answerDialog", choice: END_TALK }).ok).toBe(true); // leaves Politics for the talk menu
    expect(e.snapshot().dialog?.options.length).toBe(3);
    expect(e.dispatch({ type: "answerDialog", choice: END_TALK }).ok).toBe(true);
    expect(e.snapshot().dialog).toBeNull();
  });

  it("the Economy entry needs relations above 5 and an economic treaty", () => {
    const { host, partner, attrs } = setup(5);
    host.talkTo!(partner);
    expect(labelsOf(host)).not.toContain("economy");
    attrs.get("RELATIONS")!.value = 9;
    hangUp(host);
    host.talkTo!(partner);
    expect(labelsOf(host)).toContain("economy");
  });

  it("a granted loan moves the stock from the partner to the player and records the debt; paying it back returns it", () => {
    const { g, host, partner, attrs } = setup();
    const partnerBefore = stock(g, partner);
    const playerBefore = stock(g, g.player);
    host.talkTo!(partner);
    choose(host, "economy");
    choose(host, "we_ask_you");
    host.answerDialog!(1000); // "plus_1000_tons"
    expect(open(host).text).toContain("1000");
    host.answerDialog!(0); // OK
    expect(open(host).text).toMatch(/per_year_with/);
    choose(host, "agree");
    expect(partnerBefore - stock(g, partner)).toBeGreaterThanOrEqual(1000); // native 004314f0 takes one extra per planet (share + 1)
    expect(stock(g, g.player)).toBeCloseTo(playerBefore + 1000, 0);
    expect(attrs.get("RESOURCEOWED")!.value).toBe(1000);
    hangUp(host);
    // payback
    host.talkTo!(partner);
    choose(host, "economy");
    choose(host, "we_are_ready");
    expect(stock(g, partner)).toBeGreaterThan(partnerBefore - 1000);
    expect(stock(g, g.player)).toBeLessThan(playerBefore + 1000);
  });

  it("a loan the partner cannot cover is refused without moving anything", () => {
    const { g, host, partner } = setup();
    const total = stock(g, partner);
    host.talkTo!(partner);
    choose(host, "economy");
    choose(host, "we_ask_you");
    for (let i = 0; i < Math.ceil(total / 1000) + 1; i++) {
      host.answerDialog!(1000);
    }
    host.answerDialog!(0);
    expect(open(host).text).toMatch(/at_the_moment_our/);
    expect(stock(g, partner)).toBeCloseTo(total, 0);
  });

  it("the ship order entry lists the player's own designs by class and model (id 46 enumerates them)", () => {
    const { g, host, partner } = setup();
    const model = (name: string, sizeIndex: number) =>
      makeShipDesign({
        name,
        sizeIndex,
        capacity: 100,
        costs: [1, 2, 3, 4, 5],
        refs: 1,
      });
    g.designs[designIndex(g.player, 0, 1)] = model("Hawk", 5);
    g.designs[designIndex(g.player, 0, 2)] = model("Bumblebee", 5);
    host.talkTo!(partner);
    choose(host, "economy");
    choose(host, "due_to_a");
    choose(host, "place_an_order");
    expect(labelsOf(host)).toEqual(["class Light cruiser (2)", "end_conversation"]);
    host.answerDialog!(open(host).options[0].value);
    expect(open(host).text).toBe("choose_a_design Light cruiser");
    expect(labelsOf(host)).toEqual(["model Hawk", "model Bumblebee", "end_conversation"]);
    choose(host, "model Hawk");
    expect(labelsOf(host)).toEqual(["place_an_order", "end_conversation"]);
    const before = [stock(g, partner), stock(g, g.player)];
    choose(host, "place_an_order");
    // The ordered burmitone (2 t) moves from the player to the builder (native adds +1 per planet on both sides).
    expect(stock(g, partner)).toBeGreaterThan(before[0]);
    expect(stock(g, g.player)).toBeLessThan(before[1]);
    // The order went through without an error text and the audience is back at the talk menu.
    expect(labelsOf(host)).toContain("end_the_negotiations");
    const q = g.ai[partner].plans; // the script queues the order on the race that builds it (raceID of ref 0)
    const queued = [q.q0, q.q1, q.q2, q.q3].flatMap((b) => b.flatMap((x) => x.nodes)).filter((n) => n.kind === 0x6f);
    expect(queued).toHaveLength(1);
    expect(queued[0].build?.name).toBe("Hawk");
  });

  it("declaring war through the attache: the enumerations of GetOccupiedColoniesCount fill only their own list (the collectors end at finalize enumerate)", () => {
    const { g, host, partner } = setup();
    const vm = host.debugVm as any;
    const collectors = () =>
      vm.triggers.filter((t: any) => t.patterns.some((p: any) => /enumerate callback/i.test(p.text ?? ""))).length;
    const starOfPlanet = vm.host.starOfPlanet;
    const asked: number[] = [];
    vm.host.starOfPlanet = (planet: number) => (asked.push(planet), starOfPlanet(planet));
    host.talkTo!(partner);
    choose(host, "military_attach");
    choose(host, "given_the_situation"); // GetOccupiedColoniesCount: the player's planet slots, then the partner's fleets at each of their stars
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((i) => g.planets[i] !== undefined)).toBe(true); // no fleet handle read as a planet index
    expect(collectors()).toBe(0);
  });
});
