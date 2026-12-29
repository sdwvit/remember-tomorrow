# Remember Tomorrow

[Play Remember Tomorrow on GitHub Pages](https://sdwvit.github.io/remember-tomorrow-tools/)

This project reimplements the classic 4X space strategy game *Remember Tomorrow* for the web using React 19, TypeScript, and Vite. Choose a scenario, explore the star map, manage colonies, design ships, and command fleets in battle.

## Run locally

Use Node.js 24 and npm to match the GitHub Pages build. From the repository root, run

```sh
npm ci
npm run dev
```

Open [localhost:5174](http://localhost:5174). The dev server requires port 5174 to be free. It serves game data, graphics, and audio from [public/](public/).

## Build and deploy

Run `npm run build` to create a production build in `dist/`. By default, the build links to local assets in `public/`. To copy the assets into a standalone build and preview it locally, run

```sh
VITE_PUBLIC_DIR=public npm run build
npx vite preview
```

The [GitHub Pages workflow](.github/workflows/pages.yml) deploys pushes to `main`. It sets `VITE_BASE` to the repository path and copies the public assets into the deployment. The `rt` and `dumpBattle()` console helpers are available only in development.

## Verify changes

| Command | Purpose |
| --- | --- |
| `npm test` | Run the full Vitest suite |
| `npm run test:compact` | Focus output on failures |
| `npm run test:groups` | List test groups |
| `RT_TESTS=engine npm test` | Run engine tests |
| `npm run lint` | Lint source and tests |
| `npx tsc -p .` | Check TypeScript types |
| `npm run bench` | Benchmark the engine |

See the [testing guide](tests/README.md) for screen-specific commands and test conventions.

## Find your way around

- [src/main.tsx](src/main.tsx) loads translations and game data, mounts React, and starts the router.
- [src/app/](src/app/) contains routing and Zustand state management.
- [src/screens/](src/screens/) and [src/components/](src/components/) contain game screens and shared UI.
- [src/game/](src/game/) contains the simulation engine, AI, scenario parser, and game rules.
- [src/host/](src/host/) connects the engine to the UI.
- [tests/](tests/) mirrors the source tree. Shared fixtures and setup live in [tests/helpers/](tests/helpers/).
