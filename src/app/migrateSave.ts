// Saves written before SAVE_VERSION 2 kept the engine's words in Russian (the original game's race, owner, planet and star type words); the engine now keeps them in English.
// A version-1 record is read through `upgradeRecord`: every string and object key that is one of those words becomes the English one. This list is the only place of the old words in the app.
export const RACE_WORD: Record<string, string> = {
  Шаратары: "Sharatars",
  Эрианцы: "Erians",
  Дрилы: "Drils",
  Гавакены: "Gavakens",
  Логане: "Loganes",
  Магеланцы: "Magellanians",
  Чуловеки: "Humans",
  Вагалары: "Vagalars",
  Урганы: "Urgans",
};
const PLANET: Record<string, string> = { Богатая: "Rich", Нормальная: "Normal", Бедная: "Poor" };
const COLOUR: Record<string, string> = {
  Желтый: "Yellow",
  Синий: "Blue",
  Голубой: "Light blue",
  Зеленый: "Green",
  Фиолетовый: "Violet",
  Белый: "White",
  Оранжевый: "Orange",
  Красный: "Red",
};
const SIZE: Record<string, string> = { карлик: "dwarf", гигант: "giant", супергигант: "supergiant" };

/** An owner, race or planet/star type word of the old saves in the engine's English; any other text passes through. */
export const english = (w: string): string => {
  if (RACE_WORD[w]) {
    return RACE_WORD[w];
  }
  if (w === "Ничья") {
    return "Neutral";
  }
  const p = /^(Богатая|Нормальная|Бедная)(\d?)$/.exec(w);
  if (p) {
    return PLANET[p[1]] + p[2];
  }
  const s = /^(Желтый|Синий|Голубой|Зеленый|Фиолетовый|Белый|Оранжевый|Красный) (карлик|гигант|супергигант)$/.exec(w);
  return s ? `${COLOUR[s[1]]} ${SIZE[s[2]]}` : w;
};

/** The same conversion over a whole value: every string and every object key. Bytes are kept. */
export const englishDeep = <T>(x: T): T => {
  if (typeof x === "string") {
    return english(x) as T;
  }
  if (Array.isArray(x)) {
    return x.map(englishDeep) as T;
  }
  if (x instanceof Uint8Array || x instanceof ArrayBuffer || x === null || typeof x !== "object") {
    return x;
  }
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [english(k), englishDeep(v)])) as T;
};

const b64dec = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64enc = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) {
    s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  }
  return btoa(s);
};

/** The payload of a version-1 record in the current words, or null when it cannot be (a save of the original game's files, or a scenario kept as legacy .SCN text). */
export const upgradePayload = (payload: unknown): unknown => {
  const p = payload as { engine?: { scenario?: string } } | null;
  if (!p || typeof p !== "object" || !p.engine || typeof p.engine.scenario !== "string") {
    return null;
  }
  let scenario: string;
  try {
    const json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b64dec(p.engine.scenario)));
    scenario = b64enc(new TextEncoder().encode(JSON.stringify(englishDeep(json))));
  } catch {
    return null;
  }
  const out = englishDeep({ ...p, engine: { ...p.engine, scenario: "" } }) as { engine: { scenario: string } };
  out.engine.scenario = scenario;
  return out;
};

type Rec = { version: number; payload: unknown };

/** A stored record in the current format; an older one that cannot be converted keeps its version, so the host reports it as made by another version. */
export const upgradeRecord = <R extends Rec>(rec: R, current: number): R => {
  if (rec.version >= current) {
    return rec;
  }
  if (rec.version === 1) {
    const payload = upgradePayload(rec.payload);
    if (payload) {
      return { ...rec, version: current, payload };
    }
  }
  return rec;
};
