import { assetUrl } from "../../resources/assetUrl";
// public/TECH.ALL reader (utf-8; the original file is cp1251, converted when the game folder is picked): [TECHNOLOGY] "ID" / Info "<name>" / Movie "<clip>" / Parents N + N lines `"PARENT" points`.
// Fundamental = the four root sciences (SCCOLONY and SCDESCENT also have no parents but are applied); Applied = no Movie; the rest have a research movie.
export type TechCategory = "fundamental" | "applied" | "movie";
export interface Tech {
  id: string;
  /** English name; the UI translates it with t() */
  name: string;
  movie?: string;
  /** required research points per parent field, file order */
  parents: { id: string; points: number }[];
  category: TechCategory;
}

export const FUNDAMENTAL = ["PHYSICS", "BIOLOGY", "CHEMISTRY", "MATHEMATICS"];

/** `en` (json/lang/en.json) maps "tech.<ID>" to the English name; a tech it lacks keeps the name the game wrote. */
export const parseTech = (bytes: Uint8Array, en: Map<string, string> = new Map()): Tech[] => {
  const text = new TextDecoder("utf-8").decode(bytes).replace(/\r/g, "");
  const out: Tech[] = [];
  let cur: Tech | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\/\/.*$/, "").trim();
    if (!line) {
      continue;
    }
    let m = /^\[TECHNOLOGY\]\s+"([^"]+)"/i.exec(line);
    if (m) {
      cur = { id: m[1], name: "", parents: [], category: "applied" };
      out.push(cur);
      continue;
    }
    if (!cur) {
      continue;
    }
    if ((m = /^Info\s+"([^"]*)"/i.exec(line))) {
      cur.name = m[1];
    } else if ((m = /^Movie\s+"([^"]*)"/i.exec(line))) {
      cur.movie = m[1];
    } else if ((m = /^"([^"]+)"\s+(\d+)/.exec(line))) {
      cur.parents.push({ id: m[1], points: Number(m[2]) });
    }
  }
  for (const t of out) {
    t.name = en.get(`tech.${t.id}`) ?? t.name;
    if (FUNDAMENTAL.includes(t.id)) {
      t.category = "fundamental";
    } else if (t.movie) {
      t.category = "movie";
    } else {
      t.category = "applied";
    }
  }
  return out;
};

/** json/lang/{en,uk}.json: one object, key -> text (a tech name is "tech.<ID>", a race description "race.<CODE>", the rest keyed by their English text) */
export const parseLang = (text: string): Map<string, string> => new Map(Object.entries(JSON.parse(text) as Record<string, string>));

/** techs that (transitively) need `id`, and the ids it needs, for the details panel */
export const requires = (all: Tech[], id: string) => all.find((t) => t.id === id)?.parents ?? [];
export const unlocks = (all: Tech[], id: string) => all.filter((t) => t.parents.some((p) => p.id === id));

/** Browser side: public/json/TECH.json (converted from the original TECH.ALL by the game-folder installer) (English names; the UI translates them through i18n). */
export const loadTech = async () => {
  const techs = await fetch(assetUrl("/json/TECH.json")).then(async (r) => JSON.parse(await r.text()) as Tech[]);
  return { techs };
};
