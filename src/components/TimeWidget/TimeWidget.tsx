import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import "./TimeWidget.css";
import { useT } from "../../lib/i18n";
import { game, useGame } from "../../app/store";

const STEPS = 8; // native speed table: 8 steps, 0 slowest
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// "2177-01-01" -> { day: "1", month: "January", year: "2177" } (month name by language); anything else is returned whole as the day
export const dateParts = (iso: string, t: (s: string) => string): { day: string; month: string; year: string } => {
  const m = /^(\d+)-(\d+)-(\d+)$/.exec(iso);
  return m && MONTHS[+m[2] - 1]
    ? { day: String(+m[3]), month: t(MONTHS[+m[2] - 1]), year: String(+m[1]) }
    : { day: iso, month: "", year: "" };
};

// "2177-01-01" -> "1 January 2177" (month name by language); anything else is shown as is
export const longDate = (iso: string, t: (s: string) => string): string => {
  const m = /^(\d+)-(\d+)-(\d+)$/.exec(iso);
  return m && MONTHS[+m[2] - 1] ? `${+m[3]} ${t(MONTHS[+m[2] - 1])} ${+m[1]}` : iso;
};

// Clock of the star map's right column on the native STARTIME / STARPAUS plate (240x85): the title shows PAUSED (click toggles pause)
// or the speed, the slider below it picks one of the 8 native speeds (drag the knob or click - / +), the date is under it.
// Props override the store (tests / previews).
export const TimeWidget = ({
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
    date = dateProp ?? sd;
  const setPaused = onPause ?? game.setPaused,
    setSpeed = onSpeed ?? game.setSpeed;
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
        <span className="timew__day">{dateParts(date, t).day}</span>
        <span className="timew__month">{dateParts(date, t).month}</span>
        <span className="timew__year">{dateParts(date, t).year}</span>
      </div>
    </div>
  );
};
