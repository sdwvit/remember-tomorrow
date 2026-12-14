import { useEffect } from "react";
import "./GameClock.css";
import { useT } from "../../lib/i18n";
import { dateParts } from "../TimeWidget/TimeWidget";
import { game, useGame } from "../../app/store";

// The game date as a readout; a click pauses and resumes the clock. One component for every in-game screen: the Economy screen puts it in its
// own time plate, Screen.tsx floats it in the corner of the screens without a clock of their own (the star map has the full TimeWidget).
export const GameClock = ({ spaceToggles = false }: { spaceToggles?: boolean }) => {
  const t = useT();
  const date = useGame((g) => g.date);
  const paused = useGame((g) => g.paused);
  // The screens that handle Space themselves (star map, economy) leave this off, so the clock is not toggled twice.
  useEffect(() => {
    if (!spaceToggles) {
      return;
    }
    const on = (e: KeyboardEvent) => {
      if (
        e.key !== " " ||
        e.repeat ||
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
    >
      <time dateTime={date} className="gameclock__date">
        <span className="gameclock__day">{parts.day}</span>
        <span className="gameclock__month">{parts.month}</span>
        <span className="gameclock__year">{parts.year}</span>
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
