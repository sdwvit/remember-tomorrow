import { useEffect, useReducer, useRef, useState, type WheelEvent as ReactWheelEvent } from "react";
import "./BattleScreen.css";
import { Text } from "../../../components/Text/Text";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../i18n/i18n";
import { game, useGame } from "../../../app/state/store";
import { raceByName } from "../../../game/engine/races";
import type { BattleResult, BattleSession, BattleShip, BattleView, ShipId } from "../../../game/engine/battle/types";
import { NATIVE_FPS } from "../../../game/engine/battle/sim";
import { pan, ZMIN, type Cam } from "../camera";
import {
  drawField,
  drawMinimap,
  homeCam,
  minimapToWorld,
  orderForArmedClick,
  shipAt,
  radarView,
  strengthBars,
  orderForClick,
  orderForShip,
  rightClick,
  pingOf,
  livePings,
  type OrderPing,
  type Armed,
  projection,
  shipsInBox,
  ownSelected,
  stepCam,
  scaleCam,
  zoomLimit,
  type SelBox,
} from "../battleField";
import { spriteRevision } from "../spriteRevision";
import { spriteOf } from "../hullSprites";
import { player, playPress, useBattleMusic } from "../../../audio";
import { createBattleMixer } from "../battleSounds";
import { BattlePanel } from "../BattlePanel/BattlePanel";
import { cardKey, commandCard, pinCenter, RETREAT_CONFIRM_MSG, type CardPage } from "../commandCard";
import { BattleReport } from "../BattleReport/BattleReport";
import { Starfield } from "../../../components/Starfield/Starfield";

// The tactical battle screen (RT-190). Native HUD (0046b3b0 loads images/bt/*): a top bar, the playfield in the middle,
// a footer with speed (0x is paused) / zoom (Hold and Retreat are on the command card, Q and Y). It only reads a BattleView and sends BattleCommands (engine/battle/types.ts); the session runs the sim.
// Left-click selects ships on either side. Shift toggles individual ships. Mixed drag boxes prefer friendly ships.
// Right click with own ships selected: on an enemy ship or empty space puts that attack / move on top of their orders (they resume the old ones after).

const TICK_MS = 1000 / NATIVE_FPS; // real time a sim tick (one native frame) takes at speed 1; the animation frame loop steps the sim as many ticks as are due
const MAX_FRAME_MS = 250; // a longer gap between animation frames (a hidden tab, a stall) counts as this much: the fight does not race to catch up
const STEP_BUDGET_MS = 8; // sim time a frame may take: a big fight at a high speed runs slower than asked instead of dropping frames
const RETREAT_ASK_MS = 4000; // how long the Retreat key waits for Shift + Y
const HUD_MS = 100; // the HUD (bars, panel, footer) re-renders at most this often while the fight runs; the field follows each new view
const LINGER_MS = 1500; // real time the field stays on after the fight ends, before the outcome dialog
const SPEEDS = [1, 2, 4, 8, 16] as const;
/** Real ms as m:ss, rounded up so the clock shows 0:00 only when time is out. */
const clockOf = (ms: number): string => {
  const sec = Math.ceil(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};
const speedOf = (v: number): (typeof SPEEDS)[number] => SPEEDS.find((f) => f === v) ?? 1;

// the pan step along one axis: `neg` key pans +d, `pos` key pans -d, anything else 0
const panStep = (key: string, neg: string, pos: string, d: number) => {
  if (key === neg) {
    return d;
  }
  if (key === pos) {
    return -d;
  }
  return 0;
};

// `preview`: the Settings backdrop on the Battle tab: the canvas alone, no input, no pause or result, the speed read live from the settings.
export const BattleScreen = ({
  session,
  onFinish,
  preview = false,
}: {
  session: BattleSession;
  onFinish: (result: BattleResult) => void;
  preview?: boolean;
}) => {
  const t = useT();
  useBattleMusic(!preview); // the real battle plays the battle track; the Settings backdrop stays silent
  // the native 30 voice slots of the battle's sounds (battleSounds.ts); `player` is read at each call (tests swap it)
  const mixer = useRef<ReturnType<typeof createBattleMixer> | null>(null);
  mixer.current ??= createBattleMixer({
    soundVolume: () => player.soundVolume(),
    voice: (url, gain, pan) => player.voice(url, gain, pan),
  });
  useEffect(() => () => mixer.current?.stop(), []);
  const [, setHud] = useState<BattleView>(() => session.view());
  const liveSpeed = useGame((g) => g.settings.battleSpeed);
  const [speed0, setSpeed] = useState<(typeof SPEEDS)[number]>(() => {
    return speedOf(useGame.getState().settings.battleSpeed);
  }); // the Battle settings: initial speed and paused start
  let speed: (typeof SPEEDS)[number] = speed0;
  if (preview) {
    speed = speedOf(liveSpeed);
  }
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef<ReturnType<typeof radarView>>(null!);
  latest.current ??= radarView(session.view()); // the newest view: the frame loop steps and draws it, input hit-tests it, the HUD renders it
  const view = latest.current;
  const setView = (v: BattleView) => {
    latest.current = radarView(v);
    followPin(latest.current);
    setHud(v);
  };
  const battleZoom = useGame((g) => g.settings.battleZoom);
  const soundPercent = useGame((g) => g.settings.soundPercent);
  const musicPercent = useGame((g) => g.settings.musicPercent);
  const zoom0 = useRef(battleZoom);
  zoom0.current = battleZoom; // the Battle settings' default zoom, read live (the settings preview follows the slider)
  const home = () => homeCam(latest.current.arena, zoom0.current / 100);
  const cam = useRef<Cam | null>(null); // the star map camera (camera.ts); null = the whole arena. Wheel zooms around the cursor, middle-drag pans, left-drag boxes ships, numpad +/- zoom, Home resets
  const drag = useRef<{
    pointerId: number;
    button: number;
    x: number;
    y: number;
    from: Cam;
    hit: ShipId | null;
    armed: Armed;
    moved: boolean;
  } | null>(null);
  const box = useRef<SelBox>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0); // the zoom slider follows a zoom made while the fight is paused
  const pinned = useRef<{ ids: Set<ShipId>; cx: number; cy: number } | null>(null);
  const releasePin = () => {
    if (pinned.current !== null) {
      pinned.current = null;
      redraw();
    }
  };
  const followPin = (v: BattleView) => {
    const pin = pinned.current;
    if (!pin) {
      return;
    }
    const center = pinCenter(v, pin.ids);
    if (!center) {
      releasePin();
      return;
    }
    if (v.selected.length < pin.ids.size) {
      pin.ids = new Set(v.selected);
    }
    // Apply only the group's displacement, preserving the framing chosen by the player.
    const dx = center.cx - pin.cx;
    const dy = center.cy - pin.cy;
    if (!dx && !dy) {
      return;
    }
    const camera = cam.current ?? home();
    cam.current = { ...camera, cx: camera.cx + dx, cy: camera.cy + dy };
    pin.cx = center.cx;
    pin.cy = center.cy;
  };
  const togglePin = () => {
    if (pinned.current !== null) {
      releasePin();
      return;
    }
    const ids = new Set(latest.current.selected);
    const center = pinCenter(latest.current, ids);
    if (!center) {
      return;
    }
    pinned.current = { ids, ...center };
    redraw();
  };
  // touch pointers on the field; with two down they pinch (zoom by their spread, pan by their midpoint) and no click or box comes of them
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ from: Cam; d0: number; mx: number; my: number } | null>(null);
  const pinchState = () => {
    const [a, b] = [...touches.current.values()];
    const r = rect()!;
    return { d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top };
  };
  const mini = useRef<HTMLCanvasElement>(null);
  // The panel and footer are laid out in px: scale them with the window height (1 up to 1080 px, 2 at 4K) so they stay readable on big screens.
  const [ui, setUi] = useState(() => Math.min(3, Math.max(1, window.innerHeight / 1080)));
  useEffect(() => {
    const on = () => setUi(Math.min(3, Math.max(1, window.innerHeight / 1080)));
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const [panel, setPanel] = useState(false); // Escape: the command panel
  const [armed, setArmed] = useState<Armed>(null); // Move / Attack / Add of the panel: the next click on the field
  const healthBars = useRef(true);
  const toggleHealthBars = () => {
    healthBars.current = !healthBars.current;
    redraw();
  };
  const [page, setPage] = useState<CardPage>("main"); // the command card's page: the main orders or the group orders
  const [creating, setCreating] = useState(false); // Create group: the next group key stores the selection
  const [held, setHeld] = useState<string | null>(null); // the command card key held down: its button shows pressed
  const [retreatAsk, setRetreatAsk] = useState(false); // Retreat pressed without Shift: Shift + Y confirms (the ask lapses after RETREAT_ASK_MS)
  useEffect(() => {
    if (!retreatAsk) {
      return;
    }
    const id = setTimeout(() => setRetreatAsk(false), RETREAT_ASK_MS);
    return () => clearTimeout(id);
  }, [retreatAsk]);
  // the Battle settings tab: the initial speed and whether the fight opens paused
  useEffect(() => {
    if (preview) {
      return;
    }
    const st = useGame.getState().settings;
    session.command({ type: "speed", factor: speed });
    if (!session.view().deployment) {
      session.command({ type: "pause", paused: st.battleStartPaused });
    } // a deployment phase stays stopped until Start
    setView(session.view());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);
  const done = view.result !== null;
  // The field stays on for LINGER_MS after the fight ends (the last shots land, the last explosions play out), then the outcome dialog shows.
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!done) {
      setOver(false);
      return;
    }
    const id = setTimeout(() => setOver(true), LINGER_MS);
    return () => clearTimeout(id);
  }, [done]);
  // The animation frame loop below drives the sim (the ticks due at this speed each frame); the session keeps pause, so a paused battle just steps nothing.
  const running = useRef({ on: false, speed: 1 });
  running.current = { on: preview || !(over || view.paused), speed };
  const pings = useRef<OrderPing[]>([]); // feedback at the target of a right-click order (battleField pingOf), drawn for PING_MS of real time
  const send = (cmd: Parameters<BattleSession["command"]>[0]) => {
    session.command(cmd);
    setView(session.view());
  };
  const ships = view.ships;
  const faster = (dir: 1 | -1) => {
    const i = SPEEDS.indexOf(speed),
      n = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))];
    setSpeed(n);
    session.command({ type: "speed", factor: n });
  };
  const run = (cmd: ReturnType<typeof orderForShip>) => cmd && send(cmd);
  const setSpeedTo = (f: (typeof SPEEDS)[number]) => {
    setSpeed(f);
    session.command({ type: "speed", factor: f });
  };
  // the speed slider: 0 is Paused (0x), then the SPEEDS; a speed also unpauses, and Space resumes at the last speed
  const speedPos = () => (view.paused ? 0 : SPEEDS.indexOf(speed) + 1);
  const slideSpeed = (pos: number) => {
    const p = Math.max(0, Math.min(SPEEDS.length, pos));
    if (p === 0) {
      send({ type: "pause", paused: true });
      return;
    }
    setSpeedTo(SPEEDS[p - 1]);
    send({ type: "pause", paused: false });
  };
  // the command card: drawn by the panel, run on its keys whether or not the panel is open
  const card = commandCard({ view, healthBars: healthBars.current, toggleHealthBars, pinned: pinned.current !== null, togglePin, send, armed, setArmed, page, setPage, creating, setCreating, speed, setSpeed: setSpeedTo, retreatAsk, setRetreatAsk });
  const rect = () => canvas.current?.getBoundingClientRect() ?? null;
  const proj = (r: { width: number; height: number }) =>
    projection(cam.current ?? home(), r.width, r.height, view.arena);
  // one zoom step (the ship designer's whole steps, battleField stepCam) around a canvas point, the centre by default
  const zoomBy = (dir: 1 | -1, mx?: number, my?: number) => {
    const r = rect();
    if (!r || r.width <= 0) {
      return;
    }
    const v = latest.current;
    cam.current = stepCam(
      proj(r),
      v.fieldScale ?? 1 / 16,
      window.devicePixelRatio || 1,
      dir,
      mx ?? r.width / 2,
      my ?? r.height / 2,
    );
    followPin(latest.current);
    redraw();
  };
  // the zoom slider: log scale from ZMIN (0) to the closest zoom (1), around the field's centre
  const zoomRange = (): { pr: ReturnType<typeof proj>; lo: number; hi: number } | null => {
    const r = rect();
    if (!r || r.width <= 0) {
      return null;
    }
    const pr = proj(r);
    const hi = zoomLimit(pr, latest.current.fieldScale ?? 1 / 16, window.devicePixelRatio || 1);
    return { pr, lo: ZMIN, hi: Math.max(hi, ZMIN * 1.01) };
  };
  const zoomPos = () => {
    const z = zoomRange();
    return z ? Math.min(1, Math.max(0, Math.log(z.pr.cam.zoom / z.lo) / Math.log(z.hi / z.lo))) : 0;
  };
  const zoomToPos = (x: number) => {
    const z = zoomRange();
    if (z) {
      scaleBy((z.lo * Math.pow(z.hi / z.lo, x)) / z.pr.cam.zoom);
    }
  };
  // any zoom factor around a canvas point (the centre by default): a pinch, a trackpad pinch, the zoom slider
  const scaleBy = (factor: number, mx?: number, my?: number) => {
    const r = rect();
    if (!r || r.width <= 0) {
      return;
    }
    cam.current = scaleCam(
      proj(r),
      latest.current.fieldScale ?? 1 / 16,
      window.devicePixelRatio || 1,
      factor,
      mx ?? r.width / 2,
      my ?? r.height / 2,
    );
    followPin(latest.current);
    redraw();
  };
  const lastWheel = useRef(0);
  // the wheel over a footer slider moves it a step per notch
  const sliderWheel = (e: ReactWheelEvent, step: (dir: 1 | -1) => void) => {
    if (!e.deltaY || e.timeStamp - lastWheel.current < 70) {
      return;
    }
    lastWheel.current = e.timeStamp;
    step(e.deltaY < 0 ? 1 : -1);
  };
  // the wheel must be non-passive to stop the page scroll; one step per notch, not per event of a fast wheel (as the ship designer)
  useEffect(() => {
    const el = canvas.current;
    if (!el) {
      return;
    }
    const on = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey) {
        // a trackpad pinch (the browser sends it as a ctrl + wheel): a smooth zoom around the cursor
        scaleBy(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
        return;
      }
      if (e.timeStamp - lastWheel.current < 70) {
        return;
      }
      lastWheel.current = e.timeStamp;
      zoomBy(e.deltaY < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  });
  useEffect(() => {
    if (preview) {
      return;
    }
    const on = (e: KeyboardEvent) => {
      const cell = e.ctrlKey || e.altKey || e.metaKey ? undefined : card[cardKey(e)];
      if (cell) {
        e.preventDefault();
        // the key presses its button (pressed look, the press sound, as the mouse does); the order runs when it is let go
        if (!cell.disabled && !e.repeat) {
          playPress();
          setHeld(cardKey(e));
        }
        return;
      }
      if (e.code === "NumpadAdd" || e.code === "NumpadSubtract") {
        zoomBy(e.code === "NumpadAdd" ? 1 : -1);
      } // the numpad + / - zoom
      else if (e.key === "=" || e.key === "+" || e.key === "-" || e.key === "_") {
        faster(e.key === "=" || e.key === "+" ? 1 : -1);
      } // = / - (with or without Shift, as the native Shift + / Shift -) change the time speed
      else if (e.key === "Home") {
        releasePin();
        cam.current = null;
        redraw();
      } else if (e.key === "Escape") {
        // pressed as the panel's Esc key is; it runs when let go, as the card keys do
        if (!e.repeat) {
          if (panel) {
            playPress();
          }
          setHeld("Escape");
        }
      } else if (e.key === " ") {
        e.preventDefault();
        send(latest.current.deployment ? { type: "start" } : { type: "pause", paused: !latest.current.paused });
      } else if (/^F([1-9]|10)$/.test(e.key)) {
        e.preventDefault();
        const n = Number(e.key.slice(1));
        if (!e.repeat && latest.current.groups?.[n - 1]?.length) {
          send({ type: "selectGroup", slot: n, toggle: e.shiftKey });
        }
      } // native: F1-F10 select a group, Shift toggles it
      // (1 / 2 / 3 speeds and 4..0 groups: the card's number row, above)
      else if (e.ctrlKey && /^[04-9]$/.test(cardKey(e))) {
        const k = cardKey(e),
          n = k === "0" ? 10 : Number(k); // Ctrl + 4..0 stores the selection as group 4..10
        e.preventDefault();
        send({
          type: "createGroup",
          slot: n,
          ships: latest.current.selected,
        });
      } else if (e.ctrlKey && (e.key === "a" || e.key === "A")) {
        e.preventDefault();
        send({ type: "selectKind", kind: "all" });
      }
      // the other panel buttons' hotkeys, off for now (groups and select all keep theirs):
      // else if (e.key === "l" || e.key === "L") {
      //   setArmed("add");
      // } // native: L adds to the selection (the next click)
      // else if (e.key === "x" || e.key === "X" || e.key === "Backspace") {
      //   send({ type: "select", ships: [] });
      // }
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const r = rect();
        if (r && r.width > 0) {
          const d = 60;
          releasePin();
          cam.current = pan(
            cam.current ?? home(),
            proj(r).scale,
            panStep(e.key, "ArrowLeft", "ArrowRight", d),
            panStep(e.key, "ArrowUp", "ArrowDown", d),
          );
        }
      }
    };
    // letting the held key go runs its order (Shift as at the release), if it is still there and enabled; losing the window's focus
    // lets the button go without running it, as no keyup comes then
    const up = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (held !== "Escape") {
          return;
        }
        setHeld(null);
        // back out of the card's group orders or Create group first, then toggle the panel
        if (page !== "main" || creating) {
          setPage("main");
          setCreating(false);
          return;
        }
        if (retreatAsk) {
          setRetreatAsk(false);
          return;
        }
        setPanel((p) => !p);
        setArmed(null);
        return;
      }
      const k = cardKey(e);
      if (held !== k) {
        return;
      }
      setHeld(null);
      const cell = card[k];
      if (cell && !cell.disabled) {
        cell.run(e.shiftKey);
      }
    };
    const blur = () => setHeld(null);
    window.addEventListener("keydown", on);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", on);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  });
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      if (touches.current.size >= 2) {
        drag.current = null;
        box.current = null;
        if (touches.current.size === 2 && rect()) {
          const p = pinchState();
          pinch.current = { from: cam.current ?? home(), d0: p.d, mx: p.mx, my: p.my };
        }
        return;
      }
    }
    const r = rect();
    if (e.button > 2 || !r || r.width <= 0) {
      return;
    }
    if (e.button === 1) {
      e.preventDefault();
    }
    const from = cam.current ?? home();
    const v = latest.current;
    const hit =
      e.button === 1 ? null : shipAt(v, projection(from, r.width, r.height, v.arena), e.clientX - r.left, e.clientY - r.top);
    drag.current = {
      pointerId: e.pointerId,
      button: e.button,
      x: e.clientX,
      y: e.clientY,
      from,
      hit: hit?.id ?? null,
      armed: e.button === 0 ? armed : null,
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pc = pinch.current,
        r = rect();
      if (pc && touches.current.size >= 2 && r && r.width > 0) {
        const p = pinchState();
        const fs = latest.current.fieldScale ?? 1 / 16,
          dpr = window.devicePixelRatio || 1;
        const zoomed = scaleCam(projection(pc.from, r.width, r.height, view.arena), fs, dpr, p.d / pc.d0, pc.mx, pc.my);
        if (Math.hypot(p.mx - pc.mx, p.my - pc.my) >= 4) {
          releasePin();
        }
        cam.current = pan(zoomed, projection(zoomed, r.width, r.height, view.arena).scale, p.mx - pc.mx, p.my - pc.my);
        followPin(latest.current);
        redraw();
        return;
      }
    }
    const d = drag.current,
      r = rect();
    if (!d || !r || d.pointerId !== e.pointerId) {
      return;
    }
    // Right-click orders, armed orders and presses on ships are clicks at the pressed point.
    // Only a left drag from empty space starts a selection box.
    if (d.button === 2 || (d.button === 0 && (d.hit !== null || d.armed))) {
      return;
    }
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) {
      return;
    } // a small wobble stays a click
    d.moved = true;
    if (d.button === 0) {
      box.current = {
        x0: d.x - r.left,
        y0: d.y - r.top,
        x1: e.clientX - r.left,
        y1: e.clientY - r.top,
      };
    } else if (d.button === 1) {
      releasePin();
      const p = projection(d.from, r.width, r.height, view.arena);
      cam.current = pan(d.from, p.scale, dx, dy);
    }
  };
  const endTouch = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) {
      pinch.current = null;
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const view = latest.current; // the field as drawn now, not as the HUD last rendered
    endTouch(e);
    const d = drag.current,
      r = rect();
    if (!d || d.pointerId !== e.pointerId) {
      return;
    }
    drag.current = null;
    box.current = null;
    if (!r || r.width <= 0 || d.button === 1) {
      return;
    }
    if (d.button === 0 && d.armed !== armed) {
      return; // the armed command was changed or cancelled while the pointer was held
    }
    if (d.button === 0 && d.moved) {
      const ids = shipsInBox(view, proj(r), d.x - r.left, d.y - r.top, e.clientX - r.left, e.clientY - r.top);
      if (ids.length || (!e.shiftKey && view.selected.length)) {
        send({
          type: "select",
          ships: e.shiftKey ? [...new Set([...view.selected, ...ids])] : ids,
        }); // a box over no ship clears the selection
      }
      return;
    }
    // Resolve the ship pressed against the current view: it may have moved or left the field while held.
    const hit = view.ships.find((s) => s.id === d.hit && s.action !== "destroyed" && !s.docked && !s.retreated) ?? null;
    const p = projection(d.from, r.width, r.height, view.arena);
    const sx = d.x - r.left,
      sy = d.y - r.top;
    if (d.hit !== null && !hit && d.armed !== "move") {
      return;
    }
    if (d.button === 2) {
      const c = rightClick(view, p, sx, sy, hit);
      if (c) {
        send(c);
        const ping = pingOf(c, performance.now());
        if (ping) {
          pings.current = [...livePings(pings.current, ping.t0), ping];
        }
      }
      return;
    }
    if (e.ctrlKey) {
      if (hit && view.selected.includes(hit.id)) {
        send({
          type: "select",
          ships: view.selected.filter((id) => id !== hit.id),
        });
        return;
      }
    } // native: Ctrl+click removes a ship from the selection
    if (d.armed) {
      const a = orderForArmedClick(view, p, sx, sy, d.armed, hit);
      setArmed(null);
      run(a);
      return;
    }
    run(orderForClick(view, p, sx, sy, e.shiftKey, hit));
  };
  // the minimap: a click or drag recentres the camera on that arena point
  const miniTo = (e: React.PointerEvent) => {
    const m = mini.current?.getBoundingClientRect();
    if (!m || m.width <= 0) {
      return;
    }
    const p = minimapToWorld(view.arena, m.width, m.height, e.clientX - m.left, e.clientY - m.top);
    releasePin();
    cam.current = { ...(cam.current ?? home()), cx: p.x, cy: p.y };
  };
  // requestAnimationFrame loop: steps the sim by the ticks due since the last frame (TICK_MS each at speed 1), then draws the field;
  // the backing store follows the box size times devicePixelRatio; no 2D context (happy-dom) just skips drawing.
  useEffect(() => {
    let painted: unknown[] = [];
    let raf = 0,
      last = performance.now(),
      due = 0, // ticks owed, a fraction carried to the next frame
      tickCost = 0.1, // ms the sim takes a tick, measured
      hudAt = 0,
      ended = latest.current.result !== null;
    const frame = () => {
      const now = performance.now(),
        dt = Math.min(MAX_FRAME_MS, Math.max(0, now - last));
      last = now;
      const run = running.current;
      if (run.on) {
        due += (dt * run.speed) / TICK_MS;
        let n = Math.floor(due);
        if (n > 0) {
          due -= n;
          const fit = Math.max(1, Math.floor(STEP_BUDGET_MS / tickCost));
          if (n > fit) {
            n = fit; // over budget: the ticks left are dropped, not owed
            due = 0;
          }
          latest.current = radarView(session.step(n));
          followPin(latest.current);
          tickCost = tickCost * 0.8 + ((performance.now() - now) / n) * 0.2; // ms a tick, smoothed
          // at once when the fight ends or the session pauses itself, else every HUD_MS
          if (now - hudAt >= HUD_MS || (latest.current.result !== null) !== ended || latest.current.paused) {
            ended = latest.current.result !== null;
            hudAt = now;
            setHud(latest.current);
          }
        }
      } else {
        due = 0;
      }
      const c = canvas.current,
        ctx = c?.getContext("2d");
      if (c && ctx) {
        const dpr = window.devicePixelRatio || 1,
          w = c.clientWidth,
          h = c.clientHeight;
        if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
          c.width = Math.round(w * dpr);
          c.height = Math.round(h * dpr);
        }
        const shown = latest.current;
        const pr = projection(cam.current ?? home(), w, h, shown.arena);
        if (!preview) {
          const fs = shown.fieldScale ?? 1 / 16;
          for (const s of shown.sounds ?? []) {
            mixer.current!.start(pr, fs, s); // 0046a380
          }
          shown.sounds = undefined; // played once, also when the next frame steps no tick
          mixer.current!.follow(pr, fs); // 0046a5f0, every frame
        }
        const mc = mini.current,
          mw = mc?.clientWidth ?? 0,
          mh = mc?.clientHeight ?? 0;
        const { battleShowProjectiles: projectiles, battleShowOrders: orders } = useGame.getState().settings;
        // Views, cameras and selection boxes are replaced on change. Paint once more when the last ping expires.
        if (pings.current.length) {
          pings.current = livePings(pings.current, now);
        }
        const inputs = [
          shown, cam.current, zoom0.current, w, h, dpr, mc, mw, mh, box.current,
          healthBars.current, projectiles, orders, spriteRevision, pings.current.length > 0,
        ];
        if (pings.current.length || inputs.some((value, i) => value !== painted[i])) {
          painted = inputs;
          const mctx = mc?.getContext("2d");
          if (mc && mctx) {
            if (mc.width !== Math.round(mw * dpr) || mc.height !== Math.round(mh * dpr)) {
              mc.width = Math.round(mw * dpr);
              mc.height = Math.round(mh * dpr);
            }
            drawMinimap(mctx, shown, pr, mw, mh, dpr);
          }
          drawField(ctx, shown, pr, dpr, box.current, {
            sprite: spriteOf,
            healthBars: healthBars.current,
            projectiles,
            orders,
            pings: pings.current,
            now,
          });
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [session]);
  const raceColor = useGame((g) => raceByName(g.playerRace)?.color); // the hotkey keys and the sliders take the player's race colour
  const bars = strengthBars({ ...view, ships: view.roster }),
    pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
  let survivor: string | undefined;
  if (!bars.enemy) {
    survivor = bars.own ? "player" : "none";
  } else if (!bars.own) {
    survivor = "enemy";
  }
  return (
    <div
      className={`battle${preview ? " battle--preview" : ""}`}
      data-testid={preview ? "battle-preview" : "battle"}
      style={{ "--ui": ui, ...(raceColor && { "--race": raceColor }) } as React.CSSProperties}
    >
      {!preview && (
        <div
          className="battle__top"
          data-survivor={survivor}
          // the star name's blue-to-red split sits at your share of the two bars' total
          style={{ "--own": pct(bars.own + bars.enemy > 0 ? bars.own / (bars.own + bars.enemy) : 0.5) } as React.CSSProperties}
        >
          <div className="battle__bars" data-testid="battle-bars">
            {/* fleet strength: blue = yours, red = the opponent's; the selected ships of each side are highlighted on its own bar (light blue / yellow) */}
            {(() => {
              const b = bars;
              return (["own", "enemy"] as const).map((k) => (
                <span
                  key={k}
                  className={`battle__bar battle__bar--${k}`}
                  data-testid={`bar-${k}`}
                  style={{ "--w": pct(b[k]) } as React.CSSProperties}
                >
                  <span
                    className="battle__bar-sel"
                    data-testid={`bar-${k}-selected`}
                    style={{ "--w": pct(b[k] > 0 ? b[`${k}Sel`] / b[k] : 0) } as React.CSSProperties}
                  />
                </span>
              ));
            })()}
          </div>
          <Text size={20} bold className="battle__star-name">
            {t("Battle at {0}").replace("{0}", t(view.starName))}
          </Text>
          {/* time until the fight times out (20 minutes in all, or 5 without damage) */}
          <Text size={16}>
            {clockOf(view.timeLeft ?? 0)}
          </Text>
        </div>
      )}
      <div className="battle__stage">
        <Starfield /> {/* the star map's sky, drawn once per size on its own canvas under the field */}
        <canvas
          ref={canvas}
          className="battle__field"
          data-testid="battle-field"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={(e) => {
            endTouch(e);
            if (drag.current?.pointerId === e.pointerId) {
              drag.current = null;
              box.current = null;
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
      {/* over the field, the top bar and the footer (outside the stage's stacking context) */}
      {!preview && (
        <canvas
          ref={mini}
          className="battle__minimap"
          data-testid="battle-minimap"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            miniTo(e);
          }}
          onPointerMove={(e) => e.buttons & 1 && miniTo(e)}
        />
      )}
      {!preview && !panel && !done && (
        <div className="battle__orders">
          <PlateButton w={96} h={32} ariaLabel={t("Orders")} onPress={() => setPanel(true)}>
            {t("Orders")}
          </PlateButton>
        </div>
      )}
      {!preview && panel && (
        <BattlePanel view={view} send={send} card={card} held={held} onClose={() => setPanel(false)} />
      )}
      {!preview && view.deployment && !done && (
        <div className="battle__banner battle__banner--deploy" data-testid="battle-deploy-banner">
          <div>{t("You can position your ships before the battle begins")}</div>
          <div className="battle__banner-hint">
            {t("Deployment: right-click inside the highlighted half to place the selected ships, then press Start")}
          </div>
        </div>
      )}
      {!preview && (
        <div className="battle__footer">
          {retreatAsk && (
            <div className="battle__footer-ask" role="status" data-testid="battle-retreat-ask">
              <Text size={16}>{t(RETREAT_CONFIRM_MSG)}</Text>
            </div>
          )}
          {view.deployment && (
            <PlateButton w={96} h={34} onPress={() => send({ type: "start" })}>
              {t("Start")}
            </PlateButton>
          )}
          <label className="battle__slider" onWheel={(e) => sliderWheel(e, (dir) => slideSpeed(speedPos() + dir))}>
            <Text size={16}>{t("Speed")}</Text>
            <input
              type="range"
              min={0}
              max={SPEEDS.length}
              step={1}
              value={speedPos()}
              aria-label={t("Speed")}
              onChange={(e) => slideSpeed(Number(e.target.value))}
            />
            <Text size={16}>{view.paused ? t("Paused") : `x${speed}`}</Text>
          </label>
          <label className="battle__slider" onWheel={(e) => sliderWheel(e, zoomBy)}>
            <Text size={16}>{t("Zoom")}</Text>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={zoomPos()}
              aria-label={t("Zoom")}
              onChange={(e) => zoomToPos(Number(e.target.value))}
            />
            <Text size={16}>{`${Math.round((cam.current ?? home()).zoom * 100)}%`}</Text>
          </label>
          {([
            ["soundPercent", "Sound volume", soundPercent],
            ["musicPercent", "Music volume", musicPercent],
          ] as const).map(([key, label, value]) => (
            <label
              key={key}
              className="battle__slider"
              onWheel={(e) => sliderWheel(e, (dir) => game.setSetting(key, Math.max(0, Math.min(100, value + dir))))}
            >
              <Text size={16}>{t(label)}</Text>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={value}
                aria-label={t(label)}
                onChange={(e) => game.setSetting(key, Number(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key.startsWith("Arrow") || e.key === "Home") {
                    e.stopPropagation();
                  }
                }}
              />
              <Text size={16}>{`${value}%`}</Text>
            </label>
          ))}
        </div>
      )}
      {!preview && over && view.result && (
        <BattleReport view={view} result={view.result} onContinue={() => onFinish(view.result!)} />
      )}
    </div>
  );
};
