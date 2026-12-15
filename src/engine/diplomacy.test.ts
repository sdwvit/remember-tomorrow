import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createEngine, restoreEngine } from "./index";
import { attitudeBand, ATTITUDE_RECOVERY_MONTHS } from "./diplomacy";

const king = new Uint8Array(readFileSync(new URL("../../public/json/scenarios/TheKingOnAHill.scn.json", import.meta.url)));
const mk = () => createEngine({ scenario: king, seed: 1 });

describe("diplomacy", () => {
  it("attitude bands use the native thresholds", () => {
    expect([0, 1, 2, 4, 5, 6, 8, 9].map(attitudeBand)).toEqual([
      "war",
      "war",
      "hostile",
      "hostile",
      "neutral",
      "friendly",
      "friendly",
      "allied",
    ]);
  });
  it("attitude recovery leaves neutral attitudes alone", () => {
    const e = mk();
    for (let i = 0; i < ATTITUDE_RECOVERY_MONTHS; i++) {
      e.dispatch({ type: "recoverAttitudes" });
    }
    expect(e.snapshot().diplomacy!.entries.every((x) => x.attitude === 5)).toBe(true); // neutral stays neutral
  });
  it("starts from [Relations]: eight other empires, all neutral 5/9, unmet, no agreements", () => {
    const d = mk().snapshot().diplomacy!;
    expect(d.me).toBe("Чуловеки");
    expect(d.entries).toHaveLength(8);
    expect(d.entries.map((x) => x.race)).not.toContain("Чуловеки");
    for (const x of d.entries) {
      expect(x).toMatchObject({
        met: false,
        attitude: 5,
        attitudeMax: 9,
        band: "neutral",
        status: "neutral",
        partner: false,
        sharedScience: false,
      });
    }
  });
  it("the chosen race is the local empire for a generated economy", () => {
    const pep = new Uint8Array(readFileSync(new URL("../../public/json/scenarios/Polypeptide.scn.json", import.meta.url)));
    expect(
      createEngine({
        scenario: pep,
        seed: 1,
        playerRace: "Шаратары",
      }).snapshot().diplomacy!.me,
    ).toBe("Шаратары");
  });
  it("alliance needs contact; then allied 9/9 with partner and joint research; break and stop work; refusals keep the revision", () => {
    const e = mk();
    expect(e.dispatch({ type: "proposeAlliance", race: "Вагалары" })).toMatchObject({
      ok: false,
      error: { code: "refused", message: "not met" },
      revision: 0,
    });
    expect(e.dispatch({ type: "proposeAlliance", race: "Чуловеки" })).toMatchObject({
      ok: false,
      error: { code: "unknown-entity" },
    });
    expect(e.dispatch({ type: "meetRace", race: "Вагалары" })).toMatchObject({
      ok: true,
    });
    expect(e.snapshot().diplomacy!.entries.find((x) => x.race === "Вагалары")!.met).toBe(true);
    expect(e.dispatch({ type: "proposeAlliance", race: "Вагалары" })).toMatchObject({ ok: true });
    expect(e.snapshot().diplomacy!.entries.find((x) => x.race === "Вагалары")).toMatchObject({
      attitude: 9,
      band: "allied",
      status: "allied",
      partner: true,
      sharedScience: true,
    });
    expect(e.dispatch({ type: "proposeAlliance", race: "Вагалары" })).toMatchObject({
      ok: false,
      error: { message: "already allied" },
    });
    expect(e.dispatch({ type: "stopJointResearch", race: "Вагалары" })).toMatchObject({ ok: true });
    expect(e.dispatch({ type: "stopJointResearch", race: "Вагалары" })).toMatchObject({ ok: false });
    expect(e.snapshot().diplomacy!.entries.find((x) => x.race === "Вагалары")).toMatchObject({
      status: "allied",
      partner: true,
      sharedScience: false,
    });
    expect(e.dispatch({ type: "breakAgreement", race: "Вагалары" })).toMatchObject({ ok: true });
    expect(e.snapshot().diplomacy!.entries.find((x) => x.race === "Вагалары")).toMatchObject({
      attitude: 5,
      status: "neutral",
      partner: false,
      sharedScience: false,
    });
    expect(e.dispatch({ type: "breakAgreement", race: "Вагалары" })).toMatchObject({ ok: false });
    expect(e.snapshot().revision).toBe(4);
  });
  it("first contact: a race with a planet or fleet in a star where the local empire has one has met it, at start and after ticks", () => {
    const sph = new Uint8Array(readFileSync(new URL("../../public/json/scenarios/Sphere.scn.json", import.meta.url)));
    // KING: one planet per empire, each in its own star: nobody has met anybody
    expect(
      mk()
        .snapshot()
        .diplomacy!.entries.every((x) => !x.met),
    ).toBe(true);
    // a fleet of Вагалары (empire 7) parked at the human home star meets at start
    const home = mk()
      .snapshot()
      .planets.find((p) => p.econ?.empire === 6)!.starId;
    const e = createEngine({
      scenario: king,
      seed: 1,
      fleets: [{ owner: 7, starId: home, ships: [] }],
    });
    const met = (en: typeof e) =>
      en
        .snapshot()
        .diplomacy!.entries.filter((x) => x.met)
        .map((x) => x.race);
    expect(met(e)).toEqual(["Вагалары"]);
    // a fleet in transit does not count; one that arrives is met on the next month
    const t = createEngine({
      scenario: king,
      seed: 1,
      fleets: [{ owner: 3, starId: null, fromStarId: home, destStarId: 0, ships: [] }],
    });
    t.dispatch({ type: "advanceTick" });
    expect(met(t)).toEqual([]);
    expect(sph.length).toBeGreaterThan(0);
    expect(restoreEngine(JSON.parse(JSON.stringify(e.save()))).snapshot()).toEqual(e.snapshot());
  });
  it("the contact rule runs at creation and only on checkContacts, recorded in the log", () => {
    const e = mk();
    const checks = () => e.debugDump!().contactChecks;
    expect(checks()).toBe(1);
    for (let i = 0; i < 5; i++) {
      e.dispatch({ type: "advanceTick" });
    }
    expect(checks()).toBe(1);
    expect(e.dispatch({ type: "checkContacts" })).toMatchObject({
      ok: true,
      revision: 6,
    });
    expect(checks()).toBe(2);
    const r = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(r.snapshot()).toEqual(e.snapshot());
    expect(r.debugDump!().contactChecks).toBe(2); // creation + the replayed command
    expect("contactCheckEvery" in e.snapshot()).toBe(false);
  });
  it("saves and restores through the command log", () => {
    const e = mk();
    e.dispatch({ type: "meetRace", race: "Урганы" });
    e.dispatch({ type: "proposeAlliance", race: "Урганы" });
    e.dispatch({ type: "advanceTick" });
    const r = restoreEngine(JSON.parse(JSON.stringify(e.save())));
    expect(r.snapshot()).toEqual(e.snapshot());
    expect(r.snapshot().diplomacy!.entries.find((x) => x.race === "Урганы")!.status).toBe("allied");
  });
});
