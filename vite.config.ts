import { cellFiles } from "./tools/cellFiles";
import { hullAlignment, isAlignmentSave } from "./tools/hullAlignment";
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
const publicDir = process.env.VITE_PUBLIC_DIR ?? "public";
const SCENARIO_DIR = resolve(__dirname, publicDir, "json/scenarios");
const scenarioList = (emit?: (file: string, bytes: Buffer) => void) =>
  readdirSync(SCENARIO_DIR)
    .filter((f) => /\.scn\.json$/i.test(f))
    .sort()
    .map((f) => {
      const file = f.replace(/\.scn\.json$/i, ".SCN");
      const bytes = readFileSync(resolve(SCENARIO_DIR, f));
      emit?.(file, bytes);
      return scenarioRow(file, bytes);
    });
const scenarios = (): Plugin => ({
  name: "rt-scenarios",
  generateBundle() {
    if (!existsSync(SCENARIO_DIR)) return;
    // Static hosts have no dev middleware. Serve the same URLs from the bundle.
    const list = scenarioList((file, source) => {
      this.emitFile({ type: "asset", fileName: `api/scenario/${file}`, source });
    });
    this.emitFile({
      type: "asset",
      fileName: "api/scenarios",
      source: JSON.stringify(list),
    });
  },
  configureServer(server) {
    server.middlewares.use("/api/scenarios", (_req, res) => {
      if (!existsSync(SCENARIO_DIR)) {
        return notFound(res);
      }
      const list = scenarioList();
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

// Public JSON is fetched at runtime, outside Vite's module graph.
const reloadPublicJson = (): Plugin => ({
  name: "rt-reload-public-json",
  configureServer(server) {
    const dir = server.config.publicDir;
    if (!dir) return;
    let timer: ReturnType<typeof setTimeout>;
    server.watcher.on("all", (event, file) => {
      if (event !== "change" && event !== "add" && event !== "unlink") return;
      if (!/\.json$/i.test(file) || relative(dir, file).startsWith("..")) return;
      if (event !== "unlink" && isAlignmentSave(file)) return;
      clearTimeout(timer);
      timer = setTimeout(() => server.ws.send({ type: "full-reload", path: "*" }), 100);
    });
  },
});

const base = process.env.VITE_BASE ?? "/";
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
  define: { __CELL_FILES__: JSON.stringify(cellFiles(publicDir)) },
  base,
  publicDir,
  build: { copyPublicDir: !linkPublic },
  plugins: [
    react(),
    hullAlignment(),
    reloadPublicJson(),
    scenarios(),
    ...(linkPublic ? [publicAssets()] : []),
  ],
});
