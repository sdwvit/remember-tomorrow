// The player-initiated audience end to end: talkTo -> the race script's MainConv menu -> the economy dialogs (loan, payback, ship orders) move real planet stocks.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEngine } from "../index";
import { designIndex } from "./designs";
import type { ShipDesign } from "./model";
import { installScriptData, makeVmScriptHost } from "./vmhost";
import type { Galaxy } from "./model";
import type { ScriptHost } from "./script";
import { readScriptText } from "./vm/scriptFile";

const RESOURCE_BASE = 0x34; // planet +0x34 + 4 * resource (scriptbind.ts)
const BURMITON = 0;
const newEngine = () =>
  createEngine({
    scenario: new Uint8Array(
      readFileSync(resolve(__dirname, "../../../../game/SCENARIO/KING.SCN")),
    ),
    seed: 5,
    newGameTick: true,
    ai: true,
    playerRace: "Люди",
  });
const stock = (g: Galaxy, race: number, resource = BURMITON) =>
  g.planets
    .filter((p) => p.owner === race)
    .reduce((s, p) => s + p.getF(RESOURCE_BASE + 4 * resource), 0);
const END_TALK = -11103;

/** A script host over a fresh galaxy plus a partner race that likes the player and has an economic treaty (the Economy entry of the talk menu needs both). */
function setup(relations = 9) {
  const g = newEngine().debugGalaxy!()!;
  const host = makeVmScriptHost(g, undefined, () => 0.5);
  const partner = g.races
    .map((_, i) => i)
    .find((i) => i !== g.player && g.planets.some((p) => p.owner === i))!;
  const attrs = (host.debugVm as any).scopes.get(partner + 2).attrs as Map<
    string,
    { value: number }
  >;
  attrs.get("RELATIONS")!.value = relations;
  attrs.get("ECONOMICALTREATY")!.value = -11111;
  g.planets
    .find((p) => p.owner === partner)!
    .setF(RESOURCE_BASE + 4 * BURMITON, 5000); // a partner with reserves worth lending
  return { g, host, partner, attrs };
}
const open = (host: ScriptHost) => host.pendingDialog!()!;
const labelsOf = (host: ScriptHost) => open(host).options.map((o) => o.label);
/** Close every open (sub)menu: ending a sub-menu returns to the talk menu, ending that one closes the audience. */
const hangUp = (host: ScriptHost) => {
  for (let i = 0; i < 5 && host.pendingDialog?.(); i++)
    host.answerDialog!(END_TALK);
};
const choose = (host: ScriptHost, label: string | RegExp) => {
  const option = open(host).options.find((o) =>
    typeof label === "string" ? o.label === label : label.test(o.label),
  );
  if (!option)
    throw new Error(`no option ${label} in ${labelsOf(host).join(" | ")}`);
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
    expect(menu.options.map((o) => o.label)).toEqual([
      "Военный Атташе.",
      "Политика.",
      "Окончить переговоры.",
    ]); // no Economy: relations 5 and no economic treaty
    expect(e.dispatch({ type: "answerDialog", choice: 2 }).ok).toBe(true); // Politics
    expect(e.dispatch({ type: "talkTo", race: other }).ok).toBe(false); // a conversation is already open
    expect(e.dispatch({ type: "answerDialog", choice: END_TALK }).ok).toBe(
      true,
    ); // leaves Politics for the talk menu
    expect(e.snapshot().dialog?.options.length).toBe(3);
    expect(e.dispatch({ type: "answerDialog", choice: END_TALK }).ok).toBe(
      true,
    );
    expect(e.snapshot().dialog).toBeNull();
  });

  it("the Economy entry needs relations above 5 and an economic treaty", () => {
    const { host, partner, attrs } = setup(5);
    host.talkTo!(partner);
    expect(labelsOf(host)).not.toContain("Экономика.");
    attrs.get("RELATIONS")!.value = 9;
    hangUp(host);
    host.talkTo!(partner);
    expect(labelsOf(host)).toContain("Экономика.");
  });

  it("a granted loan moves the stock from the partner to the player and records the debt; paying it back returns it", () => {
    const { g, host, partner, attrs } = setup();
    const partnerBefore = stock(g, partner);
    const playerBefore = stock(g, g.player);
    host.talkTo!(partner);
    choose(host, "Экономика.");
    choose(host, /бурмитона/);
    host.answerDialog!(1000); // "+1000 тонн"
    expect(open(host).text).toContain("1000");
    host.answerDialog!(0); // OK
    expect(open(host).text).toMatch(/кредита на 50 лет/);
    choose(host, "Согласие");
    expect(partnerBefore - stock(g, partner)).toBeGreaterThanOrEqual(1000); // native 004314f0 takes one extra per planet (share + 1)
    expect(stock(g, g.player)).toBeCloseTo(playerBefore + 1000, 0);
    expect(attrs.get("RESOURCEOWED")!.value).toBe(1000);
    hangUp(host);
    // payback
    host.talkTo!(partner);
    choose(host, "Экономика.");
    choose(host, "Мы готовы досрочно погасить кредит.");
    expect(stock(g, partner)).toBeGreaterThan(partnerBefore - 1000);
    expect(stock(g, g.player)).toBeLessThan(playerBefore + 1000);
  });

  it("a loan the partner cannot cover is refused without moving anything", () => {
    const { g, host, partner } = setup();
    const total = stock(g, partner);
    host.talkTo!(partner);
    choose(host, "Экономика.");
    choose(host, /бурмитона/);
    for (let i = 0; i < Math.ceil(total / 1000) + 1; i++)
      host.answerDialog!(1000);
    host.answerDialog!(0);
    expect(open(host).text).toMatch(/не обладает такими крупными резервами/);
    expect(stock(g, partner)).toBeCloseTo(total, 0);
  });

  it("the ship order entry lists the player's own designs by class and model (id 46 enumerates them)", () => {
    const { g, host, partner } = setup();
    const model = (name: string, sizeIndex: number) =>
      ({
        id: 1,
        name,
        sizeIndex,
        capacity: 100,
        costs: [1, 2, 3, 4, 5, 0, 0, 0, 0],
        refs: 1,
      }) as unknown as ShipDesign;
    g.designs[designIndex(g.player, 0, 1)] = model("Ястреб", 5);
    g.designs[designIndex(g.player, 0, 2)] = model("Шмель", 5);
    host.talkTo!(partner);
    choose(host, "Экономика.");
    choose(host, /заказов на ваших заводах/);
    choose(host, "[Сделать заказ]");
    expect(labelsOf(host)).toEqual([
      "Класс: Легкий крейсер (2)",
      "[Закончить разговор]",
    ]);
    host.answerDialog!(open(host).options[0].value);
    expect(open(host).text).toBe("Выберите проект класса Легкий крейсер");
    expect(labelsOf(host)).toEqual([
      "Модель: Ястреб",
      "Модель: Шмель",
      "[Закончить разговор]",
    ]);
    choose(host, "Модель: Ястреб");
    expect(labelsOf(host)).toEqual(["[Сделать заказ]", "[Закончить разговор]"]);
    const before = [stock(g, partner), stock(g, g.player)];
    choose(host, "[Сделать заказ]");
    // The ordered burmitone (2 t) moves from the player to the builder (native adds +1 per planet on both sides).
    expect(stock(g, partner)).toBeGreaterThan(before[0]);
    expect(stock(g, g.player)).toBeLessThan(before[1]);
    // The order went through without an error text and the audience is back at the talk menu.
    expect(labelsOf(host)).toContain("Окончить переговоры.");
    const q = g.ai[partner].plans; // the script queues the order on the race that builds it (raceID of ref 0)
    const queued = [q.q0, q.q1, q.q2, q.q3]
      .flatMap((b) => b.flatMap((x) => x.nodes))
      .filter((n) => n.kind === 0x6f);
    expect(queued).toHaveLength(1);
    expect(queued[0].build?.name).toBe("Ястреб");
  });
});
