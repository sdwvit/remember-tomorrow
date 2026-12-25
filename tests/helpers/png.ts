import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect } from "vitest";

export function pngSize(path: string) {
  const data = readFileSync(resolve(__dirname, "../../public/ui", path));
  expect(data.toString("hex", 0, 8), path).toBe("89504e470d0a1a0a");
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

export function checkStrip(path: string, { w, h, frames }: { w: number; h: number; frames: number }) {
  expect(pngSize(path), path).toEqual([w * frames, h]);
}
