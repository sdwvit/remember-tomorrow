import { useSpeedShortcuts } from "../../../components/GameClock/useSpeedShortcuts";
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import "./StarMapClock.css";
import { dateParts } from "../../../i18n/dateParts";
import { useT } from "../../../i18n/i18n";
import { game, useGame } from "../../../app/state/store";

const STEPS = 8; // native speed table: 8 steps, 0 slowest

// Clock of the star map's right column on the native STARTIME / STARPAUS plate (240x85): the title shows PAUSED (click toggles pause)
// or the speed, the slider below it picks one of the 8 native speeds (drag the knob or click - / +), the date is under it.
// Props override the store (tests / previews).
export const StarMapClock = ({
  paused: pausedProp,
  speed: speedProp,
  date: dateProp,
  onPause,
  onSpeed,
}: {
  paused?: boolean;
  speed?: number;
  date?: string;
  onPause?: (p: boolean) => void;
  onSpeed?: (step: number) => void;
}) => {
  const t = useT();
  const sp = useGame((g) => g.paused),
    ss = useGame((g) => g.speedStep),
    sd = useGame((g) => g.date);
  const paused = pausedProp ?? sp,
    step = speedProp ?? ss,
    date = dateProp ?? (sd || "2030-01-01");
  const setPaused = onPause ?? game.setPaused,
    setSpeed = onSpeed ?? game.setSpeed;
  useSpeedShortcuts(setSpeed);
  const parts = dateParts(date, t);
  const track = useRef<HTMLDivElement>(null);
  const at = (e: PointerEvent) => {
    const r = track.current!.getBoundingClientRect();
    setSpeed(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (STEPS - 1)));
  };
  const key = (e: KeyboardEvent) => {
    let d = 0;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      d = 1;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      d = -1;
    }
    if (d) {
      e.preventDefault();
      setSpeed(Math.min(STEPS - 1, Math.max(0, step + d)));
    }
  };
  // Wheel over the widget: up is faster, down is slower.
  const wheel = (e: WheelEvent) => {
    if (e.deltaY) {
      setSpeed(Math.min(STEPS - 1, Math.max(0, step + (e.deltaY < 0 ? 1 : -1))));
    }
  };
  return (
    <div className={`timew${paused ? " is-paused" : ""}`} onWheel={wheel}>
      <button
        type="button"
        className="timew__title"
        title={t(paused ? "Resume (Space)" : "Pause (Space)")}
        onClick={() => setPaused(!paused)}
      >
        {paused ? t("PAUSED") : t("TIME")}
      </button>
      <button
        type="button"
        className="timew__step"
        title={t("Slower")}
        aria-label={t("Slower")}
        onClick={() => setSpeed(Math.max(0, step - 1))}
      >
        -
      </button>
      <div
        ref={track}
        className="timew__track"
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={STEPS - 1}
        aria-valuenow={step}
        aria-label={t("Speed")}
        onKeyDown={key}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          at(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons) {
            at(e);
          }
        }}
      >
        {Array.from({ length: STEPS }, (_, i) => (
          <i key={i} className="timew__tick" style={{ "--i": i } as CSSProperties} />
        ))}
        <b className="timew__knob" style={{ "--i": step } as CSSProperties} />
      </div>
      <button
        type="button"
        className="timew__step"
        title={t("Faster")}
        aria-label={t("Faster")}
        onClick={() => setSpeed(Math.min(STEPS - 1, step + 1))}
      >
        +
      </button>
      <div className="timew__date">
        <span className="timew__day">{parts.day}</span>
        <span className="timew__month">{parts.month}</span>
        <span className="timew__year">{parts.year}</span>
      </div>
    </div>
  );
};
