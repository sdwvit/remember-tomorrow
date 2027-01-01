import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import "./Economy.css";
import { ListWindow } from "../../../components/ListWindow/ListWindow";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../i18n/i18n";
import { game, useGame } from "../../../app/state/store";
import { GameClock } from "../../../components/GameClock/GameClock";
import { listDesigns } from "../../../game/ships/designStore";
import { loadDesignData, type DesignData } from "../../../game/ships/designData";
import { assetUrl } from "../../../resources/assetUrl";
import { shipSpinOf, shipSpinsReady } from "../shipSpins";
import { queueText } from "../../../i18n/queueText";
import { mapState } from "../../starmap/mapState";
import { BUILDING_SPRITES, HUB_VIEW_TOP } from "../../starmap/buildingSprites";
import { buildingHit } from "./buildingHit";
import type { PlanetListColumn, PlanetListSort, ProjectItem } from "../../../game/engine";
import { PLANET_TYPE } from "../../../game/engine/nativeWords";

// Economy screen of one planet. Responsive CSS grid (no absolute positioning, no transform), frames drawn in CSS and inline SVG (no bitmap frame
// art): left panel (planet name, date, resource table with gem icons), right column (four stats, three section buttons), the planet-type
// backdrop below across the full width with the lab status and the round exit button. Planet: store.economyPlanetId (route /economy/<id>), data = the engine's
// PlanetEconView from the snapshot, refreshed each tick. The six resource names and their order, and the content layout, are our reading
// (no native screenshot of this screen yet): rows follow the stock[] order of the planet record.
// rows as the original lists them (screenshot): Burmiton, Riidium, Metal, Organics, Plutonium, Provisions = resource indices 0..5 (native names: scriptbind RESOURCE_NAMES; resource<i>.png and stock[i] use the same index)
const RES = [
  { name: "Burmiton", i: 0, color: "#ac8058" },
  { name: "Riidium", i: 1, color: "#718e9e" },
  { name: "Metal", i: 2, color: "#929694" },
  { name: "Organics", i: 3, color: "#648f77" },
  { name: "Plutonium", i: 4, color: "#69b7b3" },
  { name: "Provisions", i: 5, color: "#ad7756" },
];
const pct = (m: number) => `${m >= 1 ? "+" : "-"}${Math.abs(Math.round((m - 1) * 100))}%`;
const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
/** Signed income rate, e.g. "+12" or "−3"; the unit ("/ month") is in the column header. */
const rate = (v: number, whole = false) => `${v < 0 ? "−" : "+"}${whole ? Math.round(Math.abs(v)) : num(Math.abs(v))}`;
// PLANTYPE.INI order = native backdrop L<i> (0042b34b picks DAT_0050aa70[planet type index]): Rich 0, Poor 1, then the four "Normal" variants 2..5
// (which variant a planet gets is not in the scenario file: by planet id, as the star panel does for the planet movie)
const backdrop = (type: string, id: number) => {
  if (type === PLANET_TYPE.rich) {
    return 0;
  }
  if (type === PLANET_TYPE.poor) {
    return 1;
  }
  return 2 + (id % 4);
};
type Win = "projects" | "planets" | "spaceport";
const WIN_TITLE: Record<Win, string> = {
  projects: "Choose project",
  planets: "Planet list",
  spaceport: "Spaceport",
};
const WIN_START: Record<Win, { x: number; y: number }> = {
  projects: { x: -110, y: -30 },
  planets: { x: 0, y: 0 },
  spaceport: { x: 110, y: 30 },
}; // staggered so three open windows do not hide each other
const PLANET_COLS: [PlanetListColumn, string][] = [
  ["name", "Planet"],
  ["type", "Type"],
  ["workers", "Workers"],
  ["population", "Population"],
  ["research", "Research"],
  ["production", "Production"],
  ["task", "Building"],
];
// a second window opened by a pick in the first (ship design, automaton type, spaceport destination, amount)
type Sub = {
  title: string;
  items: { key: string; label: string }[];
  pick: (key: string) => void;
  amount?: { value: string; ok: (amount: number) => void };
  text?: string;
  ship?: Record<string, NonNullable<ProjectItem["design"]>>; // the ship picker: the design behind each row (none for the new prototype)
};

// A hull turning: the economy preview strip of its body (64 frames side by side, public/ui/economy/ships), the orbital platform (type 10, Shared-OrbitalPlatform) for the blank "new prototype"
const PLATFORM = 10;
const NO_SCANNER_RANGE = 0x200; // a design without a scanner item keeps the base range (createDesign starts the sum at 0x200)
const SPIN_FRAME_MS = 80;
const SPIN_BOX = 180; // the preview's height in px (.shipprev__spin)
const Spin = ({ body }: { body: number }) => {
  const [, ready] = useState(false);
  useEffect(() => {
    void shipSpinsReady().then(() => ready(true));
  }, []);
  const spin = shipSpinOf(body);
  if (!spin) {
    return null;
  }
  // whole-number scaling with sharp pixels (the native frames are drawn 1:1, about 120px tall, so 1x in the 180px box)
  const scale = Math.max(1, Math.floor(SPIN_BOX / spin.h));
  return (
    <div
      className="shipprev__spin shipprev__spin--strip"
      style={{
        aspectRatio: `${spin.w} / ${spin.h}`,
        height: `${spin.h * scale}px`,
        imageRendering: "pixelated",
        backgroundImage: `url(${spin.url})`,
        ["--frame" as string]: `${SPIN_FRAME_MS}ms`,
      }}
    />
  );
};

// A building turning: the strip of its 64 frames side by side (public/ui/economy/buildings/<slug>_spin.png), walked by CSS keyframes like the ship sheet.
const BUILDING_SPIN: Record<string, [number, number]> = {
  riidium: [215, 168],
  plutonium: [217, 158],
  iron: [224, 156],
  organic: [174, 159],
  transfer: [220, 136],
  spaceport: [216, 168],
  laboratory: [190, 168],
  agrarian: [218, 132],
  factory: [223, 150],
  orbital: [223, 138],
  academy: [224, 154],
  extra: [217, 147],
};
const BuildingSpin = ({ slug }: { slug: string }) => {
  const [w, h] = BUILDING_SPIN[slug] ?? [200, 150];
  return (
    <div
      className="shipprev__spin shipprev__spin--strip"
      style={{
        aspectRatio: `${w} / ${h}`,
        backgroundImage: `url(${assetUrl(`/ui/economy/buildings/${slug}_spin.png`)})`,
        ["--frame" as string]: `${SPIN_FRAME_MS}ms`,
      }}
    />
  );
};
const BuildingStats = ({ info }: { info: NonNullable<ReturnType<typeof game.projectInfo>> }) => {
  const t = useT();
  const stats: Row[] = [{ label: t("Time"), value: info.months ?? "–" }];
  const yields: Row[] = info.output.rates.map((r) => ({ label: t(r.label), value: `+${r.amount} ${t("/ month")}` }));
  const costs: Row[] = info.costs.map((c) => ({
    label: t(c.label),
    value: c.amount,
  }));
  return (
    <div className="shipprev__stats">
      {/* the ship preview's longest label sets its first column: the same width here, so the values line up as there */}
      <Cells rows={stats} stat ruler={t("Colony modules")} />
      <span className="shipprev__costhead">{t(info.output.heading)}</span>
      <Cells rows={yields} />
      <span className="shipprev__costhead">{t("Cost")}</span>
      <Cells rows={costs} />
    </div>
  );
};

// one grid of four columns (label, value, label, value): a stat takes the first pair of a row, the amount box sits in the last column of
// the first row, the costs fill all four, two resources a row
type Row = { label: string; value: ReactNode; missing?: boolean };
const Cells = ({ rows, stat, ruler }: { rows: Row[]; stat?: boolean; ruler?: string }) => (
  <>
    {rows.map((r, i) => [
      <span
        key={`${r.label}l`}
        className={`${stat ? "shipprev__l " : ""}${!stat && i % 2 === 0 ? "is-indent " : ""}${r.missing ? "is-missing" : ""}`}
      >
        {r.label}
        {i === 0 && ruler && <i className="shipprev__ruler">{ruler}</i>}
      </span>,
      <span key={`${r.label}v`} className={`shipprev__v ${stat ? "is-stat " : ""}${r.missing ? "is-missing" : ""}`}>
        {r.value}
      </span>,
    ])}
  </>
);
const ShipStats = ({
  d,
  count,
  setCount,
}: {
  d: NonNullable<ProjectItem["design"]>;
  count: number;
  setCount: Dispatch<SetStateAction<number>>;
}) => {
  const t = useT();
  const stats: Row[] = [
    { label: t("Time"), value: d.months ?? "–" },
    { label: t("Speed"), value: d.speed },
    { label: t("Range"), value: d.range },
    { label: t("Armor"), value: Math.round(d.armor) },
    { label: t("Shields"), value: Math.round(d.shields) },
    { label: t("Scanner"), value: d.scanner, missing: d.scanner <= NO_SCANNER_RANGE },
    ...(d.colony > 0 ? [{ label: t("Colony modules"), value: d.colony }] : []),
    ...(d.descent > 0 ? [{ label: t("Troop modules"), value: d.descent }] : []),
    ...(d.hangarLimit > 0 ? [{ label: t("Hangar"), value: d.hangarLimit }] : []),
  ];
  const costs: Row[] = RES.slice(0, 5)
    .map((r) => ({ label: t(r.name), value: Math.round(d.costs[r.i] ?? 0) }))
    .filter((r) => r.value > 0);
  return (
    <div className="shipprev__stats">
      <input
        className="shipprev__count"
        type="number"
        min={1}
        max={99}
        value={count}
        aria-label={t("Amount")}
        onChange={(ev) => setCount(Math.min(99, Math.max(1, Math.trunc(Number(ev.target.value)) || 1)))}
        onWheel={(ev) => setCount((n) => Math.min(99, Math.max(1, n + (ev.deltaY < 0 ? 1 : -1))))}
      />
      <Cells rows={stats} stat />
      <span className="shipprev__costhead">{t("Cost")}</span>
      <Cells rows={costs} />
    </div>
  );
};

export const Economy = () => {
  const t = useT();
  const id = useGame((g) => g.economyPlanetId);
  const systems = useGame((g) => g.systems);
  const [open, setOpen] = useState<Win[]>([]); // the floating windows of the section buttons, one per button, last = on top
  const toggle = (w: Win) => setOpen((o) => (o.includes(w) ? o.filter((x) => x !== w) : [...o, w]));
  const close = (w: Win) => {
    setOpen((o) => o.filter((x) => x !== w));
    if (w === "projects") {
      setProjSel("");
    }
  };
  const raise = (w: Win) => setOpen((o) => (o[o.length - 1] === w ? o : [...o.filter((x) => x !== w), w]));
  const [sub, setSub] = useState<Sub | null>(null);
  const [info, setInfo] = useState<{ title: string; text: string; slug?: string } | null>(null);
  const [subSel, setSubSel] = useState(""); // the ship picker's selected row: its preview window is open while it is
  const [projSel, setProjSel] = useState(""); // the construction window's selected building row: its preview window is open while it is
  const [count, setCount] = useState(1); // ships to queue: the number box on the preview, also turned by the wheel
  const countRef = useRef(1);
  countRef.current = count;
  const [hulls, setHulls] = useState<DesignData["hulls"]>([]);
  useEffect(() => {
    if (sub?.ship && hulls.length === 0) {
      void loadDesignData()
        .then((d) => setHulls(d.hulls))
        .catch(() => {});
    }
  }, [sub, hulls.length]);
  const [chosen, setChosen] = useState<number | null>(null); // queue row selected for removal (index in the planet's items)
  const [bld, setBld] = useState<number | null>(null); // building type whose window is open (a click on its sprite)
  const [sort, setSort] = useState<PlanetListSort>(null);
  const [rev, setRev] = useState(0); // bumped after each command so the menus are asked again
  const [amount, setAmount] = useState("");
  const winOpen = useRef(false);
  winOpen.current = open.length > 0 || sub !== null || bld !== null || info !== null;
  const top = useRef({ sub: false, bld: false, info: false });
  top.current = { sub: sub !== null, bld: bld !== null, info: info !== null }; // the key handler is set up once, so it reads the open windows from here
  useEffect(() => {
    // the Constructor's saved designs (outside a game) join the player's ship designs of the engine (the ship picker lists them);
    // a name the game already holds is left alone: the game's own design (edited in game, kept in the save) is not overwritten each time this screen opens
    void listDesigns().then((ds) => ds.forEach((d) => game.saveDesign(d, true)));
  }, []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === " " && !e.repeat && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault(); // Space pauses and resumes the game clock, as on the star map (not while typing an amount)
        game.setPaused(!useGame.getState().paused);
      }
      if (e.key === "Escape") {
        escape();
      }
    };
    const escape = () => {
      if (!winOpen.current) {
        game.toStarMap();
      } else if (top.current.info) {
        setInfo(null);
      } else if (top.current.sub) {
        setSub(null);
      } else if (top.current.bld) {
        setBld(null);
      } else {
        setOpen((o) => o.slice(0, -1));
      }
    };
    window.addEventListener("keydown", on);
    return () => {
      window.removeEventListener("keydown", on);
    };
  }, []);
  const mine = useGame((g) => g.playerRace);
  const planet = useMemo(() => {
    const all = systems.flatMap((s) =>
      (s.planetEcon ?? []).map((p) => ({
        ...p,
        star: s.name,
        type: s.planetList?.find((q) => q.id === p.id)?.type ?? "",
        label: `${t(s.name)}-${(s.planetList?.findIndex((q) => q.id === p.id) ?? 0) + 1}`,
        own: mine !== "" && s.planetList?.some((q) => q.id === p.id && q.owner === mine) === true,
      })),
    );
    return (id === null ? all.find((p) => p.own) : all.find((p) => p.id === id)) ?? null; // no id (route /economy): the player's first planet; none when the player owns none
  }, [id, systems, mine]);
  const e = planet?.econ;
  // global pool: the stock of every planet the player owns, summed per resource
  const fleetUpkeep = useGame((g) => g.fleetUpkeep);
  const pool = useMemo(() => {
    const sum: number[] = [];
    // the empire pays its fleets' upkeep from the planets' stock, so the global rate and change take it off
    const rate: number[] = (fleetUpkeep?.rate ?? []).map((v) => -v);
    const change: number[] = (fleetUpkeep?.change ?? []).map((v) => -v);
    for (const s of systems) {
      for (const p of s.planetEcon ?? []) {
        if (mine !== "" && s.planetList?.some((q) => q.id === p.id && q.owner === mine) === true) {
          p.econ.stock.forEach((v, i) => {
            sum[i] = (sum[i] ?? 0) + v;
          });
          (p.econ.incomeChange ?? []).forEach((v, i) => {
            change[i] = (change[i] ?? 0) + v;
          });
          (p.econ.income ?? []).forEach((v, i) => {
            rate[i] = (rate[i] ?? 0) + v;
          });
        }
      }
    }
    return { sum, rate, change };
  }, [systems, mine, fleetUpkeep]);
  const pid = planet?.id ?? null;
  const headFor = (w: Win) => {
    if (w === "planets") {
      return PLANET_COLS.map(([k, l]) => ({ key: k, label: t(l) }));
    }
    if (w === "spaceport") {
      return [
        ...game.fleetTableColumns.map((c) => ({
          key: c,
          label: t(c[0].toUpperCase() + c.slice(1)),
          sort: c === "name" || c === "model" ? ("text" as const) : ("number" as const),
        })),
        ...RES.map(({ name, i }) => ({
          key: `upkeep-${i}`,
          label: t(name),
          tooltip: `${t(name)} ${t("/ month")}`,
          sort: "number" as const,
        })),
      ];
    }
    return undefined;
  };
  const items = (w: Win) => {
    void rev;
    const labelled = (rows: { id: string | number; label: string }[]) =>
      rows.map((r) => ({ key: String(r.id), label: t(r.label) }));
    if (pid === null) {
      return [];
    }
    if (w === "projects") {
      return labelled(game.projectMenu(pid).filter((r) => r.enabled));
    }
    if (w === "spaceport") {
      return game.spaceportFleets(pid).map((f) => ({
        key: String(f.fleetId),
        label: f.name,
        cells: [
          f.name,
          String(f.ships),
          f.model,
          f.speed === null ? "–" : String(f.speed),
          f.range === null ? "–" : String(f.range),
          ...f.upkeep.map((cost) => String(Number(cost.toFixed(3)))),
        ],
      }));
    }
    return game.planetList(sort).map((r) => ({
      key: String(r.planetId),
      label: r.name,
      cells: [
        r.name,
        r.type,
        String(r.workers),
        String(r.population),
        String(r.research),
        String(r.production),
        t(r.task),
      ],
    }));
  };
  const projInfo = pid !== null && projSel ? game.projectInfo(pid, projSel) : null;
  const projSprite = BUILDING_SPRITES.find((s) => `kind:${s.kind}` === projSel);
  const projSlug = projSprite?.slug;
  const buildings = useMemo(() => (pid === null ? null : game.planetBuildings(pid)), [pid, rev, systems]);
  const built = (kind: number) => buildings?.buildings.find((b) => b.kind === kind);
  const hasBuilt = (kind: number) => (built(kind)?.built ?? 0) > 0; // a sprite is drawn only for a finished building (native 00428290); a queued order has none
  // window of one building (native 0042c760): the rows the game offers, "Information" first; a disabled row is left out (the native game does nothing on it)
  const buildingItems = (kind: number) =>
    pid === null
      ? []
      : game
          .buildingMenu(pid, kind)
          .filter((r) => r.enabled)
          .map((r) => ({ key: r.id, label: t(r.label) }));
  const buildingPick = (kind: number, action: "info" | "destroy" | "destroyOne" | "destroyAll") => {
    if (pid === null) {
      return;
    }
    if (action === "info") {
      const b = game.buildingInfo(kind);
      if (b) {
        const slug = BUILDING_SPRITES.find((sprite) => sprite.kind === kind)?.slug;
        setInfo({ title: b.title, text: t(b.text), slug });
      }
      return;
    }
    game.buildingAction(pid, kind, action);
    setRev((v) => v + 1);
    if (game.buildingMenu(pid, kind).length === 0) {
      setBld(null);
    } // the last one is gone
  };
  const pick = (w: Win, key: string) => {
    if (pid === null) {
      return close(w);
    }
    if (w === "planets") {
      game.openPlanet(Number(key));
      return close(w);
    }
    if (w === "spaceport") {
      // a fleet row: leave the economy screen, the star map opens centred on that fleet with it selected
      mapState.focusFleet = Number(key);
      return game.toStarMap();
    }
    if (w === "projects") {
      setProjSel("");
    }
    const choices =
      key === "ship" || key === "automate" || key === "changeAutomaton" ? game.projectChoices(pid, key) : [];
    if (choices.length === 0) {
      game.chooseProject(pid, key);
      return setRev((v) => v + 1);
    }
    setSubSel(choices[0]?.id ?? "");
    setCount(1);
    setSub({
      title: key === "ship" ? "Ship" : "Automaton type",
      items: choices.map((c) => ({ key: c.id, label: t(c.label) })),
      ship:
        key === "ship"
          ? Object.fromEntries(choices.flatMap((c) => (c.design ? [[c.id, c.design] as const] : [])))
          : undefined,
      pick: (choice) => {
        if (choice === "newPrototype") {
          return void useGame.setState({ screen: "design" });
        }
        game.chooseProject(pid, key, choice, key === "ship" ? countRef.current : 1);
        setSub(null);
        setRev((v) => v + 1);
      },
    });
  };
  const st = pid === null ? undefined : game.planetStats(pid);
  const yr = (n: number) => `(${n >= 0 ? "+" : ""}${Math.round(n)}${t("/yr")})`; // growth per year
  // value after the bonus, then in parentheses the value before it and the bonus (the engine gives the value with the modifier applied, so base = value / modifier)
  const bonus = (v: number | undefined, m: number | undefined) => {
    if (v === undefined) {
      return "–";
    }
    if (m === undefined || v <= 0 || m <= 0) {
      return String(v);
    }
    return `${v} (${Math.round(v / m)} ${pct(m)})`;
  };
  const globalResearch = useGame((g) => g.research?.scientistsTotal);
  const exchange = useGame((g) => (g.gameRules ?? g.settings).scientificExchange);
  const bonusTip = t(
    exchange
      ? "With scientific agreements, each partner swaps up to a tenth of the smaller race's scientists with you; a scientist working abroad counts double."
      : "With a scientific agreement, a quarter of your best partner's research points is added to yours.",
  );
  const allyBonus = st?.partnerScience ?? 0;
  let globalValue: ReactNode = globalResearch ?? "–";
  if (globalResearch !== undefined && globalResearch > 0) {
    globalValue = (
      <>
        {globalResearch} ({globalResearch - allyBonus}{" "}
        <span title={bonusTip}>
          +{globalResearch > allyBonus ? Math.round((allyBonus / (globalResearch - allyBonus)) * 100) : 0}%
        </span>
        )
      </>
    );
  }
  // the whole empire: population and its yearly growth summed over the owned planets
  const globalPop = (() => {
    void rev;
    if (pid === null) {
      return "–";
    }
    let total = 0;
    let perYear = 0;
    for (const r of game.planetList(null)) {
      total += r.population;
      perYear += game.planetStats(r.planetId)?.populationPerYear ?? 0;
    }
    return `${total} ${yr(perYear)}`;
  })();
  const researchTip = t("Laboratory scientists × the planet's research bonus. In brackets: base and bonus.");
  const row = (label: string, value: ReactNode, title?: string, engraving = true) => (
    <>
      <span className="eco__statlabel" title={title}>
        {t(label)}
        {engraving && (
          <svg aria-hidden="true">
            <use href="#eco-engraving" />
          </svg>
        )}
      </span>
      <output className="eco__readout" title={title}>
        <span>{value}</span>
      </output>
    </>
  );
  const stat = (label: string, value: string, title?: string, extra?: ReactNode) => (
    <div className={`eco__stat${extra ? " is-double" : ""}`} title={title}>
      {row(label, value, undefined, !extra)}
      {extra}
    </div>
  );
  return (
    <main className="eco">
      <section className="eco__left" aria-label={t("Planetary resources")}>
        <div className="eco__planet">
          {/* shared vector primitives: the engraving under a stat label, the gem of a resource row */}
          <svg width="0" height="0" aria-hidden="true" className="eco__defs">
            <defs>
              <symbol id="eco-engraving" viewBox="0 0 100 12">
                <path
                  d="M1 2h13l6 7h19l5-6h12m-43 0 3 3m28 5h18l7-8h18l7 7h5M24 2h10m39 7h10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="m49 5 3 3-3 3-3-3zM65 2l2 2-2 2-2-2z" fill="currentColor" />
              </symbol>
              <symbol id="eco-gem" viewBox="0 0 16 16">
                <path d="m8 1 6 4v6l-6 4-6-4V5z" fill="currentColor" stroke="#242325" />
                <path d="m8 1 1 7 5-3M2 5l7 3-1 7" fill="none" stroke="#fff" strokeOpacity=".35" />
              </symbol>
            </defs>
          </svg>
          {planet?.label ?? ""}
        </div>
        <div className="eco__time">
          <span className="eco__caption">{t("Time")}</span>
          <GameClock />
        </div>
        <div className="eco__resources">
          <table className="eco__table">
            <colgroup>
              <col style={{ width: "16%" }} />
              {[0, 1].flatMap((g) => [
                <col key={`${g}s`} style={{ width: "14.5%" }} />,
                <col key={`${g}r`} style={{ width: "13.75%" }} />,
                <col key={`${g}c`} style={{ width: "13.75%" }} />,
              ])}
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2} scope="col">
                  {t("Resource")}
                </th>
                <th colSpan={3} scope="colgroup">
                  {t("Planet")}
                </th>
                <th colSpan={3} scope="colgroup">
                  {t("Global")}
                </th>
              </tr>
              <tr>
                {[0, 1].flatMap((g) =>
                  [
                    ["Stock", "", g ? "Stock on every planet you own." : "Stock on this planet."],
                    [
                      "Income",
                      "/ month",
                      g
                        ? "How much the stock of every planet you own gains or loses each month, after fleet upkeep."
                        : "How much this planet's stock gains or loses each month.",
                    ],
                    ["Growth", "/ month", "How much Income / month rises or falls each month."],
                  ].map(([h, unit, tip]) => (
                    <th key={`${g}${h}`} scope="col" title={t(tip)}>
                      {unit ? `${t(h)} ${t(unit)}` : t(h)}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {RES.map((r) => (
                <tr key={r.name}>
                  <th scope="row">
                    <span className="eco__resname">
                      <span
                        className="eco__icon"
                        aria-hidden="true"
                        style={{
                          backgroundImage: `url(${assetUrl(`/ui/economy/planets/resource${r.i}_anim.png`)})`,
                        }}
                      />
                      <span className="eco__resnametext">{t(r.name)}</span>
                    </span>
                  </th>
                  <td>{e ? num(e.stock[r.i] ?? 0) : ""}</td>
                  <td className={`eco__rate${e && (e.income?.[r.i] ?? 0) < 0 ? " eco__neg" : ""}`}>
                    {e ? rate(e.income?.[r.i] ?? 0) : ""}
                  </td>
                  <td className={`eco__rate eco__rate2${e && (e.incomeChange?.[r.i] ?? 0) < 0 ? " eco__neg" : ""}`}>
                    {e ? rate(e.incomeChange?.[r.i] ?? 0) : ""}
                  </td>
                  <td>{mine !== "" ? Math.round(pool.sum[r.i] ?? 0) : ""}</td>
                  <td
                    className={`eco__rate${mine !== "" && (pool.rate[r.i] ?? 0) < 0 ? " eco__neg eco__neg--global" : ""}`}
                  >
                    {mine !== "" ? rate(pool.rate[r.i] ?? 0, true) : ""}
                  </td>
                  <td
                    className={`eco__rate eco__rate2${mine !== "" && (pool.change[r.i] ?? 0) < 0 ? " eco__neg eco__neg--global" : ""}`}
                  >
                    {mine !== "" ? rate(pool.change[r.i] ?? 0) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="eco__right">
        <div className="eco__stats">
          {stat("Workers", st ? `${st.workers} ${yr(st.workersPerYear)}` : "–")}
          {stat(
            "Research",
            st ? bonus(st.science, e?.sciMod) : "",
            researchTip,
            row("Global research", globalValue, undefined, false),
          )}
          {stat(
            "Production",
            st ? bonus(st.production, e?.prodMod) : "",
            t("Base × the planet's production bonus. In brackets: base and bonus."),
          )}
          {stat(
            "Population",
            st ? `${st.population} ${yr(st.populationPerYear)}` : "–",
            undefined,
            row("Global population", globalPop, undefined, false),
          )}
        </div>
        <nav className="eco__nav">
          <PlateButton h={42} onPress={() => toggle("projects")}>
            {t("Construction")}
          </PlateButton>
          <PlateButton h={42} onPress={() => toggle("planets")}>
            {t("Planet list")}
          </PlateButton>
          <PlateButton h={42} onPress={() => toggle("spaceport")}>
            {t("Spaceport")}
          </PlateButton>
        </nav>
      </section>
      <section
        className="eco__view"
        style={
          {
            "--backdrop": planet ? `url(${assetUrl(`/ui/economy/backdrop/L${backdrop(planet.type, planet.id)}.png`)})` : "none",
          } as React.CSSProperties
        }
      >
        <div className={`eco__scene${planet ? " eco__content" : ""}`} aria-label={t("Planet surface")}>
          {BUILDING_SPRITES.filter((s) => hasBuilt(s.kind))
            .sort((a, b) => a.order - b.order)
            .map((s) => (
              <button
                key={s.kind}
                type="button"
                className="eco__building"
                aria-label={t(built(s.kind)?.label ?? "")}
                style={{
                  gridColumn: `${s.x + 1} / span ${s.w}`,
                  gridRow: `${s.y - HUB_VIEW_TOP + 1} / span ${s.h}`,
                  zIndex: s.order,
                }}
                onPointerMove={({ currentTarget, clientX, clientY }) => {
                  const hit = buildingHit(currentTarget.parentElement!, clientX, clientY);
                  currentTarget.style.cursor = hit === null ? "default" : "pointer";
                }}
                onClick={({ currentTarget, clientX, clientY, detail }) => {
                  const hit = detail === 0 ? s.kind : buildingHit(currentTarget.parentElement!, clientX, clientY);
                  if (hit !== null) {
                    setBld(hit);
                  }
                }}
              >
                <img data-kind={s.kind} src={assetUrl(`/ui/economy/buildings/${s.slug}.png`)} alt="" draggable={false} />
                {(built(s.kind)?.built ?? 0) > 1 && <span className="eco__count">{built(s.kind)?.built}</span>}
              </button>
            ))}
        </div>
        {!planet && <p className="eco__note">{t("No planet selected")}</p>}
        <ul className="eco__status" aria-label={t("In progress")}>
          {(pid === null ? [] : game.planetQueue(pid)).map((q) => (
            <li key={q.index}>
              <button
                type="button"
                className={`eco__queue${chosen === q.index ? " is-chosen" : ""}`}
                onClick={() => {
                  if (chosen !== q.index) {
                    return setChosen(q.index);
                  } // first click selects, the second removes the order
                  if (pid !== null) {
                    game.cancelProject(pid, q.index);
                  }
                  setChosen(null);
                  setRev((v) => v + 1);
                }}
                onContextMenu={(ev) => {
                  ev.preventDefault();
                  setChosen(null); // right click undoes the selection
                }}
              >
                {queueText(q, t)}
              </button>
              {q.lacking &&
                q.missing.map((m) => (
                  <span key={m.label} className="eco__missing">{`${t(m.label)}: ${m.amount}`}</span>
                ))}
            </li>
          ))}
        </ul>
        <div className="eco__window">
          {/* TEMP: the item lists come from the engine's native menus (rt-w2 projectMenu, rt-w1 planet list / spaceport); until then only the project window has its three native rows */}
          {(Object.keys(WIN_TITLE) as Win[])
            .filter((w) => open.includes(w))
            .map((w) => {
              // the planet list opens with the current planet selected
              const selectedPlanet = w === "planets" && pid !== null ? String(pid) : undefined;
              return (
                <ListWindow
                  key={w}
                  id={`economy.${w}`}
                  title={t(WIN_TITLE[w])}
                  closeLabel={t("Close")}
                  items={items(w)}
                  head={headFor(w)} // the header is drawn even when there are no rows
                  onHead={(k) => w === "planets" && setSort(game.nextPlanetSort(sort, k as PlanetListColumn))}
                  initial={WIN_START[w]}
                  onFocus={() => raise(w)}
                  onPick={(k) => pick(w, k)}
                  selected={w === "projects" ? projSel : selectedPlanet}
                  onSelect={w === "projects" ? (k) => (k.startsWith("kind:") ? setProjSel(k) : pick(w, k)) : undefined}
                  onClose={() => close(w)}
                />
              );
            })}
          {open.includes("projects") && projInfo && projSlug && (
            <ListWindow
              key="bldprev"
              id="economy.bldprev"
              title={t(projInfo.name)}
              closeLabel={t("Close")}
              items={[]}
              initial={{ x: 360, y: 60 }}
              onPick={() => {}}
              onClose={() => setProjSel("")}
              footer={
                <div className="shipprev__view">
                  <BuildingSpin slug={projSlug} />
                  <BuildingStats info={projInfo} />
                </div>
              }
            />
          )}
          {bld !== null && (
            <ListWindow
              key={`b${bld}`}
              id="economy.building"
              title={`${t(built(bld)?.label ?? "")}${(built(bld)?.built ?? 0) > 1 ? ` ×${built(bld)?.built}` : ""}`}
              closeLabel={t("Close")}
              items={buildingItems(bld)}
              initial={{ x: -60, y: 40 }}
              onPick={(k) => buildingPick(bld, k as "info" | "destroy" | "destroyOne" | "destroyAll")}
              onClose={() => setBld(null)}
            />
          )}
          {sub?.ship && subSel && (
            <ListWindow
              key="shipprev"
              id="economy.shipprev"
              title={t(sub.items.find((i) => i.key === subSel)?.label ?? "")}
              closeLabel={t("Close")}
              items={[]}
              initial={{ x: 360, y: 60 }}
              onPick={() => {}}
              onClose={() => setSubSel("")}
              footer={
                <div className="shipprev__view">
                  <Spin body={sub.ship[subSel]?.bodyId ?? PLATFORM} />
                  {sub.ship[subSel] && <ShipStats d={sub.ship[subSel]} count={count} setCount={setCount} />}
                </div>
              }
            />
          )}
          {info && (
            <ListWindow
              key="info"
              id="economy.info"
              title={t(info.title)}
              closeLabel={t("Close")}
              items={[]}
              initial={{ x: 40, y: 60 }}
              onPick={() => {}}
              onClose={() => setInfo(null)}
              footer={
                <>
                  {info.slug && (
                    <div className="shipprev__view">
                      <BuildingSpin slug={info.slug} />
                    </div>
                  )}
                  <p className="listwin__text">{info.text}</p>
                </>
              }
            />
          )}
          {sub && (
            <ListWindow
              key="sub"
              id="economy.sub"
              title={t(sub.title)}
              closeLabel={t("Close")}
              items={sub.items}
              initial={{ x: 40, y: 60 }}
              onPick={sub.pick}
              selected={sub.ship ? subSel : undefined}
              onSelect={sub.ship ? setSubSel : undefined}
              onClose={() => setSub(null)}
              footer={
                sub.text !== undefined ? (
                  <p className="listwin__text">{sub.text}</p>
                ) : (
                  sub.amount && (
                    <form
                      className="listwin__foot"
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const n = Number(amount);
                        if (n > 0) {
                          sub.amount?.ok(n);
                        }
                      }}
                    >
                      <input
                        type="number"
                        min={1}
                        value={amount}
                        onChange={(ev) => setAmount(ev.target.value)}
                        aria-label={t("Amount")}
                      />
                      <button type="submit">{t("OK")}</button>
                    </form>
                  )
                )
              }
            />
          )}
        </div>
        <div className="eco__exit">
          <PlateButton w={145.5} h={42} onPress={game.toStarMap}>
            {t("Back")}
          </PlateButton>
        </div>
      </section>
    </main>
  );
};
