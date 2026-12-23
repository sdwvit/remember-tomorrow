import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, lstatSync, readdirSync, readFileSync, statSync, symlinkSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { ServerResponse } from "node:http";
import { scenarioRow } from "./src/game/scenarios/scenario";

// The game folder may be absent (the browser then asks for it, see src/screens/menu/ResourceGate/ResourceGate.tsx): answer 404 instead of crashing the middleware.
const notFound = (res: ServerResponse) => {
  res.statusCode = 404;
  res.end("game files not found");
};

// The game folder: public/game (git-ignored copy of SCENARIO and lang).

// Scenario list: lists public/json/scenarios/*.scn.json (ids are <NAME>.SCN) and hands each file's bytes to the TS parser (src/game/scenarios/scenario.ts).
const SCENARIO_DIR = resolve(__dirname, "public/json/scenarios");
const scenarios = (): Plugin => ({
  name: "rt-scenarios",
  configureServer(server) {
    server.middlewares.use("/api/scenarios", (_req, res) => {
      if (!existsSync(SCENARIO_DIR)) {
        return notFound(res);
      }
      const list = readdirSync(SCENARIO_DIR)
        .filter((f) => /\.scn\.json$/i.test(f))
        .sort()
        .map((f) =>
          scenarioRow(
            f.replace(/\.scn\.json$/i, ".SCN"),
            readFileSync(resolve(SCENARIO_DIR, f)),
          ),
        );
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(list));
    });
    // /api/scenario/<NAME.SCN>: the bytes of <NAME>.scn.json (the engine parses them in the browser)
    server.middlewares.use("/api/scenario/", (req, res) => {
      const name = decodeURIComponent(
        (req.url ?? "").split("?")[0].replace(/^\//, ""),
      );
      const file =
        /^[\w.-]+\.scn$/i.test(name) && existsSync(SCENARIO_DIR)
          ? readdirSync(SCENARIO_DIR).find(
              (f) => f.toLowerCase() === name.toLowerCase() + ".json",
            )
          : undefined;
      if (!file) {
        res.statusCode = 404;
        res.end("no such scenario");
        return;
      }
      res.setHeader("content-type", "application/octet-stream");
      res.end(readFileSync(resolve(SCENARIO_DIR, file)));
    });
  },
});

// GitHub Pages serves the site from a sub-path (https://<user>.github.io/<repo>/): the workflow sets VITE_BASE=/<repo>/. Vite moves the CSS / HTML
// urls by itself; the asset urls written as string literals in the source ("/planets/x.png", fetch("/api/scenarios")) are moved here at build time.
// Only a root directory followed by a slash is touched, so the route paths ("/starmap", "/economy/7") stay as they are.
const ASSET_ROOTS = "ui|audio|videos|design|fonts|script|api";
const assetUrlBase = (base: string): Plugin => {
  const prefix = base.replace(/\/$/, "");
  const literal = new RegExp(`(["'\`(])/(${ASSET_ROOTS})/`, "g");
  return {
    name: "rt-asset-url-base",
    apply: "build",
    enforce: "pre",
    transform(code, id) {
      if (!prefix || !/\/src\/.*\.tsx?$/.test(id)) {
        return null;
      }
      return { code: code.replace(literal, `$1${prefix}/$2/`), map: null };
    },
  };
};

const base = process.env.VITE_BASE ?? "/";
const publicDir = process.env.VITE_PUBLIC_DIR ?? "public";
const linkPublic = process.env.VITE_PUBLIC_DIR === undefined;

// Link public assets after the generated bundle is written, so generated files take precedence.
const linkPublicEntries = (source: string, out: string) => {
  for (const name of readdirSync(source)) {
    const from = resolve(source, name);
    const to = resolve(out, name);
    const directory = statSync(from).isDirectory();
    const existing = lstatSync(to, { throwIfNoEntry: false });
    if (!existing) {
      symlinkSync(relative(out, from), to, directory ? "junction" : "file");
    } else if (directory && existing.isDirectory()) {
      linkPublicEntries(from, to);
    }
  }
};

const publicAssets = (): Plugin => ({
  name: "rt-public-assets",
  apply: "build",
  writeBundle: {
    order: "post",
    handler({ dir }) {
      const config = this.environment.config;
      const source = config.publicDir;
      if (dir && source && existsSync(source)) {
        linkPublicEntries(source, resolve(config.root, dir));
      }
    },
  },
});

export default defineConfig({
  base,
  publicDir, // the Pages build (tools/build_pages.sh) points it at the git-tracked files only
  build: { copyPublicDir: !linkPublic },
  plugins: [
    react(),
    assetUrlBase(base),
    scenarios(),
    ...(linkPublic ? [publicAssets()] : []),
  ],
});
