// The Russian words of the original game's save and scenario files (race, owner, planet and star type words), read into the English words the engine keeps (src/engine/nativeWords.ts, src/engine/races.ts).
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
