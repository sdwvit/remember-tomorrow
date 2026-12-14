import { useEffect, useState } from "react";
import { loadTech } from "../../../game/tech";
import { journalText } from "../journalText";
import "./Journal.css";
import { Text } from "../../../ui/Text";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../lib/i18n";
import { useGame, game } from "../../../app/store";

// The message journal (native EventsMonitor): every event the game posted, newest first; a click on an entry with a star or a fleet goes to it on the star map.
// Plain placeholder layout. Key J toggles it on the star map.
export const Journal = () => {
  const open = useGame((g) => g.journalOpen);
  const events = useGame((g) => g.events);
  const screen = useGame((g) => g.screen);
  const pausedBy = useGame((g) => g.pausedByEvent);
  const t = useT();
  const lang = useGame((g) => g.settings.language);
  const [tech, setTech] = useState<Awaited<ReturnType<typeof loadTech>>>();
  useEffect(() => {
    if (open && !tech) {
      let live = true;
      loadTech()
        .then((d) => live && setTech(d))
        .catch(() => {});
      return () => {
        live = false;
      };
    }
  }, [open, tech]);
  // kind 0 (research) carries the tech id, the name is looked up here in the UI language (the game's names are Russian)
  const textOf = (e: { kind: number; args: string[]; text: string }) => {
    const entry = e.kind === 0 ? tech?.techs.find((x) => x.id === e.args[0]) : undefined;
    if (e.kind !== 0) {
      return journalText(lang, t, e);
    }
    if (!entry || !tech) {
      return e.text;
    }
    return `${t("New research")}: ${t(entry.name)}`;
  };
  useEffect(() => {
    if (pausedBy !== null) {
      game.openJournal();
    }
  }, [pausedBy]); // an event of a pause-enabled kind stopped the game
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (open && e.key === "Escape") {
        e.stopImmediatePropagation();
        game.closeJournal();
      } else if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        (e.key === "j" || e.key === "J") &&
        screen === "starmap" &&
        !useGame.getState().settingsOpen
      ) {
        if (open) {
          game.closeJournal();
        } else {
          game.openJournal();
        }
      }
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [open, screen]);
  if (!open) {
    return null;
  }
  const rows = [...events].reverse();
  return (
    <div className="journal" role="dialog" onClick={game.closeJournal}>
      <div className="journal__panel" onClick={(e) => e.stopPropagation()}>
        <Text size={22} bold>
          {t("Message journal")}
        </Text>
        <ul className="journal__list">
          {rows.length === 0 && (
            <li>
              <Text size={14}>{t("No messages")}</Text>
            </li>
          )}
          {rows.map((e) => {
            const go = e.starId !== undefined || e.fleetId !== undefined;
            return (
              <li
                key={e.id}
                className={`journal__row${go ? " journal__row--go" : ""}${e.read ? "" : " journal__row--new"}`}
                onClick={() => game.openEvent(e)}
              >
                <Text
                  size={13}
                >{`${e.date.year}-${String(e.date.month).padStart(2, "0")}-${String(e.date.day).padStart(2, "0")}`}</Text>
                <Text size={15}>{textOf(e)}</Text>
              </li>
            );
          })}
        </ul>
        <PlateButton h={40} onPress={game.closeJournal}>
          {t("Close")}
        </PlateButton>
      </div>
    </div>
  );
};
