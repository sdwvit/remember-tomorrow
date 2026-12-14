import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { ServerResponse } from "node:http";
import { scenarioRow } from "./src/game/scenario";

// The game folder may be absent (the browser then asks for it, see src/screens/menu/ResourceGate/ResourceGate.tsx): answer 404 instead of crashing the middleware.
const notFound = (res: ServerResponse) => {
  res.statusCode = 404;
  res.end("game files not found");
};

// The game folder: ../game, or public/game (git-ignored copy of SCENARIO, lang and SAVE1..8) when ../game is not there.
const GAME_DIR = existsSync(resolve(__dirname, "../game/SCENARIO"))
  ? resolve(__dirname, "../game")
  : resolve(__dirname, "public/game");

// Scenario list: lists game/SCENARIO/*.SCN and hands each file's bytes to the TS parser (src/game/scenario.ts).
const SCENARIO_DIR = resolve(GAME_DIR, "SCENARIO");
const scenarios = (): Plugin => ({
  name: "rt-scenarios",
  configureServer(server) {
    server.middlewares.use("/api/scenarios", (_req, res) => {
      if (!existsSync(SCENARIO_DIR)) return notFound(res);
      const list = readdirSync(SCENARIO_DIR)
        .filter((f) => /\.scn$/i.test(f))
        .sort()
        .map((file) =>
          scenarioRow(file, readFileSync(resolve(SCENARIO_DIR, file))),
        );
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(list));
    });
    // /api/scenario/<FILE.SCN>: the raw bytes (the engine parses them in the browser)
    server.middlewares.use("/api/scenario/", (req, res) => {
      const name = decodeURIComponent(
        (req.url ?? "").split("?")[0].replace(/^\//, ""),
      );
      const file =
        /^[\w.-]+\.scn$/i.test(name) && existsSync(SCENARIO_DIR)
          ? readdirSync(SCENARIO_DIR).find(
              (f) => f.toLowerCase() === name.toLowerCase(),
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

// Native game saves: game/SAVE1..8 (one folder per slot). /api/saves lists the filled slots (date = newest file time),
// /api/saves/<n>/<file> serves a file as is.
const nativeSaves = (): Plugin => ({
  name: "rt-native-saves",
  configureServer(server) {
    server.middlewares.use("/api/saves", (req, res) => {
      const parts = (req.url ?? "/").split("?")[0].split("/").filter(Boolean);
      const dir = (n: string) => resolve(GAME_DIR, `SAVE${Number(n)}`);
      if (
        parts.length === 2 &&
        /^[1-8]$/.test(parts[0]) &&
        /^[\w.]+$/.test(parts[1]) &&
        existsSync(resolve(dir(parts[0]), parts[1]))
      ) {
        res.end(readFileSync(resolve(dir(parts[0]), parts[1])));
        return;
      }
      const list = [];
      for (let n = 1; n <= 8; n++) {
        if (!existsSync(dir(String(n)))) continue;
        const files = readdirSync(dir(String(n)));
        if (!files.length) continue;
        const mtime = Math.max(
          ...files.map((f) => statSync(resolve(dir(String(n)), f)).mtimeMs),
        );
        list.push({ n, files, mtime });
      }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(list));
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
    nativeSaves(),
    techData(),
  ],
});
