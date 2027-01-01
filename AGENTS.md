# Repository layout

- `src/` contains the application and game engine implementation.
- `tests/` mirrors `src/`. For example, `src/game/engine/ai/fleetmove.ts` is covered by `tests/game/engine/ai/fleetmove.test.ts`.
- Shared test setup and utilities live in `tests/helpers/`. Engine benchmarks and their save fixtures live in `tests/game/engine/bench/`.
- Use the typed ship fixture builders in `tests/helpers/ships.ts` when creating synthetic engine ships.
- Put new application tests in the matching `tests/` directory. Search `src/` for implementation details and `tests/` for behavioral expectations.

## Shared UI components

- Check `src/components/` before adding a control to a screen. Reuse shared components such as `Checkbox` and `NumberInput` for checkboxes and numeric fields.
- Keep reusable styling and behavior in the component. Keep layout, game rules, and validation in the consuming screen. Extend an existing component when multiple screens need the same behavior.

## Verification

- `npm test` runs the entire test suite. `npm run test:groups` lists the available groups.
- `npm run test:compact` runs the same tests with failure-focused output and shorter DOM snapshots. Use `npm run test:compact -- <file>` for targeted failures.
- `RT_TESTS=engine npm test` runs a single group. Screen-specific scripts include `npm run test:starmap` and `npm run test:battle`.
- `npx vitest run tests/game/engine/ai/fleetmove.test.ts` runs a specific file.
- `npm run lint`, `npx tsc -p .`, and `npm run bench` run lint, type checking, and benchmarks.

See `tests/README.md` for test groups and conventions.
