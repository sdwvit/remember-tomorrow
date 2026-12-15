import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ServerResponse } from "node:http";
import { scenarioRow } from "./src/game/scenario";

// The game folder may be absent (the browser then asks for it, see src/screens/menu/ResourceGate/ResourceGate.tsx): answer 404 instead of crashing the middleware.
const notFound = (res: ServerResponse) => {
  res.statusCode = 404;
  res.end("game files not found");
};

// The game folder: public/game (git-ignored copy of SCENARIO and lang).
const GAME_DIR = resolve(__dirname, "public/game");

// Scenario list: lists public/json/scenarios/*.scn.json (ids are <NAME>.SCN) and hands each file's bytes to the TS parser (src/game/scenario.ts).
const SCENARIO_DIR = resolve(__dirname, "public/json/scenarios");
const scenarios = (): Plugin => ({
  name: "rt-scenarios",
  configureServer(server) {
    server.middlewares.use("/api/scenarios", (_req, res) => {
      if (!existsSync(SCENARIO_DIR)) return notFound(res);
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

// Language tables: /api/lang/<en|uk> = game/lang/*.tsv. (TECH.json is a plain static file, public/json/TECH.json, git-ignored.)
const techData = (): Plugin => ({
  name: "rt-tech",
  configureServer(server) {
    server.middlewares.use("/api/lang/", (req, res) => {
      const code = (req.url ?? "").split("?")[0].replace(/^\//, "");
      if (!/^(en|uk)$/.test(code)) {
        res.statusCode = 404;
        res.end("no such language");
        return;
      }
      if (!existsSync(resolve(GAME_DIR, `lang/${code}.tsv`)))
        return notFound(res);
      res.setHeader("content-type", "text/plain; charset=utf-8");
      res.end(readFileSync(resolve(GAME_DIR, `lang/${code}.tsv`)));
    });
  },
});

// GitHub Pages serves the site from a sub-path (https://<user>.github.io/<repo>/): the workflow sets VITE_BASE=/<repo>/. Vite moves the CSS / HTML
// urls by itself; the asset urls written as string literals in the source ("/planets/x.png", fetch("/api/lang/en")) are moved here at build time.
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
      if (!prefix || !/\/src\/.*\.tsx?$/.test(id)) return null;
      return { code: code.replace(literal, `$1${prefix}/$2/`), map: null };
    },
  };
};

const base = process.env.VITE_BASE ?? "/";

export default defineConfig({
  base,
  publicDir: process.env.VITE_PUBLIC_DIR ?? "public", // the Pages build (tools/build_pages.sh) points it at the git-tracked files only
  plugins: [
    react(),
    assetUrlBase(base),
    scenarios(),
    techData(),
  ],
});
