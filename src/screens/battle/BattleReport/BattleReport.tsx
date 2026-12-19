import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { Text } from "../../../ui/Text";
import { useT } from "../../../lib/i18n";
import { RACES } from "../../../engine/races";
import { NATIVE_FPS } from "../../../engine/battle/sim";
import type {
  BattleProjectile,
  BattleResult,
  BattleShip,
  BattleShipStats,
  BattleSide,
  BattleView,
} from "../../../engine/battle/types";
import { Thumb } from "../BattlePanel/BattlePanel";
import "./BattleReport.css";

// The after-battle report: a floating window over the field once the fight is over (victory, defeat or retreat), with each side's totals
// and a row per ship (stack): ships left, fate, shots fired and landed per weapon kind, damage dealt and taken, kills. No native counterpart.

type Kind = BattleProjectile["kind"];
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

type SortKey = "name" | "ships" | "fate" | Kind | "dealt" | "taken" | "kills";
const FATE_ORDER: Record<BattleShipStats["fate"], number> = { intact: 0, damaged: 1, retreated: 2, destroyed: 3 };
const sortValue = (r: BattleShipStats, k: SortKey): number | string => {
  switch (k) {
    case "name":
      return r.name;
    case "ships":
      return r.left;
    case "fate":
      return FATE_ORDER[r.fate];
    case "dealt":
      return dealtOf(r);
    case "taken":
      return takenOf(r);
    case "kills":
      return r.kills;
    default:
      return r.shots[k].hit;
  }
};

const SideSummary = ({ title, races, rows }: { title: string; races: string; rows: BattleShipStats[] }) => {
  const t = useT();
  const s = totalsOf(rows);
  return (
    <section className="report__side">
      <header className="report__sidehead">
        <Text size={18} bold>
          {title}
        </Text>
        <span className="report__races">{races}</span>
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
              <span className="report__weaponname">{t(label)}</span>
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
  const [tab, setTab] = useState<BattleSide>("player");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "dealt", desc: true });
  // dragged by its title bar; null = centred
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const win = useRef<HTMLDivElement>(null);
  const shipById = new Map<number, BattleShip>(view.ships.map((s) => [s.id, s]));
  const nameOf = (id: number | undefined): string => (id === undefined ? "" : (shipById.get(id)?.name ?? ""));
  const racesOf = (side: BattleSide): string => view.sides[side].map((r) => t(RACES[r]?.name ?? String(r))).join(", ");
  const sideRows = rows.filter((r) => r.side === tab);
  const sorted = [...sideRows].sort((a, b) => {
    const x = sortValue(a, sort.key),
      y = sortValue(b, sort.key);
    const c = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
    return sort.desc ? -c : c;
  });
  const usedKinds = KINDS.filter(([k]) => rows.some((r) => r.shots[k].fired > 0));
  const head = (key: SortKey, label: string, className = "") => (
    <th
      className={`${className} report__sortable${sort.key === key ? " is-sorted" : ""}`}
      onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
    >
      {t(label)}
      {sort.key === key && <span>{sort.desc ? " ▾" : " ▴"}</span>}
    </th>
  );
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
            races={racesOf("player")}
            rows={rows.filter((r) => r.side === "player")}
          />
          <SideSummary title={t("Enemy")} races={racesOf("enemy")} rows={rows.filter((r) => r.side === "enemy")} />
        </div>
        <div className="report__tabs" role="tablist">
          {(["player", "enemy"] as const).map((side) => (
            <button
              key={side}
              role="tab"
              aria-selected={tab === side}
              className={`report__tab${tab === side ? " is-active" : ""}`}
              onClick={() => setTab(side)}
            >
              {t(side === "player" ? "Your ships" : "Enemy ships")} ({rows.filter((r) => r.side === side).length})
            </button>
          ))}
        </div>
        <div className="report__tablewrap">
          <table className="report__table">
            <thead>
              <tr>
                <th />
                {head("name", "Ship", "report__left")}
                {head("ships", "Ships")}
                {head("fate", "Fate")}
                {usedKinds.map(([k, label]) => head(k, label))}
                {head("dealt", "Dealt")}
                {head("taken", "Taken")}
                {head("kills", "Kills")}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const ship = shipById.get(r.id);
                return (
                  <tr key={r.id} className={`report__row is-${r.fate}`}>
                    <td className="report__thumbcell">{ship && <Thumb ship={ship} className="report__thumb" />}</td>
                    <td className="report__left">
                      <div className="report__name">{r.name}</div>
                      <div className="report__sub">
                        {t(RACES[r.race]?.name ?? "")}
                        {r.neverLaunched ? ` · ${t("stayed in hangar")}` : ""}
                      </div>
                    </td>
                    <td>
                      {r.left} / {r.start}
                    </td>
                    <td>
                      <span className={`report__fate report__fate--${r.fate}`}>{t(FATES[r.fate])}</span>
                      {r.killedBy !== undefined && (
                        <div className="report__sub">
                          {t("by")} {nameOf(r.killedBy)}
                        </div>
                      )}
                    </td>
                    {usedKinds.map(([k]) => {
                      const w = r.shots[k];
                      return (
                        <td key={k} className={w.fired ? "" : "is-idle"}>
                          {w.fired ? (
                            <>
                              {w.hit} / {w.fired}
                              <div className="report__sub">{pct(w.hit, w.fired)}</div>
                            </>
                          ) : (
                            "–"
                          )}
                        </td>
                      );
                    })}
                    <td title={`${t("Shield")} ${num(r.dealt.shield)} · ${t("Hull")} ${num(r.dealt.hull)}`}>
                      {num(dealtOf(r))}
                    </td>
                    <td title={`${t("Shield")} ${num(r.taken.shield)} · ${t("Hull")} ${num(r.taken.hull)}`}>
                      {num(takenOf(r))}
                    </td>
                    <td>{r.kills || "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <footer className="report__footer">
          <PlateButton h={34} onPress={onContinue}>
            {t("Continue")}
          </PlateButton>
        </footer>
      </div>
    </div>
  );
};
