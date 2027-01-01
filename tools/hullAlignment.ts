import type { Plugin } from "vite";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { cellFiles } from "./cellFiles";
import type { HullFile, HullAdjustment } from "../src/game/ships/hulls";

export function patchHullFiles(sources: Map<string, string>, edits: Record<string, HullAdjustment>) {
  const records = new Map<number, { file: string; data: HullFile }>();
  for (const [file, source] of sources) {
    const data: HullFile = JSON.parse(source);
    for (const hull of data.hulls) records.set(hull.id, { file, data });
  }
  const changed = new Map<string, HullFile>();
  if (!edits || typeof edits !== "object" || Array.isArray(edits)) throw Error("Invalid edits");
  for (const [key, value] of Object.entries(edits)) {
    const [id, layer] = key.split("/").map(Number);
    const entry = records.get(id);
    if (!entry) throw Error("Invalid hull");
    changed.set(entry.file, entry.data);
    const hull = entry.data.hulls.find((h) => h.id === id);
    if (
      !hull ||
      key !== `${id}/${layer}` ||
      !Number.isInteger(layer) ||
      !hull.pictures[layer] ||
      !value ||
      typeof value !== "object" ||
      Array.isArray(value)
    )
      throw Error("Invalid deck");
    for (const [field, n] of Object.entries(value)) {
      if (
        field === "x" || field === "y"
          ? !Number.isInteger(n) || Math.abs(n) > 4096
          : !["scaleX", "scaleY"].includes(field) || !Number.isFinite(n) || n <= 0 || n > 16
      )
        throw Error("Invalid adjustment");
    }
    const adjustments = hull.pictures.map((_, i) => hull.adjustments?.[i] ?? {});
    adjustments[layer] = value;
    if (adjustments.some((a) => Object.keys(a).length)) hull.adjustments = adjustments;
    else delete hull.adjustments;
  }
  const result = new Map<string, string>();
  for (const [file, data] of changed) {
    // Leave masks, tallies and arcs in their original formatting.
    const source = sources.get(file)!;
    const block = (file: HullFile) => JSON.stringify(file.hulls, null, 2).replaceAll("\n", "\n  ");
    const before = block(JSON.parse(source));
    const next = source.includes(before)
      ? source.replace(before, () => block(data))
      : JSON.stringify(data, null, 2) + "\n";
    result.set(file, next);
  }
  return result;
}

export function patchCellMask(source: string, layer: number, changes: Record<string, number>) {
  const { w, h, layers } = JSON.parse(source);
  if (
    !Number.isInteger(layer) ||
    !Array.isArray(layers[layer]) ||
    !changes ||
    typeof changes !== "object" ||
    Array.isArray(changes)
  ) {
    throw Error("Invalid deck");
  }
  const rows: string[] = layers[layer];
  const mask = rows.join("").split("");
  if (rows.length !== h || rows.some((row) => row.length !== w)) throw Error("Invalid dimensions");
  for (const [index, value] of Object.entries(changes)) {
    if (
      !/^(0|[1-9]\d*)$/.test(index) ||
      Number(index) >= mask.length ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 3
    ) {
      throw Error("Invalid cell");
    }
    mask[Number(index)] = " 123"[value];
  }
  layers[layer] = rows.map((_, y) => mask.slice(y * w, (y + 1) * w).join(""));
  // Only rewrite the mask, preserving the native tallies and firing arcs.
  const next = source.replace(
    /("layers"\s*:\s*)\[[\s\[\]",0-3]*?\]\s*\]/,
    (_, prefix) => prefix + JSON.stringify(layers, null, 2).replaceAll("\n", "\n  "),
  );
  if (JSON.stringify(JSON.parse(next).layers) !== JSON.stringify(layers)) throw Error("Invalid mask");
  return next;
}

const lastSave = new Map<string, string>();
export function isAlignmentSave(file: string) {
  return lastSave.has(file) && readFileSync(file, "utf8") === lastSave.get(file);
}

export const hullAlignment = (): Plugin => ({
  name: "rt-hull-alignment",
  configureServer(server) {
    const dir = resolve("public/json/design/cellinfo");
    if (!server.config.env.DEV || server.config.env.VITE_HULL_EDITOR !== "1" || server.config.publicDir !== resolve("public")) return;
    for (const route of ["hull-alignment", "hull-cells"]) {
      server.middlewares.use("/api/" + route, async (req, res) => {
        if (
          req.method !== "POST" ||
          !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
          !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? "") ||
          req.headers.origin !== "http://" + req.headers.host ||
          req.headers["content-type"] !== "application/json"
        ) {
          res.writeHead(403).end();
          return;
        }
        try {
          let body = "";
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 65536) return void res.writeHead(413).end();
          }
          const patch = JSON.parse(body);
          const files = cellFiles();
          const read = (name: string) => readFileSync(resolve(dir, name), "utf8");
          let updates: Map<string, string>;
          if (route === "hull-cells") {
            if (!files.includes(patch.file)) throw Error("Invalid hull");
            updates = new Map([[patch.file, patchCellMask(read(patch.file), patch.layer, patch.changes)]]);
          } else {
            updates = patchHullFiles(new Map(files.map((name) => [name, read(name)])), patch);
          }
          for (const [name, next] of updates) {
            const file = resolve(dir, name);
            if (next === read(name)) continue;
            const temp = file + "." + process.pid + ".tmp";
            writeFileSync(temp, next, { flag: "wx" });
            renameSync(temp, file);
            lastSave.set(file, next);
          }
          res.writeHead(204).end();
        } catch (error) {
          server.config.logger.error(String(error));
          res.writeHead(400).end();
        }
      });
    }
  },
});
