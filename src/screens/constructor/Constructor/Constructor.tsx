import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./Constructor.css";
import { D, useT } from "../../../lib/i18n";
import { Starfield } from "../../../ui/Starfield";
import { ScrollBox } from "../../../ui/ScrollBox";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { GameClock } from "../../../components/GameClock/GameClock";
import { game, useGame } from "../../../app/store";
import { BODY_TYPE_NAMES } from "../../../engine/bodyTypes";
import { slotOfName } from "../../../engine/races";
import { BODY_TYPE_TECH } from "../../../engine/ai/designworld";
import { EQUIP_WEAPON, WEAPON_TURRET } from "../../../engine/ai/equip";
import type { EquipItem } from "../../../engine/ai/equip";
import {
  designStats,
  ownHulls,
  placeableItems,
  placeCheck,
  itemOf as engineItem,
  type PlacedItem,
  type PlaceFailure,
} from "../../../engine/ai/designeditor";
import { loadDesignData, loadCells, emptyDraft, itemOf, type DesignData, type Draft } from "../../../game/designData";
import { listDesigns, saveDesign, deleteDesign } from "../../../game/designStore";
import type { CellInfo } from "../../../game/cellinfo";
import type { EquipKind } from "../../../game/equip";
import { picOf, type TechPics } from "../../../game/techPics";
import { assetUrl } from "../../../lib/assetUrl";

const CELL = 10; // native grid scale: 10 px per cell, 1:1
const KIND_LABEL: Record<EquipKind, string> = {
  WEAPON: "Weapons",
  ENGINE: "Engines",
  GENERATOR: "Generators",
  ARMOUR: "Armour",
  SHIELD: "Shields",
  SPECIAL: "Special equipment",
};
// the native order of the six category buttons (rtui/binds/designer.txt: weapons, engines, generators, armour, shields, special)
const TABS: EquipKind[] = ["WEAPON", "ENGINE", "GENERATOR", "ARMOUR", "SHIELD", "SPECIAL"];
const pic = (n: string) => assetUrl(`/ui/design/pic/${n}.png`);
// Where each widget sits, in the units of the original 1671x941 layout [x, y, w, h]; Constructor.css turns them into % of the desk, so the screen fills any window shape.
const HOLE = {
  tab0: [167, 22, 169, 30],
  tab1: [349, 22, 174, 30],
  tab2: [535, 22, 172, 30],
  tab3: [720, 22, 171, 30],
  tab4: [904, 21, 172, 31],
  tab5: [1089, 22, 179, 30],
  preview: [1365, 22, 282, 226],
  list: [25, 201, 160, 603],
  view: [219, 75, 1132, 785],
  title: [1419, 288, 158, 24],
  designs: [1368, 324, 193, 188],
  lab0: [1397, 559, 94, 22],
  lab1: [1535, 560, 98, 21],
  lab2: [1397, 686, 87, 23],
  lab3: [1535, 686, 91, 23],
  dial0: [1407, 596, 68, 69],
  dial1: [1546, 597, 68, 68],
  dial2: [1407, 731, 68, 69],
  dial3: [1547, 731, 68, 69],
  clock: [25, 18, 135, 40],
  bar: [336, 887, 835, 32],
  exit: [1272, 886, 165, 32],
  save: [1455, 886, 172, 31],
} as const;
// The steel panels of the frame, drawn in CSS (no picture): same layout units [x, y, w, h]. The widgets' own bevels ring the openings.
const PANEL = {
  top: [0, 0, 1340, 72],
  preview: [1343, 0, 328, 270],
  left: [0, 72, 218, 869],
  side: [1340, 272, 331, 273],
  dials: [1280, 545, 391, 310],
  bottom: [218, 845, 1453, 96],
  star0: [200, 100, 50, 50],
  star1: [1280, 50, 40, 40],
  star2: [232, 835, 50, 50],
  star3: [1300, 790, 50, 50],
} as const;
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
const MAX_BITMAP = 4096; // longest side of the canvas bitmap, px
const ZOOM_MAX = 2; // the most the view zooms in, times the fitted size
const MAX_MOUNT_WEAPONS = 5;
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
/** The topmost visible module (not the whole-hull armour) covering cell (x, y), or -1. */
const hitPart = (items: PlacedItem[], x: number, y: number): number => {
  for (let i = items.length - 1; i >= 0; i--) {
    const e = engineItem(items[i]);
    if (
      e &&
      e.class !== 4 &&
      x >= items[i].x &&
      y >= items[i].y &&
      x < items[i].x + e.cellsWH[0] &&
      y < items[i].y + e.cellsWH[1]
    ) {
      return i;
    }
  }
  return -1;
};
const cellColour = ["transparent", "#3a6a8a66", "#5a8a5a66", "#8a5a5a66"]; // cell type 0 = outside the hull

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
  const [urlRead, setUrlRead] = useState(!!edit); // the address (?class=&design=) is read once, then kept in step
  const [draft, setDraft] = useState<Draft>();
  const [tab, setTab] = useState<EquipKind>("WEAPON");
  const [folder, setFolder] = useState<number>(); // the open ship class (body type number) of the shipyard list
  const [pick, setPick] = useState<string>();
  const [deck, setDeck] = useState(0);
  const [cells, setCells] = useState<CellInfo>();
  const [zoom, setZoom] = useState({ s: 0, x: 0, y: 0 }); // the hull view: whole device pixels per native pixel (0 = the fitted size) and the pan offset (px) from the centred position
  const viewRef = useRef<HTMLDivElement>(null);
  const lastWheel = useRef(0);
  const [grid, setGrid] = useState(true);
  const [hover, setHover] = useState<{ x: number; y: number }>();
  const [spins, setSpins] = useState<TechPics>({}); // frame counts of the spin strips, as the research screen loads them
  const playerRace = useGame((g) => g.playerRace);
  const research = useGame((g) => g.research);
  const inGame = useGame((g) => g.inGame);
  const playerDesigns = useGame((g) => g.playerDesigns);
  const [problem, setProblem] = useState<string>(); // why the engine refused the last save
  // In a game only the open techs of the player's race are offered (the engine's isTechResearched reads the same flag); outside a game, and for a tech the
  // research model does not list, everything of the hull class is offered.
  const available = useCallback(
    (e: EquipItem) => !!edit || !research || research.techs[e.tech] === undefined || research.techs[e.tech].open,
    [research, edit],
  );
  const slot = slotOfName(playerRace);
  const race = slot >= 0 ? slot : DEFAULT_RACE;
  useEffect(() => setProblem(undefined), [draft]);
  const hullIds = useMemo(() => new Set(ownHulls(race).map((h) => h.id)), [race]);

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
    listDesigns().then((l) => live && (setMine(l), setMineLoaded(true)));
    fetch(assetUrl("/json/research/techpics.json"))
      .then((r) => r.json())
      .then((m) => live && setSpins(m))
      .catch(() => {});
    const on = (e: KeyboardEvent) => e.key === "Escape" && (edit ? edit.onCancel() : game.toStarMap());
    window.addEventListener("keydown", on);
    return () => {
      live = false;
      window.removeEventListener("keydown", on);
    };
  }, [edit]);

  // The address names the open class and design (?class=<body type>&design=<name>): read once the designs are known, then written on every change.
  useEffect(() => {
    if (urlRead || !data || !mineLoaded) {
      return;
    }
    setUrlRead(true);
    const q = new URLSearchParams(location.search);
    const cls = q.get("class");
    if (cls === null || !/^\d+$/.test(cls)) {
      return;
    }
    const typeNo = Number(cls);
    const hulls = ownHulls(race);
    const mineHere = (d: Draft) => hulls.find((h) => h.id === d.bodyId)?.typeNo === typeNo;
    setFolder(typeNo);
    const name = q.get("design");
    const own = inGame ? playerDesigns : mine;
    const d = name === null ? undefined : [...data.stock, ...own].find((x) => x.name === name && mineHere(x));
    if (d) {
      setDraft(structuredClone({ name: d.name, bodyId: d.bodyId, layers: d.layers }));
    }
  }, [urlRead, data, mineLoaded, race, inGame, playerDesigns, mine]);
  useEffect(() => {
    if (edit || !urlRead) {
      return;
    }
    const q = new URLSearchParams(location.search);
    q.delete("class");
    q.delete("design");
    if (folder !== undefined) {
      q.set("class", String(folder));
      if (draft?.name) {
        q.set("design", draft.name);
      }
    }
    const qs = q.toString();
    const url = location.pathname + (qs ? `?${qs}` : "") + location.hash;
    if (url !== location.pathname + location.search + location.hash) {
      history.replaceState(history.state, "", url);
    }
  }, [edit, urlRead, folder, draft?.name]);

  const hull = useMemo(() => data?.hulls.find((h) => h.id === draft?.bodyId), [data, draft?.bodyId]);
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
  const layer = Math.min(deck, (hull?.layers ?? 1) - 1);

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
  const shipRef = useRef<HTMLDivElement>(null);
  // The view scales in whole steps: S device pixels per native picture pixel, so the sprites stay crisp. `base` is the laid-out css px per native pixel.
  const [base, setBase] = useState(1);
  const dpr = window.devicePixelRatio || 1;
  const sFit = Math.max(1, Math.round(base * dpr));
  const S = Math.min(sFit * ZOOM_MAX, zoom.s || sFit);
  const gridW = cells?.w ?? hull?.gridW ?? 1;
  // the canvas bitmap is drawn at the shown size, one bitmap pixel per device pixel
  const res = Math.min(S, MAX_BITMAP / (gridW * CELL));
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
    const cw = cells?.w ?? hull.gridW,
      ch = cells?.h ?? hull.gridH;
    g.setTransform(c.width / (cw * CELL), 0, 0, c.height / (ch * CELL), 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.clearRect(0, 0, cw * CELL, ch * CELL);
    if (hullImg) {
      g.drawImage(hullImg, 0, 0, cw * CELL, ch * CELL);
    }
    if (cells) {
      const m = cells.cells[Math.min(layer, cells.cells.length - 1)];
      for (let y = 0; y < cells.h; y++) {
        for (let x = 0; x < cells.w; x++) {
          const v = m[y * cells.w + x];
          if (!v) {
            continue;
          }
          g.fillStyle = cellColour[v] ?? cellColour[3];
          g.fillRect(x * CELL, y * CELL, CELL, CELL);
          if (grid) {
            g.strokeStyle = "#ffffff22";
            g.lineWidth = 1 / res;
            g.strokeRect(x * CELL, y * CELL, CELL, CELL);
          }
        }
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
    // object-fit: contain
    const contain = (im: HTMLImageElement, x: number, y: number, w: number, h: number) => {
      const k = Math.min(w / im.naturalWidth, h / im.naturalHeight),
        iw = im.naturalWidth * k,
        ih = im.naturalHeight * k;
      g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    };
    for (const it of draft.layers[layer] ?? []) {
      const e = itemOf(data.equip, it),
        size = engineItem(it)?.cellsWH;
      if (!e || !size || engineItem(it)?.class === 4) {
        continue;
      }
      const x = it.x * CELL,
        y = it.y * CELL,
        w = size[0] * CELL,
        h = size[1] * CELL;
      const im = sprite(e.picture);
      if (im) {
        contain(im, x, y, w, h);
      }
      g.lineWidth = 1 / res;
      if (it.turret) {
        g.fillStyle = "#c8962866";
        g.fillRect(x, y, w, h);
        g.strokeStyle = "#ffd36a";
        g.strokeRect(x, y, w, h);
        // the load: the weapon's list picture and the count, bottom right
        const wp = data.equip.find(
          (q) => q.tech === it.turret!.weapon.tech && q.forClass === it.turret!.weapon.forClass,
        );
        const label = `×${it.turret.count}`;
        g.font = "bold 9px sans-serif";
        g.textBaseline = "middle";
        const tw = g.measureText(label).width,
          icon = wp?.listPicture ? sprite(wp.listPicture) : undefined,
          iw = icon ? (icon.naturalWidth / icon.naturalHeight) * 10 : 0,
          bw = tw + iw + 3;
        g.fillStyle = "#000c";
        g.fillRect(x + w - bw, y + h - 11, bw, 11);
        if (icon) {
          g.drawImage(icon, x + w - bw + 1, y + h - 10.5, iw, 10);
        }
        g.fillStyle = "#ffe9a0";
        g.fillText(label, x + w - tw - 1, y + h - 5);
      } else if (isMount(it)) {
        g.strokeStyle = "#ff7f7f";
        g.setLineDash([3, 2]);
        g.strokeRect(x, y, w, h);
        g.setLineDash([]);
      }
    }
    // the ghost of the picked module under the cursor, green when it fits and red when not
    const pk = pick === undefined ? undefined : placeableItems(draft.bodyId, available).find((q) => q.tech === pick);
    if (pk && pk.class !== 4 && hover) {
      const ok = placeCheck(draft.bodyId, layer, draft.layers[layer] ?? [], pk, hover.x, hover.y, available).ok;
      g.fillStyle = ok ? "#3c8c4a66" : "#a03c3c66";
      g.strokeStyle = ok ? "#7fe08a" : "#ff7f7f";
      g.lineWidth = 2 / res;
      const gx = hover.x * CELL,
        gy = hover.y * CELL,
        gw = pk.cellsWH[0] * CELL,
        gh = pk.cellsWH[1] * CELL;
      g.fillRect(gx, gy, gw, gh);
      g.strokeRect(gx + 1 / res, gy + 1 / res, gw - 2 / res, gh - 2 / res);
    }
  }, [cells, layer, grid, hull, hullImg, res, draft, data, hover, pick, available, spriteTick]);

  const at = (n: keyof typeof HOLE) =>
    ({
      "--x": HOLE[n][0],
      "--y": HOLE[n][1],
      "--w": HOLE[n][2],
      "--h": HOLE[n][3],
    }) as React.CSSProperties;
  const frame = (
    <div className="constructor__frame" aria-hidden>
      {(Object.keys(PANEL) as (keyof typeof PANEL)[]).map((k) => (
        <div
          key={k}
          className={`constructor__panel is-${k.replace(/\d/, "")} is-${k}`}
          style={
            {
              "--x": PANEL[k][0],
              "--y": PANEL[k][1],
              "--w": PANEL[k][2],
              "--h": PANEL[k][3],
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
  const reload = (d: Draft) => {
    setDraft(structuredClone(d));
    setDeck(0);
  };
  if (!data) {
    return (
      <div className="constructor">
        <div className="constructor__loading">{t("Loading designs...")}</div>
      </div>
    );
  }
  const hullOf = (d: Draft) => ownHulls(race).find((h) => h.id === d.bodyId);
  // in a game the designs live in the engine (saved with the game); outside one they stay in the browser
  const stored: Draft[] = inGame
    ? playerDesigns.map((d) => ({
        name: d.name,
        bodyId: d.bodyId,
        layers: d.layers,
      }))
    : mine;
  const all = [
    ...data.stock,
    ...stored.filter((m) => !data.stock.some((s) => s.name === m.name && s.bodyId === m.bodyId)),
  ].filter((d) => hullIds.has(d.bodyId));
  const cur = (d: Draft) => d.bodyId === draft?.bodyId && d.name === draft?.name;
  // the shipyard list: the ship classes; a class opens like a folder whose first entry ".." goes back and the rest are its prototypes
  const shipyard = (
    <ScrollBox className="constructor__scroll">
      <div>
        {folder === undefined
          ? ownHulls(race)
              .filter((h, i, l) => l.findIndex((x) => x.typeNo === h.typeNo) === i)
              .filter((h) => {
                // in a game a class is offered once its tech is researched; classes without a tech are always open
                const tech = BODY_TYPE_TECH[h.typeNo];
                return !research || tech === undefined || research.techs[tech]?.open !== false;
              })
              .map((h) => (
                <button
                  key={h.typeNo}
                  role="option"
                  aria-selected={false}
                  className="constructor__design"
                  onClick={() => setFolder(h.typeNo)}
                >
                  {t(BODY_TYPE_NAMES[h.typeNo] ?? `Class ${h.typeNo}`)}
                </button>
              ))
          : [
              <button
                key=".."
                role="option"
                aria-selected={false}
                className="constructor__design"
                onClick={() => {
                  setFolder(undefined);
                  setDraft(undefined);
                  setPick(undefined);
                }}
              >
                ..
              </button>,
              ...all
                .filter((d) => hullOf(d)?.typeNo === folder)
                .map((d) => (
                  <button
                    key={`${d.bodyId}/${d.name}`}
                    role="option"
                    aria-selected={cur(d)}
                    className={`constructor__design${cur(d) ? " is-on" : ""}`}
                    onClick={() => reload(d)}
                  >
                    {t(d.name)}
                  </button>
                )),
            ]}
      </div>
    </ScrollBox>
  );
  // no design chosen yet: an empty desk, only the ship classes are offered
  if (!draft || !hull) {
    return (
      <div className="constructor">
        <div className="constructor__desk">
          {frame}
          <div className="constructor__clock" style={at("clock")}>
            <GameClock spaceToggles />
          </div>
          <div className="constructor__space" style={at("view")}>
            <Starfield />
          </div>
          {TABS.map((k, i) => (
            <div key={k} className="constructor__slot constructor__tab" style={at(`tab${i}` as keyof typeof HOLE)}>
              <PlateButton className="constructor__btn" h={30} disabled onPress={() => {}}>
                {t(KIND_LABEL[k])}
              </PlateButton>
            </div>
          ))}
          <div className="constructor__items" style={at("list")} aria-label={t(KIND_LABEL[tab])} />
          <div className="constructor__title" style={at("title")}>
            {t("Shipyard")}
          </div>
          <div className="constructor__list" style={at("designs")} role="listbox">
            {shipyard}
          </div>
          <div className="constructor__slot" style={at("exit")}>
            <PlateButton className="constructor__btn" h={32} onPress={game.toStarMap}>
              {t("Back")}
            </PlateButton>
          </div>
        </div>
      </div>
    );
  }
  const catalogue = placeableItems(draft.bodyId, available).filter((e) => e.class === TAB_CLASS[tab]);
  const art = (tech: string, forClass: number) => data.equip.find((x) => x.tech === tech && x.forClass === forClass);
  const placed = (l: number): PlacedItem[] => draft.layers[l] ?? [];
  const picked = pick === undefined ? undefined : placeableItems(draft.bodyId, available).find((e) => e.tech === pick);
  const prev = pick;
  const prevClass = picked?.forClass;
  const prevItem =
    prev === undefined || !data
      ? undefined
      : (data.equip.find((e) => e.tech === prev && e.forClass === prevClass) ??
        data.equip.find((e) => e.tech === prev));
  const stats = designStats(draft.bodyId, draft.layers);
  // Zoom keeps the point under (mx, my) (px from the view centre) fixed; the wheel zooms at the cursor, the buttons at the centre.
  const zoomBy = (dir: 1 | -1, mx = 0, my = 0) =>
    setZoom((v) => {
      const from = Math.min(sFit * ZOOM_MAX, v.s || sFit),
        to = Math.min(sFit * ZOOM_MAX, Math.max(1, from + dir)),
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
    const move = (m: PointerEvent) =>
      setZoom((v) => ({ ...v, x: from.x + m.clientX - from.px, y: from.y + m.clientY - from.py }));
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
  // the same rule the AI and the engine use (engine/ai/designeditor.ts); the UI only draws its answer
  const verdict =
    picked && hover && picked.class !== 4
      ? placeCheck(draft.bodyId, layer, placed(layer), picked, hover.x, hover.y, available)
      : undefined;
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
        x < it.x + (engineItem(it)?.cellsWH[0] ?? 1) &&
        y < it.y + (engineItem(it)?.cellsWH[1] ?? 1),
    );
    if (mount && picked.class === EQUIP_WEAPON && picked.kind !== WEAPON_TURRET) {
      const same = mount.turret?.weapon.tech === picked.tech;
      const turret = {
        weapon: { tech: picked.tech, forClass: picked.forClass },
        count: same ? Math.min(MAX_MOUNT_WEAPONS, mount.turret!.count + 1) : 1,
      };
      setLayer(here.map((it) => (it === mount ? { ...it, turret } : it)));
      return;
    }
    if (placeCheck(draft.bodyId, layer, here, picked, x, y, available).ok) {
      setLayer([...here, { x, y, tech: picked.tech, forClass: picked.forClass }]);
    }
  };
  // clicks are hit-tested on the cells: a module under the cursor is selected (unless a weapon is in hand and it is a turret mount: that click loads it), then the click places
  const shipClick = (e: React.MouseEvent) => {
    const { x, y } = cellAt(e);
    const i = hitPart(placed(layer), x, y);
    const it = i < 0 ? undefined : placed(layer)[i];
    const ed = it && itemOf(data.equip, it);
    if (it && ed && !(isMount(it) && picked?.class === EQUIP_WEAPON && picked.kind !== WEAPON_TURRET)) {
      setPick(it.tech);
      setTab(ed.kind);
    }
    place(e);
  };
  // right click removes the module under the cursor
  const shipMenu = (e: React.MouseEvent) => {
    const { x, y } = cellAt(e);
    const i = hitPart(placed(layer), x, y);
    if (i >= 0) {
      e.preventDefault();
      setLayer(placed(layer).filter((_, j) => j !== i));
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
            w: e.cellsWH[0],
            h: e.cellsWH[1],
            mount: isMount(it),
            load: it.turret?.count,
          },
        ]
      : [];
  });
  const hoverIt = hover ? placed(layer)[hitPart(placed(layer), hover.x, hover.y)] : undefined;
  const hoverTitle = hoverIt ? t(itemOf(data.equip, hoverIt)?.name ?? "") : undefined;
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
  const save = async () => {
    const name = draft.name.trim();
    if (!name) {
      return;
    }
    const d = { ...draft, name };
    if (edit) {
      edit.onSave(d);
      return;
    }
    if (inGame) {
      const r = game.runCommand({ type: "saveDesign", draft: d });
      setProblem(r && !r.ok ? r.error.message : undefined);
      return;
    }
    await saveDesign(d);
    setMine(await listDesigns());
  };
  const del = async () => {
    if (inGame) {
      game.runCommand({ type: "deleteDesign", name: draft.name });
      return;
    }
    await deleteDesign(draft.name);
    setMine(await listDesigns());
  };

  const W = (cells?.w ?? hull.gridW) * CELL,
    H = (cells?.h ?? hull.gridH) * CELL;
  let statusText = "";
  if (verdict && !verdict.ok) {
    statusText = t(FAIL_LABEL[verdict.reason]);
  } else if (stats) {
    const firstProblem = stats.problems.length ? ` · ${t(PROBLEM_LABEL[stats.problems[0]])}` : "";
    statusText = `${t("Weight")} ${num(stats.weight)} · ${t("Power")} ${num(stats.power)} · ${t("Speed")} ${num(stats.speed)} · ${t("Attack strength")} ${num(stats.attack)} · ${t("Health")} ${num(stats.health)}${firstProblem}`;
  }

  return (
    <div className="constructor">
      <div className="constructor__desk">
        {frame}
        <div className="constructor__clock" style={at("clock")}>
          <GameClock spaceToggles />
        </div>
        <div className="constructor__space" style={at("view")}>
          <Starfield />
        </div>
        {TABS.map((k, i) => (
          <div key={k} className="constructor__slot constructor__tab" style={at(`tab${i}` as keyof typeof HOLE)}>
            <PlateButton className="constructor__btn" h={30} selected={k === tab} onPress={() => setTab(k)}>
              {t(KIND_LABEL[k])}
            </PlateButton>
          </div>
        ))}
        <div className="constructor__preview" style={at("preview")} aria-hidden>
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
                .filter(([k]) => Object.hasOwn(D, k))
                .map(([k, v]) => (
                  <dd key={k}>{`${t(k)}: ${num(v)}`}</dd>
                ))}
            </dl>
          )}
        </div>
        <div className="constructor__items" style={at("list")} aria-label={t(KIND_LABEL[tab])}>
          <ScrollBox className="constructor__scroll">
            <div>
              {catalogue.map((e) => {
                const a0 = art(e.tech, e.forClass);
                const on = pick === e.tech || (e.class === 4 && armour?.tech === e.tech);
                return (
                  <button key={e.tech} className={`constructor__item${on ? " is-on" : ""}`} onClick={() => choose(e)}>
                    {a0?.listPicture && <img src={pic(a0.listPicture)} alt="" loading="lazy" />}
                    <span>{t(e.name)}</span>
                  </button>
                );
              })}
            </div>
          </ScrollBox>
        </div>
        <div
          ref={viewRef}
          className="constructor__view"
          style={at("view")}
          onWheel={onWheel}
          onPointerDown={onPanStart}
          onAuxClick={(e) => e.preventDefault()}
        >
          <div className="constructor__zoom">
            <button aria-label={t("Zoom in")} title={t("Zoom in")} onClick={() => zoomBy(1)}>
              +
            </button>
            <button aria-label={t("Zoom out")} title={t("Zoom out")} onClick={() => zoomBy(-1)}>
              −
            </button>
          </div>
          <div
            ref={shipRef}
            className="constructor__ship"
            style={
              {
                "--cw": W / CELL,
                "--ch": H / CELL,
                transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${S / (dpr * base)})`,
              } as React.CSSProperties
            }
            onClick={shipClick}
            onContextMenu={shipMenu}
            onMouseMove={(e) => setHover(cellAt(e))}
            onMouseLeave={() => setHover(undefined)}
          >
            <canvas
              ref={cv}
              className="constructor__cells"
              title={hoverTitle}
              data-parts={JSON.stringify(partsData)}
              width={Math.round(W * res)}
              height={Math.round(H * res)}
            />
          </div>
        </div>
        <div className="constructor__title" style={at("title")}>
          {t("Shipyard")}
        </div>
        <div className="constructor__list" style={at("designs")} role="listbox" hidden={!!edit}>
          {shipyard}
        </div>
        <span className="constructor__label" style={at("lab0")}>
          {t("Decks")}
        </span>
        <span className="constructor__label" style={at("lab1")}>
          {t("Prototype")}
        </span>
        <span className="constructor__label" style={at("lab2")}>
          {t("Reset")}
        </span>
        <span className="constructor__label" style={at("lab3")}>
          {t("Delete")}
        </span>
        <button
          className="constructor__dial"
          style={at("dial0")}
          aria-label={t("Decks")}
          disabled={hull.layers < 2}
          onClick={() => setDeck((layer + 1) % hull.layers)}
        >{`${layer + 1}/${hull.layers}`}</button>
        <button
          className={`constructor__dial${grid ? " is-on" : ""}`}
          style={at("dial1")}
          aria-label={t("Prototype")}
          aria-pressed={grid}
          onClick={() => setGrid(!grid)}
        />
        <button
          className="constructor__dial"
          style={at("dial2")}
          aria-label={t("Reset")}
          onClick={() => reload(emptyDraft(hull, draft.name))}
        />
        <button
          className="constructor__dial"
          style={at("dial3")}
          aria-label={t("Delete")}
          disabled={!!edit}
          onClick={del}
        />
        <div className="constructor__bar" style={at("bar")}>
          <input
            className="constructor__name"
            value={draft.name}
            placeholder={t("Design name")}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <span className="constructor__stats" title={stats?.problems.map((p) => t(PROBLEM_LABEL[p])).join(", ")}>
            {problem ?? statusText}
          </span>
        </div>
        <div className="constructor__slot" style={at("exit")}>
          <PlateButton className="constructor__btn" h={32} onPress={edit ? edit.onCancel : game.toStarMap}>
            {t("Back")}
          </PlateButton>
        </div>
        <div className="constructor__slot" style={at("save")}>
          <PlateButton className="constructor__btn" h={32} onPress={save}>
            {t("Save")}
          </PlateButton>
        </div>
      </div>
    </div>
  );
};
