# Test groups

The suite is split into groups: one per screen (`battle`, `constructor`, `diplomacy`, `economy`, `journal`, `menu`,
`starmap`) and one per non-screen area (`engine`, `game`, `host`, `app`, `components`, `lib`, `tools`).
The group list lives in [`groups.ts`](./groups.ts), and `vitest.config.ts` reads it.

## Run a subset

Vitest has no custom CLI flags, so the flag is the `RT_TESTS` environment variable.

| Command | Runs |
| --- | --- |
| `npm test` | everything (default, nothing is hidden) |
| `RT_TESTS=starmap npm test` | only the starmap screen, unit and integration tests |
| `RT_TESTS=starmap,menu npm test` | several groups |
| `RT_TESTS=-engine npm test` | everything except the listed groups (use `-` on every entry, no mixing) |
| `npm run test:groups` | print the groups and their directories |
| `npm run test:starmap` (and `:menu`, `:battle`, ...) | shortcut for one screen |
| `npm run test:fast` | everything except `engine` and `host`, which hold the 900-tick AI simulation tests (about 2/3 of the time) |

An unknown group name throws with the list of valid names, so a typo never runs zero tests quietly.
Extra vitest arguments still work: `RT_TESTS=menu npx vitest run peptideStart -t "Continue"`.

## What a group contains

A group is a list of directories. Every `*.test.ts(x)` below them belongs to it, and `*.int.test.tsx` files run in happy-dom
while the rest run in node (the `int` and `unit` projects in `vitest.config.ts`). A screen's tests may still import engine
code, but only the screen's own test files run, not the engine's.

## Adding a test or a screen

- A test in an existing directory needs nothing.
- A new directory with tests (a new screen, say) needs a line in `TEST_GROUPS`. `groups.test.ts` fails otherwise, and also
  fails if a file would belong to two groups.

## Before you push

Run the whole suite (`npm test`). A screen subset does not cover engine or host regressions that a screen change can cause.
