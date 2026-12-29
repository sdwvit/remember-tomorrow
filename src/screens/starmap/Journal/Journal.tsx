import { useEffect, useRef, useState } from "react";
import { TEMPORAL, temporalDiscovery } from "../../../game/engine/research";
import { loadTech } from "../../../game/tech/tech";
import { journalText } from "./journalText";
import "./Journal.css";
import { Text } from "../../../components/Text/Text";
import { useT } from "../../../i18n/i18n";
import { useGame, game } from "../../../app/state/store";

// The message journal (native EventsMonitor): every event the game posted, oldest first, new ones at the bottom, the list scrolls (about 10 rows visible); a click on an entry with a star or a fleet goes to it on the star map.
// Plain placeholder layout. Key J toggles it on the star map.
export const Journal = () => {
  const open = useGame((g) => g.journalOpen);
  const playerRace = useGame((g) => g.playerRace);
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
    // Older saves still carry the original points and funding message.
    if (e.kind === 0 && e.args[0] === TEMPORAL && playerRace) {
      return temporalDiscovery(playerRace);
    }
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
  const newest = events.length ? events[events.length - 1].id : -1;
  const seen = useRef(newest);
  useEffect(() => {
    if (newest > seen.current) {
      game.openJournal(); // any new notification opens the journal
    }
    seen.current = newest;
  }, [newest]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (useGame.getState().battle) {
        return;
      } // the battle screen owns the keys
      if (open && screen === "starmap" && e.key === "Escape") {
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
  const listRef = useRef<HTMLUListElement>(null);
  const shown = open && screen === "starmap";
  useEffect(() => {
    if (shown && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight; // keep the newest entry in view
    }
  }, [shown, events.length]);
  if (!shown) {
    return null; // off the star map it is hidden, journalOpen is kept so it is back on return
  }
  const rows = events;
  return (
    <div className="journal" role="dialog">
      <div className="journal__panel">
        <Text size={16} bold>
          {t("Message journal")}
        </Text>
        <ul className="journal__list" ref={listRef}>
          {rows.length === 0 && (
            <li>
              <Text size={12}>{t("No messages")}</Text>
            </li>
          )}
          {rows.map((e) => {
            const go = e.starId !== undefined || e.fleetId !== undefined || e.kind === 0;
            return (
              <li
                key={e.id}
                className={`journal__row${go ? " journal__row--go" : ""}${e.read ? "" : " journal__row--new"}`}
                onClick={() => {
                  game.openEvent(e);
                  game.toggleJournal(); // a click on an entry also toggles the journal (closes it)
                }}
              >
                <Text
                  size={12}
                >{`${e.date.year}-${String(e.date.month).padStart(2, "0")}-${String(e.date.day).padStart(2, "0")}`}</Text>
                <Text shrink className="journal__message" size={12}>
                  {textOf(e)}
                </Text>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
