import { memo, useEffect, useMemo, useRef, useState } from "react";
import "./Tech.css";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { Text } from "../../../components/Text/Text";
import { ProgressSlider } from "../../../components/ProgressSlider/ProgressSlider";
import { Checkbox } from "../../../components/Checkbox/Checkbox";
import { Starfield } from "../../../components/Starfield/Starfield";
import { ScrollBox } from "../../../components/ScrollBox/ScrollBox";
import { useT } from "../../../i18n/i18n";
import { game, useGame } from "../../../app/state/store";
import { loadTech, requires, unlocks, type Tech as TechEntry } from "../../../game/tech/tech";
import { EQUIPMENT, EQUIP_GENERATOR } from "../../../game/engine/ai/equip";
import { CELL_KIND } from "../../../game/ships/equip";
import type { Discipline, ResearchView } from "../../../game/engine";
import {
  TEMPORAL,
  GATE_COST,
  neededSciences,
  rampFactor,
  RESEARCH_SOFT_CAP,
  TECH_TREE,
} from "../../../game/engine/research";

const FIELD_LABELS: Record<string, string> = {
  standard: "Standard",
  engine: "Engines",
  weapons: "Weapons",
  generator: "Generators",
  hulls: "Hulls",
};

type Data = Awaited<ReturnType<typeof loadTech>>;
// the native order of the four disciplines in the left window (row pitch 60)
const DISC: { id: Discipline; name: string }[] = [
  { id: "BIOLOGY", name: "Biology" },
  { id: "CHEMISTRY", name: "Chemistry" },
  { id: "MATHEMATICS", name: "Mathematics" },
  { id: "PHYSICS", name: "Physics" },
];

// One applied-tech row: lamp, name, scientists and knowledge boxes. Memoized on primitives, so a slider move (which changes the research object but no row) re-renders none of them.
import { picOf } from "../../../game/tech/techPics";
import { assetUrl } from "../../../resources/assetUrl";

const AppRow = memo(
  ({
    id,
    label,
    selected,
    weight,
    equal,
    known,
    muted,
    sci,
    pts,
    ramp,
    onPick,
  }: {
    id: string;
    label: string;
    selected: boolean;
    weight: number;
    equal: number; // the default quota: what the game started with
    known: boolean;
    muted: boolean;
    sci: string;
    pts: string;
    ramp: number; // percent of its scientists the tech researches with while it ramps up after opening; 100 = full speed
    onPick: (id: string) => void;
  }) => {
    const t = useT();
    const shown = muted ? 0 : weight; // a row waiting for a core science always reads 0
    let lamp = "off";
    if (!known) {
      lamp = "unknown";
    } else if (shown > 0) {
      lamp = "on";
    }
    return (
      <div className={`tech__row${selected ? " is-selected" : ""}${muted ? " is-muted" : ""}`}>
        <button
          className={`tech__lamp is-${lamp}`}
          role="switch"
          aria-checked={lamp === "on"}
          aria-label={`${label}: ${lamp === "on" ? "on" : "off"}`}
          disabled={!known || muted}
          onClick={() => game.toggleTechQuota(id)}
        />
        <button className="tech__row-main" onClick={() => onPick(id)}>
          <span className="tech__rowname">{label}</span>
          {ramp < 100 && (
            <span
              className="tech__ramp"
              title={t("New research area, still staffing up: it researches at {n}% of its scientists").replace(
                "{n}",
                String(ramp),
              )}
            >
              {ramp}%
            </span>
          )}
        </button>
        <ProgressSlider
          className="tech__row-quota"
          label={`${label}: quota`}
          value={shown}
          step={0.001}
          disabled={!known || muted}
          onChange={(v) => game.setTechShare(id, v)}
          onReset={() => game.setTechShare(id, equal)}
        />
        <span className="tech__stat tech__row-sci">{sci}</span>
        <span className="tech__stat tech__row-pts">{pts}</span>
      </div>
    );
  },
);

// The top bar slider: every move sends setScientistShare (throttled in the store), so the bars and the scientists column follow the drag.
// Below it, once the empire has more scientists than the soft cap, how efficiently they research (engine/research.ts researchEfficiency).
const Allocation = ({ share, efficiency }: { share: number; efficiency: number }) => {
  const t = useT();
  const pct = Math.round(share * 100);
  const eff = Math.round(efficiency * 100);
  return (
    <>
      <ProgressSlider
        className="tech__alloc"
        label={t("Scientists on fundamental sciences")}
        value={share}
        onChange={game.setTechAllocation}
        left={`${t("Fundamental")} ${pct}%`}
        right={`${t("Applied")} ${100 - pct}%`}
      />
      {eff < 100 && (
        <span
          className="tech__eff"
          title={t(
            "Every scientist above the first {cap} adds less research: your scientists research at {n}% of their full output",
          )
            .replace("{cap}", String(RESEARCH_SOFT_CAP))
            .replace("{n}", String(eff))}
        >
          {t("Research efficiency")} {eff}%
        </span>
      )}
    </>
  );
};

// The four core-science rows as a grid: a centred name line, then lock | bar | scientists | points. A bar is the discipline's share of the scientists
// (the engine's disciplineShares, else scientists / sum); every move of a drag sends setDisciplineShare (throttled in the store) and the engine's answer is what the bars show.
const DisciplineGrid = ({
  research,
  locks,
  dname,
}: {
  research: ResearchView | undefined;
  locks: boolean[];
  dname: (d: { id: Discipline; name: string }) => string;
}) => {
  const t = useT();
  const sci = DISC.map((d) => research?.disciplines[d.id]?.scientists ?? 0);
  const sum = sci.reduce((a, b) => a + b, 0);
  const shares = DISC.map((_, i) => research?.disciplineShares?.[i] ?? (sum > 0 ? sci[i] / sum : 0));
  const locked = DISC.map((_, i) => !!(locks[i] || research?.locks?.[i])); // the checkbox state, or the engine's
  return (
    <div className="tech__grid">
      <div className="tech__row-head">
        <Text className="tech__hd">{t("Scientists")}</Text>
        <Text className="tech__hd">{t("Knowledge")}</Text>
      </div>
      {DISC.map((d, i) => {
        const v = research?.disciplines[d.id];
        const dn = dname(d);
        const cap = 1 - shares.reduce((a, s, k) => (k !== i && locked[k] ? a + s : a), 0); // the locked others keep theirs: the bar cannot pass what they leave
        return (
          <div key={d.id} className="tech__disc-row">
            <Text bold className="tech__disc-name">
              {dn}
            </Text>
            <Checkbox
              className="tech__lock"
              label={`${t("Lock")}: ${dn}`}
              checked={locks[i]}
              onChange={(c) => game.setTechLock(i, c)}
            />
            <ProgressSlider
              className="tech__disc-bar"
              label={`${t("Scientists")}: ${dn}`}
              value={shares[i]}
              cap={cap}
              step={0.0001}
              disabled={locked[i] || !research}
              onChange={(s) => game.setDisciplineShare(i, s)}
              onReset={() => game.setDisciplineShare(i, research?.startDisciplineShares?.[i] ?? 0.25)}
            />
            <span className="tech__stat tech__stat-sci">{v ? v.scientists : ""}</span>
            <span className="tech__stat tech__stat-pts">{v ? v.points : ""}</span>
          </div>
        );
      })}
      <Text className="tech__hd tech__total-label">{t("Total")}</Text>
      <PlateButton
        className="tech__reset-core"
        w={0}
        h={25}
        hint={t("Reset quotas to their start values")}
        disabled={!research}
        onPress={() => game.resetQuotas("core")}
      >
        {t("Reset quotas")}
      </PlateButton>
      <span className="tech__stat tech__total-sci">
        {research ? (research.totals?.scientists ?? sci.reduce((a, b) => a + b, 0)) : ""}
      </span>
      <span className="tech__stat tech__total-pts">
        {research
          ? (research.totals?.points ?? DISC.reduce((a, d) => a + (research.disciplines[d.id]?.points ?? 0), 0))
          : ""}
      </span>
    </div>
  );
};

// The research screen of the original, laid out responsively: the research-share bar, the four core sciences and the research-area list on the left,
// the applied-research list, a decorative galaxy and the picture slot (clicking a greyed field puts the needs popup there; clicking an available field shows its spinning model; nothing is selected at first, so the slot is empty) on the right.
// Layout and rows follow rtui/screens/research.ui and rtui/binds/research.txt.
export const Tech = () => {
  const t = useT();
  useGame((g) => g.settings.language);
  const research = useGame((g) => g.research);
  const share = useGame((g) => g.techAllocation);
  const locks = useGame((g) => g.techLocks);
  const [base, setData] = useState<Data>();
  const revealed = research?.techs[TEMPORAL]?.open;
  const data = useMemo<Data | undefined>(
    () =>
      !base || !revealed
        ? base
        : {
            techs: [
              ...base.techs,
              { id: TEMPORAL, name: "Temporal Engineering", parents: [], category: "applied" },
              {
                id: "TOMORROW_GATE",
                name: "Tomorrow Gate",
                parents: [{ id: TEMPORAL, points: GATE_COST }],
                category: "movie",
              },
            ],
          },
    [base, revealed],
  );
  const [pics, setPics] = useState<Record<string, { w: number; h: number; frames: number }>>({});
  const [needId, setNeedId] = useState<string>(); // the greyed field whose needs panel is open
  const needRef = useRef<string | undefined>(undefined);
  needRef.current = needId;
  const [filter, setFilter] = useState("");
  const [sel, setSel] = useState<string>();
  useEffect(() => {
    let live = true;
    loadTech().then((d) => live && setData(d));
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || useGame.getState().battle) {
        return;
      } // the battle screen owns the keys
      if (needRef.current) {
        setNeedId(undefined);
      } // Esc first closes the needs panel, then leaves the screen
      else {
        game.toStarMap();
      }
    };
    fetch(assetUrl("/json/research/techpics.json"))
      .then((r) => r.json())
      .then((m) => live && setPics(m))
      .catch(() => {}); // frame counts of the spin strips (tools/assets/web_techpics.py)
    window.addEventListener("keydown", on);
    return () => {
      live = false;
      window.removeEventListener("keydown", on);
    };
  }, []);
  const name = (e: { name: string } | undefined) => (e ? t(e.name) : "");
  const byId = useMemo(() => new Map(data?.techs.map((x) => [x.id, x])), [data]);
  const applied = useMemo(() => (data?.techs ?? []).filter((x) => x.category === "applied"), [data]);
  const st = (id: string) => research?.techs[id];
  const cur = sel ? byId.get(sel) : undefined;
  // the bottom list: the fields the selected applied tech opens; a field that is not open yet explains what it still needs
  const fieldList = useMemo(() => (sel && data ? unlocks(data.techs, sel) : []), [sel, data]);
  const [picked, setPicked] = useState<string>(); // the available field last clicked: its spinning model is in the slot
  const techFocus = useGame((g) => g.techFocus);
  useEffect(() => {
    if (!techFocus || !data) {
      return;
    }
    // the journal sent us here: select the applied science that opens this tech (or the tech itself when it is applied) and pick the tech
    const applied = data.techs.find(
      (x) =>
        x.category === "applied" && (x.id === techFocus || unlocks(data.techs, x.id).some((f) => f.id === techFocus)),
    );
    if (applied) {
      setSel(applied.id);
      setPicked(applied.id === techFocus ? undefined : techFocus);
      setNeedId(undefined);
    }
    useGame.setState({ techFocus: undefined });
  }, [techFocus, data]);
  const isOpen = (id: string) => !research || st(id)?.open === true;
  const pickField = (id: string) => {
    if (id === (needId ?? picked)) {
      setPicked(undefined);
      setNeedId(undefined);
      return;
    } // a second click on the selected field unselects it
    if (isOpen(id)) {
      setPicked(id);
      setNeedId(undefined);
    } // available: show its model
    else {
      setPicked(undefined);
      setNeedId(id);
    } // greyed (still being explored): show what it needs
  };
  // muted: a core science this applied tech asks for has not reached the required points yet
  const coreUnmet = (id: string) =>
    !!research &&
    requires(data?.techs ?? [], id).some((p) => DISC.some((d) => d.id === p.id) && (st(p.id)?.points ?? 0) < p.points);
  const lampState = (id: string) => {
    if (!research) {
      return "unknown";
    }
    return !coreUnmet(id) && (st(id)?.weight ?? 0) > 0 ? "on" : "off";
  };
  const hasPic = !!(picked && pics[picOf(picked)]);
  const needed = research && TECH_TREE.techs.length ? neededSciences(research, TECH_TREE) : undefined;
  const rowMuted = (id: string) =>
    !!research && (st(id)?.open !== true || coreUnmet(id) || (!!needed && !needed.has(id)));
  // the needs panel: a greyed field's, or (no field picked) the selected applied tech's own when it is muted
  const needFor = needId ?? (!picked && sel && coreUnmet(sel) ? sel : undefined);
  const needs = needFor
    ? requires(data?.techs ?? [], needFor).filter((p) => !research || (st(p.id)?.points ?? 0) < p.points)
    : [];
  const pick = (id: string) => {
    setSel(id === sel ? undefined : id); // a second click on the selected row unselects it
    setPicked(undefined);
    setNeedId(undefined);
  };
  // opened techs first, then alphabetical by the shown name (applied list and field list alike)
  const byOpenThenName = (a: TechEntry, b: TechEntry) =>
    Number(st(b.id)?.open === true) - Number(st(a.id)?.open === true) || name(a).localeCompare(name(b));
  // points still missing over all unmet needs of a tech (the sum of the numbers in its needs panel)
  const needsSum = (id: string) =>
    requires(data?.techs ?? [], id).reduce((s, p) => s + Math.max(0, p.points - (st(p.id)?.points ?? 0)), 0);
  // the field list: open fields by name, then the closed ones, the nearest to unlocking (fewest missing points) on top
  const fields = [...fieldList].sort(
    (a, b) =>
      Number(!isOpen(a.id)) - Number(!isOpen(b.id)) ||
      (isOpen(a.id) ? 0 : needsSum(a.id) - needsSum(b.id)) ||
      name(a).localeCompare(name(b)),
  );
  // the applied list: unmuted rows first (opened, then by name), then the muted ones, the nearest to unlocking (fewest missing points) on top
  const shownApplied = [...applied].sort(
    (a, b) =>
      Number(rowMuted(a.id)) - Number(rowMuted(b.id)) ||
      (rowMuted(a.id) ? needsSum(a.id) - needsSum(b.id) : 0) ||
      byOpenThenName(a, b),
  );
  // the quota bars of the open applied techs sum to 100%: a row's bar is its weight / the sum of the open applied weights (the engine keeps them that way, setTechShare)
  const appliedIds = new Set(applied.map((e) => e.id)); // the result techs (ships, equipment) are in research.techs too, but no applied science
  const appliedStates = Object.entries(research?.techs ?? {}).filter(([id]) => appliedIds.has(id));
  const openSum = appliedStates.reduce((a, [, x]) => (x.open ? a + x.weight : a), 0);
  const openCount = appliedStates.filter(([, x]) => x.open).length;
  const appliedPoints = appliedStates.reduce((a, [, x]) => a + x.points, 0); // the applied window's knowledge total, like the core window's
  const shareOf = (id: string) => {
    const x = st(id);
    return x && x.open && openSum > 0 ? x.weight / openSum : 0;
  };
  const row = (e: TechEntry) => (
    <AppRow
      key={e.id}
      id={e.id}
      label={name(e)}
      selected={e.id === sel}
      weight={shareOf(e.id)}
      equal={research?.startShare ?? (openCount > 0 ? 1 / openCount : 0)}
      known={!!research}
      muted={rowMuted(e.id)}
      sci={research ? String(st(e.id)?.scientists ?? 0) : ""}
      pts={research ? String(st(e.id)?.points ?? 0) : ""}
      ramp={Math.round(rampFactor(st(e.id)?.ramp) * 100)}
      onPick={pick}
    />
  );
  return (
    <div className="tech">
      <Starfield />
      <div className="tech__left">
        <div className="tech__topbar">
          <Allocation share={share} efficiency={research?.efficiency ?? 1} />
        </div>
        <section className="tech__disc panel-frame">
          <DisciplineGrid research={research} locks={locks} dname={(d) => name(byId.get(d.id) ?? d)} />
        </section>
        <aside className="tech__details panel-frame">
          <div className="tech__area-head">
            <Text bold className="tech__area-title">
              {t("Research area")}
            </Text>
            {cur && (
              <>
                <span
                  className={`tech__lamp tech__area-lamp is-${lampState(cur.id)}${coreUnmet(cur.id) ? " is-muted" : ""}`}
                  aria-hidden
                />
                <Text className={`tech__area-name${coreUnmet(cur.id) ? " is-muted" : ""}`}>
                  {name(cur)}
                  {cur.id === TEMPORAL && (
                    <span className="tech__area-description">
                      {t("Funding Temporal Engineering alerts rivals and may provoke attacks. Losing any colony resets progress.")}
                    </span>
                  )}
                </Text>
              </>
            )}
            <label className="tech__category">
              {t("Category")}
              <select
                value={filter}
                disabled={!fields.length}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setPicked(undefined);
                  setNeedId(undefined);
                }}
              >
                <option value="">{t("All")}</option>
                {Object.entries(FIELD_LABELS).map(([value, label]) => (
                  <option key={value} value={value} data-category={value}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ScrollBox className="tech__fields">
            {fields.map((f) => {
              const item = EQUIPMENT.find((e) => e.tech === f.id);
              const cells = item && CELL_KIND[Math.min(item.cellsType, 3)];
              const category = item?.class === EQUIP_GENERATOR ? "generator" : cells || "hulls";
              if (filter && category !== filter) {
                return null;
              }
              const open = !research || st(f.id)?.open === true;
              return (
                <button
                  key={f.id}
                  data-category={category}
                  className={`tech__field${open ? "" : " is-closed"}${f.id === (needId ?? picked) ? " is-selected" : ""}`}
                  onClick={() => pickField(f.id)}
                >
                  <span className="tech__field-dot" title={t(FIELD_LABELS[category])} aria-hidden="true" />
                  {name(f)}
                </button>
              );
            })}
          </ScrollBox>
        </aside>
      </div>
      <div className="tech__app panel-frame">
        <Text bold className="tech__app-title">
          {t("Applied research")}
        </Text>
        <ScrollBox className="tech__rows is-stable">
          <div className="tech__app-heads">
            <span className="tech__app-gap" />
            <Text className="tech__hd">{t("Scientists")}</Text>
            <Text className="tech__hd">{t("Knowledge")}</Text>
          </div>
          {shownApplied.map(row)}
          {research?.totals && (
            <div className="tech__others-row">
              <span className="tech__app-gap" />
              <Text className="tech__hd tech__others-label">{t("Total")}</Text>
              <PlateButton
                className="tech__reset-quotas"
                w={0}
                h={25}
                hint={t("Reset quotas to their start values")}
                onPress={() => game.resetQuotas("applied")}
              >
                {t("Reset quotas")}
              </PlateButton>
              <span className="tech__stat tech__others-sci" title={t("Scientists")}>
                {research.totals.others}
              </span>
              <span className="tech__stat tech__others-pts" title={t("Knowledge")}>
                {appliedPoints}
              </span>
            </div>
          )}
        </ScrollBox>
        <div className="tech__slot">
          {needFor && (
            <ul className="tech__needs" role="status" data-needs>
              <li>
                <Text className="tech__needs-title">{t("Progress is required in the following areas:")}</Text>
              </li>
              {needs.map((p) => (
                <li key={p.id} className={st(p.id)?.open && (st(p.id)?.scientists ?? 0) > 0 ? "is-open" : "is-off"}>
                  <Text className="tech__needs-line">
                    {name(byId.get(p.id) ?? { name: p.id })} ({p.points - (research ? (st(p.id)?.points ?? 0) : 0)})
                  </Text>
                </li>
              ))}
            </ul>
          )}
          {!needFor && hasPic && picked && (
            <div className="tech__picture">
              <div
                className="tech__anim"
                style={
                  {
                    aspectRatio: `${pics[picOf(picked)].w} / ${pics[picOf(picked)].h}`,
                    "--frames": pics[picOf(picked)].frames,
                  } as React.CSSProperties
                }
              >
                <img
                  key={picked}
                  className="tech__picture-img"
                  src={assetUrl(`/ui/research/tech/${picOf(picked)}.png`)}
                  alt={name(byId.get(picked) ?? { name: picked })}
                />
              </div>
            </div>
          )}
          {!needFor && !hasPic && <div className="tech__picture is-empty" />}
          <PlateButton className="tech__exit" w={145.5} h={42} onPress={game.toStarMap}>
            {t("Back")}
          </PlateButton>
        </div>
      </div>
    </div>
  );
};
