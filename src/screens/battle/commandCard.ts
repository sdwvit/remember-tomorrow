import type { BattleCommand, BattleFormation, BattleView } from "../../engine/battle/types";
import { ownSelected, type Armed } from "./battleField";

// The battle command card (modern RTS grid hotkeys): four keyboard rows, each cell's key is its hotkey. The panel draws it; BattleScreen runs a
// cell on its key (by the physical key, e.code, so any keyboard layout works), whether or not the panel is open.
export const CARD_ROWS = ["1234567890", "QWERTY", "ASDFGH", "ZXCVBN"] as const;
export type CardPage = "main" | "group";
/** hint: the tooltip while disabled, saying why (the label stays on the key); about: the tooltip while enabled, saying what the key does (default: the label) */
export type CardCell = { label: string; run: (shift: boolean) => void; disabled?: boolean; selected?: boolean; hint?: string; about?: string } | null;
export type Card = Record<string, CardCell>;

const FORMATIONS: [BattleFormation, string][] = [
  ["front", "Front"],
  ["scatter", "Scatter"],
  ["phalanx", "Phalanx"],
  ["hammer", "Hammer"],
  ["wedge", "Wedge"],
  ["reinforcedPhalanx", "Reinforced phalanx"],
  ["tripleHammer", "Triple hammer"],
];
type Ship = BattleView["ships"][number];
/** Each autonomy mode's label and the one the key switches to. */
const AUTONOMY_MODES: Record<NonNullable<Ship["autonomy"]>, [string, NonNullable<Ship["autonomy"]>]> = {
  independent: ["Act independently", "on-command"],
  "on-command": ["Act on command", "independent"],
};
/** Each missile policy's label and the one the key switches to. */
const MISSILE_MODES: Record<NonNullable<Ship["missiles"]>, [string, NonNullable<Ship["missiles"]>]> = {
  allow: ["Missiles allowed", "allow-one"],
  "allow-one": ["One missile allowed", "forbid"],
  forbid: ["Missiles forbidden", "allow"],
};
const SPEED_KEYS = [1, 4, 16] as const; // 1 / 2 / 3
/** The Retreat key's label and the footer's message while it waits for Shift + Y. */
export const RETREAT_CONFIRM = "Shift + Y to confirm";
export const RETREAT_CONFIRM_MSG = "Press Shift + Y to confirm the retreat";

/** The key of a keydown on the card ("Q", "4"), "" when none: the physical key, or e.key where the event has no code (tests). */
export const cardKey = (e: { code?: string; key: string }) => {
  const c = e.code ?? "";
  if (c.startsWith("Key")) {
    return c.slice(3);
  }
  if (c.startsWith("Digit")) {
    return c.slice(5);
  }
  return c ? "" : e.key.toUpperCase();
};

export const commandCard = (o: {
  view: BattleView;
  send: (c: BattleCommand) => void;
  armed: Armed;
  setArmed: (a: Armed) => void;
  page: CardPage;
  setPage: (p: CardPage) => void;
  creating: boolean;
  setCreating: (c: boolean) => void;
  speed: number;
  setSpeed: (f: (typeof SPEED_KEYS)[number]) => void;
  /** Retreat was pressed without Shift: the key and the footer ask for Shift + Y to confirm */
  retreatAsk: boolean;
  setRetreatAsk: (a: boolean) => void;
}): Card => {
  const { view, send, armed } = o;
  const sel = ownSelected(view), // orders go to the player's selected ships
    none = !sel.length,
    groups = view.groups ?? [];
  const cmd = (label: string, c: BattleCommand, needsSel = true, about?: string): CardCell => ({
    label,
    about,
    run: () => send(c),
    disabled: needsSel && none,
  });
  const formation = (i: number): CardCell => {
    const [f, label] = FORMATIONS[i];
    return cmd(label, { type: "formation", ships: sel, formation: f });
  };
  const card: Card = {};
  // number row: the speeds, then groups 4..10 (0 = 10); Create group (C) arms them to store the selection
  SPEED_KEYS.forEach((f, i) => {
    card[`${i + 1}`] = { label: `x${f}`, run: () => o.setSpeed(f), selected: o.speed === f };
  });
  for (let n = 4; n <= 10; n++) {
    const made = !!groups[n - 1]?.length;
    card[`${n % 10}`] = {
      label: made ? `${groups[n - 1].length}` : "",
      run: (shift) => {
        if (o.creating) {
          send({ type: "createGroup", slot: n, ships: sel });
          o.setCreating(false);
        } else if (made) {
          send({ type: "selectGroup", slot: n, add: shift });
        }
      },
      selected: made,
      disabled: !o.creating && !made,
    };
  }
  if (o.page === "group") {
    "QWERT".split("").forEach((k, i) => (card[k] = formation(i)));
    card.A = formation(5);
    card.S = formation(6);
    card.Z = cmd("Match speed", { type: "matchSpeed", ships: sel });
    card.X = cmd("Normal speed", { type: "normalSpeed", ships: sel });
    card.N = { label: "Back", run: () => o.setPage("main") };
    return card;
  }
  card.Q = cmd("Hold & fight", { type: "hold", ships: sel }, true, "Stop here, turn to the nearest enemy and fire at it. The next order lifts it.");
  card.W = cmd(
    "Wait for orders",
    { type: "wait", ships: sel },
    true,
    "Stop here and act only on your orders from now on: fire at what comes into the guns' arcs, never turn or chase on its own.",
  );
  card.E = {
    label: "Escort", // fighters only (rt-w1)
    run: () => o.setArmed(armed === "escort" ? null : "escort"),
    selected: armed === "escort",
    disabled: !view.ships.some((x) => sel.includes(x.id) && x.hullClass === "fighter"),
  };
  // only with a selected fighter (or a selected carrier's fighter) out on the field whose carrier is still there to take it: each fighter keeps its own slot
  const live = (x: BattleView["ships"][number]) => x.side === "player" && !x.retreated && x.action !== "destroyed";
  const small = view.ships.filter((x) => live(x) && x.carrierId !== null && (sel.includes(x.id) || sel.includes(x.carrierId)));
  const out = small.filter((x) => !x.docked);
  const homing = out.some((x) => view.ships.some((c) => c.id === x.carrierId && live(c) && !c.docked));
  card.R = {
    label: "To hangars",
    run: () => send({ type: "toHangars", ships: sel }),
    disabled: !homing,
    hint: none
      ? "Select your fighters to send them back to their hangars"
      : !small.length
        ? "No fighters among the selected ships"
        : !out.length
          ? "The selected fighters are already in their hangars"
          : "No hangar left for the selected fighters: their carriers are gone",
  };
  // only with a selected carrier (or docked fighter) that still has a fighter in its hangar
  const hangared = view.ships.some(
    (x) => x.side === "player" && x.docked && !x.retreated && x.action !== "destroyed" && x.carrierId !== null && (sel.includes(x.id) || sel.includes(x.carrierId)),
  );
  card.T = {
    label: "Launch fighters",
    run: () => send({ type: "launchFighters", ships: sel }),
    disabled: !hangared,
    hint: none ? "Select your carriers to launch their fighters" : "No fighters in the selected ships' hangars",
  };
  card.Y = {
    // a retreat cannot be undone: a plain Y (or click) only asks, Shift + Y (Shift + click) confirms
    label: o.retreatAsk ? RETREAT_CONFIRM : "Retreat",
    run: (shift) => {
      if (shift) {
        o.setRetreatAsk(false);
        send({ type: "retreat", ships: sel });
      } else {
        o.setRetreatAsk(true);
      }
    },
    selected: o.retreatAsk,
    disabled: none || !view.canRetreat || view.result !== null,
    hint: !view.canRetreat ? "No retreat: no star link your ships can jump back along" : none ? "Select your ships to retreat" : undefined,
  };
  // one key each toggles the autonomy and cycles the missile policy; the label shows the first selected ship's mode
  // (a ship on "one missile" turns to "forbidden" once it has fired it, sim)
  const first = view.ships.find((x) => sel.includes(x.id));
  const toggle = (label: string, nextLabel: string, c: BattleCommand, hint: string): CardCell => ({
    label,
    about: `${label}. Press to switch to: ${nextLabel}`,
    run: () => send(c),
    disabled: none,
    hint,
  });
  const [aLabel, aNext] = AUTONOMY_MODES[first?.autonomy ?? "independent"];
  card.A = toggle(aLabel, AUTONOMY_MODES[aNext][0], { type: "autonomy", ships: sel, mode: aNext }, "Select your ships to set how they act");
  const [mLabel, mNext] = MISSILE_MODES[first?.missiles ?? "allow"];
  card.D = toggle(mLabel, MISSILE_MODES[mNext][0], { type: "missiles", ships: sel, mode: mNext }, "Select your ships to set their missile use");
  card.Z = cmd("Select all small", { type: "selectKind", kind: "fighters" }, false);
  card.X = cmd("Select all large", { type: "selectKind", kind: "large" }, false);
  card.C = { label: "Create group", run: () => o.setCreating(!o.creating), selected: o.creating, disabled: none };
  card.V = { label: "Group orders", run: () => o.setPage("group"), disabled: sel.length < 2 };
  return card;
};
