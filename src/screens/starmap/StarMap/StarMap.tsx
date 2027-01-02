import { createPortal } from "react-dom";
import { GATE_COST } from "../../../game/engine/research";
import { RACES } from "../../../game/engine/races";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { raceLabel } from "../../../i18n/raceLabel";
import { Text } from "../../../components/Text/Text";
import { ScrollBox } from "../../../components/ScrollBox/ScrollBox";
import { StarMapClock } from "../StarMapClock/StarMapClock";
import { FleetSummary, SelectionSummary } from "./SelectionSummary";
import { FleetPanel } from "../FleetPanel/FleetPanel";
import { StarPanel, numeral } from "../StarPanel/StarPanel";
import { game, useGame } from "../../../app/state/store";
import type { FleetMark, ScreenName, StarSystem, Tunnel } from "../../../app/state/store";
import type { Command, FleetMenuItem, RoutePreview } from "../../../game/engine";
import type { SlotOrder } from "../../../game/engine/ai/playerorders";
import { useT } from "../../../i18n/i18n";
import { bgDim, depthIndex, dimFactor, laneWidth, shadeColor } from "../mapStyle";
import { Settings } from "../../menu/Settings/Settings";
import { mapState } from "../mapState";
import {
  DEG_PER_PX,
  HOME,
  pan,
  ZMAX,
  ZMIN,
  project,
  rotate,
  toPlane,
  unproject,
  wrapYaw,
  zoomAround,
  type Cam,
} from "../../battle/camera";

// Star map screen. Skins are the game's own art (assets/starmap/skins), nine-sliced in StarMap.css with the insets from rtui/skins_starmap.ui.
import "./StarMap.css";
import "../FleetPanel/FleetPanel.css";
import { assetUrl } from "../../../resources/assetUrl";
import { NEUTRAL_OWNER } from "../../../game/engine/nativeWords";
import {
  drawScene,
  hitAt,
  image,
  images,
  onImageLoad,
  preloadStars,
  sceneOf,
  SKY_OVER,
  type Hit,
  type Scene,
} from "./mapCanvas";

type Dest = Exclude<ScreenName, "menu" | "starmap">;
const owned = (o: string) => !!o && o !== NEUTRAL_OWNER && o !== "Free";
const OWNED_REACH = 500; // scenario units: how far along a lane its star's owner colours reach
const DESTS: { dest: Dest; label: string }[] = [
  { dest: "design", label: "Constructor" },
  { dest: "diplomacy", label: "Diplomacy" },
  { dest: "economy", label: "Economy" },
  { dest: "tech", label: "Tech" },
];

// Systems come from the store (engine.snapshot() through the host); x, y are in 0..1 map units, z (optional, default 0) is height above the map plane in the same units.
export type Sys = StarSystem;
export type StarMapProps = {
  systems?: Sys[]; // overrides the store (tests)
  date?: string;
  paused?: boolean;
  onPause?: (paused: boolean) => void;
  onSelect?: (id: number | null) => void;
  tunnels?: Tunnel[]; // overrides the store (settings preview)
  scenarioFile?: string; // overrides the store (settings preview)
  preview?: boolean; // inert backdrop of the settings dialog: no keyboard, no navigation
};
// Native star pictures (PICTURE.PKG STGL000..239): 30 per colour (kind 0..7), 10 per size class (2 = biggest first), 10 depth steps each (0 = nearest, biggest).
const starSrc = (y: Sys, depth: number) =>
  assetUrl(
    `/ui/starmap/stars/STGL${String(30 * ((((y.kind ?? y.id) % 8) + 8) % 8) + 10 * (2 - Math.max(0, Math.min(2, y.sizeClass ?? 1))) + Math.max(0, Math.min(9, depth))).padStart(3, "0")}.png`,
  );
// Race colours (ring, label, owner line); stars nobody owns are grey.
const OWNER: Record<string, string> = {
  Earth: "#7dff7d",
  Aliens: "#ff6a6a",
  Free: "#c8c8c8",
  [NEUTRAL_OWNER]: "#c8c8c8",
  ...Object.fromEntries(RACES.map((r) => [r.name, r.color])),
};
const fleetIconGen = (icon?: string): 3 | 4 | 5 => {
  if (icon === "capital") {
    return 5;
  }
  return icon === "warship" ? 3 : 4;
};
const ownerColor = (o: string) => OWNER[o] ?? "#c8c8c8";
// The right column is drawn for a 1280-wide screen (240 px); wider screens scale it up with the frame (1920 -> 1.5, capped at 2).
export const sideScale = (screenWidth: number) => Math.min(2, Math.max(1, screenWidth / 1280));
// a click on the status bar's pitch or yaw steps the angle up to the next multiple of 30 degrees, wrapping past 180 to -150
const step30 = (a: number) =>
  wrapYaw(((Math.floor(Math.round(((a * 180) / Math.PI) * 1000) / 1000 / 30) + 1) * 30 * Math.PI) / 180);
// a click on the status bar's zoom steps it up to the next multiple of 25%; past the 600% limit it goes back to the 50% minimum
const step25 = (z: number) => {
  const n = ((Math.floor(Math.round(z * 1e4) / 2500) + 1) * 25) / 100;
  return n > ZMAX + 1e-9 ? ZMIN : Math.max(ZMIN, n);
};
function MapMenu({ at, children }: { at?: { x: number; y: number }; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current!;
    const viewport = root.parentElement!;
    const sub = viewport.querySelector<HTMLElement>(".starmap__menu--sub");
    const third = viewport.querySelector<HTMLElement>(".starmap__menu--hangar");
    const anchor = root.querySelector<HTMLElement>('[aria-expanded="true"]');
    const position = () => {
      const w = viewport.clientWidth;
      const h = viewport.clientHeight;
      const place = (el: HTMLElement, x: number, y: number) => {
        el.style.left = Math.max(0, Math.min(x, w - el.offsetWidth)) + "px";
        el.style.top = Math.max(0, Math.min(y, h - el.offsetHeight)) + "px";
      };
      place(root, at?.x ?? w / 2, at?.y ?? h * 0.4);
      if (sub && anchor) {
        const right = root.offsetLeft + root.offsetWidth;
        const left = root.offsetLeft - sub.offsetWidth;
        const x = right + sub.offsetWidth <= w || w - right >= root.offsetLeft ? right : left;
        place(sub, x, root.offsetTop + anchor.offsetTop - root.scrollTop);
        const row = sub.querySelector<HTMLElement>('[aria-expanded="true"]');
        if (third && row) {
          const after = sub.offsetLeft + sub.offsetWidth;
          const before = sub.offsetLeft - third.offsetWidth;
          const useRight = after + third.offsetWidth <= w && (x === right || before < 0);
          place(third, useRight ? after : before, sub.offsetTop + row.offsetTop - sub.scrollTop);
        }
      }
    };
    const observer = new ResizeObserver(position);
    observer.observe(viewport);
    observer.observe(root);
    if (sub) {
      observer.observe(sub);
      sub.addEventListener("scroll", position);
    }
    if (third) {
      observer.observe(third);
    }
    root.addEventListener("scroll", position);
    position();
    return () => {
      observer.disconnect();
      sub?.removeEventListener("scroll", position);
      root.removeEventListener("scroll", position);
    };
  });
  return (
    <div ref={ref} className="starmap__menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

type View = Cam; // cx, cy: map point (0..1) at the viewport centre, zoom, yaw and pitch (see camera.ts)

// Engine / save errors, shown under the side panel; nothing is drawn when there are none.
const CommandPanel = ({ t }: { t: (s: string) => string }) => {
  const engineError = useGame((g) => g.engineError);
  const saveError = useGame((g) => g.saveError);
  if (!engineError && !saveError) {
    return null;
  }
  return (
    <div className="starmap__command">
      {engineError && (
        <Text size={12} className="starmap__command-result is-error">
          {engineError}
        </Text>
      )}
      {saveError && (
        <Text size={12} className="starmap__command-result is-error">
          {t("Save failed")}: {saveError}
        </Text>
      )}
    </div>
  );
};

// The vanilla starfield: a layer 16 % larger than the map (overscan) that slides with the camera like the nebula picture, at half its factor (it is the farther layer).
const skyShift = (view: View, scale: number, w: number) => {
  const m = SKY_OVER * w,
    lim = (v: number) => Math.max(-0.9 * m, Math.min(0.9 * m, v));
  return {
    sx: lim(-(view.cx - HOME.cx) * scale * 0.015) - 0.3 * m * Math.sin(view.yaw),
    sy: lim(-(view.cy - HOME.cy) * scale * 0.015) - 0.3 * m * Math.sin(view.pitch),
  };
};

// Map backdrop of the native build (display.c rtd_bg_*): one of the assets/bg pictures, picked by FNV-1a of the scenario file name, scaled to cover the map
// at 1.15x, slid by 0.03 x the pan and by 0.6 x the half-overscan x sin(camera angle), dimmed 60% black.
export const BG_COUNT_WEB = 9;
export const bgIndex = (file: string, n = BG_COUNT_WEB) => {
  let h = 2166136261;
  for (const c of file.toUpperCase().slice(0, 64)) {
    h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  }
  return h % n;
};
export const bgSrc = (file: string, pick: number) =>
  assetUrl(`/ui/starmap/bg/${pick > 0 ? pick : bgIndex(file) + 1}.jpg`); // 0 auto (hash of the scenario), 1..9 a fixed picture
const bgPlace = (src: string, view: View, scale: number, w: number, h: number, level: number): Scene["bg"] => {
  const img = image(src);
  const nat = img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null;
  const s = nat ? 1.15 * Math.max(w / nat.w, h / nat.h) : 1.15;
  const mx = nat ? (nat.w * s - w) / 2 : 0,
    my = nat ? (nat.h * s - h) / 2 : 0;
  const lim = (v: number, m: number) => Math.max(-0.4 * m, Math.min(0.4 * m, v));
  return {
    src,
    w: nat ? nat.w * s : 0,
    h: nat ? nat.h * s : 0,
    dx: lim(-(view.cx - HOME.cx) * scale * 0.03, mx) - 0.6 * mx * Math.sin(view.yaw),
    dy: lim(-(view.cy - HOME.cy) * scale * 0.03, my) - 0.6 * my * Math.sin(view.pitch),
    shade: bgDim(level),
  };
};

// The native ring of fleet marks at a star (g_00493560): ring k has radius 16 + 12k and round(pi / asin(6 / radius)) marks.
export const ringSlot = (i: number, total: number): { a: number; r: number } => {
  if (total <= 0 || i < 0) {
    return { a: 0, r: 0 };
  }
  let r = 16,
    left = total,
    first = 0;
  for (;;) {
    const n = Math.min(left, Math.max(1, Math.round(Math.PI / Math.asin(6 / r))));
    if (i < first + n) {
      return { a: ((i - first) * 2 * Math.PI) / n, r };
    }
    first += n;
    left -= n;
    r += 12;
  }
};

const PAN_SPEED = 300; // px per second while a pan button is held
const ROTATE_SPEED = 120; // pixels of right-drag per second while Home / End is held
const ZOOM_RATE = 4; // zoom quadruples per second while a zoom button is held

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

const Info = ({ s, t }: { s: Sys | undefined; t: (s: string) => string }): ReactNode =>
  s ? (
    <>
      <Text size={22} bold color={ownerColor(s.owner)}>
        {t(s.name)}
      </Text>
      {s.starType && <Text size={14}>{s.starType}</Text>}
      {s.owner && (
        <Text size={16}>
          {t("Owner")}: {raceLabel(t, s.owner)}
        </Text>
      )}
      <Text size={16}>
        {t("Planets")}: {s.planets}
      </Text>
      {s.planetList?.map((p, i) => (
        <Text key={i} size={14} className={`starmap__planet${p.home ? " is-home" : ""}`}>
          {p.home ? "★ " : ""}
          {p.type} · {p.n}
          {p.owner ? ` · ${raceLabel(t, p.owner)}` : ""}
        </Text>
      ))}
      {s.planetEcon?.map((p, i) => (
        <Text key={`e${i}`} size={12} className="starmap__econ">
          {`${t("Food")} ${fmt(p.econ.food)} · ${t("Budget")} ${fmt(p.econ.freeStock)} · ${t("Deficit")} ${p.econ.deficit} · ${t("Queue")} ${p.econ.queue.length}${p.econ.queue.length ? ` (${p.econ.queue.join(",")})` : ""} · ${t("Stock")} ${p.econ.stock.slice(0, 5).map(fmt).join("/")}`}
        </Text>
      ))}
      {s.explored !== undefined && (
        <Text size={14} className="starmap__note">
          {s.explored ? `${t("Visited by")}: ${s.visitedBy?.join(", ")}` : t("Unexplored")}
        </Text>
      )}
      {s.note && (
        <Text size={14} className="starmap__note">
          {s.note}
        </Text>
      )}
    </>
  ) : (
    <div className="fleetp">
      <Text size={16}>{t("Select a star system")}</Text>
    </div>
  );

// The buttons of the native "Fleet formation" window (FleetContents, 004a57e0), in its order. The rows above them are the designs of the fleet.
const FORMATION_BUTTONS = [
  { label: "Invert", needsSelection: false },
  { label: "Split fleet", needsSelection: true },
  { label: "Transfer to another fleet", needsSelection: true },
  { label: "Destroy", needsSelection: true },
  { label: "Put into hangar", needsSelection: true },
  { label: "Fill hangars", needsSelection: false },
  { label: "Empty hangars", needsSelection: true },
] as const;

const ScorePanel = () => {
  const t = useT();
  const [visible, setVisible] = useState(true);
  const label = visible ? t("Hide scores") : t("Show scores");
  return (
    <div
      className="starmap__score-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {visible && <RaceScores />}
      <div className="starmap__score-toggle">
        <PlateButton h={22} grow={1} ariaLabel={label} onPress={() => setVisible(!visible)}>
          {label}
        </PlateButton>
      </div>
    </div>
  );
};

const RaceScores = () => {
  const t = useT();
  const rows = useGame((g) => g.raceScores) ?? [];
  const playerRace = useGame((g) => g.playerRace);
  const relics = useGame(g => g.relics);
  const target = useGame(g => g.scoreTarget);
  const deadline = useGame(g => g.scoreDeadline);
  const owner = relics?.planets[0]?.owner;
  const countdown = owner && relics?.planets.every(p => p.owner === owner)
    ? { owner, label: `${relics.years} ${relics.years === 1 ? t("year") : t("years")}` }
    : undefined;
  const showProgress = rows.some((row) => row.temporalPoints !== undefined);
  return (
    <table className="starmap__scores">
      <thead>
        {[target && t("Target score") + " " + target, deadline && t("Highest score on date") + " " + deadline].map(goal => goal && (
          <tr key={goal}><th colSpan={2 + Number(showProgress) + Number(!!countdown)}>{goal}</th></tr>
        ))}
        <tr>
          <th />
          <th>{t("Score")}</th>
          {showProgress && <th>{t("Temporal Engineering")}</th>}
          {countdown && <th>{t("Relics")}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ race, temporalPoints, score }) => (
          <tr key={race} onClick={() => game.openDiplomacy(race)}>
            <th scope="row" style={{ color: ownerColor(race) }}>
              <button type="button" title={t("Diplomacy")}>
                {raceLabel(t, race)}{race === playerRace && ` ${t("(you)")}`}
              </button>
            </th>
            <td
              title={score && [
                `${t("Economy")} ${score.economy.toFixed(2)}`,
                `${t("Military")} ${score.military.toFixed(2)}`,
                `${t("Technology")} ${score.technology.toFixed(2)}`,
                `${t("Society")} ${score.society.toFixed(2)}`,
              ].join("\n")}
            >
              {score?.total ?? 0}
            </td>
            {showProgress && <td>{Math.min(100, Math.floor(((temporalPoints ?? 0) * 100) / GATE_COST))}%</td>}
            {countdown && <td>{race === countdown.owner ? countdown.label : null}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export const StarMap = ({
  systems: systemsProp,
  date: dateProp,
  paused: pausedProp,
  onPause,
  onSelect,
  tunnels: tunnelsProp,
  scenarioFile,
  preview,
}: StarMapProps) => {
  const t = useT();
  const relics = useGame(g => g.relics);
  const storeSystems = useGame((g) => g.systems);
  const storeTunnels = useGame((g) => g.tunnels);
  const mapUnit = useGame((g) => g.mapUnit);
  const tunnels = tunnelsProp ?? storeTunnels;
  const storeFile = useGame((g) => g.scenarioFile);
  const file = scenarioFile ?? storeFile;
  const fleets = useGame((g) => g.fleets);
  const { depthShade, mapContrast, background } = useGame((g) => g.settings);
  const color = (o: string, f = 1) => shadeColor(ownerColor(o), f, OWNER[o] ? 0 : mapContrast); // the final drawn colour: dimmed by depth shade / unexplored (f); a race's own colour is never changed by the contrast lift, only the neutral grey is lifted to the level's ratio
  const dimAt = (near: number) => dimFactor(depthIndex(near), depthShade); // depth shade
  const [selFleets, setSelFleets] = useState<number[]>([]); // selected fleets (clicked or box-selected); never together with selected systems
  const selFleet = selFleets.length === 1 ? selFleets[0] : null; // the single selected fleet (panel)
  const rawSystems = systemsProp ?? storeSystems;
  const playerRace = useGame((g) => g.playerRace);
  // What the player may know: a star he has not explored shows no owner, no home mark and no planet owners (grey, as if nobody lived there).
  const systems = useMemo(
    () =>
      rawSystems.map((y) =>
        y.explored === false
          ? {
              ...y,
              owner: "",
              home: false,
              planetList: y.planetList?.map((p) => ({
                ...p,
                owner: "",
                home: false,
              })),
            }
          : y,
      ),
    [rawSystems],
  );
  // One small "*" per owner race of the star's planets, unless that race has a fleet parked there: the marks show planets nobody guards
  const unprotected = (y: Sys): string[] => {
    let owners: string[] = [];
    if (y.planetList) {
      owners = [...new Set(y.planetList.map((p) => p.owner).filter((o) => o && o !== NEUTRAL_OWNER))];
    } else if (y.owner) {
      owners = [y.owner];
    }
    return owners.filter((o) => !fleets.some((f) => f.starId === y.id && f.owner === o && fleetSeen(f)));
  };
  // Every race owning a planet at the star (guarded or not): the lanes leaving it take their colours
  const starOwners = (y: Sys): string[] =>
    y.planetList ? [...new Set(y.planetList.map((p) => p.owner).filter(owned))] : [y.owner].filter(owned);
  // Only stars with a player colony extend fleet visibility across a tunnel.
  const seeableIds = useMemo(() => {
    const colonies = new Set(
      rawSystems
        .filter((y) => playerRace && (y.planetList?.some((p) => p.owner === playerRace) ?? y.owner === playerRace))
        .map((y) => y.id),
    );
    const ids = new Set(colonies);
    for (const { a, b } of tunnels) {
      if (colonies.has(a)) {
        ids.add(b);
      }
      if (colonies.has(b)) {
        ids.add(a);
      }
    }
    return ids;
  }, [rawSystems, tunnels, playerRace]);
  // the star nearest a fleet's position: where a fleet in flight is "at" for what the player can see
  const nearestStarId = (f: FleetMark): number | undefined => {
    let best: number | undefined;
    let bestD = Infinity;
    for (const y of systems) {
      const d = (y.x - f.x) ** 2 + (y.y - f.y) ** 2 + ((y.z ?? 0) - f.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = y.id;
      }
    }
    return best;
  };
  // A parked fleet can see other fleets at its star, even outside colony sight.
  const occupiedStars = useMemo(
    () => new Set(fleets.flatMap((f) => (playerRace && f.owner === playerRace && f.starId != null ? [f.starId] : []))),
    [fleets, playerRace],
  );
  const seenNow = (f: FleetMark) => {
    if (f.owner === playerRace) {
      return true;
    }
    if (f.starId != null && occupiedStars.has(f.starId)) {
      return true;
    }
    const at = f.starId ?? nearestStarId(f);
    return at != null && seeableIds.has(at);
  };
  // Group visible fleets by star when parked and by shared position in flight.
  const fleetLocation = (f: FleetMark) => f.starId ?? `${f.x},${f.y},${f.z}`;
  const { seenFleets, matesAt } = useMemo(() => {
    const seenFleets = new Map<FleetMark, boolean>();
    const matesAt = new Map<number | string, FleetMark[]>();
    for (const f of fleets) {
      const v = seenNow(f);
      seenFleets.set(f, v);
      if (v) {
        const key = fleetLocation(f);
        const list = matesAt.get(key);
        if (list) {
          list.push(f);
        } else {
          matesAt.set(key, [f]);
        }
      }
    }
    return { seenFleets, matesAt };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seenNow reads only the deps listed
  }, [fleets, systems, seeableIds, occupiedStars, playerRace]);
  const fleetSeen = (f: FleetMark) => seenFleets.get(f) ?? seenNow(f);
  // The star's context menu lists the player's own planets (name as in the star panel); a star with none of them, e.g. one only enemies own, gets no menu.
  const starMenuPlanets = (y: Sys) =>
    (y.planetList ?? [])
      .map((p, i) => ({ ...p, label: `${t(y.name)}-${numeral(i)}` }))
      .filter((p) => p.owner === playerRace && playerRace !== "");
  // where a fleet mark is drawn: its position, parked fleets spread over the ring round the star
  const fleetAt = (f: FleetMark) => {
    const q = toScreen({ x: f.x, y: f.y, z: f.z } as Sys);
    const mates = matesAt.get(fleetLocation(f)) ?? [];
    if (f.starId == null && mates.length === 1) {
      return { q, px: q.px, py: q.py };
    }
    const { a, r } = ringSlot(mates.indexOf(f), mates.length);
    return { q, px: q.px + Math.cos(a) * r, py: q.py + Math.sin(a) * r };
  };
  // the screen angle (deg, 0 = up) a moving fleet flies in: from its mark towards the star it heads for; 0 when parked
  const fleetHeading = (f: FleetMark, px: number, py: number) => {
    const dest = f.destStarId == null || f.starId != null ? undefined : systems.find((y) => y.id === f.destStarId);
    if (!dest) {
      return 0;
    }
    const d = toScreen(dest);
    return d.px === px && d.py === py ? 0 : (Math.atan2(d.py - py, d.px - px) * 180) / Math.PI + 90;
  };
  const kept = !preview && !systemsProp && mapState.star != null && mapState.star === useGame.getState().startStarId; // coming back to the same running game (e.g. from the economy screen)
  const [selIds, setSelIds] = useState<number[]>(preview || kept ? mapState.sel : []); // the selection: empty, one system, or a box-selected set
  const unread = useGame((g) => g.events.filter((e) => !e.read).length); // unread entries of the message journal
  const sel = selIds.length === 1 ? selIds[0] : null; // the single selected system (panel, menu, Navigate)
  const [box, setBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null); // rubber band, viewport pixels
  const startStarId = useGame((g) => g.startStarId);
  const start = systemsProp ? undefined : systems.find((x) => x.id === startStarId);
  const homeView: View = start
    ? {
        ...HOME,
        cx: Math.max(-0.1, Math.min(1.1, start.x)),
        cy: Math.max(-0.1, Math.min(1.1, start.y)),
      }
    : HOME; // Reset view: zoom and rotation reset, the pan centres the starting star
  const asked = !preview && (mapState.focusFleet != null || mapState.focusStar != null); // a journal / spaceport request: the map keeps the camera it had, so a target already in the centre does not make the view jump
  const [view, setView] = useState<View>(preview || kept || asked ? mapState.view : homeView);
  const centred = useRef<number | null>(preview || kept || asked ? startStarId : null);
  useEffect(() => {
    if (!preview && start && centred.current !== start.id) {
      centred.current = start.id;
      setView(homeView);
    }
  }); // a new game (a new starting star) centres on it
  useEffect(() => {
    if (!preview) {
      mapState.view = view;
      mapState.sel = selIds;
      mapState.star = centred.current;
    }
  }, [preview, view, selIds, start]); // kept for the settings backdrop and for coming back
  const focusN = useGame((g) => g.mapFocusN);
  useEffect(() => {
    // asked to show one fleet (spaceport row, journal entry) or one star (journal entry): select it and centre the map on it; runs on mount and on every journal click (mapFocusN), the map is not remounted
    const id = mapState.focusFleet;
    const starId = mapState.focusStar;
    if (preview) {
      return;
    }
    mapState.focusStar = null;
    const st = starId == null ? undefined : systems.find((y) => y.id === starId);
    if (st && id == null) {
      setSelFleets([]);
      setSelIds([st.id]);
      setView((v) => centreOnPoint(v, st.x, st.y, st.z ?? 0)); // a journal entry for a star (a fleet that is gone): centre on it
    }
    if (id == null) {
      return;
    }
    mapState.focusFleet = null;
    const f = fleets.find((x) => x.id === id && fleetSeen(x));
    if (!f) {
      return;
    }
    setSelIds([]);
    setSelFleets([f.id]);
    setView((v) => {
      // already near the centre (within 30% of the shorter side): leave the camera alone
      const el = vp.current;
      const w = Math.max(1, el?.clientWidth ?? size.w);
      const h = Math.max(1, el?.clientHeight ?? size.h);
      const p = project(v, Math.min(w, h) * 0.9 * v.zoom, f.x, f.y, f.z ?? 0);
      return Math.hypot(p.sx, p.sy) <= Math.min(w, h) * 0.3 ? v : centreOnPoint(v, f.x, f.y, f.z ?? 0);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a one-shot request per mapFocusN
  }, [focusN]);
  // the camera with the point (x, y, z) exactly at the viewport centre, tilt and turn kept: the centre is a point of the z = 0 plane, so the point's depth offset is undone; not clamped (a tilted close-up needs a centre outside the pan range)
  const centreOnPoint = (v: View, x: number, y: number, z: number): View => {
    const o = project({ ...v, cx: x, cy: y, cz: 0 }, 1, x, y, z);
    const c = unproject({ ...v, cx: x, cy: y, cz: 0 }, 1, o.sx, o.sy);
    return { ...v, cx: c?.x ?? x, cy: c?.y ?? y, cz: 0 };
  };
  const [winW, setWinW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setWinW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const [pausedLocal, setPausedLocal] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const uiZoom = useGame((g) => (g.settings.doubleSize ? 2 : 1));
  const labels = useGame((g) => g.settings.starNames);
  const setLabels = (on: boolean) => game.setSetting("starNames", on);
  const [dragging, setDragging] = useState<"box" | "pan" | "rotate" | null>(null); // active drag mode: sets the cursor
  const [hangarRow, setHangarRow] = useState<number | null>(null);
  const [dockCounts, setDockCounts] = useState<Record<string, number>>({});
  const [formationOpen, setFormationOpen] = useState(false); // the "Fleet formation" submenu of the fleet menu
  const [boardingOpen, setBoardingOpen] = useState(false);
  const [planetMenu, setPlanetMenu] = useState<"colonize" | "landColonists" | null>(null);
  const [formationRows, setFormationRows] = useState<Map<number, number>>(new Map()); // its selected ships per design row (index into the fleet's cards -> how many; absent = none)
  // "Shortest route" / "Safe route" picked: the next star click gives the selected fleets their route (native DAT_005b451a; the safe route avoids hostile stars, not native)
  const [routeArmed, setRouteArmed] = useState<false | "shortest" | "safe">(false);
  const [transfer, setTransfer] = useState<{
    fleetId: number;
    carrier?: { model: string; owner: number };
    designs: string[];
    counts: Record<string, number>;
  } | null>(null); // "Transfer to another fleet" picked: the next click on another own fleet at the same star takes the designs over
  const [transferPos, setTransferPos] = useState<{ x: number; y: number } | null>(null); // where the small fleet icon rides along with the target cursor
  const [attackArmed, setAttackArmed] = useState(false); // "Attack" picked: the next click on an enemy fleet at the same star attacks it (native DAT_005b451e)
  const [attackHover, setAttackHover] = useState(false); // attack armed and the pointer is over a fleet it can attack: the target cursor turns red
  const [slotPick, setSlotPick] = useState<{
    order: SlotOrder;
    fleetId: number;
    slots: number[];
    starId: number;
  } | null>(null); // troop landing dialog
  const [menu, setMenu] = useState<{
    id: number | null;
    x: number;
    y: number;
  } | null>(null); // context menu, in viewport pixels; id = the star under the cursor (null: open space, fleets selected)
  const [size, setSize] = useState({ w: 1, h: 1 });
  const vp = useRef<HTMLDivElement>(null);
  // left button: box select (a plain click selects one star); middle: pan; right: rotate when it moves, else a click (select / menu) on release
  const drag = useRef<{
    button: number;
    x: number;
    y: number;
    from: View;
    additive: boolean;
    moved: boolean;
    sys: number | null;
  } | null>(null);
  const storePaused = useGame((g) => g.paused);
  const paused = pausedProp ?? (onPause ? pausedLocal : storePaused); // the store's game clock, unless a caller drives it
  const setPaused = (p: boolean) => {
    if (pausedProp === undefined && !onPause) {
      game.setPaused(p);
    } else {
      setPausedLocal(p);
    }
    onPause?.(p);
  };
  const selectMany = (ids: number[]) => {
    setSelFleets([]);
    setSelIds(ids);
    onSelect?.(ids.length === 1 ? ids[0] : null);
  };
  const select = (id: number | null) => selectMany(id == null ? [] : [id]);

  useEffect(() => {
    const el = vp.current!;
    const ro = new ResizeObserver(() =>
      setSize({
        w: Math.max(1, el.clientWidth),
        h: Math.max(1, el.clientHeight),
      }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Pixels per map unit at zoom 1: the shorter side shows the whole map.
  const base = Math.min(size.w, size.h) * 0.9;
  const scale = base * view.zoom;
  const byId = new Map(systems.map((y) => [y.id, y]));
  const toScreen = (y: Sys) => {
    const p = project(view, scale, y.x, y.y, y.z ?? 0);
    return { px: size.w / 2 + p.sx, py: size.h / 2 + p.sy, depth: p.depth };
  };
  const clampView = (v: View): View => ({
    ...v,
    cx: Math.max(-0.1, Math.min(1.1, v.cx)),
    cy: Math.max(-0.1, Math.min(1.1, v.cy)),
  });
  const zoomAt = (factor: number, mx = size.w / 2, my = size.h / 2) =>
    setView((v) => zoomAround(v, base, size.w, size.h, factor, mx, my));
  // Held view buttons (zoom, pan) move the map smoothly, frame-rate independent, until released; a plain click does nothing.
  const holdRaf = useRef(0);
  const stopHold = () => {
    cancelAnimationFrame(holdRaf.current);
    holdRaf.current = 0;
  };
  const startHold = (apply: (seconds: number) => void) => {
    stopHold();
    let last = performance.now();
    const step = (now: number) => {
      apply(Math.min(now - last, 50) / 1000);
      last = now;
      holdRaf.current = requestAnimationFrame(step);
    };
    holdRaf.current = requestAnimationFrame(step);
  };
  const shiftDown = useRef(false); // Shift reverses the rotation of the Home / End buttons and keys
  const holdProps = (apply: (seconds: number) => void) => ({
    onPointerDown: (e: { shiftKey: boolean }) => {
      shiftDown.current = e.shiftKey;
      startHold(apply);
    },
    onPointerUp: stopHold,
    onPointerLeave: stopHold,
    onPointerCancel: stopHold,
  });
  const panHeld = (dx: number, dy: number) => (sec: number) =>
    setView((v) => pan(v, base * v.zoom, dx * PAN_SPEED * sec, dy * PAN_SPEED * sec));
  const zoomHeld = (dir: 1 | -1) => (sec: number) => zoomAt(ZOOM_RATE ** (dir * sec));
  // Home spins the map (yaw), End tilts it (pitch); each new press reverses the direction, Shift reverses it again.
  const rotateDir = useRef({ yaw: -1, pitch: -1 }); // flipped to +1 / -1 on each press, so the first press goes +1
  const flipRotate = (axis: "yaw" | "pitch") => {
    rotateDir.current[axis] = -rotateDir.current[axis];
  };
  // pitch wraps through edge-on like yaw (the camera's own rotate clamps it at +-80 degrees, which the battle view keeps); it slows down as the zoom grows (a close-up tilts finely) and as it shrinks (a far view must not whip around)
  // a centre panned off the plane while edge-on goes back onto it once the plane is no longer edge-on (toPlane)
  const tilt = (v: Cam, dx: number, dy: number): Cam => {
    const r = {
      ...rotate(v, dx, 0),
      pitch: wrapYaw(
        v.pitch + ((dy * DEG_PER_PX * Math.PI) / 180) * (Math.max(0.25, Math.min(1, v.zoom)) / Math.max(1, v.zoom)),
      ),
    };
    return toPlane(r) ?? r;
  };
  const rotateHeld = (axis: "yaw" | "pitch") => (sec: number) => {
    const d = ROTATE_SPEED * sec * rotateDir.current[axis] * (shiftDown.current ? -1 : 1);
    // held End tilts past the drag's +-80 degree clamp and wraps like yaw; picking returns null while the z = 0 plane is edge-on
    setView((v) => tilt(v, axis === "yaw" ? d : 0, axis === "pitch" ? d : 0));
  };
  useEffect(() => stopHold, []);
  const centerOn = (id: number | null) => {
    const t = systems.find((x) => x.id === id);
    setView((v) => (t ? clampView({ ...v, cx: t.x, cy: t.y, cz: 0 }) : homeView));
  };

  useEffect(() => {
    if (preview) {
      return;
    }
    const on = (e: KeyboardEvent) => {
      if (useGame.getState().settingsOpen) {
        if (e.key === "F10") {
          e.preventDefault();
        }
        return;
      } // the dialog owns the keys
      if (useGame.getState().battle) {
        return;
      } // so does the battle screen
      if (e.key === "Escape") {
        if (menu) {
          setMenu(null);
        } else if (routeArmed || attackArmed || slotPick || transfer) {
          setTransfer(null);
          setRouteArmed(false);
          setAttackArmed(false);
          setSlotPick(null);
        } else {
          game.toMenu();
        }
      } else if (e.key === "F10") {
        e.preventDefault();
        game.options();
      } else if (e.key === " " && !e.repeat) {
        e.preventDefault();
        setPaused(!paused);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });
  useEffect(preloadStars, []);
  // the canvas: repainted after every render, and when a picture it waits for has decoded (a backdrop picture changes the layout: render again)
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const [, setBgLoads] = useState(0);
  useEffect(() => {
    let raf = 0;
    const off = onImageLoad((src) => {
      if (src.includes("/ui/starmap/bg/")) {
        setBgLoads((n) => n + 1);
        return;
      }
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (canvasRef.current && sceneRef.current) {
            drawScene(canvasRef.current, sceneRef.current);
          }
        });
      }
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, []);
  // Held keys do what the view buttons do: arrows pan, + / - zoom, all smoothly until released.
  const heldView = useRef({ panHeld, zoomHeld, rotateHeld, flipRotate });
  heldView.current = { panHeld, zoomHeld, rotateHeld, flipRotate };
  useEffect(() => {
    if (preview) {
      return;
    }
    const held = new Map<string, (sec: number) => void>();
    let raf = 0;
    let last = 0;
    const act = (key: string): ((sec: number) => void) | null => {
      const { panHeld: pn, zoomHeld: zm, rotateHeld: rt } = heldView.current;
      switch (key) {
        case "ArrowUp":
          return pn(0, 1);
        case "ArrowDown":
          return pn(0, -1);
        case "ArrowLeft":
          return pn(1, 0);
        case "ArrowRight":
          return pn(-1, 0);
        case "+":
        case "=":
          return zm(1);
        case "-":
          return zm(-1);
        case "Home":
          return rt("yaw");
        case "End":
          return rt("pitch");
        default:
          return null;
      }
    };
    const step = (now: number) => {
      const sec = Math.min(now - last, 50) / 1000;
      last = now;
      for (const key of held.keys()) {
        act(key)?.(sec);
      }
      raf = requestAnimationFrame(step);
    };
    const down = (e: KeyboardEvent) => {
      shiftDown.current = e.shiftKey;
      const el = e.target as HTMLElement | null;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        useGame.getState().settingsOpen ||
        useGame.getState().battle || // the battle screen owns the keys
        (el instanceof Element && el.closest("input, textarea, select"))
      ) {
        return;
      }
      if (act(e.key) && !held.has(e.key)) {
        e.preventDefault();
        held.set(e.key, () => {});
        if (e.key === "Home") {
          heldView.current.flipRotate("yaw");
        } else if (e.key === "End") {
          heldView.current.flipRotate("pitch");
        }
        if (!raf) {
          last = performance.now();
          raf = requestAnimationFrame(step);
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      shiftDown.current = e.shiftKey;
      held.delete(e.key);
      if (held.size === 0) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const clear = () => {
      held.clear();
      cancelAnimationFrame(raf);
      raf = 0;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      clear();
    };
  }, [preview]);
  // the context menu closes on a press anywhere outside it
  useEffect(() => {
    if (!menu) {
      return;
    }
    const on = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".starmap__menu")) {
        setMenu(null);
      }
    };
    window.addEventListener("pointerdown", on, true);
    return () => window.removeEventListener("pointerdown", on, true);
  }, [menu]);
  // Wheel must be non-passive to stop page scroll.
  useEffect(() => {
    const el = vp.current!;
    const on = (e: WheelEvent) => {
      if ((e.target as Element).closest?.(".starmap__menu")) {
        return;
      }
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  });

  // what lies under a pointer: the scene last drawn is what the player sees
  const hitFrom = (e: { clientX: number; clientY: number }): Hit => {
    const r = vp.current!.getBoundingClientRect();
    const scene = sceneOf(canvasRef.current) ?? sceneRef.current ?? undefined;
    return hitAt(scene, e.clientX - r.left, e.clientY - r.top, !!routeArmed);
  };
  const downHit = useRef<Hit>(null); // a click counts only when press and release are on the same mark
  const onDown = (e: React.PointerEvent) => {
    if (e.button > 2) {
      return;
    }
    if (e.button === 1) {
      e.preventDefault();
    } // no browser autoscroll on a middle press
    const hit = e.target === canvasRef.current ? hitFrom(e) : null;
    downHit.current = hit;
    if (e.button === 0 && hit?.kind === "fleet") {
      return;
    }
    drag.current = {
      button: e.button,
      x: e.clientX,
      y: e.clientY,
      from: view,
      additive: e.shiftKey,
      moved: false,
      sys: hit?.kind === "star" ? hit.id : null,
    };
    // Keep the canvas as the click target when a star press stays below the drag threshold.
    const capture = e.button === 0 && hit && canvasRef.current ? canvasRef.current : e.currentTarget;
    capture.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) {
      return;
    }
    if (!d.moved) {
      let mode: "box" | "pan" | "rotate" = "rotate";
      if (d.button === 0) {
        mode = "box";
      } else if (d.button === 1) {
        mode = "pan";
      }
      downHit.current = null;
      setDragging(mode);
      setMenu(null);
    }
    d.moved = true;
    if (d.button === 0) {
      const r = vp.current!.getBoundingClientRect();
      setBox({
        x0: d.x - r.left,
        y0: d.y - r.top,
        x1: e.clientX - r.left,
        y1: e.clientY - r.top,
      });
    } else {
      setView(d.button === 2 ? tilt(d.from, dx, dy) : pan(d.from, base * d.from.zoom, dx, dy));
    }
  };
  // The context menu: right click without a drag, or a double tap on touch. Selects the system and opens its menu, or clears on empty space.
  const openContext = (sys: number | null, clientX: number, clientY: number) => {
    const r = vp.current!.getBoundingClientRect();
    const at = {
      x: clientX - r.left,
      y: clientY - r.top,
    };
    // with fleets selected the menu opens anywhere and the selection stays (the fleet orders will live here)
    if (selFleets.length) {
      setMenu({ id: sys, ...at });
      return;
    }
    if (sys == null) {
      setMenu(null);
      select(null);
      return;
    }
    select(sys);
    if (!starMenuPlanets(byId.get(sys)!).length) {
      setMenu(null);
      return;
    }
    setMenu({ id: sys, ...at });
  };
  // A second touch tap near the first within 350 ms is a double tap (opens the context menu); mouse clicks never count.
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const tappedTwice = (e: { clientX: number; clientY: number; nativeEvent: Event }) => {
    if ((e.nativeEvent as PointerEvent).pointerType !== "touch") {
      return false;
    }
    const now = performance.now();
    const p = lastTap.current;
    if (p && now - p.t < 350 && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 30) {
      lastTap.current = null;
      lastDoubleTap.current = now;
      return true;
    }
    lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    return false;
  };
  const lastDoubleTap = useRef(0); // the browser's own dblclick that follows a double tap must not also centre on the star
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    setBox(null);
    if (!d) {
      return;
    }
    if (d.moved) {
      if (d.button === 0) {
        const r = vp.current!.getBoundingClientRect();
        const x0 = Math.min(d.x, e.clientX) - r.left,
          x1 = Math.max(d.x, e.clientX) - r.left;
        const y0 = Math.min(d.y, e.clientY) - r.top,
          y1 = Math.max(d.y, e.clientY) - r.top;
        // fleets in the box win over stars; among them the player's own win over the rest
        const inBox = (px: number, py: number) => px >= x0 && px <= x1 && py >= y0 && py <= y1;
        const hit = fleets.filter((f) => fleetSeen(f) && (({ px, py }) => inBox(px, py))(fleetAt(f)));
        const mine = hit.filter((f) => f.owner === playerRace);
        const pick = mine.length ? mine : hit;
        const boxSelection = (current: number[], ids: number[]) =>
          d.additive ? [...new Set([...current, ...ids])] : ids;
        if (pick.length) {
          selectMany([]);
          setSelFleets(
            boxSelection(
              selFleets,
              pick.map((f) => f.id),
            ),
          );
        } else {
          const stars = systems.filter((y) => {
            const q = toScreen(y);
            return inBox(q.px, q.py);
          });
          const ownStars = stars.filter((y) => playerRace !== "" && y.owner === playerRace); // the player's own stars win over the rest
          if (stars.length || !d.additive) {
            const ids = (ownStars.length ? ownStars : stars).map((y) => y.id);
            selectMany(boxSelection(selIds, ids));
          }
        }
      }
      return;
    }
    if (d.button === 2 && transfer) {
      setTransfer(null); // armed: a right click leaves the transfer mode (no menu)
    } else if (d.button === 2 && routeArmed) {
      // armed: a right click on a reachable star sends the fleets there, anywhere else leaves the route mode (no menu)
      if (routeHover && hover !== null) {
        orderRoutes(hover);
      } else {
        setRouteArmed(false);
      }
    } else if (d.button === 2) {
      openContext(d.sys, e.clientX, e.clientY);
    } else if (d.button === 0 && !downHit.current && (e.target === e.currentTarget || e.target === canvasRef.current)) {
      if (tappedTwice(e)) {
        openContext(null, e.clientX, e.clientY);
      } else {
        select(null);
      }
    } // empty space deselects (a double tap opens the menu); stars and fleets take clicks (onClick)
  };
  const toggleSelection = (ids: number[], id: number) =>
    ids.includes(id) ? ids.filter((selected) => selected !== id) : [...ids, id];
  const clickStar = (id: number, e: React.MouseEvent) => {
    if (routeArmed) {
      orderRoutes(id);
      return;
    }
    if (e.shiftKey) {
      lastTap.current = null;
      selectMany(toggleSelection(selIds, id));
      return;
    }
    if (tappedTwice(e)) {
      openContext(id, e.clientX, e.clientY);
      return;
    }
    select(selIds.includes(id) && selIds.length === 1 ? null : id);
  };
  const clickFleet = (id: number, e: React.MouseEvent) => {
    if (attackArmed) {
      attackFleet(id);
      return;
    }
    if (transfer) {
      const from = fleets.find((q) => q.id === transfer.fleetId);
      const f = fleets.find((q) => q.id === id);
      if (f && f.id !== transfer.fleetId && f.owner === playerRace && f.starId != null && f.starId === from?.starId) {
        game.runCommand({
          type: "transferShips",
          fromFleetId: transfer.fleetId,
          toFleetId: f.id,
          designs: transfer.designs,
          counts: transfer.counts,
          ...(transfer.carrier && { carrier: transfer.carrier }),
        });
        setTransfer(null);
        setSelFleets([f.id]);
      }
      return;
    }
    if (e.shiftKey) {
      lastTap.current = null;
      setSelIds([]);
      setSelFleets(toggleSelection(selFleets, id));
      return;
    }
    if (tappedTwice(e)) {
      const r = vp.current!.getBoundingClientRect();
      setSelIds([]);
      setSelFleets([id]);
      setMenu({
        id: null,
        x: e.clientX - r.left,
        y: e.clientY - r.top,
      });
      return;
    }
    setSelIds([]);
    setSelFleets(selFleets.length === 1 && selFleets[0] === id ? [] : [id]);
  };
  const onClick = (e: React.MouseEvent) => {
    const was = downHit.current;
    downHit.current = null;
    if (e.target !== canvasRef.current) {
      return;
    }
    const hit = hitFrom(e);
    if (!hit || !was || was.kind !== hit.kind || was.id !== hit.id) {
      return;
    }
    if (hit.kind === "star") {
      clickStar(hit.id, e);
    } else {
      clickFleet(hit.id, e);
    }
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    const hit = e.target === canvasRef.current ? hitFrom(e) : null;
    if (e.shiftKey || hit?.kind !== "star" || performance.now() - lastDoubleTap.current < 600) {
      return;
    }
    select(hit.id);
    centerOn(hit.id);
  };
  // hover: the star under the pointer (names, route preview); a fleet's tooltip is the canvas title
  const onHover = (e: React.PointerEvent) => {
    const hit = e.target === canvasRef.current ? hitFrom(e) : null;
    const id = hit?.kind === "star" ? hit.id : null;
    if (id !== hover) {
      setHover(id);
    }
    const onEnemy = attackArmed && hit?.kind === "fleet" && canAttackFleet(hit.id);
    if (onEnemy !== attackHover) {
      setAttackHover(onEnemy);
    }
    const c = canvasRef.current;
    if (c) {
      const title = hit?.kind === "fleet" ? (sceneRef.current?.fleets.find((f) => f.id === hit.id)?.title ?? "") : "";
      if (c.title !== title) {
        c.title = title;
      }
    }
  };

  // The fleet context menu (native 004a51e0) acts on every selected fleet of the player that offers the entry (RT-62 sends the other selected fleets the same order).
  const ownSelected = selFleets.filter((id) => fleets.find((f) => f.id === id)?.owner === playerRace);
  const fleetMenuItems = (): FleetMenuItem[] => {
    const lists = ownSelected.map((id) => game.fleetMenu(id));
    return lists.length ? lists[0].filter((it) => lists.every((l) => l.includes(it))) : [];
  };
  const availableOrders = menu ? fleetMenuItems() : [];
  const showBoardingHint =
    !availableOrders.includes("boardColonists") &&
    ownSelected.length > 0 &&
    ownSelected.every((id) => (fleets.find((f) => f.id === id)?.colonyShips ?? 0) > 0);
  useEffect(() => {
    if (routeArmed && ownSelected.length === 0) {
      setRouteArmed(false);
    }
  }, [routeArmed, ownSelected.length]); // the fleets were deselected: the target cursor goes away
  useEffect(() => {
    if (attackArmed && ownSelected.length === 0) {
      setAttackArmed(false);
    }
    if (!attackArmed) {
      setAttackHover(false);
    }
  }, [attackArmed, ownSelected.length]);
  // a fleet of another race at the star of the attacking fleet (the engine's canAttack has the last word)
  const canAttackFleet = (targetId: number) => {
    const from = fleets.find((f) => f.id === ownSelected[0]);
    const f = fleets.find((q) => q.id === targetId);
    return !!f && !!from && f.owner !== playerRace && f.starId != null && f.starId === from.starId;
  };
  // the route a click on the hovered star would give: the first selected fleet that can reach it (null: unreachable; noFuel: a path the first such fleet lacks the fuel for)
  const routeInfo = (() => {
    if (!routeArmed || hover === null) {
      return null;
    }
    let short: RoutePreview | null = null;
    for (const id of ownSelected) {
      const r = game.routePreview(id, hover, routeArmed === "safe");
      if (r && !r.noFuel && !r.blocked) {
        return r;
      }
      short ??= r;
    }
    return short;
  })();
  const routeHover = routeInfo && routeInfo.stars.length > 0 ? routeInfo.stars : null;
  const orderRoutes = (starId: number) => {
    const safe = routeArmed === "safe";
    setRouteArmed(false);
    for (const id of ownSelected) {
      game.runCommand({
        type: "fleetOrder",
        fleetId: id,
        order: "route",
        starId,
        safe,
      });
    }
  };
  useEffect(() => {
    setFormationOpen(false);
    setPlanetMenu(null);
    setBoardingOpen(false);
    setFormationRows(new Map());
  }, [menu]);
  const formationFleets = ownSelected.map((id) => fleets.find((f) => f.id === id)).filter((f) => f != null);
  const formationFleet = formationFleets[0];
  // "Merge fleet" (several own fleets selected): every ship of the other selected fleets at the first one's star joins it
  const mergeFrom = formationFleets.slice(1).filter((f) => f.starId != null && f.starId === formationFleet?.starId);
  const mergeFleets = () => {
    for (const f of mergeFrom) {
      const counts: Record<string, number> = {};
      (f.cards ?? []).forEach((c) => {
        counts[c.model ?? ""] = (counts[c.model ?? ""] ?? 0) + (c.shipCount ?? 1);
      });
      game.runCommand({
        type: "transferShips",
        fromFleetId: f.id,
        toFleetId: formationFleet!.id,
        designs: Object.keys(counts),
        counts,
      });
    }
    setMenu(null);
  };
  const landFleet = formationFleet;
  const formationCards = formationFleet?.cards ?? [];
  const selectedCarriers = formationCards.flatMap((card, i) => {
    const count = formationRows.get(i) ?? 0;
    return count && card.hangarOwner != null && card.model != null
      ? [{ model: card.model, owner: card.hangarOwner, count }]
      : [];
  });
  const openPlanetMenu = (order: "colonize" | "landColonists") => {
    setFormationOpen(false);
    setBoardingOpen(false);
    setPlanetMenu(order);
  };
  const openBoarding = () => {
    setFormationOpen(false);
    setPlanetMenu(null);
    setBoardingOpen(true);
  };
  const openFormation = () => {
    if (!formationOpen) {
      setPlanetMenu(null);
      setBoardingOpen(false);
      setHangarRow(null);
      setFormationRows(new Map(formationCards.map((c, i) => [i, c.shipCount ?? 1])));
      setFormationOpen(true);
    }
  };
  const openHangar = (i: number) => {
    if (hangarRow !== i) {
      setHangarRow(i);
      setDockCounts(Object.fromEntries(formationCards[i].hangar!.map(({ project, count }) => [project, count])));
    }
  };
  const shipTotal = formationCards.reduce((n, c) => n + (c.shipCount ?? 1), 0);
  const pickedTotal = formationCards.reduce((n, _, i) => n + (formationRows.get(i) ?? 0), 0);
  const pickedCounts: Record<string, number> = Object.create(null); // ships picked per design name
  formationCards.forEach((c, i) => {
    const n = formationRows.get(i) ?? 0;
    if (n > 0) {
      pickedCounts[c.model ?? ""] = (pickedCounts[c.model ?? ""] ?? 0) + n;
    }
  });
  const pickedDesigns = Object.keys(pickedCounts);
  // Partial counts refer only to the displayed fleet's rows.
  const destroyTargets = (pickedTotal === shipTotal ? formationFleets : formationFleets.slice(0, 1)).filter(
    (fleet) => fleet.starId != null,
  );
  const destroySelected = () => {
    const result = game.runCommand(
      destroyTargets.length === 1 && destroyTargets[0] === formationFleet
        ? { type: "destroyShips", fleetId: formationFleet.id, designs: pickedDesigns, counts: pickedCounts }
        : { type: "destroyShips", fleetIds: destroyTargets.map((fleet) => fleet.id) },
    );
    if (result?.ok) {
      const remaining = new Set(useGame.getState().fleets.map((fleet) => fleet.id));
      setSelFleets((ids) => ids.filter((id) => remaining.has(id)));
    }
    setMenu(null);
  };
  const FLEET_ORDERS: Record<
    Exclude<FleetMenuItem, "route">,
    {
      label: string;
      order: Extract<Command, { type: "fleetOrder" }>["order"] | null;
    }
  > = {
    cancelRoute: { label: "Cancel route", order: "cancelRoute" },
    cancelAutoColonize: {
      label: "Cancel auto colonization",
      order: "cancelAutoColonize",
    },
    attack: { label: "Attack", order: null }, // arms the next click on an enemy fleet
    landTroops: { label: "Land troops", order: null }, // opens the planet list
    landColonists: { label: "Land colonists", order: null },
    colonize: { label: "Colonize", order: null },
    autoColonize: { label: "Auto colonization", order: "autoColonize" },
    autoScout: { label: "Auto scouting", order: "autoScout" },
    cancelAutoScout: { label: "Cancel auto scouting", order: "cancelAutoScout" },
    autoTroops: { label: "Auto troops", order: "autoTroops" },
    cancelAutoTroops: { label: "Cancel auto troops", order: "cancelAutoTroops" },
    boardColonists: { label: "Take colonists onboard", order: "boardColonists" },
    pickUpSatellites: { label: "Pick up satellites", order: "pickUpSatellites" },
    deploySatellites: { label: "Deploy satellites", order: "deploySatellites" },
    boardTroops: { label: "Take troops aboard", order: "boardTroops" },
    breakDownFleet: { label: "Break down fleet", order: "breakDownFleet" },
  };
  const attackFleet = (targetFleetId: number) => {
    setAttackArmed(false);
    if (ownSelected[0] != null) {
      game.runCommand({
        type: "fleetOrder",
        fleetId: ownSelected[0],
        order: "attack",
        targetFleetId,
      });
    }
  };
  const landOn = (slot: number) => {
    if (slotPick) {
      game.runCommand({
        type: "fleetOrder",
        fleetId: slotPick.fleetId,
        order: slotPick.order,
        slot,
      });
    }
    setSlotPick(null);
  };
  const pickFleetItem = (item: FleetMenuItem, safe = false) => {
    setMenu(null);
    if (item === "route") {
      setRouteArmed(safe ? "safe" : "shortest");
      return;
    }
    if (item === "attack") {
      setAttackArmed(true);
      return;
    }
    if (item === "landTroops") {
      const fleetId = ownSelected[0],
        starId = fleets.find((f) => f.id === fleetId)?.starId;
      if (fleetId != null && starId != null) {
        setSlotPick({
          order: item,
          fleetId,
          starId,
          slots: game.fleetSlots(fleetId, item),
        });
      }
      return;
    }
    const order = FLEET_ORDERS[item].order;
    if (order) {
      for (const id of ownSelected) {
        game.runCommand({ type: "fleetOrder", fleetId: id, order });
      }
    }
  };

  const s = byId.get(sel ?? -1);
  let statusName = t("Star map");
  if (s) {
    statusName = s.owner ? `${t(s.name)} - ${raceLabel(t, s.owner)}` : t(s.name);
  } else if (selIds.length > 1) {
    statusName = `${selIds.length} ${t("systems selected")}`;
  }
  // route mode: the status line tells what a click would do
  let routeStatus: string | null = null;
  if (transfer) {
    routeStatus = t("Select the fleet to transfer to");
  } else if (routeArmed) {
    if (hover === null) {
      routeStatus = t("Select destination star");
    } else if (routeInfo?.blocked) {
      routeStatus = t("No route possible due to hostilities");
    } else if (routeInfo?.noFuel) {
      routeStatus = t("Not enough fuel. Need {need}, have {have}.")
        .replace("{need}", String(routeInfo.noFuel.need))
        .replace("{have}", String(routeInfo.noFuel.have));
    } else if (routeInfo) {
      routeStatus =
        t("Need {days} days and {fuel} fuel")
          .replace("{days}", String(routeInfo.days))
          .replace("{fuel}", String(routeInfo.fuel)) + (routeInfo.hostile ? `, ${t("some hostilities risk")}` : "");
    } else {
      routeStatus = t("Route is unknown");
    }
  }
  const selFleetShown = selFleet != null ? fleets.find((f) => f.id === selFleet && fleetSeen(f)) : undefined;
  let sideContent: ReactNode;
  if (selFleet != null && selFleetShown) {
    sideContent = (
      <FleetPanel
        f={fleets.find((f) => f.id === selFleet)!}
        own={fleets.find((f) => f.id === selFleet)!.owner === playerRace}
        onStar={(name) => {
          const st = systems.find((y) => y.name === name);
          if (st) {
            select(st.id);
            centerOn(st.id);
          }
        }}
      />
    );
  } else if (selFleets.length > 1) {
    sideContent = (
      <FleetSummary
        fleets={selFleets.flatMap((id) => fleets.find((f) => f.id === id && fleetSeen(f)) ?? [])}
        playerRace={playerRace}
        onPick={(id) => setSelFleets([id])}
        t={t}
      />
    );
  } else if (selIds.length > 1) {
    sideContent = (
      <SelectionSummary
        systems={selIds.flatMap((id) => byId.get(id) ?? [])}
        fleets={fleets}
        playerRace={playerRace}
        canSee={fleetSeen}
        onPick={select}
        t={t}
      />
    );
  } else {
    sideContent = <Info s={s} t={t} />;
  }
  // ---- the scene drawn on the canvas, far things first
  const bgShown = !!file && background >= 0;
  const visibleStars = systems.flatMap((y) => {
    const { px, py, depth } = toScreen(y);
    if (px < -80 || py < -40 || px > size.w + 80 || py > size.h + 40) {
      return [];
    }
    const near = Math.max(0, Math.min(1, 0.5 + depth / (scale * 1.5)));
    const relic = !preview && !systemsProp && y.explored === true && !!relics?.planets.some(p => p.starId === y.id);
    const f = dimAt(near) * (y.explored === false ? 0.45 : 1);
    const on = selIds.includes(y.id),
      hv = hover === y.id;
    return [
      {
        id: y.id,
        label: t(y.name),
        relic,
        showLabel: labels || on || hv,
        px,
        py,
        near,
        img: starSrc(y, depthIndex(near)),
        dim: f,
        color: color(y.owner, f),
        owners: unprotected(y).map((o) => color(o, f)),
        selected: on,
        hover: hv,
        home: !!y.home,
        unexplored: y.explored === false,
      },
    ];
  });
  const scene: Scene = {
    w: size.w,
    h: size.h,
    bg: bgShown ? bgPlace(bgSrc(file, background), view, scale, size.w, size.h, mapContrast) : null,
    sky: { ...skyShift(view, scale, size.w), alpha: bgShown ? 0.25 : 1 }, // a nebula picture has its own stars: the vanilla starfield is muted so they are not doubled
    lanes: tunnels.flatMap((l) => {
      const a = byId.get(l.a),
        b = byId.get(l.b);
      if (!a || !b || (!a.explored && !b.explored)) {
        return []; // a lane is known when the player has explored one of its ends
      }
      const pa = toScreen(a),
        pb = toScreen(b);
      const known = !!a.explored && !!b.explored;
      const ia = routeHover?.indexOf(l.a) ?? -1;
      // the index of the route's leg along this lane (-1: not on the route)
      let leg = -1;
      if (ia >= 0) {
        if (routeHover?.[ia + 1] === l.b) {
          leg = ia;
        } else if (routeHover?.[ia - 1] === l.b) {
          leg = ia - 1;
        }
      }
      const dim = dimAt(Math.max(0, Math.min(1, 0.5 + (pa.depth + pb.depth) / 2 / (scale * 1.5))));
      // the stretch of the lane within OWNED_REACH scenario units of each end takes that star's owner colours, never past the middle
      // (no scenario scale, e.g. the settings preview: a third of the lane)
      const len = Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
      const reach = mapUnit > 0 && len > 0 ? Math.min(0.5, (OWNED_REACH * mapUnit) / len) : 1 / 3;
      return [
        {
          a: l.a,
          b: l.b,
          x1: pa.px,
          y1: pa.py,
          x2: pb.px,
          y2: pb.py,
          known,
          route: leg >= 0,
          risky: leg >= 0 && !!routeInfo?.risky?.includes(leg),
          color: shadeColor(known ? "#b060ff" : "#6a3a9a", dim, mapContrast),
          width: laneWidth(mapContrast),
          reach,
          ownersA: starOwners(a).map((o) => color(o, dim)),
          ownersB: starOwners(b).map((o) => color(o, dim)),
        },
      ];
    }),
    stars: visibleStars.sort((a, b) => a.near - b.near),
    fleets: fleets
      .filter(fleetSeen)
      .flatMap((f) => {
        const { q, px, py } = fleetAt(f);
        if (q.px < -40 || q.py < -40 || q.px > size.w + 40 || q.py > size.h + 40) {
          return [];
        }
        const near = Math.max(0, Math.min(1, 0.5 + q.depth / (scale * 1.5)));
        return [
          {
            id: f.id,
            title: `${f.name || t("Fleet")} · ${raceLabel(t, f.owner)} · ${f.shipCount} ${t("ships")}`,
            px,
            py,
            near,
            color: color(f.owner, dimAt(near)),
            glyph: fleetIconGen(f.icon),
            rot: fleetHeading(f, q.px, q.py),
            selected: selFleets.includes(f.id),
            moving: f.destStarId != null && f.starId == null,
          },
        ];
      })
      .sort((a, b) => a.near - b.near),
    box: box && {
      x: Math.min(box.x0, box.x1),
      y: Math.min(box.y0, box.y1),
      w: Math.abs(box.x1 - box.x0),
      h: Math.abs(box.y1 - box.y0),
    },
    transfer:
      transfer && transferPos && vp.current
        ? {
            x: transferPos.x + 12 - vp.current.getBoundingClientRect().left,
            y: transferPos.y + 12 - vp.current.getBoundingClientRect().top,
            glyph: fleetIconGen(fleets.find((q) => q.id === transfer.fleetId)?.icon),
            color: color(playerRace),
          }
        : null,
  };
  sceneRef.current = scene;
  useLayoutEffect(() => {
    if (canvasRef.current) {
      drawScene(canvasRef.current, scene);
    }
  });
  return (
    <div className="starmap">
      {!preview && <Settings />}
      {/* left column: map, button bar, status line */}
      <div className="starmap__col starmap__col--main">
        <div className="starmap__map">
          <div
            ref={vp}
            onPointerDown={onDown}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            onPointerLeave={() => setHover(null)}
            onPointerMove={(e) => {
              onMove(e);
              onHover(e);
              if (transfer) {
                setTransferPos({ x: e.clientX, y: e.clientY });
              }
            }}
            onPointerUp={onUp}
            onPointerCancel={() => {
              drag.current = null;
              setDragging(null);
              setBox(null);
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={`starmap__viewport${background >= 0 ? " starmap__viewport--bg" : ""}${dragging ? ` starmap__viewport--${dragging}` : ""}${routeArmed || transfer || attackArmed ? " starmap__viewport--target" : ""}${attackHover ? " starmap__viewport--enemy" : ""}${routeHover ? " starmap__viewport--reach" : ""}`}
          >
            <canvas ref={canvasRef} className="starmap__canvas" />
            <div
              className="starmap__names-toggle"
              role="switch"
              aria-checked={labels}
              aria-label={t("Star names")}
              title={t(labels ? "Monitor: hide names" : "Monitor: show names")}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <PlateButton grow={1} h={24} selected={labels} onPress={() => setLabels(!labels)}>
                Aa
              </PlateButton>
            </div>
            {!preview && (
              <div
                className="starmap__journal-button"
                title={t("Message journal")}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <PlateButton grow={1} h={24} onPress={game.toggleJournal}>
                  {unread > 0 ? `${t("Journal")} (${unread})` : t("Journal")}
                </PlateButton>
              </div>
            )}
            <div
              className="starmap__view-buttons"
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <div className="starmap__zoom">
                <div title={t("Zoom in")} {...holdProps(zoomHeld(1))}>
                  <HoldButton>+</HoldButton>
                </div>
                <div title={t("Zoom out")} {...holdProps(zoomHeld(-1))}>
                  <HoldButton>−</HoldButton>
                </div>
              </div>
              <div className="starmap__pan">
                {(
                  [
                    ["Home", "yaw"],
                    ["End", "pitch"],
                  ] as const
                ).map(([label, axis]) => (
                  <div
                    key={label}
                    className={`starmap__pan-${label.toLowerCase()}`}
                    title={t(
                      axis === "yaw" ? "Rotate (hold; each press reverses)" : "Tilt (hold; each press reverses)",
                    )}
                    {...holdProps(rotateHeld(axis))}
                    onPointerDownCapture={() => flipRotate(axis)}
                  >
                    <HoldButton>{label}</HoldButton>
                  </div>
                ))}
                {(
                  [
                    ["Up", "▲", 0, 1],
                    ["Left", "◀", 1, 0],
                    ["Right", "▶", -1, 0],
                    ["Down", "▼", 0, -1],
                  ] as const
                ).map(([name, glyph, dx, dy]) => (
                  <div
                    key={name}
                    className={`starmap__pan-${name.toLowerCase()}`}
                    title={t(`Pan ${name.toLowerCase()}`)}
                    {...holdProps(panHeld(dx, dy))}
                  >
                    <HoldButton>{glyph}</HoldButton>
                  </div>
                ))}
              </div>
              <div title={t("Reset view")}>
                <PlateButton grow={1} h={24} onPress={() => setView(homeView)}>
                  {t("Reset view")}
                </PlateButton>
              </div>
            </div>
            {!preview && <ScorePanel />}
            {menu && (
              <MapMenu at={menu}>
                {selFleets.length > 0
                  ? [
                      ...availableOrders.flatMap((it) => {
                        if (it === "breakDownFleet") {
                          return [];
                        }
                        if (it === "landColonists" || it === "colonize") {
                          return [
                            <div key={it} className="starmap__menu-sub">
                              <button
                                role="menuitem"
                                aria-haspopup="menu"
                                aria-expanded={planetMenu === it}
                                className="starmap__menu-item"
                                onMouseEnter={() => openPlanetMenu(it)}
                                onClick={() => openPlanetMenu(it)}
                              >
                                {t(FLEET_ORDERS[it].label)} ▸
                              </button>
                              {planetMenu === it &&
                                landFleet?.starId != null &&
                                createPortal(
                                  <div className="starmap__menu starmap__menu--sub" role="menu">
                                    {game.fleetSlots(landFleet.id, it).map((i) => (
                                      <button
                                        key={i}
                                        role="menuitem"
                                        className="starmap__menu-item"
                                        onClick={() => {
                                          game.runCommand({
                                            type: "fleetOrder",
                                            fleetId: landFleet.id,
                                            order: it,
                                            slot: i,
                                          });
                                          setMenu(null);
                                        }}
                                      >{`${t(byId.get(landFleet.starId!)?.name ?? "")}-${numeral(i)}`}</button>
                                    ))}
                                    <button
                                      role="menuitem"
                                      className="starmap__menu-item"
                                      onClick={() => setPlanetMenu(null)}
                                    >
                                      {t("Exit menu")}
                                    </button>
                                  </div>,
                                  vp.current!,
                                )}
                            </div>,
                          ];
                        }
                        if (it === "route") {
                          return [
                            <button
                              key="shortest"
                              role="menuitem"
                              className="starmap__menu-item"
                              onClick={() => pickFleetItem("route")}
                            >
                              {t("Shortest route")}
                            </button>,
                            <button
                              key="safe"
                              role="menuitem"
                              className="starmap__menu-item"
                              onClick={() => pickFleetItem("route", true)}
                            >
                              {t("Safe route")}
                            </button>,
                          ];
                        }
                        return [
                          <button
                            key={it}
                            role="menuitem"
                            className="starmap__menu-item"
                            onClick={() => pickFleetItem(it)}
                          >
                            {t(FLEET_ORDERS[it].label)}
                          </button>,
                        ];
                      }),
                      showBoardingHint && (
                        <div key="boardColonists" className="starmap__menu-sub">
                          <button
                            role="menuitem"
                            aria-haspopup="menu"
                            aria-expanded={boardingOpen}
                            className="starmap__menu-item"
                            onMouseEnter={openBoarding}
                            onClick={openBoarding}
                          >
                            {t(FLEET_ORDERS.boardColonists.label)} ▸
                          </button>
                          {boardingOpen &&
                            createPortal(
                              <div className="starmap__menu starmap__menu--sub" role="menu">
                                {ownSelected.map((id) => {
                                  const reason = game.boardingProblem(id);
                                  return (
                                    reason && (
                                      <div key={id} role="menuitem" aria-disabled="true" className="starmap__menu-item">
                                        {ownSelected.length > 1 && `${t("Fleet")} #${id} — `}
                                        {t(reason)}
                                      </div>
                                    )
                                  );
                                })}
                                <button
                                  role="menuitem"
                                  className="starmap__menu-item"
                                  onClick={() => setBoardingOpen(false)}
                                >
                                  {t("Exit menu")}
                                </button>
                              </div>,
                              vp.current!,
                            )}
                        </div>
                      ),
                      <div key="formation" className="starmap__menu-sub">
                        <button
                          role="menuitem"
                          aria-haspopup="menu"
                          aria-expanded={formationOpen}
                          className="starmap__menu-item"
                          onMouseEnter={openFormation}
                          onClick={openFormation}
                        >
                          {t("Fleet formation")} ▸
                        </button>
                        {formationOpen &&
                          createPortal(
                            <div className="starmap__menu starmap__menu--sub" role="menu">
                              {formationCards.map((c, i) => {
                                const total = c.shipCount ?? 1;
                                const picked = formationRows.get(i) ?? 0;
                                const setPicked = (n: number) => setFormationRows((r) => new Map(r).set(i, n));
                                const docked = c.hangar?.reduce((sum, row) => sum + row.count, 0) ?? 0;
                                const expanded = hangarRow === i && docked > 0;
                                const designs = Object.keys(dockCounts).filter((name) => dockCounts[name] > 0);
                                const moveDocked = (split: boolean) => {
                                  if (!formationFleet || c.hangarOwner == null || c.model == null) {
                                    return;
                                  }
                                  const selection = {
                                    fleetId: formationFleet.id,
                                    carrier: { model: c.model, owner: c.hangarOwner },
                                    designs,
                                    counts: dockCounts,
                                  };
                                  if (split) {
                                    game.runCommand({ type: "splitFleet", ...selection });
                                  } else {
                                    setTransfer(selection);
                                    setTransferPos(null);
                                  }
                                  setMenu(null);
                                };
                                const button = (
                                  <button
                                    key={i}
                                    role="menuitemcheckbox"
                                    aria-checked={picked > 0}
                                    className={`starmap__menu-item starmap__menu-row${picked > 0 ? " starmap__menu-row--on" : ""}`}
                                    onClick={() => setPicked(picked >= total ? 0 : picked + 1)}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      if (docked) {
                                        openHangar(i);
                                        return;
                                      }
                                      setPicked(picked === 0 ? total : picked - 1);
                                    }}
                                    onWheel={(e) => {
                                      const list = e.currentTarget.closest<HTMLElement>(".starmap__menu")!;
                                      if (list.scrollHeight <= list.clientHeight) {
                                        setPicked(Math.min(total, Math.max(0, picked + (e.deltaY < 0 ? 1 : -1))));
                                      }
                                    }}
                                  >
                                    <span>
                                      {t(c.model ?? "")}
                                      {total > 1 ? ` ${picked}/${total}` : ""}
                                    </span>
                                    {picked > 0 && (
                                      <i
                                        className={`starmap__fleet-icon starmap__fleet-icon--g${fleetIconGen(formationFleet?.icon)}`}
                                        style={{ "--c": color(formationFleet?.owner ?? playerRace) } as CSSProperties}
                                      />
                                    )}
                                  </button>
                                );
                                if (!docked) {
                                  return button;
                                }
                                return (
                                  <div key={i} className="starmap__carrier" onMouseEnter={() => openHangar(i)}>
                                    {button}
                                    <button
                                      className="starmap__menu-item"
                                      role="menuitem"
                                      aria-haspopup="menu"
                                      aria-expanded={expanded}
                                      onClick={() => openHangar(i)}
                                    >
                                      {t("Hangar")} {docked} ▸
                                    </button>
                                    {expanded &&
                                      createPortal(
                                        <div
                                          className="starmap__menu starmap__menu--hangar"
                                          role="menu"
                                          aria-label={t("Hangar")}
                                        >
                                          {c.hangar?.map(({ project, count }) => {
                                            const n = dockCounts[project] ?? 0;
                                            const pick = (value: number) =>
                                              setDockCounts((prev) => ({ ...prev, [project]: value }));
                                            return (
                                              <button
                                                key={project}
                                                role="menuitemcheckbox"
                                                aria-checked={n > 0}
                                                className={`starmap__menu-item starmap__menu-row${n ? " starmap__menu-row--on" : ""}`}
                                                onClick={() => pick(n >= count ? 0 : n + 1)}
                                                onContextMenu={(event) => {
                                                  event.preventDefault();
                                                  pick(n ? n - 1 : count);
                                                }}
                                                onWheel={(event) => {
                                                  const list = event.currentTarget.parentElement!;
                                                  if (list.scrollHeight <= list.clientHeight) {
                                                    pick(Math.min(count, Math.max(0, n + (event.deltaY < 0 ? 1 : -1))));
                                                  }
                                                }}
                                              >
                                                {t(project)} {n}/{count}
                                              </button>
                                            );
                                          })}
                                          <button
                                            className="starmap__menu-item"
                                            role="menuitem"
                                            disabled={!designs.length}
                                            onClick={() => moveDocked(true)}
                                          >
                                            {t("Split fleet")}
                                          </button>
                                          <button
                                            className="starmap__menu-item"
                                            role="menuitem"
                                            disabled={!designs.length}
                                            onClick={() => moveDocked(false)}
                                          >
                                            {t("Transfer to another fleet")}
                                          </button>
                                          <button
                                            className="starmap__menu-item"
                                            role="menuitem"
                                            onClick={() => setHangarRow(null)}
                                          >
                                            {t("Exit menu")}
                                          </button>
                                        </div>,
                                        vp.current!,
                                      )}
                                  </div>
                                );
                              })}
                              {FORMATION_BUTTONS.map(({ label, needsSelection }) => (
                                <button
                                  key={label}
                                  role="menuitem"
                                  className="starmap__menu-item"
                                  disabled={
                                    (label === "Empty hangars" && !selectedCarriers.length) ||
                                    (label === "Fill hangars" && !formationCards.some((card) => card.canBoard)) ||
                                    (label === "Put into hangar" &&
                                      !formationCards.some(
                                        (card, i) => card.canBoard && (formationRows.get(i) ?? 0) > 0,
                                      )) ||
                                    (needsSelection && pickedTotal === 0) ||
                                    (label === "Split fleet" && pickedTotal === shipTotal) ||
                                    (label === "Destroy" && destroyTargets.length === 0)
                                  }
                                  onClick={() => {
                                    if (label === "Invert") {
                                      setFormationRows(
                                        new Map(
                                          formationCards.map((c, i) => [
                                            i,
                                            (c.shipCount ?? 1) - (formationRows.get(i) ?? 0),
                                          ]),
                                        ),
                                      );
                                    } else if (label === "Split fleet" && formationFleet) {
                                      // the selected designs leave for a new fleet, the rest keeps this fleet
                                      game.runCommand({
                                        type: "splitFleet",
                                        fleetId: formationFleet.id,
                                        designs: pickedDesigns,
                                        counts: pickedCounts,
                                      });
                                      setMenu(null);
                                    } else if (label === "Transfer to another fleet" && formationFleet) {
                                      setTransfer({
                                        fleetId: formationFleet.id,
                                        designs: pickedDesigns,
                                        counts: pickedCounts,
                                      });
                                      setTransferPos(null);
                                      setMenu(null);
                                    } else if (label === "Empty hangars" && formationFleet) {
                                      game.runCommand({
                                        type: "emptyHangars",
                                        fleetId: formationFleet.id,
                                        carriers: selectedCarriers,
                                      });
                                      setMenu(null);
                                    } else if (label === "Fill hangars" && formationFleet) {
                                      game.runCommand({ type: "fillHangars", fleetId: formationFleet.id });
                                      setMenu(null);
                                    } else if (label === "Put into hangar" && formationFleet) {
                                      game.runCommand({
                                        type: "putIntoHangar",
                                        fleetId: formationFleet.id,
                                        designs: pickedDesigns,
                                        counts: pickedCounts,
                                      });
                                      setMenu(null);
                                    } else if (label === "Destroy" && formationFleet) {
                                      destroySelected();
                                    }
                                  }}
                                >
                                  {t(label)}
                                </button>
                              ))}
                              {availableOrders.includes("breakDownFleet") && (
                                <button
                                  role="menuitem"
                                  className="starmap__menu-item"
                                  onClick={() => pickFleetItem("breakDownFleet")}
                                >
                                  {t(FLEET_ORDERS.breakDownFleet.label)}
                                </button>
                              )}
                              {ownSelected.length > 1 && (
                                <button
                                  role="menuitem"
                                  className="starmap__menu-item"
                                  disabled={mergeFrom.length === 0}
                                  onClick={mergeFleets}
                                >
                                  {t("Merge fleet")}
                                </button>
                              )}
                              <button
                                role="menuitem"
                                className="starmap__menu-item"
                                onClick={() => setFormationOpen(false)}
                              >
                                {t("Exit menu")}
                              </button>
                            </div>,
                            vp.current!,
                          )}
                      </div>,
                    ]
                  : menu.id != null &&
                    starMenuPlanets(byId.get(menu.id)!).map((p, i) => (
                      <button
                        key={p.id ?? i}
                        role="menuitem"
                        className="starmap__menu-item"
                        disabled={p.id == null}
                        onClick={() => {
                          setMenu(null);
                          game.openPlanet(p.id!);
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
              </MapMenu>
            )}
            {slotPick && (
              <MapMenu>
                {slotPick.slots.map((i) => (
                  <button
                    key={i}
                    role="menuitem"
                    className="starmap__menu-item"
                    onClick={() => landOn(i)}
                  >{`${t(byId.get(slotPick.starId)?.name ?? "")}-${numeral(i)}`}</button>
                ))}
                <button role="menuitem" className="starmap__menu-item" onClick={() => setSlotPick(null)}>
                  {t("Cancel")}
                </button>
              </MapMenu>
            )}
          </div>
        </div>
        <div className="starmap__status">
          <Text size={14}>
            {routeStatus ?? (
              <>
                {statusName} ·{" "}
                <span
                  className="starmap__status-btn"
                  role="button"
                  onClick={() => setView((v) => ({ ...v, zoom: step25(v.zoom) }))}
                >
                  {t("zoom")} {Math.round(view.zoom * 100)}%
                </span>{" "}
                ·{" "}
                <span
                  className="starmap__status-btn"
                  role="button"
                  onClick={() => setView((v) => ({ ...v, cx: 0, cy: 0, cz: 0 }))}
                >
                  {t("pan")} {view.cx.toFixed(3)}, {view.cy.toFixed(3)}
                </span>{" "}
                ·{" "}
                <span
                  className="starmap__status-btn"
                  role="button"
                  onClick={() => setView((v) => ({ ...v, pitch: step30(v.pitch) }))}
                >
                  {t("pitch")} {((view.pitch * 180) / Math.PI).toFixed(1)}°
                </span>{" "}
                ·{" "}
                <span
                  className="starmap__status-btn"
                  role="button"
                  onClick={() => setView((v) => ({ ...v, yaw: step30(v.yaw) }))}
                >
                  {t("yaw")} {((view.yaw * 180) / Math.PI).toFixed(1)}°
                </span>
              </>
            )}
          </Text>
        </div>
      </div>
      {/* right column: clock, side panel, four buttons */}
      <div
        className="starmap__col starmap__col--side"
        style={{ "--side-k": sideScale(winW / uiZoom) } as CSSProperties}
      >
        <StarMapClock paused={paused} date={dateProp} onPause={setPaused} />
        <div className="starmap__side">
          {selFleets.length === 0 && selIds.length === 1 && s ? (
            <StarPanel system={s} playerRace={playerRace} />
          ) : (
            <ScrollBox grow={1} pad={6}>
              {sideContent}
            </ScrollBox>
          )}
          <CommandPanel t={t} />
        </div>
        <NavigationButtons />
      </div>
    </div>
  );
};

// Pointer holds are handled by the wrappers. Keep the button faces mounted
// without rendering them again for each fleet update or camera frame.
const HoldButton = memo(function HoldButton({ children }: { children: string }) {
  return (
    <PlateButton grow={1} h={18} onPress={() => {}}>
      {children}
    </PlateButton>
  );
});

const NavigationButtons = memo(function NavigationButtons() {
  const t = useT();
  return (
    <div className="starmap__buttons">
      {DESTS.map(({ dest, label }) => (
        <div key={dest} className="starmap__button">
          <PlateButton grow={1} h={28} onPress={() => game.openScreen(dest)}>
            {t(label)}
          </PlateButton>
        </div>
      ))}
      <div className="starmap__button starmap__button--wide">
        <PlateButton grow={1} h={28} onPress={game.toMenu}>
          {t("Menu")}
        </PlateButton>
      </div>
    </div>
  );
});
