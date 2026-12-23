// Converts the original cp1251 .SCN scenario files to UTF-8 .scn.json.
// Usage: node scenario-gen/scn-to-json.js <dir-or-files...>
//   (writes X.scn.json next to each X.SCN; a directory converts every .scn in it; an X.scn.json with Russian words is rewritten in place)
//
// JSON shape (the same one generator.js emits; races and planet/star types are English keys, see the tables below;
// star names and the description are { en, uk }; the .SCN Description gives ru and en, uk is taken from json/lang/uk.json):
//   { description: {en, uk}, time: [5 ints], allow: [race], technologyScale?,
//     stars: [{ name, type, coord: [x, y, z], visited: [race], planets: [{ type, n, owner }] }],
//     tunnels: [{ a: starName.en, b: starName.en, cost }],
//     relations: [{ race, enemies, allies, partners: [{ race, value? }], knownby?, scientific? }],
//     globals: { playerRace }, settings: { key: rawRestOfLine } }
// Comments (// lines) and the original key casing are not kept.
// An old scenario written with the Russian words (a .scn.json too) is converted by the same call; the game itself still reads those words, so such files load without converting.
import fs from "fs";
import path from "path";

// ---- Russian word -> English key (json/lang/en.json words) ----
const RACE_KEYS = {
  "Шаратары": "Sharatars",
  "Эрианцы": "Erians",
  "Дрилы": "Drils",
  "Гавакены": "Gavakens",
  "Логане": "Loganes",
  "Магеланцы": "Magellanians",
  "Чуловеки": "Humans",
  "Вагалары": "Vagalars",
  "Урганы": "Urgans",
};
const NEUTRAL_KEY = "Neutral";
const NEUTRAL_RU = "Ничья";

const PLANET_KEYS = { "Богатая": "Rich", "Бедная": "Poor", "Нормальная": "Normal" };
const COLOUR_KEYS = {
  "Желтый": "Yellow",
  "Синий": "Blue",
  "Голубой": "Light blue",
  "Зеленый": "Green",
  "Фиолетовый": "Violet",
  "Белый": "White",
  "Оранжевый": "Orange",
  "Красный": "Red",
};
const SIZE_KEYS = { "карлик": "dwarf", "гигант": "giant", "супергигант": "supergiant" };

/** Greek letters and constellation genitives of the stock names (json/lang/en.json). */
const STAR_WORDS = {
  "Альфа": "Alpha",
  "Бета": "Beta",
  "Гамма": "Gamma",
  "Дельта": "Delta",
  "Эпсилон": "Epsilon",
  "Дзета": "Zeta",
  "Эта": "Eta",
  "Тета": "Theta",
  "Каппа": "Kappa",
  "Мю": "Mu",
  "Ню": "Nu",
  "Кси": "Xi",
  "Омикрон": "Omicron",
  "Пси": "Psi",
  "Фи": "Phi",
  "Хи": "Chi",
  "Омега": "Omega",
  "Весов": "Librae",
  "Водолея": "Aquarii",
  "Девы": "Virginis",
  "Дракона": "Draconis",
  "Жирафа": "Camelopardalis",
  "Козерога": "Capricorni",
  "Лебедя": "Cygni",
  "Льва": "Leonis",
  "Медведицы": "Ursae Majoris",
  "Овна": "Arietis",
  "Пегаса": "Pegasi",
  "Персея": "Persei",
  "Рака": "Cancri",
  "Рыб": "Piscium",
  "Секстанта": "Sextantis",
  "Скорпиона": "Scorpii",
  "Тельца": "Tauri",
  "Феникса": "Phoenicis",
  "Центавра": "Centauri",
  "Арктур": "Arcturus",
  "Голова_Льва": "Leo_Head",
  "Сириус": "Sirius",
  "Солнце": "Sun",
  "Спика": "Spica",
};

const word = (table, ru, what) => {
  if (!(ru in table)) {
    throw new Error(`no English key for ${what} "${ru}"`);
  }
  return table[ru];
};
const raceKey = (ru) => (ru === NEUTRAL_RU ? NEUTRAL_KEY : word(RACE_KEYS, ru, "race"));
const planetKey = (ru) => {
  const m = /^(Богатая|Бедная|Нормальная)(\d?)$/.exec(ru);
  if (!m) {
    throw new Error(`unknown planet type "${ru}"`);
  }
  return PLANET_KEYS[m[1]] + m[2];
};
const starTypeKey = (ru) => {
  const [c, s] = ru.split(" ");
  return `${word(COLOUR_KEYS, c, "star colour")} ${word(SIZE_KEYS, s, "star size")}`;
};
/** The same words in Ukrainian (json/lang/uk.json). */
const STAR_WORDS_UK = {
  "Альфа": "Альфа", "Бета": "Бета", "Гамма": "Гамма", "Дельта": "Дельта", "Эпсилон": "Епсилон", "Дзета": "Дзета", "Эта": "Ета",
  "Тета": "Тета", "Каппа": "Каппа", "Мю": "Мю", "Ню": "Ню", "Кси": "Ксі", "Омикрон": "Омікрон", "Пси": "Псі", "Фи": "Фі", "Хи": "Хі", "Омега": "Омега",
  "Весов": "Терезів", "Водолея": "Водолія", "Девы": "Діви", "Дракона": "Дракона", "Жирафа": "Жирафа", "Козерога": "Козерога",
  "Лебедя": "Лебедя", "Льва": "Лева", "Медведицы": "Ведмедиці", "Овна": "Овна", "Пегаса": "Пегаса", "Персея": "Персея", "Рака": "Рака",
  "Рыб": "Риб", "Секстанта": "Секстанта", "Скорпиона": "Скорпіона", "Тельца": "Тельця", "Феникса": "Фенікса", "Центавра": "Центавра",
  "Арктур": "Арктур", "Голова_Льва": "Голова_Лева", "Сириус": "Сіріус", "Солнце": "Сонце", "Спика": "Спіка",
};
/** A stock star name as the files write it: { en, uk }. */
const starName = (ru) => ({
  en: starNameKey(ru),
  uk: ru.split(" ").map((w) => word(STAR_WORDS_UK, w, "star name word")).join(" "),
});
const starNameKey = (ru) =>
  ru
    .split(" ")
    .map((w) => word(STAR_WORDS, w, "star name word"))
    .join(" ");

/** A scenario in the original Russian words -> the same scenario with English keys. `descriptionUk` is the Ukrainian title. */
function toKeys(j, descriptionUk) {
  const nm = starNameKey; // tunnel ends and Select name a star by its English text
  const out = { ...j };
  out.description = { en: j.description.en, uk: descriptionUk ?? j.description.en };
  out.allow = j.allow.map(raceKey);
  out.stars = j.stars.map((s) => ({
    ...s,
    name: starName(s.name),
    type: starTypeKey(s.type),
    visited: s.visited.map(raceKey),
    planets: s.planets.map((p) => ({ ...p, type: planetKey(p.type), owner: raceKey(p.owner) })),
  }));
  out.tunnels = j.tunnels.map((t) => ({ ...t, a: nm(t.a), b: nm(t.b) }));
  out.relations = j.relations.map((r) => ({
    ...r,
    race: raceKey(r.race),
    enemies: r.enemies.map(raceKey),
    allies: r.allies.map(raceKey),
    partners: r.partners.map((p) => ({ ...p, race: raceKey(p.race) })),
    ...(r.knownby && { knownby: r.knownby.map(raceKey) }),
    ...(r.scientific && { scientific: r.scientific.map(raceKey) }),
  }));
  if (j.settings.Select) {
    out.settings = { ...j.settings, Select: j.settings.Select.replace(/"([^"]*)"/g, (_, n) => `"${nm(n)}"`) };
  }
  out.globals = { ...j.globals, ...(j.globals.playerRace && { playerRace: raceKey(j.globals.playerRace) }) };
  return out;
}

const quoted = (s) => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]);

/** @param {string} text decoded scenario text */
export function scnTextToJson(text) {
  const out = {
    description: { ru: "", en: "" },
    time: [0, 0, 0, 0, 0],
    allow: [],
    stars: [],
    tunnels: [],
    relations: [],
    globals: {},
    settings: {},
  };
  let section = "";
  let star = null;
  let race = null;
  text.split(/\r?\n/).forEach((raw, ln) => {
    const line = raw.trim();
    if (!line || line.startsWith("//")) {
      return;
    }
    const m = /^(\S+)\s*(.*)$/.exec(line);
    const key = m[1].toLowerCase();
    const rest = m[2];
    const fail = (t) => {
      throw new Error(`line ${ln + 1}: ${t}: ${line}`);
    };
    if (key === "rename") {
      section = rest.trim().toLowerCase();
      return;
    }
    if (key.startsWith("[") && key.endsWith("]")) {
      section = key;
      star = race = null;
      return;
    }
    if (section === "[scenario]") {
      if (key === "description") {
        const q = quoted(rest);
        out.description = { ru: q[0] ?? "", en: q[1] ?? "" };
      } else if (key === "time") {
        out.time = rest.split(/\s+/).map(Number);
      } else if (key === "allow") {
        out.allow.push(rest.trim());
      } else if (key === "technologyscale") {
        out.technologyScale = Number(rest);
      } else {
        fail("unknown header line");
      }
    } else if (section === "[stars]") {
      if (key === "star") {
        star = { name: quoted(rest)[0], type: "", coord: [0, 0, 0], visited: [], planets: [] };
        out.stars.push(star);
      } else if (key === "end") {
        star = null;
      } else if (!star) {
        fail("line outside a star block");
      } else if (key === "type") {
        star.type = quoted(rest)[0];
      } else if (key === "coord") {
        star.coord = rest.split(",").map((v) => Number(v.trim()));
      } else if (key === "visited") {
        star.visited = quoted(rest);
      } else if (key === "planet") {
        const q = quoted(rest);
        star.planets.push({ type: q[0], n: Number(/",\s*(-?\d+)\s*,/.exec(rest)[1]), owner: q[1] });
      } else {
        fail("unknown star line");
      }
    } else if (section === "[tonnels]") {
      if (key !== "connect") {
        fail("unknown tunnel line");
      }
      const q = quoted(rest);
      out.tunnels.push({ a: q[0], b: q[1], cost: Number(/,\s*(-?\d+)\s*$/.exec(rest)[1]) });
    } else if (section === "[fleets]") {
      fail("fleets are not supported");
    } else if (section === "[relations]") {
      if (key === "race") {
        race = { race: quoted(rest)[0], enemies: [], allies: [], partners: [] };
        out.relations.push(race);
      } else if (key === "end") {
        race = null;
      } else if (!race) {
        fail("line outside a race block");
      } else if (key === "partners") {
        for (const t of rest.matchAll(/"([^"]*)"|\bvalue\s+(-?\d+)/gi)) {
          if (t[1] !== undefined) {
            race.partners.push({ race: t[1] });
          } else {
            race.partners[race.partners.length - 1].value = Number(t[2]);
          }
        }
      } else if (["enemies", "allies"].includes(key)) {
        race[key].push(...quoted(rest));
      } else if (["knownby", "scientific"].includes(key)) {
        (race[key] ??= []).push(...quoted(rest));
      } else {
        fail("unknown relations line");
      }
    } else if (section === "[globals]") {
      if (key === "playerrace") {
        out.globals.playerRace = quoted(rest)[0];
      } else {
        fail("unknown globals line");
      }
    } else if (section === "[settings]") {
      out.settings[m[1]] = rest;
    } else {
      fail("line outside a section");
    }
  });
  return out;
}

const uk = new Map(Object.entries(JSON.parse(fs.readFileSync(new URL("../../public/json/lang/uk.json", import.meta.url), "utf8"))));

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2).flatMap((p) =>
    fs.statSync(p).isDirectory()
      ? fs.readdirSync(p).filter((f) => /\.scn$/i.test(f)).map((f) => path.join(p, f))
      : [p],
  );
  for (const f of files) {
    const isJson = /\.scn\.json$/i.test(f);
    const ru = isJson
      ? JSON.parse(fs.readFileSync(f, "utf8"))
      : scnTextToJson(new TextDecoder("windows-1251").decode(fs.readFileSync(f)));
    if (isJson && !/[а-яА-Я]/.test(JSON.stringify(ru.relations))) {
      console.log(`${f}: already English keys`);
      continue;
    }
    const json = toKeys(ru, ru.description.uk ?? uk.get(ru.description.en));
    const dest = isJson ? f : f.replace(/\.scn$/i, ".scn.json");
    fs.writeFileSync(dest, JSON.stringify(json, null, 1) + "\n", "utf-8");
    console.log(`${f} -> ${dest}`);
  }
}
