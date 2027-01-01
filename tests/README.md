# Tests

The `tests/` directory mirrors the implementation directories in `src/`. Shared test utilities and setup live in
`helpers/`, and engine benchmarks and their saved-game fixtures live in `game/engine/bench/`.

## Test groups

The suite is split into groups: one per screen (`battle`, `constructor`, `diplomacy`, `economy`, `menu`,
`starmap`) and one per non-screen area (`engine`, `game`, `host`, `app`, `components`, `lib`, `tools`).
The `lib` group covers `i18n`, `resources`, `audio`, and `helpers` for compatibility with existing test commands.
The group list lives in [`groups.ts`](./helpers/groups.ts), and `vitest.config.ts` reads it.

## Run a subset

Vitest has no custom CLI flags, so the flag is the `RT_TESTS` environment variable.

| Command | Runs |
| --- | --- |
| `npm test` | everything (default, nothing is hidden) |
| `npm run test:compact` | same suite with Vitest's agent reporter and shorter DOM snapshots on failures |
| `RT_TESTS=starmap npm test` | only the starmap screen, unit and integration tests |
| `RT_TESTS=starmap,menu npm test` | several groups |
| `RT_TESTS=-engine npm test` | everything except the listed groups (use `-` on every entry, no mixing) |
| `npm run test:groups` | print the groups and their directories |
| `npm run test:starmap` (and `:menu`, `:battle`, ...) | shortcut for one screen |
| `npm run test:fast` | everything except `engine` and `host`, which hold the 900-tick AI simulation tests (about 2/3 of the time) |

An unknown group name throws with the list of valid names, so a typo never runs zero tests quietly.
Extra vitest arguments still work: `RT_TESTS=menu npx vitest run peptideStart -t "Continue"`.

Use `npm run test:compact -- <file> -t "test name"` to investigate failures with fewer lines of output.
Run `npm test -- <file>` for the default reporter and longer Testing Library diagnostics.

## What a group contains

A group is a list of directories. Every `*.test.ts(x)` below them belongs to it, and `*.int.test.tsx` files run in happy-dom
while the rest run in node (the `int` and `unit` projects in `vitest.config.ts`). A screen's tests may still import engine
code, but only the screen's own test files run, not the engine's.

## Adding a test or a screen

- Place application tests in the matching directory under `tests/`.
- A new directory with tests outside the existing groups (a new screen, say) needs a line in `TEST_GROUPS`.
  [`groups.test.ts`](./helpers/groups.test.ts) checks that every test belongs to exactly one group and that application
  tests live outside `src/`.

## Shared fixtures

Use `makeShipDesign` and `makeShipGroup` from [`helpers/ships.ts`](./helpers/ships.ts) for synthetic engine ships.
Both builders return complete typed records with fresh default arrays. Override the fields relevant to the test.
For example, a scout with a half-full tank can be created with

```ts
const scout = makeShipGroup(makeShipDesign({ name: "Scout", speed: 5, range: 5000 }), {
  owner: 0,
  range: 2500,
});
```

The group defaults to full health, so set `count` when testing damaged ships or fighter stacks. Set optional design
stats such as `speed` and `range` when the test requires them. Keep the fixtures checked by TypeScript to catch
changes to the required engine fields during type checking.

## Synchronizing integration tests

- Await `userEvent` actions, then await the observable result of asynchronous work using `findBy*` or `waitFor`.
  For an asynchronous deletion, use `waitFor` with a `queryBy*` absence assertion.
- For persistence tests, wait for the saved or deleted record and the resulting UI state before unmounting.
  Close the cached connection before remounting against the same IndexedDB factory. Let the restored URL and
  persisted data initialize the screen, then wait for the intended entry or folder before interacting with it.
- Use `waitFor` callbacks for assertions and reads. Keep clicks and other mutations outside them because the callbacks can run repeatedly.
- Follow [`Constructor.int.test.tsx`](./screens/constructor/Constructor/Constructor.int.test.tsx) for a complete
  save, reload, and delete example. Use the shared setup in `helpers/setup.ts` for fresh store state and DOM cleanup.

## Before you push

Run the whole suite (`npm test`). A screen subset does not cover engine or host regressions that a screen change can cause.

## Score victory simulation

Run `RT_SCORE_REPORT=1 npx vitest run tests/game/engine/scoreSimulation.test.ts` to check the guidance in Custom Difficulty.
The report lists the unattended player's score and surviving AI scores every simulated minute for 15 minutes at maximum speed.
It uses three fixed scenario and seed combinations where the unattended player survives. Victory rules are disabled so the
run can reach the deadline. The scores illustrate possible outcomes and depend on the map and the players' decisions.
