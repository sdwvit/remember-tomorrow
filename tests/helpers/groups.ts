/**
 * Test groups: one per screen, plus one per non-screen area (engine, host, ...).
 *
 * Why: the whole suite takes ~17 s and the slowest files replay a 900-tick AI simulation. When you work on one screen you
 * rarely need the engine soak tests, so a group can be run alone with the RT_TESTS environment variable (vitest has no custom
 * CLI flags, so an env var is the flag).
 *
 *   npm test                              all groups (default, nothing hidden)
 *   RT_TESTS=starmap npm test             only the starmap screen's tests (unit and integration)
 *   RT_TESTS=starmap,menu npm test        several groups, comma separated
 *   RT_TESTS=-engine npm test             everything except the engine group (a leading "-" on every entry excludes)
 *   RT_TESTS=list npm test                print the groups and exit
 *
 * Rules:
 *  - A group is a list of directories (relative to the project root). Every `*.test.ts` / `*.test.tsx` below it belongs to it.
 *    `*.int.test.tsx` files run in happy-dom (project "int"), the others in node (project "unit"); see vitest.config.ts.
 *  - Every test file must belong to exactly one group. tests/helpers/groups.test.ts fails when a new directory with tests is not
 *    listed here, so adding a screen means adding a line below.
 *  - Unset RT_TESTS runs everything, so CI and `npm test` are unchanged.
 */
export const TEST_GROUPS: Record<string, readonly string[]> = {
  // Screens (tests/screens/<name>)
  battle: ["tests/screens/battle"],
  constructor: ["tests/screens/constructor"],
  diplomacy: ["tests/screens/diplomacy"],
  economy: ["tests/screens/economy"],
  journal: ["tests/screens/journal"],
  menu: ["tests/screens/menu"],
  starmap: ["tests/screens/starmap"],
  // Everything that is not a screen
  engine: ["tests/game/engine"], // simulation, AI, script VM, economy, battle sim (the slow group)
  game: ["tests/game/diplomacy", "tests/game/scenarios", "tests/game/ships", "tests/game/tech"], // static game data and rules
  host: ["tests/host"], // engine + store + persistence glue, integration tests that drive a whole game
  app: ["tests/app"],
  components: ["tests/components"], // shared UI pieces
  lib: ["tests/i18n", "tests/resources", "tests/audio", "tests/helpers"], // small helpers, asset loaders, the test setup itself
  tools: ["tools"], // scenario tooling
};

/** Parses an RT_TESTS value into the selected group names. Throws on an unknown name so a typo does not silently run nothing. */
export const selectGroups = (spec: string | undefined, all = Object.keys(TEST_GROUPS)): string[] => {
  const names = (spec ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (names.length === 0) {
    return all;
  }
  const exclude = names.every((n) => n.startsWith("-"));
  if (!exclude && names.some((n) => n.startsWith("-"))) {
    throw new Error(`RT_TESTS="${spec}": either list groups to run or list groups to exclude with "-", not both`);
  }
  const picked = names.map((n) => (exclude ? n.slice(1) : n));
  const unknown = picked.filter((n) => !all.includes(n));
  if (unknown.length > 0) {
    throw new Error(`RT_TESTS: unknown group ${unknown.join(", ")}. Known groups: ${all.join(", ")}`);
  }
  return exclude ? all.filter((g) => !picked.includes(g)) : all.filter((g) => picked.includes(g));
};

/** Include globs of the selected groups; `suffixes` are the file patterns of one vitest project, e.g. ["*.test.ts"]. */
export const groupGlobs = (groups: readonly string[], suffixes: readonly string[]): string[] =>
  groups.flatMap((g) => TEST_GROUPS[g].flatMap((dir) => suffixes.map((s) => `${dir}/**/${s}`)));
