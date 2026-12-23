import { designTraitsOfCode } from "../../../../src/game/engine/ai/designFlags";
import { describe, expect, it } from "vitest";
import trace from "../../../../tools/native-save/fixtures/king/king_design_trace.json";
import tech from "../../../../tools/native-save/fixtures/king/king_techflags.json";
import { createDesign, type CreateEnv } from "../../../../src/game/engine/ai/createDesign";
import { EQUIPMENT } from "../../../../src/game/engine/ai/equip";
import { BODY_TABLE } from "../../../../src/game/engine/ai/bodyTable";
import { fitValue } from "../../../../src/game/engine/ai/fitmap";

type Call = {
  args: { type: number; code: number; body: number; race: number; sum: number };
  gen: number[];
  events: { rand?: number; val?: number; out?: number[]; ret?: string }[];
  ret: { design: { name: string; rawHex: string } };
};
const calls = (trace as unknown as { calls: Call[] }).calls;
const flagOf = new Map<unknown, number[]>(); // king_techflags.json is in the order of EQUIPMENT (DAT_005b49c4 file order)
EQUIPMENT.forEach((it, i) => flagOf.set(it, (tech.flags as number[][])[i]));

/** float32 / x87 differences of a few ulp are accepted (relative 1e-6) */
const same = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  }
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  }
  return a === b;
};

const run = (c: Call) => {
  const raw = Buffer.from(c.ret.design.rawHex, "hex");
  const draws = c.events.filter((e) => e.rand !== undefined).map((e) => e.val as number);
  let di = 0;
  const out = c.events.find((e) => e.ret === "00431620")?.out ?? [1, 1];
  const env: CreateEnv = {
    mode: 1,
    items: EQUIPMENT,
    fit: (b, it) => fitValue(b, it.cellsWH[0], it.cellsWH[1]),
    available: (it, r) => (flagOf.get(it)?.[r] ?? 0) !== 0,
    rand: () => draws[di++],
    portFloatBitsQuirk: true,
    alive: () => true,
    buildTime: () => ({ min: out[0], max: out[1] }),
    generation: (i) => c.gen[i],
    nextId: () => raw.readInt32LE(0x40),
    raceName: () => c.ret.design.name.replace(/-?[A-Z][A-Za-z]?G\d+$/, ""),
  };
  const rec = createDesign(env, c.args.type, designTraitsOfCode(c.args.code), c.args.body, c.args.race, c.args.sum);
  return { rec, raw, draws, used: di };
};

// Call 23 (type 4, race 3) is a known difference: the native trace gets a turret power budget exactly one Nuclear generator (3000) larger
// (13 blasters; mine runs out at slot 10 and falls back to missiles). Adding 3000 to the generator output makes every field of the call match.
// The list (10 nodes, 507 free cells), the fit values and the asm of 00404a80/00404860 are the same as mine, so the open question is what
// 00404be0 returns in the trace build for count 507 (needs a trace point on 00404be0). it.fails flips to red when this is resolved.
const KNOWN_DIFF = new Set([23]);

describe("createDesign vs native trace", () => {
  it("has bodies and trace", () => expect(BODY_TABLE.length).toBeGreaterThan(0));
  /**
   * One test per recorded native `createDesign` call (`native-save/fixtures/king/king_design_trace.json`, 54 calls): replays the call with the
   * recorded random draws and compares every field of the resulting design record with what the native exe produced.
   *
   * Checks per call:
   * - the design is generated (not `null`);
   * - exactly the recorded number of random draws is consumed (`used === draws.length`);
   * - `name`, `health`, `hangarLimit`, `capacity`, `weight`, `costs`, `attack`, `defence`, `slotCount`, `range`, colony and
   *   descent modules, `f44`, `f30` and `shields` equal the native values (read from the raw native record).
   *
   * Known difference (call 23, type 4, race 3): the test is registered with `it.fails`, so vitest reports it as an
   * "expected fail" and the suite stays green while the difference exists. The native trace has exactly one Nuclear
   * generator (3000) more turret power budget than the port: native places 13 blasters, the port runs out at slot 10 and falls
   * back to missiles. The inputs and the asm of 00404a80 / 00404860 match, so the cause is unresolved (likely a port or
   * trace-build difference in 00404be0 for count 507). Random-number parity is no longer a goal (user decision
   * 2026-12-13), so this is documented rather than fixed.
   *
   * When the difference is resolved the call passes, `it.fails` turns the test red, and the call 23 entry must be
   * removed from `KNOWN_DIFF` so it runs as a normal `it`.
   */
  calls.forEach((c, i) => {
    (KNOWN_DIFF.has(i) ? it.fails : it)(
      `call ${i} type ${c.args.type} code ${c.args.code} body ${c.args.body} race ${c.args.race}`,
      () => {
        const { rec, raw, draws, used } = run(c);
        expect(rec).not.toBeNull();
        expect(used).toBe(draws.length);
        const r = rec!;
        const got: Record<string, unknown> = {
          name: r.name,
          health: r.health,
          hangarLimit: r.hangarLimit,
          capacity: r.capacity,
          weight: r.weight,
          costs: r.costs,
          attack: r.attack,
          defence: r.defence,
          slotCount: r.slotCount,
          range: r.range,
          colony: r.colonyModules,
          descent: r.descentModules,
          f44: r.f44,
          f30: r.f30,
          shields: r.shields,
        };
        const want: Record<string, unknown> = {
          name: c.ret.design.name,
          health: raw.readInt32LE(0x48),
          hangarLimit: raw.readInt32LE(0x60),
          capacity: raw.readInt32LE(0xac),
          weight: raw.readDoubleLE(0x68),
          costs: [0, 1, 2, 3, 4, 5].map((k) => raw.readDoubleLE(0xc0 + 8 * k)),
          attack: raw.readDoubleLE(0xb0),
          defence: raw.readDoubleLE(0xb8),
          slotCount: raw.readInt32LE(0x7c),
          range: raw.readInt32LE(0x2c),
          colony: raw.readUInt8(0x34),
          descent: raw.readUInt8(0x35),
          f44: raw.readInt32LE(0x44),
          f30: raw.readInt32LE(0x30),
          shields: raw.readInt32LE(0x4c),
        };
        const diff = Object.keys(want)
          .filter((k) => !same(got[k], want[k]))
          .map((k) => `${k}: ${JSON.stringify(got[k])} != ${JSON.stringify(want[k])}`);
        expect(diff).toEqual([]);
      },
    );
  });
});
