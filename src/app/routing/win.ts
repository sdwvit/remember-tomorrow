import type { VictorySummary } from "../../game/engine/types";
import { conditionLabels, type Victory } from "../../game/engine/winConditions";
import { RACES } from "../../game/engine/races";
import { BAND_LABEL } from "../../game/diplomacy/diplomacy";

export type Win = { victory?: Victory; summary: VictorySummary };
const limit = 512 * 1024;
const race = (n: number) => Number.isInteger(n) && n >= 0 && n < RACES.length;
const list = <T>(items: T[], check: (item: T) => boolean) =>
  Array.isArray(items) && items.length <= RACES.length && items.every(check);

function valid({ victory, summary: s }: Win) {
  return (
    (victory === undefined ||
      (race(victory.winner) &&
        typeof victory.condition === "string" &&
        Object.hasOwn(conditionLabels, victory.condition))) &&
    [s.startTurn, s.elapsedTurns, s.colonies, s.population, s.ships, s.technologies, s.totalTechnologies].every(
      Number.isSafeInteger,
    ) &&
    list(s.eliminated, race) &&
    list(s.merged, (m) => race(m.race) && (m.into === undefined || race(m.into))) &&
    list(s.survivors, (r) => race(r.race) && typeof r.band === "string" && Object.hasOwn(BAND_LABEL, r.band)) &&
    list(
      s.history,
      (h) =>
        (h.end === undefined || h.end === "Merged" || h.end === "Eliminated") &&
        (h.unlocks === undefined ||
          (Array.isArray(h.unlocks) &&
            h.unlocks.every(
              (entry) =>
                Array.isArray(entry) &&
                entry.length === 2 &&
                Number.isSafeInteger(entry[0]) &&
                Array.isArray(entry[1]) &&
                entry[1].every((id) => typeof id === "string" && /^[A-Za-z0-9_]+$/.test(id)),
            ))) &&
        Array.isArray(h.samples) &&
        h.samples.every((p) => Array.isArray(p) && (p.length === 3 || p.length === 4) && p.every(Number.isSafeInteger)),
    )
  );
}

export async function encodeWin(win: Win) {
  const bytes = new TextEncoder().encode(JSON.stringify(win));
  if (bytes.length > limit) throw new Error("Victory history too large");
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  });
  const compressed = await new Response(stream.pipeThrough(new CompressionStream("deflate"))).arrayBuffer();
  return btoa(Array.from(new Uint8Array(compressed), (b) => String.fromCharCode(b)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export async function decodeWin(data: string): Promise<Win | undefined> {
  if (data.length > limit * 2 || !/^[\w-]+$/.test(data)) return;
  try {
    const bytes = Uint8Array.from(atob(data.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(bytes);
        c.close();
      },
    });
    const reader = stream.pipeThrough(new DecompressionStream("deflate")).getReader();
    const decoder = new TextDecoder();
    let json = "";
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        return;
      }
      json += decoder.decode(value, { stream: true });
    }
    const win: Win = JSON.parse(json + decoder.decode());
    if (valid(win)) return win;
  } catch {
    // A truncated or malformed link falls back to the menu.
  }
}
