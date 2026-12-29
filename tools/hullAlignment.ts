import type { Plugin } from "vite";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import type { Hull, HullAdjustment } from "../src/game/ships/hulls";

export function patchHullTable(source: string, edits: Record<string, HullAdjustment>) {
  const hulls: Hull[] = JSON.parse(source);
  if (!edits || typeof edits !== "object" || Array.isArray(edits)) throw Error("Invalid edits");
  for (const [key, value] of Object.entries(edits)) {
    const [id, layer] = key.split("/").map(Number);
    const hull = hulls.find((h) => h.id === id);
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
  // Keep the existing single-line picture lists and dimensions.
  return (
    JSON.stringify(hulls, null, 2).replace(
      /("(?:pictures|pic)": )(\[[^\]]+\])/g,
      (_, prefix, array) =>
        prefix +
        "[" +
        JSON.parse(array)
          .map((v: unknown) => JSON.stringify(v))
          .join(", ") +
        "]",
    ) + "\n"
  );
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
    const table = resolve("public/json/design/hulls.json");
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
          let file = table;
          if (route === "hull-cells") {
            if (
              typeof patch.file !== "string" ||
              !/^[a-zA-Z0-9-]+\.json$/.test(patch.file) ||
              !JSON.parse(readFileSync(table, "utf8")).some((h: Hull) => h.cells === patch.file)
            )
              throw Error("Invalid hull");
            file = resolve("public/json/design/cellinfo", patch.file);
          }
          const source = readFileSync(file, "utf8");
          const next =
            route === "hull-cells" ? patchCellMask(source, patch.layer, patch.changes) : patchHullTable(source, patch);
          if (next !== source) {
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
