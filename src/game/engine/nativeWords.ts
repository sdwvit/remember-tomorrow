// The words the engine keeps for planet types, star colours and the neutral owner (the English words a .scn.json scenario writes), and the texts of the native economy screen and AI script tables, in English.
export const PLANET_TYPE = { rich: "Rich", normal: "Normal", poor: "Poor" } as const;
export type PlanetTypeWord = (typeof PLANET_TYPE)[keyof typeof PLANET_TYPE];

export const STAR_COLOUR = {
  yellow: "Yellow",
  blue: "Blue",
  lightBlue: "Light blue",
  green: "Green",
  violet: "Violet",
  white: "White",
  orange: "Orange",
  red: "Red",
} as const;

/** Star size words of `type "<colour> <size>"`, size class 0..2. */
export const STAR_SIZE_WORDS = ["dwarf", "giant", "supergiant"] as const;

/** The owner word of a planet or star nobody owns. */
export const NEUTRAL_OWNER = "Neutral";

// The economy screen's texts (native project window, building window, planet list), in English; the UI translates them with t().
/** PTR_DAT_004e1b68[0..10]: the project kinds the window lists (index = item kind). */
export const PROJECT_KINDS = [
  "Riidium Complex",
  "Plutonium Mine",
  "Iron Mine",
  "Organics Mine",
  "Transfer",
  "Spaceport",
  "Laboratory",
  "Agrarian Complex",
  "Planetary Factory",
  "Orbital Factory",
  "Academy",
] as const;
/** 004cb964..: the automaton types in menu order. */
export const AUTOMATON_TYPES = ["Balanced", "Scientific", "Agrarian", "Industrial"] as const;
export const SHIP = "Ship"; // 004cb8ec
export const AUTOMATE = "Automate"; // 004cb924
export const CHANGE_AUTOMATON = "Change automaton type"; // 004cb938
export const CANCEL_AUTOMATON = "Cancel automaton"; // 004cb99c
export const NEW_PROTOTYPE = "New prototype"; // 004cb410: first row of the ship picker, opens the design screen
/** PTR_DAT_004e1b68[11]: the 12th item kind, never offered as a project. */
export const COLONY_COMPLEX = "Colony Complex";
/** PTR_DAT_004e1b44: the 8 resource kinds of a cost list (the native names are short forms of these). */
export const COST_LABELS = [
  "Burmiton",
  "Riidium",
  "Metal",
  "Organics",
  "Plutonium",
  "Provisions",
  "Special equipment",
  "Workers", 
] as const;
/** 0042c2a0: the "Information" description per building kind: title line, then text. */
export const BUILDING_TEXT: Record<number, string> = {
  0: "RIIDIUM INDUSTRIAL COMPLEX (RIC)\nA high-tech plant for mining riidium ore and producing riidium. Uses burmiton.",
  1: "DEEP DRILLING MINE\nA drilling rig that, depending on its specialization, extracts plutonium, iron and organic materials.",
  4: "TRANSFER\nA plant for extracting burmiton. Production needs every kind of resource. Burmiton is widely used as an energy source.",
  5: "SPACEPORT\nAutomatically delivers missing resources from other colonies.",
  6: "SCIENCE COMPLEXES\nResearch institutes that advance scientific work in every available field.",
  7: "AGRARIAN COMPLEXES\nHighly productive systems needed to produce food. They can only be built on Earth-type planets.",
  8: "PLANETARY FACTORIES\nFactories for building and servicing small spacecraft, light orbital platforms, combat satellites, short-range detection and warning stations, as well as planetary energy shields and ground defence forces.",
  9: "ORBITAL FACTORIES\nStations for building, repairing and servicing large spacecraft, heavy orbital platforms and long-range warning and detection stations.",
  10: "ACADEMY\nTrains landing, science vessel and colonist specialists. Allows fleets to take troops and colonists aboard.",
};

export const COLONY_COMPLEX_TEXT = "COLONY COMPLEX\nProvides the initial development of the colony.";
export const BUILDING_MENU_WORDS = {
  info: "Information",
  destroyOne: "Destroy one",
  destroyAll: "Destroy all",
  destroy: "Destroy",
} as const;

/** Native text table 004e1d98 (script id 71): the hull class names by size index. */
export const HULL_CLASS_NAMES = [
  "Fighter",
  "Interceptor",
  "Heavy fighter",
  "Assault shuttle",
  "Corvette",
  "Light cruiser",
  "Heavy cruiser",
  "Battlecruiser",
  "Dreadnought",
  "Combat satellite",
  "Orbital platform",
];
/** Native text table 004e20f0 (script id 72): the resource names (stock order, plus time). */
export const RESOURCE_NAMES = ["Burmiton", "Riidium", "Metal", "Organics", "Plutonium", "Time"];
