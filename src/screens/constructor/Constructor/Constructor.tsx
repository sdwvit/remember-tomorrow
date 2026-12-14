import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./Constructor.css";
import { useT } from "../../../lib/i18n";
import { ScrollBox } from "../../../ui";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { GameClock } from "../../../components/GameClock/GameClock";
import { game, useGame } from "../../../app/store";
import { slotOfNativeName } from "../../../engine/races";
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
import {
  loadDesignData,
  loadCells,
  emptyDraft,
  itemOf,
  type DesignData,
  type Draft,
} from "../../../game/designData";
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
const TABS: EquipKind[] = [
  "WEAPON",
  "ENGINE",
  "GENERATOR",
  "ARMOUR",
  "SHIELD",
  "SPECIAL",
];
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
const num = (n: number) =>
  Math.abs(n) >= 100
    ? String(Math.round(n))
    : Math.abs(n) >= 1
      ? String(Math.round(n * 10) / 10)
      : String(Number(n.toPrecision(2)));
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
  const [draft, setDraft] = useState<Draft>();
  const [tab, setTab] = useState<EquipKind>("WEAPON");
  const [pick, setPick] = useState<string>();
  const [deck, setDeck] = useState(0);
  const [cells, setCells] = useState<CellInfo>();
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
    (e: EquipItem) =>
      !!edit ||
      !research ||
      research.techs[e.tech] === undefined ||
      research.techs[e.tech].open,
    [research, edit],
  );
  const slot = slotOfNativeName(playerRace);
  const race = slot >= 0 ? slot : DEFAULT_RACE;
  useEffect(() => setProblem(undefined), [draft]);
  const hullIds = useMemo(
    () => new Set(ownHulls(race).map((h) => h.id)),
    [race],
  );

  useEffect(() => {
    let live = true;
    loadDesignData().then((d) => {
      if (!live) return;
      setData(d);
      const first = edit
        ? edit.draft
        : (d.stock.find((s) => hullIds.has(s.bodyId)) ??
          (() => {
            const h = d.hulls.find((x) => hullIds.has(x.id));
            return h && emptyDraft(h, "");
          })());
      if (first) setDraft(structuredClone(first));
    });
    listDesigns().then((l) => live && setMine(l));
    fetch(assetUrl("/json/research/techpics.json"))
      .then((r) => r.json())
      .then((m) => live && setSpins(m))
      .catch(() => {});
    const on = (e: KeyboardEvent) =>
      e.key === "Escape" && (edit ? edit.onCancel() : game.toStarMap());
    window.addEventListener("keydown", on);
    return () => {
      live = false;
      window.removeEventListener("keydown", on);
    };
  }, [hullIds, edit]);

  const hull = useMemo(
    () => data?.hulls.find((h) => h.id === draft?.bodyId),
    [data, draft?.bodyId],
  );
  useEffect(() => {
    setCells(undefined);
    if (!hull) return;
    let live = true;
    loadCells(hull.cells)
      .then((c) => live && setCells(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [hull]);
  const layer = Math.min(deck, (hull?.layers ?? 1) - 1);

  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = cv.current?.getContext?.("2d");
    if (!g || !cells) return;
    g.clearRect(0, 0, cells.w * CELL, cells.h * CELL);
    const m = cells.cells[Math.min(layer, cells.cells.length - 1)];
    for (let y = 0; y < cells.h; y++)
      for (let x = 0; x < cells.w; x++) {
        const v = m[y * cells.w + x];
        if (!v) continue;
        g.fillStyle = cellColour[v] ?? cellColour[3];
        g.fillRect(x * CELL, y * CELL, CELL, CELL);
        if (grid) {
          g.strokeStyle = "#ffffff22";
          g.strokeRect(x * CELL + 0.5, y * CELL + 0.5, CELL - 1, CELL - 1);
        }
      }
  }, [cells, layer, grid]);

  if (!data || !draft || !hull)
    return (
      <div className="constructor">
        <div className="constructor__loading">{t("Loading designs...")}</div>
      </div>
    );

  const catalogue = placeableItems(draft.bodyId, available).filter(
    (e) => e.class === TAB_CLASS[tab],
  );
  const art = (tech: string, forClass: number) =>
    data.equip.find((x) => x.tech === tech && x.forClass === forClass);
  const placed = (l: number): PlacedItem[] => draft.layers[l] ?? [];
  const picked =
    pick === undefined
      ? undefined
      : placeableItems(draft.bodyId, available).find((e) => e.tech === pick);
  const isMount = (it: PlacedItem) => {
    const e = engineItem(it);
    return e?.class === EQUIP_WEAPON && e.kind === WEAPON_TURRET;
  };
  const stats = designStats(draft.bodyId, draft.layers);
  const mineOnly = (d: Draft) => hullIds.has(d.bodyId);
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
    ...stored.filter(
      (m) =>
        !data.stock.some((s) => s.name === m.name && s.bodyId === m.bodyId),
    ),
  ].filter(mineOnly);
  const cellAt = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sc = r.width / ((cells?.w ?? hull.gridW) * CELL);
    if (!(sc > 0)) return { x: -1, y: -1 }; // no layout: not over any cell
    return {
      x: Math.floor((e.clientX - r.left) / sc / CELL),
      y: Math.floor((e.clientY - r.top) / sc / CELL),
    };
  };
  // the same rule the AI and the engine use (engine/ai/designeditor.ts); the UI only draws its answer
  const verdict =
    picked && hover && picked.class !== 4
      ? placeCheck(
          draft.bodyId,
          layer,
          placed(layer),
          picked,
          hover.x,
          hover.y,
          available,
        )
      : undefined;
  const setLayer = (items: PlacedItem[]) =>
    setDraft({
      ...draft,
      layers: draft.layers.map((l, i) => (i === layer ? items : l)),
    });
  const place = (e: React.MouseEvent) => {
    if (!picked || picked.class === 4) return;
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
    if (
      mount &&
      picked.class === EQUIP_WEAPON &&
      picked.kind !== WEAPON_TURRET
    ) {
      const same = mount.turret?.weapon.tech === picked.tech;
      const turret = {
        weapon: { tech: picked.tech, forClass: picked.forClass },
        count: same ? Math.min(MAX_MOUNT_WEAPONS, mount.turret!.count + 1) : 1,
      };
      setLayer(here.map((it) => (it === mount ? { ...it, turret } : it)));
      return;
    }
    if (placeCheck(draft.bodyId, layer, here, picked, x, y, available).ok)
      setLayer([
        ...here,
        { x, y, tech: picked.tech, forClass: picked.forClass },
      ]);
  };
  const remove = (i: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setLayer(placed(layer).filter((_, j) => j !== i));
  };
  // armour covers the whole hull: one kind at a time, set by choosing it in the list
  const choose = (e: EquipItem) => {
    if (e.class !== 4) {
      setPick(pick === e.tech ? undefined : e.tech);
      return;
    }
    const layers = draft.layers.map((l) =>
      l.filter((it) => engineItem(it)?.class !== 4),
    );
    layers[0] = [
      ...layers[0],
      { x: 0, y: 0, tech: e.tech, forClass: e.forClass },
    ];
    setDraft({ ...draft, layers });
    setPick(e.tech);
  };
  const armour = draft.layers
    .flat()
    .map((it) => engineItem(it))
    .find((e) => e?.class === 4);
  const reload = (d: Draft) => {
    setDraft(structuredClone(d));
    setDeck(0);
  };
  const save = async () => {
    const name = draft.name.trim();
    if (!name) return;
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
  const at = (n: keyof typeof HOLE) =>
    ({
      "--x": HOLE[n][0],
      "--y": HOLE[n][1],
      "--w": HOLE[n][2],
      "--h": HOLE[n][3],
    }) as React.CSSProperties;
  const cur = (d: Draft) => d.bodyId === draft.bodyId && d.name === draft.name;
  return (
    <div className="constructor">
      <div className="constructor__desk">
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
        <div className="constructor__clock" style={at("clock")}>
          <GameClock spaceToggles />
        </div>
        <div className="constructor__space" style={at("view")} />
        {TABS.map((k, i) => (
          <div
            key={k}
            className="constructor__slot constructor__tab"
            style={at(`tab${i}` as keyof typeof HOLE)}
          >
            <PlateButton
              className="constructor__btn"
              h={30}
              selected={k === tab}
              onPress={() => setTab(k)}
            >
              {t(KIND_LABEL[k])}
            </PlateButton>
          </div>
        ))}
        <div className="constructor__preview" style={at("preview")} aria-hidden>
          {pick && spins[picOf(pick)] ? (
            <div
              className="constructor__spin"
              style={
                {
                  aspectRatio: `${spins[picOf(pick)].w} / ${spins[picOf(pick)].h}`,
                  "--frames": spins[picOf(pick)].frames,
                } as React.CSSProperties
              }
            >
              <img
                key={pick}
                src={assetUrl(`/ui/research/tech/${picOf(pick)}.png`)}
                alt=""
              />
            </div>
          ) : (
            hull.pictures[layer] && (
              <img src={pic(hull.pictures[layer])} alt="" />
            )
          )}
        </div>
        <div
          className="constructor__items"
          style={at("list")}
          aria-label={t(KIND_LABEL[tab])}
        >
          <ScrollBox className="constructor__scroll">
            <div>
              {catalogue.map((e) => {
                const a0 = art(e.tech, e.forClass);
                const on =
                  pick === e.tech || (e.class === 4 && armour?.tech === e.tech);
                return (
                  <button
                    key={e.tech}
                    className={`constructor__item${on ? " is-on" : ""}`}
                    onClick={() => choose(e)}
                  >
                    {a0?.listPicture && (
                      <img src={pic(a0.listPicture)} alt="" loading="lazy" />
                    )}
                    <span>{t(e.name)}</span>
                  </button>
                );
              })}
            </div>
          </ScrollBox>
        </div>
        <div className="constructor__view" style={at("view")}>
          <div
            className="constructor__ship"
            style={
              { "--cw": W / CELL, "--ch": H / CELL } as React.CSSProperties
            }
            onClick={place}
            onMouseMove={(e) => setHover(cellAt(e))}
            onMouseLeave={() => setHover(undefined)}
          >
            {hull.pictures[layer] && (
              <img
                className="constructor__hull"
                src={pic(hull.pictures[layer])}
                alt=""
              />
            )}
            <canvas
              ref={cv}
              className="constructor__cells"
              width={W}
              height={H}
            />
            {placed(layer).map((it, i) => {
              const e = itemOf(data.equip, it),
                size = engineItem(it)?.cellsWH;
              if (!e || !size || engineItem(it)?.class === 4) return null;
              return (
                <div
                  key={i}
                  className={`constructor__part${it.turret ? " is-loaded" : isMount(it) ? " is-empty" : ""}`}
                  title={e.name}
                  style={
                    {
                      "--px": it.x,
                      "--py": it.y,
                      "--pw": size[0],
                      "--ph": size[1],
                    } as React.CSSProperties
                  }
                  onContextMenu={remove(i)}
                >
                  <img src={pic(e.picture)} alt={e.name} />
                  {it.turret && (
                    <span
                      className="constructor__load"
                      title={engineItem(it.turret.weapon)?.name}
                    >
                      {(() => {
                        const w = art(
                          it.turret!.weapon.tech,
                          it.turret!.weapon.forClass,
                        );
                        return w?.listPicture ? (
                          <img src={pic(w.listPicture)} alt="" />
                        ) : null;
                      })()}
                      {`×${it.turret.count}`}
                    </span>
                  )}
                </div>
              );
            })}
            {picked && picked.class !== 4 && hover && (
              <div
                className={`constructor__ghost ${verdict?.ok ? "is-ok" : "is-bad"}`}
                style={
                  {
                    "--px": hover.x,
                    "--py": hover.y,
                    "--pw": picked.cellsWH[0],
                    "--ph": picked.cellsWH[1],
                  } as React.CSSProperties
                }
              />
            )}
          </div>
        </div>
        <div className="constructor__title" style={at("title")}>
          {t("Shipyard")}
        </div>
        <div
          className="constructor__list"
          style={at("designs")}
          role="listbox"
          hidden={!!edit}
        >
          <ScrollBox className="constructor__scroll">
            <div>
              {all.map((d) => (
                <button
                  key={`${d.bodyId}/${d.name}`}
                  role="option"
                  aria-selected={cur(d)}
                  className={`constructor__design${cur(d) ? " is-on" : ""}`}
                  onClick={() => reload(d)}
                >
                  {d.name}
                </button>
              ))}
            </div>
          </ScrollBox>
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
          <span
            className="constructor__stats"
            title={stats?.problems.map((p) => t(PROBLEM_LABEL[p])).join(", ")}
          >
            {problem ??
              (verdict && !verdict.ok
                ? t(FAIL_LABEL[verdict.reason])
                : stats
                  ? `${t("Weight")} ${num(stats.weight)} · ${t("Power")} ${num(stats.power)} · ${t("Speed")} ${num(stats.speed)} · ${t("Attack strength")} ${num(stats.attack)} · ${t("Health")} ${num(stats.health)}${stats.problems.length ? ` · ${t(PROBLEM_LABEL[stats.problems[0]])}` : ""}`
                  : "")}
          </span>
        </div>
        <div className="constructor__slot" style={at("exit")}>
          <PlateButton
            className="constructor__btn"
            h={32}
            onPress={edit ? edit.onCancel : game.toStarMap}
          >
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
