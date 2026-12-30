// game/equip.all reader (the ship equipment catalogue; identical copy in tools/scenario-gen/data/equip.all).
// Blocks `[KIND] "Name"` with `KEY values` lines (`//` comments), bare flag lines (LASER, FUEL, HANGAR...), and the nested `CWReg` block (Sound, Color RGB r g b).
export type EquipKind = "WEAPON" | "ENGINE" | "GENERATOR" | "SHIELD" | "ARMOUR" | "SPECIAL";
export const EQUIP_KINDS: EquipKind[] = ["WEAPON", "ENGINE", "GENERATOR", "SHIELD", "ARMOUR", "SPECIAL"];

export interface Equip {
  kind: EquipKind;
  name: string;
  /** power produced (+) or consumed (-) */
  power: number;
  weight: number;
  /** hull class the item fits (1..) */
  forClass: number;
  movie: string;
  picture: string;
  shadow: string;
  listPicture: string;
  /** technology id (TECH.ALL) that unlocks it */
  tech: string;
  /** cell layout it occupies (Standart, Engine, Weapons360 ...) */
  cells: string;
  /** research requirement: six numbers as in RES_REQ */
  resReq: number[];
  /** bare flags: LASER, IMPULSE, ROCKET, TURRET, FUEL, HANGAR, SCANNER, DESCENT, COLONY */
  flags: string[];
  /** numeric attributes: Damage, ReloadTime, Range, Speed, Output, Capacity, DamageCapacity ... */
  stats: Record<string, number>;
  sound?: string;
  color?: [number, number, number];
}

const num = (v: string) => Number(v);

export const parseEquip = (bytes: Uint8Array): Equip[] => {
  const text = new TextDecoder("windows-1251").decode(bytes).replace(/\r/g, "");
  const out: Equip[] = [];
  let cur: Equip | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\/\/.*$/, "").trim();
    if (!line) {
      continue;
    }
    const head = /^\[([A-Z]+)\]\s+"([^"]*)"/.exec(line);
    if (head) {
      if (head[1] === "END") {
        break;
      }
      cur = {
        kind: head[1] as EquipKind,
        name: head[2],
        power: 0,
        weight: 0,
        forClass: 0,
        movie: "",
        picture: "",
        shadow: "",
        listPicture: "",
        tech: "",
        cells: "",
        resReq: [],
        flags: [],
        stats: {},
      };
      out.push(cur);
      continue;
    }
    if (/^\[END\]/.test(line)) {
      break;
    }
    if (!cur) {
      continue;
    }
    const [key, ...rest] = line.split(/\s+/);
    const val = rest.join(" ");
    const str = () => val.replace(/^"|"$/g, "");
    switch (key) {
      case "POWER_CONS":
        cur.power = num(val);
        break;
      case "WEIGHT":
        cur.weight = num(val);
        break;
      case "FOR_CLASS":
        cur.forClass = num(val);
        break;
      case "MOVIE":
        cur.movie = str();
        break;
      case "PICTURE":
        cur.picture = str();
        break;
      case "SHADOW":
        cur.shadow = str();
        break;
      case "LIST_PICTURE":
        cur.listPicture = str();
        break;
      case "TECH":
        cur.tech = str();
        break;
      case "CELLS_TYPE":
        cur.cells = val;
        break;
      case "RES_REQ":
        cur.resReq = rest.map(num);
        break;
      case "CWReg":
        break;
      case "Sound":
        cur.sound = str();
        break;
      case "Color": {
        const m = /RGB\s+(\d+)\s+(\d+)\s+(\d+)/.exec(val);
        if (m) {
          cur.color = [num(m[1]), num(m[2]), num(m[3])];
        }
        break;
      }
      default:
        if (rest.length === 0) {
          cur.flags.push(key);
        } else {
          cur.stats[key] = num(val);
        }
    }
  }
  return out;
};

export const byKind = (all: Equip[], kind: EquipKind) => all.filter((e) => e.kind === kind);
/** What fits a hull class. */
export const forHullClass = (all: Equip[], cls: number) => all.filter((e) => e.forClass === cls);

export const CELL_KIND = ["", "standard", "engine", "weapons"]; // what the hull cell values 1..3 take: standard items, engines (and standard), weapons (and the rest)
