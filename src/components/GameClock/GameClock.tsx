import { useSpeedShortcuts } from "./useSpeedShortcuts";
import { useEffect } from "react";
import "./GameClock.css";
import { useT } from "../../i18n/i18n";
import { dateParts } from "../../i18n/dateParts";
import { game, useGame } from "../../app/state/store";
import { stepsPerSecond } from "../../game/engine/types";

// The game date as a readout; a click pauses and resumes the clock. One component for every in-game screen: the Economy screen puts it in its
// own time plate, Screen.tsx floats it in the corner of the screens without a clock of their own (the star map has its own StarMapClock).
export const GameClock = ({ spaceToggles = false }: { spaceToggles?: boolean }) => {
  useSpeedShortcuts(game.setSpeed);
  const t = useT();
  const date = useGame((g) => g.date);
  const paused = useGame((g) => g.paused);
  const step = useGame((g) => g.speedStep);
  // The screens that handle Space themselves (star map, economy) leave this off, so the clock is not toggled twice.
  useEffect(() => {
    if (!spaceToggles) {
      return;
    }
    const on = (e: KeyboardEvent) => {
      if (
        e.key !== " " ||
        e.repeat ||
        useGame.getState().battle || // the battle screen owns the keys

        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      e.preventDefault();
      game.setPaused(!useGame.getState().paused);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [spaceToggles]);
  const parts = dateParts(date, t);
  return (
    <button
      type="button"
      className={`gameclock${paused ? " is-paused" : ""}`}
      title={t(paused ? "Resume (Space)" : "Pause (Space)")}
      onClick={() => game.setPaused(!paused)}
      onWheel={(e) => {
        if (e.deltaY) {
          game.setSpeed(step + (e.deltaY < 0 ? 1 : -1));
        }
      }}
    >
      <time dateTime={date} className="gameclock__date">
        <span className="gameclock__day">{parts.day}</span>
        <span className="gameclock__month">{parts.month}</span>
        <span className="gameclock__year">{parts.year}</span>
        <span className="gameclock__speed" title={t("Speed")}>
          ({+(stepsPerSecond(step) / 10).toFixed(2)} {t("mo/s")})
        </span>
      </time>
    </button>
  );
};

/** The clock in the top-right corner of a screen (Screen.tsx mounts it for the screens that have none of their own). */
export const FloatingGameClock = () => (
  <div className="gameclock-float">
    <GameClock spaceToggles />
  </div>
);
