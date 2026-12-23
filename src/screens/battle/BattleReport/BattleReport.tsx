import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import {
  CellStyleModule,
  TooltipModule,
  type ColDef,
  type GridOptions,
  type ICellRendererParams,
} from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { GRID_MODULES, gridTheme, ROW_H, tableOptions } from "../../../components/ListWindow/gridConfig";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { Text } from "../../../components/Text/Text";
import { useT } from "../../../i18n/i18n";
import { useGame } from "../../../app/state/store";
import { RACES } from "../../../game/engine/races";
import { BODY_TYPE_NAMES } from "../../../game/ships/hulls";
import { NATIVE_FPS, widthOf } from "../../../game/engine/battle/sim";
import type {
  BattleProjectile,
  BattleResult,
  BattleShip,
  BattleShipStats,
  BattleView,
} from "../../../game/engine/battle/types";
import { Thumb } from "../BattlePanel/BattlePanel";
import { leaderSrc } from "../../starmap/StarPanel/StarPanel";
import "./BattleReport.css";

// The after-battle report: a floating window over the field once the fight is over (victory, defeat or retreat), with each side's totals
// and one AG Grid (the economy tables' setup) with a row per ship of both sides: hull left (coloured by its fate), shots fired and landed per weapon kind, damage dealt and taken, kills. No native counterpart.

type Kind = BattleProjectile["kind"];
/** What each weapon kind is good at: the tooltip of its column header and of its line in the side totals. */
const KIND_HINTS: Record<Kind, string> = {
  beam: "Hitscan weapon: every shot reaches its target",
  bolt: "A balance between projectile speed and damage",
  rocket: "Highest damage, but easily stopped by laser weapons or shields",
};
const KINDS: [Kind, string][] = [
  ["beam", "Laser"],
  ["bolt", "Plasma"],
  ["rocket", "Rockets"],
];
const FATES: Record<BattleShipStats["fate"], string> = {
  destroyed: "Destroyed",
  retreated: "Retreated",
  damaged: "Damaged",
  intact: "Intact",
};

export const outcomeLabel = (r: BattleResult): string => {
  if (r.outcome === "won") {
    return "Victory";
  }
  if (r.outcome === "lost") {
    return "Defeat";
  }
  return "Retreated";
};

const num = (n: number): string => {
  if (n === 0) {
    return "0";
  }
  if (n < 10) {
    return n.toFixed(1).replace(/\.0$/, "");
  }
  return Math.round(n).toLocaleString();
};
const pct = (hit: number, fired: number): string => (fired ? `${Math.round((hit / fired) * 100)}%` : "");
const duration = (ticks: number): string => {
  const sec = Math.round(ticks / NATIVE_FPS);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};
const dealtOf = (s: BattleShipStats): number => s.dealt.shield + s.dealt.hull;
const takenOf = (s: BattleShipStats): number => s.taken.shield + s.taken.hull;

type Totals = {
  stacks: number;
  start: number;
  left: number;
  lost: number;
  retreated: number;
  destroyedStacks: number;
  shots: Record<Kind, { fired: number; hit: number }>;
  dealt: { shield: number; hull: number };
  kills: number;
};
const totalsOf = (rows: BattleShipStats[]): Totals => {
  const t: Totals = {
    stacks: rows.length,
    start: 0,
    left: 0,
    lost: 0,
    retreated: 0,
    destroyedStacks: 0,
    shots: { beam: { fired: 0, hit: 0 }, bolt: { fired: 0, hit: 0 }, rocket: { fired: 0, hit: 0 } },
    dealt: { shield: 0, hull: 0 },
    kills: 0,
  };
  for (const r of rows) {
    t.start += r.start;
    t.left += r.left;
    t.lost += r.start - r.left;
    t.retreated += r.fate === "retreated" ? r.left : 0;
    t.destroyedStacks += r.fate === "destroyed" ? 1 : 0;
    for (const [k] of KINDS) {
      t.shots[k].fired += r.shots[k].fired;
      t.shots[k].hit += r.shots[k].hit;
    }
    t.dealt.shield += r.dealt.shield;
    t.dealt.hull += r.dealt.hull;
    t.kills += r.kills;
  }
  return t;
};

type Row = BattleShipStats & { ship?: BattleShip; width?: number };

// The thumbnail canvas (BattlePanel Thumb) and the hulls' sizes in it: as the field draws them at zoom 2 (S = 2: a ship 4 x its native
// width in pixels, its whole frame, fighter 128 px), or at 1 or 1 / n of that, the same for every row, the biggest the battle's
// biggest hull fits in (so the sizes compare as on the field), laid out in a box twice the cell's size (192 x 144). The canvas is
// THUMB_X x that box, shown scaled down to the cell: the hulls are drawn THUMB_X x bigger, from finer sheets, so they keep their detail.
const THUMB_X = 2,
  THUMB_W = 192 * THUMB_X,
  THUMB_H = 144 * THUMB_X;
// small craft (body types 0..3) are drawn no smaller than at zoom 1 (2 x native width, in the box: fighter 64 px, 32 on screen; interceptor 70,
// heavy fighter 76, assault shuttle 100), from their finest sheet 1:1: beside a big ship their field size is a few pixels. One floor
// for all of them drew the fighter bigger than the interceptor: their nearest sheets rounded to different sizes.
const smallMinW = (typeNo: number): number => (typeNo < 4 ? 2 * widthOf(typeNo) : 0);
const fieldScaleOf = (typeNos: number[]): number => {
  const widest = Math.max(1, ...typeNos.map((n) => 2 * widthOf(n))),
    fit = Math.min(THUMB_W / THUMB_X / widest, THUMB_H / THUMB_X / (widest * 0.75));
  if (fit >= 2) {
    return 2;
  }
  return fit >= 1 ? 1 : 1 / Math.ceil(1 / fit);
};
const ThumbCell = ({ data }: ICellRendererParams<Row>) =>
  data?.ship ? (
    <Thumb ship={data.ship} className="report__thumb" width={data.width} canvasW={THUMB_W} canvasH={THUMB_H} />
  ) : null;
// text that scrolls back and forth (a marquee) when it is wider than its cell, and sits still when it fits
const Marquee = ({ text }: { text: string | null | undefined }) => {
  const box = useRef<HTMLSpanElement>(null),
    [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) {
      return;
    }
    const measure = () => setShift(Math.max(0, el.scrollWidth - el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  return (
    <span ref={box} className="report__marquee">
      <span
        className={shift ? "is-moving" : undefined}
        style={shift ? ({ "--shift": `-${shift}px`, animationDuration: `${2 + shift / 20}s` } as CSSProperties) : undefined}
      >
        {text}
      </span>
    </span>
  );
};
// a weapon's shots (landed / fired (share)) over a thin bar in the weapon's colours, as long as the share that landed
const ShotsCell = ({ data, valueFormatted, kind }: ICellRendererParams<Row> & { kind: Kind }) => {
  const w = data?.shots[kind];
  return (
    <span className="report__shots">
      <Marquee text={valueFormatted} />
      {w?.fired ? (
        <span className="report__shotbar">
          <span style={{ width: `${(w.hit / w.fired) * 100}%` }} />
        </span>
      ) : null}
    </span>
  );
};
// the economy tables' modules, plus tooltips (shield / hull split) and per-cell classes
const REPORT_ROW_H = 72; // px: taller than the economy rows, for the hull picture
// the economy theme with taller rows: the theme's rowHeight wins over the rowHeight grid option
const REPORT_THEME = gridTheme.withParams({ rowHeight: REPORT_ROW_H });
const MODULES = [...GRID_MODULES, CellStyleModule, TooltipModule];
const OPTIONS: GridOptions<Row> = {
  ...tableOptions<Row>(),
  // no horizontal scroll: flex columns always share the grid's width, also when the vertical scrollbar comes or the window resizes
  // (a one-off fitGridWidth left the columns wider than the grid once the scrollbar took its room)
  autoSizeStrategy: undefined,
  defaultColDef: { flex: 1, minWidth: 56, sortable: true, resizable: false },
  tooltipShowDelay: 300,
  getRowId: (p) => String(p.data.id),
  rowClassRules: {
    "is-destroyed": (p) => p.data?.fate === "destroyed",
  },
};
// numbers sit in the middle of their cells, under a centred header
const NUM = { headerClass: "report__num", cellClass: "report__num" };
// the table's columns: sortable by a header click (side, then damage dealt, at first); a weapon column only when some ship fired it
const columnsOf = (t: (s: string) => string, kinds: [Kind, string][]): ColDef<Row>[] => {
  // the ship's class (Corvette, Dreadnought, ...): the tooltip of its picture, name and hull
  const classOf = (p: { data?: Row }) => (p.data ? t(BODY_TYPE_NAMES[p.data.typeNo] ?? "") : undefined);
  const shield = (d: { shield: number; hull: number }) =>
    `${t("Shield")} ${num(d.shield)} · ${t("Hull")} ${num(d.hull)}`;
  return [
    {
      colId: "thumb",
      headerName: "",
      cellRenderer: ThumbCell,
      sortable: false,
      minWidth: 104,
      maxWidth: 104,
      tooltipValueGetter: (p) => (p.data ? `${t("Class")}: ${classOf(p)}` : undefined),
    },
    {
      colId: "side",
      headerName: t("Side"),
      flex: 0.75,
      minWidth: 72, // "Yours" / "Enemy" and the header's sort arrow fit
      valueGetter: (p) => `${p.data?.side === "player" ? 0 : 1}${p.data?.race ?? 0}`, // your side first, then by race
      valueFormatter: (p) => (p.data ? t(p.data.side === "player" ? "Yours" : "Enemy") : ""),
      sort: "asc",
      sortIndex: 0,
    },
    {
      // the ship's fate is the colour of its hull (intact, damaged, retreated, destroyed), named in the tooltip
      colId: "hull",
      headerName: t("Hull"),
      tooltipValueGetter: (p) =>
        p.data
          ? [t(FATES[p.data.fate]), ...(p.data.neverLaunched ? [t("Stayed in hangar")] : [])].join(" · ")
          : undefined,
      valueGetter: (p) => p.data?.hull.left ?? 0,
      valueFormatter: (p) => `${num(p.data?.hull.left ?? 0)} / ${num(p.data?.hull.start ?? 0)}`,
      headerClass: "report__num",
      cellClass: (p) => ["report__num", ...(p.data ? [`report__fate--${p.data.fate}`] : [])],
    },
    {
      colId: "name",
      headerName: t("Ship"),
      field: "name",
      flex: 2,
      minWidth: 110,
      tooltipValueGetter: classOf,
    },
    ...kinds.map(([k, label]): ColDef<Row> => ({
      colId: k,
      headerName: t(label),
      headerClass: "report__num",
      headerTooltip: t(KIND_HINTS[k]),
      valueGetter: (p) => p.data?.shots[k].hit ?? 0,
      valueFormatter: (p) => {
        const w = p.data?.shots[k];
        return w?.fired ? `${w.hit} / ${w.fired} (${pct(w.hit, w.fired)})` : "–";
      },
      cellClass: (p) => ["report__num", `report__weapon--${k}`, ...(p.data?.shots[k].fired ? [] : ["is-idle"])],
      cellRenderer: ShotsCell,
      cellRendererParams: { kind: k },
    })),
    {
      colId: "dealt",
      headerName: t("Dealt"),
      valueGetter: (p) => (p.data ? dealtOf(p.data) : 0),
      valueFormatter: (p) => num(p.value ?? 0),
      tooltipValueGetter: (p) => (p.data ? shield(p.data.dealt) : undefined),
      ...NUM,
      sort: "desc",
      sortIndex: 1,
    },
    {
      colId: "taken",
      headerName: t("Taken"),
      valueGetter: (p) => (p.data ? takenOf(p.data) : 0),
      valueFormatter: (p) => num(p.value ?? 0),
      tooltipValueGetter: (p) => (p.data ? shield(p.data.taken) : undefined),
      ...NUM,
    },
    {
      colId: "kills",
      headerName: t("Kills"),
      field: "kills",
      valueFormatter: (p) => (p.value ? String(p.value) : "–"),
      ...NUM,
    },
  ];
};

// a side's head: its races' leader portraits (the star panel's look) left of the title, the race names in their map colours on the right
const SideSummary = ({ title, races, rows }: { title: string; races: number[]; rows: BattleShipStats[] }) => {
  const t = useT();
  const s = totalsOf(rows);
  return (
    <section className="report__side">
      <header className="report__sidehead">
        <span className="report__sidetitle">
          {races.map((r) => (
            <img key={r} className="starpanel__leader report__raceicon" src={leaderSrc(r)} alt="" />
          ))}
          <Text size={18} bold>
            {title}
          </Text>
        </span>
        <span className="report__races">
          {races.map((r, i) => (
            <span key={r} style={{ color: RACES[r]?.color }}>
              {i > 0 && <span className="report__racesep">, </span>}
              {t(RACES[r]?.name ?? String(r))}
            </span>
          ))}
        </span>
      </header>
      <dl className="report__totals">
        <div>
          <dt>{t("Ships")}</dt>
          <dd>
            {s.left} / {s.start}
          </dd>
        </div>
        <div>
          <dt>{t("Lost")}</dt>
          <dd className={s.lost ? "is-bad" : ""}>{s.lost}</dd>
        </div>
        <div>
          <dt>{t("Retreated")}</dt>
          <dd>{s.retreated}</dd>
        </div>
        <div>
          <dt>{t("Kills")}</dt>
          <dd>{s.kills}</dd>
        </div>
        <div>
          <dt>{t("Damage dealt")}</dt>
          <dd title={`${t("Shield")} ${num(s.dealt.shield)} · ${t("Hull")} ${num(s.dealt.hull)}`}>
            {num(s.dealt.shield + s.dealt.hull)}
          </dd>
        </div>
      </dl>
      <div className="report__weapons">
        {KINDS.map(([k, label]) => {
          const w = s.shots[k];
          return (
            <div key={k} className={`report__weapon report__weapon--${k}${w.fired ? "" : " is-idle"}`}>
              <span className="report__weaponname" title={t(KIND_HINTS[k])}>
                {t(label)}
              </span>
              <span>
                {w.hit} / {w.fired}
              </span>
              <span className="report__bar">
                <span style={{ width: w.fired ? `${(w.hit / w.fired) * 100}%` : 0 }} />
              </span>
              <span className="report__pct">{pct(w.hit, w.fired)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const BattleReport = ({
  view,
  result,
  onContinue,
}: {
  view: BattleView;
  result: BattleResult;
  onContinue: () => void;
}) => {
  const t = useT();
  const rows = result.stats ?? [];
  // dragged by its title bar; null = centred
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const win = useRef<HTMLDivElement>(null);
  const shipById = new Map<number, BattleShip>(view.ships.map((s) => [s.id, s]));
  const usedKinds = KINDS.filter(([k]) => rows.some((r) => r.shots[k].fired > 0));
  const lang = useGame((g) => g.settings.language);
  const columns = useMemo(() => columnsOf(t, usedKinds), [lang, usedKinds.map(([k]) => k).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useMemo<Row[]>(
    () => {
      const k = fieldScaleOf(rows.map((r) => r.typeNo));
      return rows.map((r) => ({
        ...r,
        ship: shipById.get(r.id),
        width: Math.max(2 * widthOf(r.typeNo) * k, smallMinW(r.typeNo)) * THUMB_X,
      }));
    },
    [result], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const gridH = Math.min(data.length, 8) * REPORT_ROW_H + ROW_H + 2;
  const down = (e: ReactPointerEvent) => {
    const r = win.current!.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => {
    if (drag.current) {
      setAt({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy });
    }
  };
  const up = () => {
    drag.current = null;
  };
  return (
    <div className="report__backdrop">
      <div
        ref={win}
        className={`report report--${result.outcome}`}
        role="dialog"
        aria-label={t(outcomeLabel(result))}
        style={at ? { left: at.x, top: at.y, transform: "none" } : undefined}
      >
        <header className="report__title" onPointerDown={down} onPointerMove={move} onPointerUp={up}>
          <Text size={28} bold>
            {t(outcomeLabel(result))}
          </Text>
          <span className="report__meta">
            {view.starName} · {duration(result.ticks)}
          </span>
        </header>
        <div className="report__sides">
          <SideSummary
            title={t("Your fleet")}
            races={view.sides.player}
            rows={rows.filter((r) => r.side === "player")}
          />
          <SideSummary title={t("Enemy")} races={view.sides.enemy} rows={rows.filter((r) => r.side === "enemy")} />
        </div>
        <div className="report__grid" style={{ height: gridH }}>
          <AgGridReact<Row>
            modules={MODULES}
            gridOptions={OPTIONS}
            theme={REPORT_THEME}
            columnDefs={columns}
            rowData={data}
          />
        </div>
        <footer className="report__footer">
          <PlateButton w={160} h={40} onPress={onContinue}>
            {t("Continue")}
          </PlateButton>
        </footer>
      </div>
    </div>
  );
};
