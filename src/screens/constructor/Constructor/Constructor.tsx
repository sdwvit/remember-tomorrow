import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./Constructor.css";
import { isStationaryHull } from "../../../game/engine/ai/bodyTable";
import { ukOf, useT } from "../../../i18n/i18n";
import { Starfield } from "../../../components/Starfield/Starfield";
import { ScrollBox } from "../../../components/ScrollBox/ScrollBox";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { GameClock } from "../../../components/GameClock/GameClock";
import { game, useGame } from "../../../app/state/store";
import { brushRows, useCellPainter } from "./cellPainter";
import { hullEditorEnabled, useAlignment } from "./alignment";
import { BODY_TYPE_NAMES } from "../../../game/ships/hulls";
import { HANGAR_DIVISOR } from "../../../game/engine/ai/model";
import weaponDps from "../../../game/engine/battle/weaponDps.json";
import { stockForPlayer } from "../../../game/engine/ai/playerdesign";
import { EMPIRE_RACES, slotOfName } from "../../../game/engine/races";
import { BODY_TYPE_TECH } from "../../../game/engine/ai/bodies";
import { equipmentResearch, EQUIP_ENGINE, EQUIP_SPECIAL, EQUIP_WEAPON, SPECIAL_FUEL, WEAPON_IMPULSE, WEAPON_LASER, WEAPON_ROCKET, WEAPON_TURRET } from "../../../game/engine/ai/equip";
import type { EquipItem } from "../../../game/engine/ai/equip";
import {
  designStats,
  footprint,
  ownHulls,
  placeableItems,
  placeCheck,
  itemOf as engineItem,
  type PlacedItem,
  validateDecks,
  type PlaceFailure,
  hullById,
} from "../../../game/engine/ai/designeditor";
import { designFileName, designToFile, parseDesignFile } from "../../../game/ships/designFile";
import { loadDesignData, loadCells, emptyDraft, itemOf, withArmour, type DesignData, type Draft } from "../../../game/ships/designData";
import { listDesigns, saveDesign, deleteDesign, listHiddenDesigns, hideStockDesign, stockKey } from "../../../game/ships/designStore";
import type { CellInfo } from "../../../game/ships/cellinfo";
import { CELL_KIND, type EquipKind } from "../../../game/ships/equip";
import { picOf, type TechPics } from "../../../game/tech/techPics";
import { assetUrl } from "../../../resources/assetUrl";

const CELL = 10; // native grid scale: 10 px per cell, 1:1
const KIND_LABEL: Record<EquipKind, string> = {
  WEAPON: "Weapons",
  ENGINE: "Engines",
  GENERATOR: "Generators",
  ARMOUR: "Armour",
  SHIELD: "Shields",
  SPECIAL: "Special equipment",
};
const CONSTRUCTION_HINT =
  "Months to build: on the planet selected in the economy / on your fastest planet.";
// the short explanation of each category tab, shown in the info line on hover
const KIND_HINT: Record<EquipKind, string> = {
  WEAPON: "Turret mounts and the weapons loaded into them",
  ENGINE: "Engines: speed and fuel use",
  GENERATOR: "Generators: the power for the other modules",
  ARMOUR: "Armour: protects the hull",
  SHIELD: "Shields: absorb damage",
  SPECIAL: "Fuel tanks, scanners and other equipment",
};
// the native order of the six category buttons (rtui/binds/designer.txt: weapons, engines, generators, armour, shields, special)
const TABS: EquipKind[] = ["WEAPON", "ENGINE", "GENERATOR", "ARMOUR", "SHIELD", "SPECIAL"];
const pic = (n: string) => assetUrl(`/ui/design/pic/${n}.png`);
// the item class of each category tab (engine/ai/equip.ts EQUIP_*)
const TAB_CLASS: Record<EquipKind, number> = {
  WEAPON: 1,
  ENGINE: 2,
  GENERATOR: 3,
  ARMOUR: 4,
  SHIELD: 5,
  SPECIAL: 6,
};
const DEFAULT_RACE = 6; // the Humans, when the designer is opened outside a game
const ART_MARGIN = 2 * CELL; // let hull artwork extend beyond the interactive grid on every side
const MAX_BITMAP = 4096; // longest side of the canvas bitmap, px
const ZOOM_MAX = 4; // the most the view zooms in: 4 device pixels per native pixel (a whole number, so the sprites stay crisp)
const MAX_MOUNT_WEAPONS = 5;
/** Weapons one mount takes (native 00405a90): the mount's weight capacity over the whole-number weapon weight, at most 5. 0 = the weapon is too heavy for it. */
const mountCapacity = (it: PlacedItem, weapon: { weight: number }): number =>
  Math.min(MAX_MOUNT_WEAPONS, Math.trunc((engineItem(it)?.weightCapacity ?? 0) / Math.trunc(weapon.weight)));
/** A weapon loadout's size in cells [w, h], from its mount class: the size of the mount that takes it. Small craft (hull class 1) carry pylons
 *  (Light / Medium / Heavy lug: 1×10, 2×9, 3×8): a loadout is as wide as its class's pylon and as tall as the Heavy lug (8), since it fits every
 *  pylon from its class up; bigger hulls carry turrets (class 1 is 3×3, class 2 4×4, class 3 5×5, class 4 6×6). */
const loadoutWH = (mountClass: number, forClass: number): [number, number] =>
  forClass === 1 ? [mountClass, 8] : [mountClass + 2, mountClass + 2];
/** What a mount's load becomes when the weapon is clicked onto it: one more of the same weapon (up to the mount's capacity), or one of a different weapon in
 * place of the old load. Undefined when the click changes nothing: the weapon is too heavy for the mount, or the mount is already full of it. */
const loadInto = (mount: PlacedItem, weapon: { tech: string; forClass: number; weight: number }): PlacedItem["turret"] | undefined => {
  const cap = mountCapacity(mount, weapon);
  const same = mount.turret?.weapon.tech === weapon.tech;
  if (cap < 1 || (same && mount.turret!.count >= cap)) {
    return undefined;
  }
  return { weapon: { tech: weapon.tech, forClass: weapon.forClass }, count: same ? mount.turret!.count + 1 : 1 };
};
const PROBLEM_LABEL = {
  empty: "Design is empty",
  "no-engine": "No engine",
  "not-enough-power": "Not enough power",
  "no-weapons": "No weapons",
  "bad-item": "Unusable item",
  "too-many-mounts": "Too many turret mounts",
} as const;
const FAIL_LABEL: Record<PlaceFailure, string> = {
  "unknown-hull": "Unknown hull",
  "unknown-item": "Unknown item",
  "wrong-layer": "Wrong deck",
  outside: "Outside the hull",
  overlap: "Overlaps another item",
  "wrong-cell": "Does not fit this part of the hull",
  "wrong-class": "Wrong hull class",
  "not-available": "Not researched",
  "bad-weapon": "This weapon does not fit the mount",
};
// stat values: whole numbers from 100 up, one decimal up to 100, three significant digits below 1 (the engine's raw numbers carry float noise)
const MATERIALS = ["Burmiton", "Riidium", "Metal", "Organics", "Plutonium"] as const;
const simulatedDps: Record<string, Record<number, number[]>> = weaponDps;
const num = (n: number) => {
  if (Math.abs(n) >= 100) {
    return String(Math.round(n));
  }
  if (Math.abs(n) >= 1) {
    return String(Math.round(n * 10) / 10);
  }
  return String(Number(n.toPrecision(2)));
};
const isMount = (it: PlacedItem) => {
  const e = engineItem(it);
  return e?.class === EQUIP_WEAPON && e.kind === WEAPON_TURRET;
};
// Nearest first within two cells of the requested top-left corner, with ties in reading order.
const MOUNT_OFFSETS = [
  [0, -1], [-1, 0], [1, 0], [0, 1],
  [-1, -1], [1, -1], [-1, 1], [1, 1],
  [0, -2], [-2, 0], [2, 0], [0, 2],
];
const DEFAULT_WEAPON = "SCWBST"; // the Blaster: a turret mount or pylon is never empty, it comes loaded with one
/** The items of a deck with every turret mount that carries nothing loaded with a Blaster. */
const loaded = (items: PlacedItem[]): PlacedItem[] =>
  items.map((it) =>
    isMount(it) && !it.turret
      ? { ...it, turret: { weapon: { tech: DEFAULT_WEAPON, forClass: it.forClass }, count: 1 } }
      : it,
  );
/** Adds the four corner marks of a rectangle to the current path: a tick of length `tick` along both edges at each corner. */
const cornerMarks = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tick: number) => {
  for (const [cx, cy, dx, dy] of [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ]) {
    g.moveTo(cx + dx * tick, cy);
    g.lineTo(cx, cy);
    g.lineTo(cx, cy + dy * tick);
  }
};
/** The topmost visible module (not the whole-hull armour) covering cell (x, y), or -1. */
const hitPart = (items: PlacedItem[], x: number, y: number): number => {
  for (let i = items.length - 1; i >= 0; i--) {
    const e = engineItem(items[i]);
    const [w, h] = e ? footprint(e, items[i].rot) : [0, 0];
    if (e && e.class !== 4 && x >= items[i].x && y >= items[i].y && x < items[i].x + w && y < items[i].y + h) {
      return i;
    }
  }
  return -1;
};
// the cell colours are CSS variables on the canvas: --cell-<kind>-tint over the hull picture and --cell-<kind>-grid for the corner marks (kind: standard, engine, weapons); cell type 0 = outside the hull

// The ship designer: category tabs, item list, the hull grid with the fitted items, the design list and the control buttons.
// Layout follows the original designer (rtui/binds/designer.txt). Totals are provisional until the native cost formulas are ported.
/** The Constructor as a plain editor of one given design (the custom-difficulty dialog edits the AI's starting designs with it): the hull is fixed and may be
 *  any race's, every item of the hull class is offered (no research), Save hands the draft back and Back drops it; no design list, nothing is stored. */
export type DesignEdit = {
  draft: Draft;
  onSave: (d: Draft) => void;
  onCancel: () => void;
};

export const Constructor = ({ edit }: { edit?: DesignEdit } = {}) => {
  const t = useT();
  const [data, setData] = useState<DesignData>();
  const [mine, setMine] = useState<Draft[]>([]);
  const [mineLoaded, setMineLoaded] = useState(false);
  const [hiddenMine, setHiddenMine] = useState<string[]>([]); // stock designs deleted outside a game ("<bodyId>/<name>")
  const [urlRead, setUrlRead] = useState(!!edit); // the address (?class=&design=) is read once, then kept in step
  const [draft, setDraft] = useState<Draft>();
  const [savedAs, setSavedAs] = useState<string>(); // the name the open design is stored under (none for a stock or unsaved one): saving it under another name renames it in place
  const [selectedTab, setTab] = useState<EquipKind>("WEAPON");
  const [folder, setFolder] = useState<number>(); // the open ship class (body type number) of the shipyard list
  const [pick, setPick] = useState<string>();
  const [rotState, setRotState] = useState<{ tech: string; rot: boolean }>(); // the turn of the picked module; it belongs to the module it was set for
  const rotOn = rotState?.tech === pick && !!rotState?.rot;
  const [weaponKind, setWeaponKind] = useState(WEAPON_IMPULSE); // the loadout list is split into tabs by weapon kind
  const [loadouts, setLoadouts] = useState(false); // the Weapons tab lists the turret mounts / pylons; with this on (the tab pressed again) it lists the weapons to load into them
  const [selection, setSelection] = useState<string[]>([]); // first entry anchors Shift-click ranges
  const listSel = selection[0];
  const [factOn, setFactOn] = useState<number>(); // the selected line of the prototype facts
  const lastMount = useRef(new Map<string, PlacedItem>());
  const [deck, setDeck] = useState(0);
  const [cells, setCells] = useState<CellInfo>();
  const [zoom, setZoom] = useState({ s: 0, x: 0, y: 0 }); // the hull view: whole device pixels per native pixel (0 = the fitted size) and the pan offset (px) from the centred position
  const viewRef = useRef<HTMLDivElement>(null);
  const lastWheel = useRef(0);
  const rotateRef = useRef<() => unknown>(() => {});
  const panned = useRef(false); // the middle button moved the view: that release is not a click
  const [grid, setGrid] = useState(true);
  const [hint, setHint] = useState<string>(); // the explanation of the button under the pointer
  const [resetArmed, setResetArmed] = useState(false); // the first press on Reset only asks (label gets a "?"); the second one resets
  useEffect(() => {
    if (!resetArmed) {
      return;
    }
    const id = setTimeout(() => setResetArmed(false), 2000); // an unconfirmed ask lapses after 2 s
    return () => clearTimeout(id);
  }, [resetArmed]);
  const [delArmed, setDelArmed] = useState<string>(); // the selection whose Delete was pressed once: the second press within 2 s deletes it
  useEffect(() => {
    if (delArmed === undefined) {
      return;
    }
    const id = setTimeout(() => setDelArmed(undefined), 2000);
    return () => clearTimeout(id);
  }, [delArmed]);
  const [hover, setHover] = useState<{ x: number; y: number }>();
  const [spins, setSpins] = useState<TechPics>({}); // frame counts of the spin strips, as the research screen loads them
  const playerRace = useGame((g) => g.playerRace);
  const economyPlanetId = useGame((g) => g.economyPlanetId);
  const systems = useGame((g) => g.systems);
  const research = useGame((g) => g.research);
  const inGame = useGame((g) => g.inGame);
  const playerDesigns = useGame((g) => g.playerDesigns);
  const hiddenInGame = useGame((g) => g.hiddenStockDesigns);
  const [problem, setProblem] = useState<string>(); // why the engine refused the last save, or why an import failed
  const [importNote, setImportNote] = useState<{ draft: Draft; text: string }>(); // what an import left out, shown while the imported design is unchanged
  const fileInput = useRef<HTMLInputElement>(null);
  // In a game only the open techs of the player's race are offered: the player's research is the one record, the engine's isTechResearched reads the same flag.
  // Outside a game everything of the hull class is offered.
  const available = useCallback(
    (e: EquipItem) => !!edit || !research || research.techs[equipmentResearch(e.tech)]?.open === true,
    [research, edit],
  );
  const slot = slotOfName(playerRace);
  const race = slot >= 0 ? slot : DEFAULT_RACE;
  useEffect(() => setProblem(undefined), [draft]);
  const merged = useGame((g) => g.mergedRaces);
  const hulls = useMemo(() => [race, ...(inGame ? merged : [])].flatMap(ownHulls), [race, inGame, merged]);
  const hullIds = useMemo(() => new Set(hulls.map((h) => h.id)), [hulls]);
  const stock = useMemo(() => stockForPlayer(data?.stock ?? [], race), [data, race]);

  useEffect(() => {
    let live = true;
    loadDesignData().then((d) => {
      if (!live) {
        return;
      }
      setData(d);
      const first = edit?.draft;
      if (first) {
        setDraft(structuredClone(first));
      }
    });
    void Promise.all([listDesigns(), listHiddenDesigns()]).then(([l, h]) => live && (setMine(l), setHiddenMine(h), setMineLoaded(true)));
    fetch(assetUrl("/json/research/techpics.json"))
      .then((r) => r.json())
      .then((m) => live && setSpins(m))
      .catch(() => {});
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        edit ? edit.onCancel() : game.toStarMap();
      } else if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName)) {
        rotateRef.current();
      }
    };
    window.addEventListener("keydown", on);
    return () => {
      live = false;
      window.removeEventListener("keydown", on);
    };
  }, [edit]);

  const hull = useMemo(() => data?.hulls.find((h) => h.id === draft?.bodyId), [data, draft?.bodyId]);
  const layer = Math.min(deck, (hull?.layers ?? 1) - 1);
  const painter = useCellPainter(hull?.cells, layer, cells, (next) => {
    // Placement and design validation read the engine's flattened deck mask.
    const body = hull && hullById(hull.id);
    if (body) {
      body.cells[layer] = next.cells[layer].join("");
    }
    setCells(next);
  });
  const { active: editingHull, setEnabled: setEditingHull, resetArtwork, setBounds, status: alignmentStatus, retrySave, x: artX, y: artY, width: artW, height: artH } = useAlignment(hull, layer, CELL);
  const picked = draft && pick !== undefined ? placeableItems(draft.bodyId, available).find((e) => e.tech === pick) : undefined;
  const placementAt = useCallback((x: number, y: number) => {
    if (!draft || !picked || picked.class === 4) {
      return;
    }
    const here = draft.layers[layer] ?? [];
    const item = { ...picked, rot: rotOn };
    const check = (cx: number, cy: number) => placeCheck(draft.bodyId, layer, here, item, cx, cy, available);
    const verdict = check(x, y);
    // Keep clicks on existing parts available for selection and loading.
    if (!verdict.ok && picked.class === EQUIP_WEAPON && picked.kind === WEAPON_TURRET && x >= 0 && y >= 0 && hitPart(here, x, y) < 0) {
      for (const [dx, dy] of MOUNT_OFFSETS) {
        const nearby = check(x + dx, y + dy);
        if (nearby.ok) {
          return { x: x + dx, y: y + dy, verdict: nearby };
        }
      }
    }
    return { x, y, verdict };
  }, [draft, picked, rotOn, layer, available]);
  const preview = useMemo(() => hover && placementAt(hover.x, hover.y), [hover, placementAt]);
  const verdict = preview?.verdict;
  // URL deck numbers match the one-based deck selector.
  useEffect(() => {
    if (urlRead || !data || !mineLoaded) {
      return;
    }
    setUrlRead(true);
    const q = new URLSearchParams(location.search);
    const cls = q.get("class");
    const hullName = q.get("hull")?.toLowerCase().replace(/\.json$/, ""); // optional: the cellinfo file (public/json/design/cellinfo/<id>.json) of the hull to open
    const byHull = hullName
      ? data.hulls.find((h) => h.cells.toLowerCase() === hullName + ".json" || (h.race + h.step).toLowerCase() === hullName)
      : undefined;
    let typeNo: number | undefined;
    if (cls !== null && /^\d+$/.test(cls)) {
      typeNo = Number(cls);
    } else if (byHull) {
      typeNo = hulls.find((h) => h.id === byHull.id)?.typeNo;
    }
    if (typeNo === undefined) {
      return;
    }
    const mineHere = (d: Draft) => hulls.find((h) => h.id === d.bodyId)?.typeNo === typeNo;
    setFolder(typeNo);
    const requestedDeck = Number(q.get("deck"));
    setDeck(Number.isSafeInteger(requestedDeck) && requestedDeck > 0 ? requestedDeck - 1 : 0);
    const name = q.get("design");
    const own = inGame ? playerDesigns : mine;
    const d = name === null ? undefined : [...own, ...stock].find((x) => x.name === name && mineHere(x) && (!byHull || x.bodyId === byHull.id));
    if (d && d.layers.length > 0 && !(inGame && playerDesigns.some((p) => p.name === d.name && p.instances > 0))) {
      setDraft(structuredClone({ name: d.name, bodyId: d.bodyId, layers: d.layers }));
      setSavedAs(own.some((m) => m.name === d.name && m.bodyId === d.bodyId) ? d.name : undefined);
    } else if (byHull) {
      setSavedAs(undefined);
      setDraft({ name: name ?? "", bodyId: byHull.id, layers: Array.from({ length: byHull.layers }, () => []) });
    }
  }, [urlRead, data, mineLoaded, hulls, stock, inGame, playerDesigns, mine]);
  useEffect(() => {
    if (edit || !urlRead) {
      return;
    }
    const q = new URLSearchParams(location.search);
    q.delete("class");
    q.delete("design");
    q.delete("deck");
    if (folder !== undefined) {
      q.set("class", String(folder));
      if (draft?.name) {
        q.set("design", draft.name);
      }
      if (hull && hull.layers > 1) {
        q.set("deck", String(layer + 1));
      }
    }
    const qs = q.toString();
    const url = location.pathname + (qs ? `?${qs}` : "") + location.hash;
    if (url !== location.pathname + location.search + location.hash) {
      history.replaceState(history.state, "", url);
    }
  }, [edit, urlRead, folder, draft?.name, hull, layer]);

  // armour is never left unselected: a design without any gets Aluminum of its hull class
  useEffect(() => {
    const d = draft && withArmour(draft);
    if (draft && d !== draft) {
      setDraft(d);
    }
  }, [draft]);
  useEffect(() => {
    setCells(undefined);
    if (!hull) {
      return;
    }
    let live = true;
    loadCells(hull.cells)
      .then((c) => live && setCells(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [hull]);

  // the hull picture of the shown deck, drawn into the canvas under the cells
  const [hullImg, setHullImg] = useState<HTMLImageElement>();
  const hullPic = hull?.pictures[layer];
  useEffect(() => {
    setHullImg(undefined);
    if (!hullPic) {
      return;
    }
    let live = true;
    const im = new Image();
    im.onload = () => live && setHullImg(im);
    im.src = pic(hullPic);
    return () => {
      live = false;
    };
  }, [hullPic]);
  const cv = useRef<HTMLCanvasElement>(null);
  const sprites = useRef(new Map<string, HTMLImageElement>()); // the module pictures, loaded once
  const [spriteTick, setSpriteTick] = useState(0);
  // TEMP: redraw once a second so edits to the --cell-* CSS variables show up while tuning; remove with the line in the draw effect's deps
  const [tempTick, setTempTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTempTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const shipRef = useRef<HTMLDivElement>(null);
  // The view scales in whole steps: S device pixels per native picture pixel, so the sprites stay crisp. `base` is the laid-out css px per native pixel.
  const [base, setBase] = useState(1);
  const dpr = window.devicePixelRatio || 1;
  const sFit = Math.max(1, Math.round(base * dpr));
  const sMax = Math.max(sFit, ZOOM_MAX); // a window that already fits larger than the cap just does not zoom in
  const S = Math.min(sMax, zoom.s || sFit);
  const gridW = cells?.w ?? hull?.gridW ?? 1;
  // the canvas bitmap is drawn at the shown size, one bitmap pixel per device pixel
  const W = gridW * CELL;
  const H = (cells?.h ?? hull?.gridH ?? 1) * CELL;
  const canvasW = W + 2 * ART_MARGIN;
  const canvasH = H + 2 * ART_MARGIN;
  const res = Math.min(S, MAX_BITMAP / Math.max(canvasW, canvasH));
  useEffect(() => {
    const el = shipRef.current;
    if (!el) {
      return;
    }
    const measure = () => setBase(el.clientWidth / (gridW * CELL) || 1);
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [gridW, hull]);
  useEffect(() => {
    const c = cv.current,
      g = c?.getContext?.("2d");
    if (!c || !g || !hull) {
      return;
    }
    const css = getComputedStyle(c);
    const colour = (n: string) => css.getPropertyValue(n).trim() || "transparent";
    // a corner mark's length, in cells (a plain number in the CSS variable)
    const cornerLen = (n: string) => CELL * (Number.parseFloat(css.getPropertyValue(n)) || 0.3);
    const cellColour = (v: number, part: "tint" | "grid") => colour(`--cell-${CELL_KIND[Math.min(v, 3)]}-${part}`);
    const sx = c.width / canvasW;
    const sy = c.height / canvasH;
    g.setTransform(sx, 0, 0, sy, ART_MARGIN * sx, ART_MARGIN * sy);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.clearRect(-ART_MARGIN, -ART_MARGIN, canvasW, canvasH);
    // the hull picture, the cell washes over it, then the grid corners
    const m = cells?.cells[Math.min(layer, cells.cells.length - 1)];
    const eachCell = (f: (x: number, y: number, v: number) => void) => {
      for (let y = 0; cells && m && y < cells.h; y++) {
        for (let x = 0; x < cells.w; x++) {
          if (m[y * cells.w + x]) {
            f(x, y, m[y * cells.w + x]);
          }
        }
      }
    };
    if (hullImg) {
      g.drawImage(hullImg, artX, artY, artW, artH);
    }
    if (editingHull) {
      const cw = cells?.w ?? hull.gridW, ch = cells?.h ?? hull.gridH;
      g.lineWidth = 1 / res;
      g.strokeStyle = "#ffffff44";
      g.beginPath();
      for (let x = 0; x <= cw; x++) {
        g.moveTo(x * CELL, 0);
        g.lineTo(x * CELL, ch * CELL);
      }
      for (let y = 0; y <= ch; y++) {
        g.moveTo(0, y * CELL);
        g.lineTo(cw * CELL, y * CELL);
      }
      g.stroke();
      eachCell((x, y, v) => {
        g.fillStyle = cellColour(v, "grid") + "88";
        g.fillRect(x * CELL + 0.5, y * CELL + 0.5, CELL - 1, CELL - 1);
      });
      if (hover && m && hover.x >= 0 && hover.x < cw && hover.y >= 0 && hover.y < ch) {
        const rows = brushRows(hover.x, hover.y, painter.brushSize, cw, ch);
        g.beginPath();
        g.moveTo(rows[0].left * CELL, rows[0].y * CELL);
        for (const { right, y } of rows) {
          g.lineTo(right * CELL, y * CELL);
          g.lineTo(right * CELL, (y + 1) * CELL);
        }
        for (const { left, y } of rows.reverse()) {
          g.lineTo(left * CELL, (y + 1) * CELL);
          g.lineTo(left * CELL, y * CELL);
        }
        g.closePath();
        g.strokeStyle = "#000";
        g.lineWidth = 3 / res;
        g.stroke();
        g.strokeStyle = "#fff";
        g.lineWidth = 1.5 / res;
        g.stroke();
      }
      return;
    }
    // cells under a fitted module take --cell-occupied-tint and --cell-occupied-grid instead of their type's colours (engine cells use --cell-engine-occupied-tint for the tint)
    const taken = new Set<string>();
    for (const it of draft?.layers[layer] ?? []) {
      const ei = engineItem(it);
      const size = ei && footprint(ei, it.rot);
      if (size && ei.class !== 4) {
        for (let dy = 0; dy < size[1]; dy++) {
          for (let dx = 0; dx < size[0]; dx++) {
            taken.add(`${it.x + dx},${it.y + dy}`);
          }
        }
      }
    }
    eachCell((x, y, v) => {
      const occupied = taken.has(`${x},${y}`);
      // an occupied engine cell takes --cell-engine-occupied-tint instead of the occupied wash
      g.fillStyle = !occupied
        ? cellColour(v, "tint")
        : colour(CELL_KIND[Math.min(v, 3)] === "engine" ? "--cell-engine-occupied-tint" : "--cell-occupied-tint");
      g.fillRect(x * CELL, y * CELL, CELL, CELL);
    });
    if (grid) {
      g.lineWidth = 1 / res;
      // only the corners of each cell: a short tick along both edges at each of the four corners, in the colour of the cell's type
      const tick = cornerLen("--cell-corner-size");
      for (const type of [1, 2, 3, 0]) {
        // type 0 stands for the occupied cells of every type
        g.strokeStyle = type === 0 ? colour("--cell-occupied-grid") : cellColour(type, "grid");
        g.beginPath();
        eachCell((x, y, v) => {
          if (v < 1 || (type === 0 ? !taken.has(`${x},${y}`) : Math.min(v, 3) !== type || taken.has(`${x},${y}`))) {
            return;
          }
          cornerMarks(g, x * CELL, y * CELL, CELL, CELL, tick);
        });
        g.stroke();
      }
    }
    if (!draft || !data) {
      return;
    }
    // the fitted modules: sprites enlarge in whole pixels, so no smoothing
    g.imageSmoothingEnabled = false;
    const sprite = (name: string) => {
      let im = sprites.current.get(name);
      if (!im) {
        im = new Image();
        im.onload = () => setSpriteTick((n) => n + 1);
        im.src = pic(name);
        sprites.current.set(name, im);
      }
      return im.complete && im.naturalWidth ? im : undefined;
    };
    // object-fit: contain; a turned module's picture is turned a quarter clockwise with it
    const contain = (im: HTMLImageElement, x: number, y: number, w: number, h: number, rot?: boolean) => {
      const [bw, bh] = rot ? [h, w] : [w, h],
        k = Math.min(bw / im.naturalWidth, bh / im.naturalHeight),
        iw = im.naturalWidth * k,
        ih = im.naturalHeight * k;
      if (!rot) {
        g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
        return;
      }
      g.save();
      g.translate(x + w / 2, y + h / 2);
      g.rotate(Math.PI / 2);
      g.drawImage(im, -iw / 2, -ih / 2, iw, ih);
      g.restore();
    };
    for (const it of draft.layers[layer] ?? []) {
      const e = itemOf(data.equip, it),
        ei = engineItem(it),
        size = ei && footprint(ei, it.rot);
      if (!e || !size || engineItem(it)?.class === 4) {
        continue;
      }
      const x = it.x * CELL,
        y = it.y * CELL,
        w = size[0] * CELL,
        h = size[1] * CELL;
      const im = sprite(e.picture);
      if (im) {
        contain(im, x, y, w, h, it.rot);
      }
      g.lineWidth = 1 / res;
      if (it.turret) {
        g.fillStyle = colour("--weapons-fill");
        g.fillRect(x, y, w, h);
        g.strokeStyle = colour("--cell-weapons-grid");
        g.beginPath();
        cornerMarks(g, x, y, w, h, cornerLen("--cell-corner-size"));
        g.stroke();
        // the load: the weapon's list picture and the count, bottom right
        const wp = data.equip.find(
          (q) => q.tech === it.turret!.weapon.tech && q.forClass === it.turret!.weapon.forClass,
        );
        const label = `×${it.turret.count}`;
        g.font = `bold ${Number.parseFloat(css.getPropertyValue("--load-label-font-size")) || 6.5}px sans-serif`;
        g.textBaseline = "middle";
        const icon = wp?.listPicture ? sprite(wp.listPicture) : undefined,
          tw = g.measureText(label).width,
          IMG = 10.8, // the picture's box height, a little over one cell
          IMW = CELL * 0.9, // and its width
          lx = x + w - CELL, // vertical, 1 cell wide and 2 tall, on the grid, flush with the mount's bottom right corner
          ly = y + h - 2 * CELL;
        g.fillStyle = colour("--load-label-tint");
        g.fillRect(lx, ly, CELL, 2 * CELL);
        if (icon) {
          // the picture fills the top IMG px, 10% under the strip's width, centred, cropped to cover (no distortion)
          const k = Math.max(IMW / icon.naturalWidth, IMG / icon.naturalHeight),
            sw = IMW / k,
            sh = IMG / k;
          g.drawImage(icon, (icon.naturalWidth - sw) / 2, (icon.naturalHeight - sh) / 2, sw, sh, lx + (CELL - IMW) / 2, ly, IMW, IMG);
        }
        g.fillStyle = colour("--load-label-colour");
        g.fillText(label, lx + (CELL - tw) / 2, ly + IMG + (2 * CELL - IMG) / 2); // the count centred in what is left below
      } else if (isMount(it)) {
        g.strokeStyle = colour("--cell-weapons-grid");
        g.beginPath();
        cornerMarks(g, x, y, w, h, cornerLen("--cell-corner-size"));
        g.stroke();
      }
    }
    // the ghost of the picked module under the cursor, green when it fits and red when not
    const pk = picked;
    if (pk && preview && hover) {
      const ok = preview.verdict.ok;
      // a weapon loadout is loaded into a mount rather than placed on cells: over a turret or pylon that takes it, its ghost takes
      // --loadout-place-tint and --loadout-place-grid; anywhere else --loadout-noplace-tint and --loadout-noplace-grid
      const loadout = pk.class === EQUIP_WEAPON && pk.kind !== WEAPON_TURRET;
      const fitsMount =
        loadout &&
        (draft.layers[layer] ?? []).some((it) => {
          const ei = engineItem(it);
          if (!isMount(it) || !ei) {
            return false;
          }
          const [mw, mh] = footprint(ei, it.rot);
          return hover.x >= it.x && hover.y >= it.y && hover.x < it.x + mw && hover.y < it.y + mh && !!loadInto(it, pk);
        });
      if (loadout) {
        g.fillStyle = colour(fitsMount ? "--loadout-place-tint" : "--loadout-noplace-tint");
        g.strokeStyle = colour(fitsMount ? "--loadout-place-grid" : "--loadout-noplace-grid");
      } else {
        g.fillStyle = ok ? "#3c8c4a66" : "#a03c3c66";
        g.strokeStyle = ok ? "#7fe08a" : "#ff7f7f";
      }
      g.lineWidth = 2 / res;
      // a loadout's rect is the size of its mount (as on its list card), not its native footprint
      const [fw, fh] = loadout && pk.mountClass ? loadoutWH(pk.mountClass, pk.forClass) : footprint(pk, rotOn);
      const gx = preview.x * CELL,
        gy = preview.y * CELL,
        gw = fw * CELL,
        gh = fh * CELL;
      g.fillRect(gx, gy, gw, gh);
      g.strokeRect(gx + 1 / res, gy + 1 / res, gw - 2 / res, gh - 2 / res);
    }
  }, [editingHull, painter.brushSize, artX, artY, artW, artH, canvasW, canvasH, cells, layer, grid, hull, hullImg, res, draft, data, hover, picked, preview, rotOn, spriteTick, tempTick]);

  const reload = (d: Draft) => {
    setDraft({ ...structuredClone(d), layers: d.layers.map(loaded) });
    setDeck(0);
  };
  if (!data) {
    return (
      <div className="constructor">
        <div className="constructor__loading">{t("Loading designs...")}</div>
      </div>
    );
  }
  const stationary = draft !== undefined && isStationaryHull(hullById(draft.bodyId)?.typeNo ?? -1);
  const tab = stationary && selectedTab === "ENGINE" ? "WEAPON" : selectedTab;
  const hullOf = (d: Draft) => hulls.find((h) => h.id === d.bodyId);
  // in a game the designs live in the engine (saved with the game); outside one they stay in the browser
  const stored: Draft[] = inGame
    ? playerDesigns.map((d) => ({
        name: d.name,
        bodyId: d.bodyId,
        layers: d.layers,
      }))
    : mine;
  // a saved design replaces the stock one of the same name and hull; a deleted stock design is left out
  const hidden = new Set(inGame ? hiddenInGame : hiddenMine);
  const isStock = (d: Draft) => stock.some((s) => s.name === d.name && s.bodyId === d.bodyId);
  const all = [
    ...stock.filter((s) => !hidden.has(stockKey(s)) && !stored.some((m) => s.name === m.name && s.bodyId === m.bodyId)),
    ...stored,
  ].filter((d) => hullIds.has(d.bodyId));
  const cur = (d: Draft) => d.bodyId === draft?.bodyId && d.name === draft?.name;
  // ships built or queued from a design: such a design is greyed out in the list and can only be copied, never edited
  const instancesOf = (d: Draft) =>
    inGame ? (playerDesigns.find((p) => p.name === d.name && p.bodyId === d.bodyId)?.instances ?? 0) : 0;
  // a prototype: a saved copy of `src` named "<name> copy", or an empty design of the open class without one; it opens in the editor
  const copyDesign = async (src?: Draft) => {
    const bodyId = src?.bodyId ?? hulls.find((o) => o.typeNo === folder)?.id;
    const h = data.hulls.find((x) => x.id === bodyId);
    const base = src?.layers.length ? src : h && emptyDraft(h);
    if (!base) {
      return;
    }
    const taken = new Set(all.map((d) => d.name));
    const stem = src ? `${src.name} copy` : t("New design");
    let name = stem;
    for (let n = 2; taken.has(name); n++) {
      name = `${stem} ${n}`;
    }
    const d = { ...base, name };
    // the new design is saved right away; only later edits need Save
    setSelection([]);
    if (inGame) {
      const r = game.runCommand({ type: "saveDesign", draft: d });
      setProblem(r && !r.ok ? r.error.message : undefined);
    } else {
      await saveDesign(d);
      setMine(await listDesigns());
      setHiddenMine(await listHiddenDesigns());
    }
    reload(d);
    setSavedAs(d.name);
  };
  // open a listed design in the editor; a saved one is renamed in place when saved under another name
  const openDesign = (d: Draft) => {
    reload(d);
    setSavedAs(stored.some((m) => m.name === d.name && m.bodyId === d.bodyId) ? d.name : undefined);
  };
  // the shipyard list: the ship classes; a class opens like a folder whose first entry ".." goes back and the rest are its prototypes
  const designs = folder === undefined ? [] : all.filter((d) => hullOf(d)?.typeNo === folder);
  const designKey = (d: Draft) => `d${d.bodyId}/${d.name}`;
  const designKeys = designs.map(designKey);
  const pickEntry = (key: string, act: () => void) => (event: React.MouseEvent) => {
    setDelArmed(undefined);
    if (event.shiftKey && !draft) {
      const start = designKeys.indexOf(listSel);
      const end = designKeys.indexOf(key);
      if (start >= 0 && end >= 0) {
        const range = designKeys.slice(Math.min(start, end), Math.max(start, end) + 1);
        setSelection(start > end ? range.reverse() : range);
        return;
      }
    }
    if (!draft && event.ctrlKey && designKeys.includes(key)) {
      const remaining = selection.filter((entry) => designKeys.includes(entry) && entry !== key);
      setSelection(selection.includes(key) ? remaining : [key, ...remaining]);
      return;
    }
    if (selection.length === 1 && listSel === key) {
      setSelection([]);
      act();
    } else {
      setSelection([key]);
    }
  };
  const shipyard = (
    <ScrollBox className="constructor__scroll">
      <div>
        {folder === undefined
          ? hulls
              .filter((h, i, l) => l.findIndex((x) => x.typeNo === h.typeNo) === i)
              .filter((h) => {
                // in a game a class is offered once its tech is researched; classes without a tech are always open
                const tech = BODY_TYPE_TECH[h.typeNo];
                return !research || tech === undefined || research.techs[tech]?.open !== false ||
                  stored.some((d) => hullOf(d)?.typeNo === h.typeNo && hullOf(d)?.race !== race);
              })
              .map((h) => (
                <button
                  key={h.typeNo}
                  role="option"
                  aria-selected={listSel === `c${h.typeNo}`}
                  className={`constructor__design${listSel === `c${h.typeNo}` ? " is-on" : ""}`}
                  onClick={pickEntry(`c${h.typeNo}`, () => setFolder(h.typeNo))}
                >
                  {t(BODY_TYPE_NAMES[h.typeNo] ?? `Class ${h.typeNo}`)}
                </button>
              ))
          : [
              <button
                key=".."
                role="option"
                aria-selected={listSel === ".."}
                className={`constructor__design${listSel === ".." ? " is-on" : ""}`}
                onClick={pickEntry("..", () => {
                  setFolder(undefined);
                  setDraft(undefined);
                  setPick(undefined);
                })}
              >
                ..
              </button>,
              ...designs.map((d) => {
                const selected = selection.includes(designKey(d)) || cur(d);
                const n = instancesOf(d);
                let title;
                if (!d.layers.length) {
                  title = t("No deck layout available. Double-click to create an empty design on this hull.");
                } else if (n > 0) {
                  title = t("Ships of this design exist: it cannot be changed. Open it again to make a prototype copy");
                }
                return (
                  <button
                    key={`${d.bodyId}/${d.name}`}
                    role="option"
                    aria-selected={selected}
                    className={`constructor__design${selected ? " is-on" : ""}${n > 0 ? " is-used" : ""}`}
                    title={title}
                    onClick={pickEntry(designKey(d), () => (n > 0 || !d.layers.length ? copyDesign(d) : openDesign(d)))}
                  >
                    {t(d.name)}
                    {n > 0 ? ` (${n})` : ""}
                  </button>
                );
              }),
            ]}
      </div>
    </ScrollBox>
  );
  // The desk is one CSS grid (Constructor.css): a top bar, the item list, the stage, the right column and the bottom bar. Both the empty desk and the editor fill the same slots.
  const desk = (s: {
    tabs: React.ReactNode;
    items: React.ReactNode;
    stage: React.ReactNode;
    preview?: React.ReactNode;
    designs: React.ReactNode;
    dials?: React.ReactNode;
    bar?: React.ReactNode;
    buttons: React.ReactNode;
  }) => (
    <div
      className="constructor"
      onPointerOver={(e) => setHint((e.target as HTMLElement).closest<HTMLElement>("[data-hint]")?.dataset.hint)}
      onPointerLeave={() => setHint(undefined)}
    >
      <div className="constructor__desk">
        <header className="constructor__panel is-top constructor__topbar">
          <div className="constructor__clock">
            <GameClock spaceToggles />
          </div>
          {s.tabs}
        </header>
        <aside className="constructor__panel is-left constructor__side-left">{s.items}</aside>
        <main className="constructor__stage">{s.stage}</main>
        <div className="constructor__right">
          <div className="constructor__panel is-preview constructor__previewbox">{s.preview}</div>
          <section className="constructor__panel is-side constructor__shipyard">
            <div className="constructor__title">{t("Shipyard")}</div>
            {s.designs}
          </section>
          <div className="constructor__panel is-dials constructor__dials">{s.dials}</div>
        </div>
        <footer className="constructor__panel is-bottom constructor__bottom">
          {s.bar ?? <div className="constructor__bar" />}
          {s.buttons}
        </footer>
      </div>
    </div>
  );
  // no design chosen yet: an empty desk, only the ship classes are offered
  if (!draft || !hull) {
    // Prototype inside an open class: a copy of the selected design, or an empty design of the class when none is selected
    // Keep built and queued designs even when a range spans them.
    const deletable = designs.filter((d) => selection.includes(designKey(d)) && instancesOf(d) === 0);
    const deleteKey = JSON.stringify(deletable.map(designKey));
    const delSelected = async () => {
      if (!deletable.length) {
        return;
      }
      if (delArmed !== deleteKey) {
        setDelArmed(deleteKey);
        return;
      }
      setDelArmed(undefined);
      setSelection([]);
      for (const design of deletable) {
        const stock = isStock(design);
        if (inGame) {
          game.runCommand({ type: "deleteDesign", name: design.name, ...(stock ? { bodyId: design.bodyId } : {}) });
        } else {
          await deleteDesign(design.name);
          if (stock) {
            await hideStockDesign(design);
          }
        }
      }
      if (!inGame) {
        setMine(await listDesigns());
        setHiddenMine(await listHiddenDesigns());
      }
    };
    const newPrototype = () =>
      copyDesign(designs.find((d) => listSel === designKey(d)));
    return desk({
      tabs: TABS.map((k) => (
        <div key={k} className="constructor__slot constructor__tab">
          <PlateButton className="constructor__btn" h={30} disabled hint={t(KIND_HINT[k])} onPress={() => {}}>
            {t(KIND_LABEL[k])}
          </PlateButton>
        </div>
      )),
      items: <div className="constructor__items" aria-label={t(KIND_LABEL[tab])} />,
      stage: (
        <div className="constructor__space">
          <Starfield />
        </div>
      ),
      designs: (
        <div className="constructor__list" role="listbox">
          {shipyard}
        </div>
      ),
      // no design to work on yet: the same dials, all disabled
      dials: (
        <>
          <PlateButton className="constructor__dialcell" h={36} hint={t("Switch to the next deck")} disabled onPress={() => {}}>
            {`${t("Decks")} 1/1`}
          </PlateButton>
          <PlateButton className="constructor__dialcell" h={36} hint={t("Build a prototype to test the design")} disabled={folder === undefined} onPress={newPrototype}>
            {t("Prototype")}
          </PlateButton>
          <PlateButton className="constructor__dialcell" h={36} hint={t("Remove every module from the design")} disabled onPress={() => {}}>
            {t("Reset")}
          </PlateButton>
          <PlateButton className="constructor__dialcell" h={36} hint={t("Delete the saved design")} disabled={!deletable.length} onPress={delSelected}>
            {delArmed === deleteKey ? `${t("Delete")}?` : t("Delete")}
          </PlateButton>
        </>
      ),
      buttons: (
        <div className="constructor__slot">
          <PlateButton className="constructor__btn" h={32} hint={t("Back to the star map")} onPress={game.toStarMap}>
            {t("Back")}
          </PlateButton>
        </div>
      ),
    });
  }
  const catalogue = placeableItems(draft.bodyId, available).filter((e) => {
    if (e.class !== TAB_CLASS[tab]) {
      return false;
    }
    return e.class !== EQUIP_WEAPON || e.kind === (loadouts ? weaponKind : WEAPON_TURRET);
  });
  const showKinds = tab === "WEAPON" && loadouts;
  const art = (tech: string, forClass: number) => data.equip.find((x) => x.tech === tech && x.forClass === forClass);
  const placed = (l: number): PlacedItem[] => draft.layers[l] ?? [];
  // a module turns only when it is not square; engines, weapons (turret mounts too) and armour never turn
  const canRotate =
    !!picked && picked.class !== 4 && picked.class !== EQUIP_ENGINE && picked.class !== EQUIP_WEAPON && picked.cellsWH[0] !== picked.cellsWH[1];
  const rotate = () => canRotate && pick !== undefined && setRotState({ tech: pick, rot: !rotOn });
  rotateRef.current = rotate;
  const prev = pick;
  const prevClass = picked?.forClass;
  const prevItem =
    prev === undefined || !data
      ? undefined
      : (data.equip.find((e) => e.tech === prev && e.forClass === prevClass) ??
        data.equip.find((e) => e.tech === prev));
  const dps = prevItem && simulatedDps[prevItem.tech]?.[prevItem.forClass];
  const dpsValues = [...new Set(dps?.slice(0, 2).map((value) => Number(value.toFixed(2))))];
  const loadoutRows = new Map<string, { deck: number; count: number; mounts: PlacedItem[] }>();
  for (const [index, deck] of draft.layers.entries()) {
    for (const mount of deck) {
      const { turret } = mount;
      if (turret && turret.count > 0) {
        const name = t(engineItem(turret.weapon)?.name ?? turret.weapon.tech);
        const label = hull.layers > 1 ? `${t("Deck")} ${index + 1} · ${name}` : name;
        const row = loadoutRows.get(label) ?? { deck: index, count: 0, mounts: [] as PlacedItem[] };
        row.count += turret.count;
        row.mounts.push(mount);
        loadoutRows.set(label, row);
      }
    }
  }
  const stats = designStats(draft.bodyId, draft.layers);
  /** The figures of merit of a module for the info panel: [label, value] rows, by kind. Power is the module's output or draw, as a positive number;
   *  area is its size in cells. */
  const ratios = (it: NonNullable<typeof prevItem>, wh: [number, number] | undefined): [string, number][] => {
    const P = t("Power"),
      W = t("Weight"),
      A = t("Area");
    const pw = Math.abs(it.power),
      w = it.weight,
      area = wh ? wh[0] * wh[1] : 0;
    const out: [string, number][] = [];
    const add = (label: string, top: number, bottom: number) => bottom > 0 && out.push([label, top / bottom]);
    switch (it.kind) {
      case "GENERATOR":
        add(`${P} / ${W}`, pw, w);
        add(`${P} / ${A}`, pw, area);
        break;
      case "ENGINE": {
        const T = t("Thrust"),
          thrust = it.stats.Output ?? 0;
        add(`${T} / ${W}`, thrust, w);
        add(`${T} / ${P}`, thrust, pw);
        add(`${T} / ${A}`, thrust, area);
        break;
      }
      case "ARMOUR": {
        // armour covers the whole hull: tallies[0] units of it, each worth DamageCapacity * mulA hit points and weight * mulB (createDesign sumItems)
        const body = hullById(draft.bodyId),
          units = body?.tallies[0] ?? 0,
          hp = (it.stats.DamageCapacity ?? 0) * (body?.mulA ?? 1),
          unitW = w * (body?.mulB ?? 1);
        out.push([t("Armor per unit"), hp]);
        if (body) {
          out.push([t("Units on this hull"), units]);
          out.push([t("Total Armor"), Math.trunc(units * hp)]);
          out.push([t("Total Weight"), units * unitW]);
        }
        add(`${t("Armor")} / ${W}`, hp, unitW);
        break;
      }
      case "SHIELD": {
        const C = t("DamageCapacity"),
          cap = it.stats.DamageCapacity ?? 0;
        add(`${C} / ${W}`, cap, w);
        add(`${C} / ${P}`, cap, pw);
        add(t("Recharge per 1,000 frames"), (it.stats.ReloadValue ?? 0) * 1000, (it.stats.ReloadInterval ?? 0) + 1);
        break;
      }
      case "WEAPON":
        if (it.flags.includes("LASER") || it.flags.includes("IMPULSE")) {
          const components = it.stats.Components ?? 1;
          const damage = Math.max(it.stats.Damage ?? 0, it.stats.Damage2 ?? 0) * components;
          const volley = components > 1;
          add(volley ? t("Max damage / energy") : `${t("Damage")} / ${t("Energy")}`, damage, pw);
        }
        break;
      case "SPECIAL":
        if (it.flags.includes("SATELLITE_BAY")) {
          out.push([t("Combat satellites"), 1]);
        }
        if (it.flags.includes("HANGAR")) {
          // a hangar holds Capacity / HANGAR_DIVISOR[size index] craft of the four small hulls (invasion.ts loads by these units)
          (["Fighter", "Interceptor", "Heavy Fighter", "Assault Shuttle"] as const).forEach((name, i) =>
            out.push([t(name), Math.trunc((it.stats.Capacity ?? 0) / HANGAR_DIVISOR[i])]),
          );
        }
        if (it.flags.includes("FUEL")) {
          const C = t("Capacity"),
            S = t("Space"),
            cap = it.stats.Capacity ?? 0;
          add(`${C} / ${W}`, cap, w);
          add(`${C} / ${P}`, cap, pw);
          add(`${C} / ${S}`, cap, area);
        }
        break;
    }
    return out;
  };
  // Zoom keeps the point under (mx, my) (px from the view centre) fixed; the wheel zooms at the cursor, the buttons at the centre.
  const zoomBy = (dir: 1 | -1, mx = 0, my = 0) =>
    setZoom((v) => {
      const from = Math.min(sMax, v.s || sFit),
        to = Math.min(sMax, Math.max(1, from + dir)),
        f = to / from;
      return { s: to, x: mx - f * (mx - v.x), y: my - f * (my - v.y) };
    });
  const onWheel = (e: React.WheelEvent) => {
    if (e.timeStamp - lastWheel.current < 70) {
      return;
    } // one step per notch, not per event of a fast wheel
    lastWheel.current = e.timeStamp;
    const r = viewRef.current?.getBoundingClientRect();
    if (r) {
      zoomBy(e.deltaY < 0 ? 1 : -1, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    }
  };
  // the middle button drags the hull
  const onPanStart = (e: React.PointerEvent) => {
    if (e.button !== 1) {
      return;
    }
    e.preventDefault();
    const from = { px: e.clientX, py: e.clientY, ...zoom };
    panned.current = false;
    const move = (m: PointerEvent) => {
      panned.current ||= Math.hypot(m.clientX - from.px, m.clientY - from.py) > 4;
      setZoom((v) => ({ ...v, x: from.x + m.clientX - from.px, y: from.y + m.clientY - from.py }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const cellAt = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sc = r.width / ((cells?.w ?? hull.gridW) * CELL);
    if (!(sc > 0)) {
      return { x: -1, y: -1 };
    } // no layout: not over any cell
    return {
      x: Math.floor((e.clientX - r.left) / sc / CELL),
      y: Math.floor((e.clientY - r.top) / sc / CELL),
    };
  };
  const paintAtPointer = (e: React.PointerEvent) => {
    const point = cellAt(e);
    setHover(point);
    painter.paint(e, point);
  };
  const setLayer = (items: PlacedItem[]) =>
    setDraft({
      ...draft,
      layers: draft.layers.map((l, i) => (i === layer ? items : l)),
    });
  const place = (e: React.MouseEvent) => {
    if (!picked || picked.class === 4) {
      return;
    }
    const { x, y } = cellAt(e);
    const here = placed(layer);
    // a weapon clicked on a turret mount is loaded into it
    const mount = here.find(
      (it) =>
        isMount(it) &&
        x >= it.x &&
        y >= it.y &&
        x < it.x + (engineItem(it) ? footprint(engineItem(it)!, it.rot)[0] : 1) &&
        y < it.y + (engineItem(it) ? footprint(engineItem(it)!, it.rot)[1] : 1),
    );
    if (mount && picked.class === EQUIP_WEAPON && picked.kind !== WEAPON_TURRET) {
      const turret = loadInto(mount, picked);
      if (!turret) {
        return;
      }
      setLayer(here.map((it) => (it === mount ? { ...it, turret } : it)));
      return;
    }
    const target = placementAt(x, y);
    if (target?.verdict.ok) {
      setLayer(loaded([...here, { x: target.x, y: target.y, tech: picked.tech, forClass: picked.forClass, ...(rotOn ? { rot: true } : {}) }]));
    }
  };
  // clicks are hit-tested on the cells: a module under the cursor is selected, except a turret mount: with a weapon in hand the click loads it, otherwise it toggles the mounts/loadouts list; then the click places
  const shipClick = (e: React.MouseEvent) => {
    const { x, y } = cellAt(e);
    const i = hitPart(placed(layer), x, y);
    const it = i < 0 ? undefined : placed(layer)[i];
    const ed = it && itemOf(data.equip, it);
    // a weapon is loaded into a mount only from the loadouts list (chosen there, then clicked on the mount)
    const loading = loadouts && tab === "WEAPON" && picked?.class === EQUIP_WEAPON && picked.kind !== WEAPON_TURRET;
    if (it && ed && isMount(it) && !loading) {
      // a turret mount / pylon is not selected: the click only toggles the list between the mounts and their loadouts
      const open = !(loadouts && tab === ed.kind);
      setTab(ed.kind);
      setLoadouts(open);
      if (open) {
        setPick(undefined); // opening the loadouts never carries a weapon in: it has to be chosen in the list
      }
      return;
    }
    // a loadout clicked on a mount it cannot go into (too heavy, or the mount is already full of it: the red ghost) leaves the loadouts
    // and picks that mount for placing instead
    if (it && ed && isMount(it) && loading && !loadInto(it, picked)) {
      setRotState({ tech: it.tech, rot: !!it.rot });
      setPick(it.tech);
      setTab(ed.kind);
      setLoadouts(false);
      return;
    }
    if (it && ed && !isMount(it)) {
      setRotState({ tech: it.tech, rot: !!it.rot });
      setPick(it.tech);
      setTab(ed.kind);
      setLoadouts(false);
    }
    place(e);
  };
  // middle click (without a drag) selects the module under the cursor for placing, whatever the list shows
  const shipPick = (e: React.MouseEvent) => {
    if (e.button !== 1 || panned.current) {
      return;
    }
    const { x, y } = cellAt(e);
    const it = placed(layer)[hitPart(placed(layer), x, y)];
    const ed = it && itemOf(data.equip, it);
    if (it && ed) {
      setRotState({ tech: it.tech, rot: !!it.rot });
      setPick(it.tech);
      setTab(ed.kind);
      setLoadouts(false);
    }
  };
  // right click removes the module under the cursor; with nothing under it, it drops the picked module
  const shipMenu = (e: React.MouseEvent) => {
    const { x, y } = cellAt(e);
    const i = hitPart(placed(layer), x, y);
    if (i >= 0) {
      e.preventDefault();
      setLayer(placed(layer).filter((_, j) => j !== i));
    } else if (pick !== undefined) {
      e.preventDefault();
      setPick(undefined);
    }
  };
  // the fitted modules of the shown deck, as data on the canvas (they have no elements of their own)
  const partsData = placed(layer).flatMap((it) => {
    const e = engineItem(it);
    return e && e.class !== 4
      ? [
          {
            tech: it.tech,
            x: it.x,
            y: it.y,
            w: footprint(e, it.rot)[0],
            h: footprint(e, it.rot)[1],
            mount: isMount(it),
            load: it.turret?.count,
          },
        ]
      : [];
  });
  const hoverIt = hover ? placed(layer)[hitPart(placed(layer), hover.x, hover.y)] : undefined;
  const hoverTitle = hoverIt ? t(itemOf(data.equip, hoverIt)?.name ?? "") : undefined;
  // a turret mount / pylon: a click opens its loadouts (zoom-in) or goes back to the mounts (zoom-out)
  let cursor: string | undefined;
  if (hoverIt && isMount(hoverIt) && !(picked?.class === EQUIP_WEAPON && picked.kind !== WEAPON_TURRET)) {
    cursor = loadouts && tab === "WEAPON" ? "zoom-out" : "zoom-in";
  }
  // armour covers the whole hull: one kind at a time, set by choosing it in the list
  const choose = (e: EquipItem) => {
    if (e.class !== 4) {
      setPick(pick === e.tech ? undefined : e.tech);
      return;
    }
    const layers = draft.layers.map((l) => l.filter((it) => engineItem(it)?.class !== 4));
    layers[0] = [...layers[0], { x: 0, y: 0, tech: e.tech, forClass: e.forClass }];
    setDraft({ ...draft, layers });
    setPick(e.tech);
  };
  const armour = draft.layers
    .flat()
    .map((it) => engineItem(it))
    .find((e) => e?.class === 4);
  const closeDesign = () => {
    // back to the shipyard list, in the open class folder
    setDraft(undefined);
    setPick(undefined);
  };
  // Save keeps the designer open; true when the design was stored
  const save = async (): Promise<boolean> => {
    const name = draft.name.trim();
    if (!name) {
      return false;
    }
    const d = { ...draft, name };
    if (edit) {
      edit.onSave(d);
      return true;
    }
    // a renamed saved design replaces its old entry instead of leaving it behind as a copy
    const renamedFrom = savedAs !== undefined && savedAs !== name ? savedAs : undefined;
    if (inGame) {
      const r = game.runCommand({ type: "saveDesign", draft: d });
      setProblem(r && !r.ok ? r.error.message : undefined);
      if (r && !r.ok) {
        return false;
      }
      if (renamedFrom !== undefined) {
        game.runCommand({ type: "deleteDesign", name: renamedFrom, bodyId: d.bodyId });
      }
      setSavedAs(name);
      return true;
    }
    await saveDesign(d);
    if (renamedFrom !== undefined) {
      await deleteDesign(renamedFrom);
    }
    setSavedAs(name);
    setMine(await listDesigns());
    setHiddenMine(await listHiddenDesigns());
    return true;
  };
  // Back saves, then closes (an unnamed design has nothing to save; one the engine refuses stays open with the reason shown)
  const saveAndClose = async () => {
    if (!draft.name.trim() || (await save())) {
      closeDesign();
    }
  };
  // Export: the open design as a JSON file (designFile.ts)
  const downloadJson = (filename: string, content: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const exportDesign = () => downloadJson(designFileName(draft), designToFile(draft));
  // Import: a design file's modules are added to the open design when it has the same hull (its armour replaces the open one); a design of another hull
  // opens as a new, unsaved design. A wrong file, a layout the hull refuses or a module over one already placed is reported in the status line and nothing
  // changes; modules of techs not researched yet (in this game) are left out, and the status line says how many.
  const importDesign = async (file: File) => {
    const fail = (s: string) => setProblem(`${t("Import failed")}: ${s}`);
    const r = parseDesignFile(await file.text());
    if (!r.ok) {
      const why = {
        "bad-json": t("not a JSON file"),
        "bad-format": t("not a design file"),
        "bad-version": t("unsupported file version"),
        "bad-design": t("wrong format"),
      }[r.error];
      return fail(r.where ? `${why} (${r.where})` : why);
    }
    const d = r.draft;
    const known = data.hulls.find((x) => x.id === d.bodyId);
    if (!known) {
      return fail(t("Unknown hull"));
    }
    const own = hulls.find((x) => x.id === d.bodyId);
    if (edit ? d.bodyId !== draft.bodyId : !own) {
      return fail(t(edit ? "the design is for another hull" : "the hull belongs to another race"));
    }
    const tech = own && BODY_TYPE_TECH[own.typeNo];
    if (!edit && research && tech !== undefined && research.techs[tech]?.open === false) {
      return fail(t("the hull is not researched"));
    }
    if (d.layers.length !== known.layers) {
      return fail(`${t("Wrong deck")}: ${d.layers.length}/${known.layers}`);
    }
    // the modules (and mounts loaded with weapons) of techs not researched are skipped
    let skipped = 0;
    const layers = d.layers.map((l) =>
      l.filter((it) => {
        const e = engineItem(it);
        const w = it.turret && engineItem(it.turret.weapon);
        const keep = (!e || available(e)) && (!w || available(w));
        skipped += keep ? 0 : 1;
        return keep;
      }),
    );
    const v = validateDecks(d.bodyId, layers, available);
    if (!v.ok) {
      const it = layers[v.layer]?.[v.index];
      const name = it ? t(itemOf(data.equip, it)?.name ?? it.tech) : "";
      return fail(`${t("Deck")} ${v.layer + 1}${name ? `, ${name}` : ""}: ${t(FAIL_LABEL[v.reason])}`);
    }
    const same = d.bodyId === draft.bodyId;
    let merged = layers;
    if (same) {
      const isArm = (it: PlacedItem) => engineItem(it)?.class === 4;
      const newArmour = layers.flat().some(isArm);
      merged = draft.layers.map((l, i) => [...(newArmour ? l.filter((it) => !isArm(it)) : l), ...(layers[i] ?? [])]);
      const m = validateDecks(d.bodyId, merged); // the imported modules were checked above: here only their places against the modules already there count
      if (!m.ok) {
        return fail(t(m.reason === "overlap" ? "the design overlaps the modules already placed, reset the layout first" : FAIL_LABEL[m.reason]));
      }
    }
    const next = withArmour({ name: same && draft.name.trim() ? draft.name : d.name, bodyId: d.bodyId, layers: merged.map(loaded) });
    setProblem(undefined);
    if (!same) {
      setSavedAs(undefined);
      if (!edit) {
        setFolder(own?.typeNo);
      }
    }
    setDraft(next);
    setDeck(0);
    setPick(undefined);
    setImportNote(skipped ? { draft: next, text: `${t("Imported; modules not researched were skipped")}: ${skipped}` } : undefined);
  };
  const focusMount = (label: string, deck: number, mounts: PlacedItem[]) => {
    const previous = lastMount.current.get(label);
    const next = previous ? mounts.indexOf(previous) + 1 : 0;
    const mount = mounts[next % mounts.length];
    lastMount.current.set(label, mount);
    const item = engineItem(mount);
    const [w, h] = item ? footprint(item, mount.rot) : [1, 1];
    setDeck(deck);
    setZoom({
      s: zoom.s,
      x: ((W / 2 - (mount.x + w / 2) * CELL) * S) / dpr,
      y: ((H / 2 - (mount.y + h / 2) * CELL) * S) / dpr,
    });
  };
  const statusText = verdict && !verdict.ok ? t(FAIL_LABEL[verdict.reason]) : "";
  // The prototype's facts in the shipyard list, as the native game shows them. Construction months (native 00431620): the design's capacity over what the queued items of each own planet produce per tick,
  // first = the planet selected on the economy screen; second = the own planet with the most queued production (the fastest). A planet with nothing queued counts as one production point.
  const months = systems
    .flatMap((s) =>
      (s.planetEcon ?? []).filter((p) => s.planetList?.some((q) => q.id === p.id && q.owner === playerRace)),
    )
    .map((p) => ({
      id: p.id,
      months: Math.trunc((stats?.capacity ?? 0) / Math.max(1, Math.trunc(p.econ.plannedProduction ?? 0))),
    }));
  const fastest = Math.min(...months.map((m) => m.months));
  const selected = months.find((m) => m.id === economyPlanetId)?.months;
  // the distance the ship covers on its fuel: the sum of the fitted fuel tanks, over every deck
  const range = draft.layers.reduce(
    (sum, deck) =>
      deck.reduce((n, it) => {
        const e = engineItem(it);
        return e?.class === EQUIP_SPECIAL && e.kind === SPECIAL_FUEL ? n + (e.value as number) : n;
      }, sum),
    0,
  );
  // The prototype's facts as the native shipyard list shows them: construction months, the numbers, the armour and its costs, the modules; a zero range is red.
  const info: { label: string; value?: string; cls?: string; hint?: string }[] = [];
  if (stats) {
    // a native line "Label : {n}" is two columns: the text before the first {n} on the left, the rest filled in on the right
    const fact = (k: string, ...v: number[]) => {
      const head = t(k).split("{n}")[0];
      return {
        label: head.replace(/[\s:]+$/, ""),
        value: v.reduce((r, x) => r.replace("{n}", num(x)), t(k)).slice(head.length),
      };
    };
    const row = (l: { label: string; value?: string }, cls?: string, hint?: string) => info.push({ ...l, cls, hint });
    if (months.length) {
      row(fact("Construction {n}/{n} mo.", selected ?? fastest, fastest), undefined, t(CONSTRUCTION_HINT));
    }
    row(fact("Energy : {n}", stats.power), stats.power < 0 ? "is-bad" : undefined);
    row(fact("Weight : {n}", stats.weight));
    row(fact("Speed : {n}", stats.speed), stats.speed === 0 ? "is-warn" : undefined);
    row(fact("Armor : {n}", stats.health));
    row(fact("Shields : {n}", stats.shields), stats.shields === 0 ? "is-warn" : undefined);
    row(fact("Detection : {n}", stats.scannerRange));
    row(fact("Range : {n}", range), range > 0 ? undefined : "is-bad");
    if (armour) {
      row({ label: t(armour.name) });
    }
    MATERIALS.forEach((name, k) => row({ label: t(name), value: stats.costs[k].toFixed(0) }));
    row(fact("Colony modules : {n}", stats.colonyModules));
    row(fact("Landing modules : {n}", stats.invasionModules));
    if (stats.satelliteBays) {
      row(fact("Satellite bays : {n}", stats.satelliteBays));
    }
    row(fact("Hangar size : {n}", stats.hangarLimit));
    for (const p of stats.problems.filter((q) => q !== "bad-item")) {
      row({ label: t(PROBLEM_LABEL[p]) }, "is-bad");
    }
  }

  return desk({
    tabs: TABS.map((k) => (
      <div key={k} className="constructor__slot constructor__tab">
        <PlateButton
          className="constructor__btn"
          h={30}
          hint={t(KIND_HINT[k])}
          disabled={stationary && k === "ENGINE"}
          selected={k === tab}
          onPress={() => {
            setLoadouts(k === "WEAPON" && tab === "WEAPON" && !loadouts);
            setTab(k);
            if (k !== tab) {
              setPick(undefined); // pressing the Weapons tab again only switches mounts/loadouts: keep the selection
            }
          }}
        >
          {t(KIND_LABEL[k])}
        </PlateButton>
      </div>
    )),
    preview: (
      <div className="constructor__preview" aria-hidden>
        <svg width="0" height="0" style={{ position: "absolute" }}>
          <filter id="constructor-solid" colorInterpolationFilters="sRGB">
            {/* any non-transparent pixel becomes opaque black, the picture goes on top */}
            <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 255 0" result="solid" />
            <feMerge>
              <feMergeNode in="solid" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </svg>
        {prev && spins[picOf(prev)] ? (
          <div
            className="constructor__spin"
            style={
              {
                aspectRatio: `${spins[picOf(prev)].w} / ${spins[picOf(prev)].h}`,
                "--frames": spins[picOf(prev)].frames,
              } as React.CSSProperties
            }
          >
            <img key={prev} src={assetUrl(`/ui/research/tech/${picOf(prev)}.png`)} alt="" />
          </div>
        ) : (
          hull.pictures[layer] && <img src={pic(hull.pictures[layer])} alt="" />
        )}
        {prevItem && (
          <dl className="constructor__info">
            <dt className="constructor__info-name">{t(prevItem.name)}</dt>
            <dd>{`${t("Power")}: ${num(prevItem.power)}`}</dd>
            <dd>{`${t("Weight")}: ${num(prevItem.weight)}`}</dd>
            {Object.entries(prevItem.stats)
              .filter(([k]) => ukOf(k) !== undefined && !(k === "DamageCapacity" && prevItem.kind === "ARMOUR"))
              .filter(([k]) => !(k === "Speed" && prevItem.flags.includes("LASER")))
              .map(([k, v]) => (
                <dd key={k}>{`${t(k === "Output" && prevItem.kind === "ENGINE" ? "Thrust" : k)}: ${num(v)}`}</dd>
              ))}
            {prevItem.kind === "SHIELD" && (
              <dd>{`${t("Rocket shield bypass chance")}: ${num(100 * (prevItem.stats.RocketsPass ?? prevItem.stats.RocketsPassOld ?? 0))}%`}</dd>
            )}
            {picked?.class === EQUIP_WEAPON && picked.kind === WEAPON_TURRET && (
              <dd>{`${t("Range multiplier on this hull")}: ×${1 + (picked.rangeEnhancement ?? 0) / 100}`}</dd>
            )}
            {picked?.class === EQUIP_WEAPON && picked.homing && (
              <dd>{t("Is homing: follows the target up to {n} distance").replace("{n}", num(picked.range ?? 0))}</dd>
            )}
            {picked?.class === EQUIP_WEAPON && picked.kind === WEAPON_ROCKET && picked.components !== undefined && picked.components > 1 && (
              <dd>{`${t("Splits into")}: ${picked.components} ${t("payloads")}, ${num(picked.damage2 ?? 0)} ${t("damage each")}`}</dd>
            )}
            {picked?.class === EQUIP_WEAPON && picked.kind === WEAPON_LASER && <dd>{t("Hits instantly")}</dd>}
            {picked?.class === EQUIP_WEAPON && picked.kind === WEAPON_IMPULSE && (
              <>
                <dd>{t("Can intercept rockets")}</dd>
                {(picked.components ?? 1) > 1 && <dd>{`${t("Shots per volley")}: ${picked.components}`}</dd>}
                {picked.behType2 === 3 && (
                  <>
                    <dd>{t("Scatters in flight")}</dd>
                    <dd>{`${t("Second-stage damage")}: ${num(picked.damage2 ?? 0)} ${t("per shot")}`}</dd>
                  </>
                )}
                {picked.behType === 5 && <dd>{t("Splits into two bolts on kill")}</dd>}
              </>
            )}
            {dpsValues.length > 0 && (
              <dd
                className="constructor__dps"
                title={t(dpsValues.length === 1
                  ? "Same DPS against a stationary heavy fighter and corvette at 90% of base range."
                  : "Heavy fighter / Corvette. Simulated against stationary targets at 90% of base range.")}
              >
                {`${t("DPS")}: ${dpsValues.join(" / ")}`}
              </dd>
            )}
            {dps?.[2] !== undefined && (
              <dd className="constructor__dps" title={t("One volley against seven stationary heavy fighters with 80 HP each at 90% range. Total HP lost divided by reload time, including secondary hits.")}>
                {`${t("Group DPS")}: ${Number(dps[2].toFixed(2))}`}
              </dd>
            )}
            <dd className="constructor__materials">
              {MATERIALS.map((name, i) => prevItem.resReq[i] > 0 && (
                <span key={name} title={t(name)}>
                  <img src={assetUrl(`/ui/economy/planets/resource${i}.png`)} alt={t(name)} />
                  {prevItem.resReq[i]}
                </span>
              ))}
            </dd>
            {ratios(prevItem, picked?.cellsWH).map(([label, v]) => (
              <dd key={label}>{`${label}: ${num(v)}`}</dd>
            ))}
          </dl>
        )}
      </div>
    ),
    items: (
      <div className="constructor__items" aria-label={t(KIND_LABEL[tab])}>
        {showKinds && (
          <div className="constructor__kinds">
            {(
              [
                [WEAPON_IMPULSE, "Impulse"],
                [WEAPON_LASER, "Lasers"],
                [WEAPON_ROCKET, "Rockets"],
              ] as const
            ).map(([k, name]) => (
              <div key={k} className="constructor__slot constructor__tab">
                <PlateButton
                  className="constructor__btn"
                  h={22}
                  selected={k === weaponKind}
                  onPress={() => {
                    setWeaponKind(k);
                    setPick(undefined);
                  }}
                >
                  {t(name)}
                </PlateButton>
              </div>
            ))}
          </div>
        )}
        <ScrollBox className="constructor__scroll">
          <div>
            {catalogue.map((e) => {
              const a0 = art(e.tech, e.forClass);
              const on = pick === e.tech || (e.class === 4 && armour?.tech === e.tech);
              return (
                <button
                  key={e.tech}
                  className={`constructor__item${on ? " is-on" : ""}`}
                  title={t(e.name)}
                  aria-label={t(e.name)}
                  data-cells={CELL_KIND[Math.min(e.cellsType, 3)] || undefined}
                  onClick={() => choose(e)}
                >
                  {a0?.listPicture && <img src={pic(a0.listPicture)} alt="" loading="lazy" />}
                  <i className="constructor__item-size" title={t("Size in cells")}>{(e.mountClass ? loadoutWH(e.mountClass, e.forClass) : e.cellsWH).join("×")}</i>
                </button>
              );
            })}
          </div>
        </ScrollBox>
      </div>
    ),
    stage: (
      <>
        <div className="constructor__space">
          <Starfield />
        </div>
        <div
          ref={viewRef}
          className="constructor__view"
          onWheel={onWheel}
          onPointerDown={onPanStart}
          onAuxClick={(e) => e.preventDefault()}
        >
          {editingHull && (
            <div className="constructor__alignment constructor__paint">
              <strong>{hullPic}</strong>
              <label>
                {" "}x, y, width, height (px){" "}
                <input
                  key={`${hull?.id}/${layer}/${artX}/${artY}/${artW}/${artH}`}
                  defaultValue={`${artX}, ${artY}, ${artW}, ${artH}`}
                  size={19}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" || event.key === "Enter") {
                      event.preventDefault();
                      event.stopPropagation();
                      if (event.key === "Escape") {
                        event.currentTarget.value = event.currentTarget.defaultValue;
                      }
                      event.currentTarget.blur();
                    }
                  }}
                  onBlur={({ currentTarget: input }) => {
                    if (input.value !== input.defaultValue && !setBounds(input.value)) {
                      input.value = input.defaultValue;
                    }
                  }}
                />
              </label>
              <div>Arrows move · Shift + arrows resize</div>
              <div>Drag to paint · Right-drag to erase</div>
              <div>
                {["Erase", "Normal", "Engine", "Weapon"].map((name, value) => (
                  <button key={name} aria-pressed={painter.brush === value} onClick={() => painter.setBrush(value)}
                    style={{color: ["#fff", "var(--cell-standard-grid)", "#63d9ff", "#ff6363"][value]}}>{name}</button>
                ))}
                <label>
                  Brush size{" "}
                  <select value={painter.brushSize} onChange={(e) => painter.setBrushSize(Number(e.target.value))}>
                    {[1, 3, 4, 5, 6, 7, 8].map((size) => (
                      <option key={size} value={size}>{size} px</option>
                    ))}
                  </select>
                </label>
                <button disabled={!painter.canUndo} onClick={painter.undo}>Undo</button>
              </div>
              <button onClick={resetArtwork}>Reset artwork (R)</button>
              Artwork · {alignmentStatus}
              {alignmentStatus === "Save failed" && <button onClick={retrySave}>Retry artwork</button>}
              {!cells ? " · Loading cells…" : painter.status && ` · Cells · ${painter.status}`}
              {painter.status === "Save failed" && <button onClick={painter.retry}>Retry</button>}
            </div>
          )}
          {!editingHull && loadoutRows.size > 0 && (
            <ul className="constructor__loadouts">
              {Array.from(loadoutRows, ([name, { deck, count, mounts }]) => (
                <li key={name}>
                  <button type="button" onClick={() => focusMount(name, deck, mounts)}>
                    {name} x{count}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="constructor__zoom">
            <button aria-label={t("Zoom in")} title={t("Zoom in")} onClick={() => zoomBy(1)}>
              +
            </button>
            <button aria-label={t("Zoom out")} title={t("Zoom out")} onClick={() => zoomBy(-1)}>
              −
            </button>
          </div>
          <div className="constructor__zoom constructor__rotate">
            <button aria-label={t("Rotate module")} title={t("Rotate module")} disabled={editingHull || !canRotate} onClick={rotate}>
              ↻
            </button>
            {hullEditorEnabled() && (
              <button
                aria-label="Edit hull artwork and cells"
                title="Edit hull artwork and cells"
                aria-pressed={editingHull}
                onClick={() => setEditingHull(!editingHull)}
              >
                ▦
              </button>
            )}
          </div>
          <div
            ref={shipRef}
            className="constructor__ship"
            title={editingHull ? undefined : hoverTitle}
            style={
              {
                "--art-margin": ART_MARGIN,
                "--cw": W / CELL,
                "--ch": H / CELL,
                transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${S / (dpr * base)})`,
                cursor: editingHull ? "crosshair" : cursor,
                touchAction: editingHull ? "none" : undefined,
              } as React.CSSProperties
            }
            onPointerDown={editingHull ? paintAtPointer : undefined}
            onPointerMove={editingHull ? paintAtPointer : undefined}
            onPointerUp={editingHull ? painter.finish : undefined}
            onLostPointerCapture={editingHull ? painter.finish : undefined}
            onPointerCancel={editingHull ? painter.finish : undefined}
            onClick={editingHull ? undefined : shipClick}
            onAuxClick={editingHull ? undefined : shipPick}
            onContextMenu={editingHull ? (e) => e.preventDefault() : shipMenu}
            onMouseMove={editingHull ? undefined : (e) => setHover(cellAt(e))}
            onPointerLeave={() => setHover(undefined)}
          >
            <canvas
              ref={cv}
              className="constructor__cells"
              data-parts={JSON.stringify(partsData)}
              width={Math.round(canvasW * res)}
              height={Math.round(canvasH * res)}
            />
          </div>
        </div>
      </>
    ),
    designs: (
      <div className="constructor__list constructor__facts" role="listbox">
        {info.map((l, i) => (
          <div
            key={i}
            role="option"
            aria-selected={factOn === i}
            className={`${l.cls ?? ""}${factOn === i ? " is-on" : ""}`.trim() || undefined}
            title={l.hint}
            onClick={() => setFactOn(i)}
          >
            <span>{l.label}</span>
            <span>{l.value}</span>
          </div>
        ))}
      </div>
    ),
    dials: (
      <>
        <PlateButton
          className="constructor__dialcell"
          h={36}
          hint={t("Switch to the next deck")}
          disabled={hull.layers < 2}
          onPress={() => setDeck((layer + 1) % hull.layers)}
        >{`${t("Decks")} ${layer + 1}/${hull.layers}`}</PlateButton>
        <PlateButton
          className="constructor__dialcell"
          h={36}
          hint={t("Build a prototype to test the design")}
          disabled
          onPress={() => setGrid(!grid)}
        >
          {t("Prototype")}
        </PlateButton>
        <PlateButton
          className="constructor__dialcell"
          h={36}
          hint={t("Remove every module from the design")}
          onPress={() => {
            if (!resetArmed) {
              setResetArmed(true);
              return;
            }
            setResetArmed(false);
            reload(emptyDraft(hull, draft.name));
          }}
        >
          {resetArmed ? `${t("Reset")}?` : t("Reset")}
        </PlateButton>
        <PlateButton
          className="constructor__dialcell"
          h={36}
          hint={t("Delete the saved design")}
          disabled // deleting is done from the shipyard list
          onPress={() => {}}
        >
          {t("Delete")}
        </PlateButton>
      </>
    ),
    bar: (
      <div className="constructor__bar">
        <input
          className="constructor__name"
          value={draft.name}
          placeholder={t("Design name")}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
        {!edit && draft.layers.every((deck) => deck.every((it) => engineItem(it)?.class === 4)) && (
          <select
            className="constructor__hull"
            aria-label={t("Hull")}
            value={draft.bodyId}
            onChange={(event) => {
              const next = data.hulls.find((h) => h.id === Number(event.target.value));
              if (next) {
                setFolder(hulls.find((h) => h.id === next.id)?.typeNo);
                setPick(undefined);
                setResetArmed(false);
                reload(emptyDraft(next, draft.name));
              }
            }}
          >
            {hulls.filter((h) => {
              if (h.typeNo !== hullOf(draft)?.typeNo) {
                return false;
              }
              const tech = BODY_TYPE_TECH[h.typeNo];
              return h.id === draft.bodyId || !tech || research?.techs[tech]?.open !== false;
            }).map((h) => (
              <option key={h.id} value={h.id}>
                {t(EMPIRE_RACES[h.race])} — {t(BODY_TYPE_NAMES[h.typeNo] ?? `Class ${h.typeNo}`)}
              </option>
            ))}
          </select>
        )}
        <span className="constructor__stats">{resetArmed ? t("Confirm?") : problem || (importNote?.draft === draft ? importNote.text : "") || hint || statusText || ""}</span>
      </div>
    ),
    buttons: (
      <>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ""; // the same file can be picked again
            if (f) {
              void importDesign(f);
            }
          }}
        />
        <div className="constructor__slot is-pair">
          <PlateButton className="constructor__btn" h={32} hint={t("Load a design from a file")} onPress={() => fileInput.current?.click()}>
            {t("Import")}
          </PlateButton>
          <PlateButton
            className="constructor__btn"
            h={32}
            hint={t(edit ? "Close without saving" : "Save and go back to the shipyard list")}
            onPress={edit ? edit.onCancel : saveAndClose}
          >
            {t("Back")}
          </PlateButton>
        </div>
        <div className="constructor__slot is-pair">
          <PlateButton className="constructor__btn" h={32} hint={t("Save the design to a file")} onPress={exportDesign}>
            {t("Export")}
          </PlateButton>
          <PlateButton className="constructor__btn" h={32} hint={t("Save the design")} onPress={save}>
            {t("Save")}
          </PlateButton>
        </div>
      </>
    ),
  });
};
