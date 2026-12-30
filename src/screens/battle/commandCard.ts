import { FIRST_LARGE_TYPE } from "../../game/engine/battle/sim";
import type { BattleCommand, BattleFormation, BattleView } from "../../game/engine/battle/types";
import { ownSelected, type Armed } from "./battleField";

// The battle command card (modern RTS grid hotkeys): four keyboard rows, each cell's key is its hotkey. The panel draws it; BattleScreen runs a
// cell on its key (by the physical key, e.code, so any keyboard layout works), whether or not the panel is open.
export const CARD_ROWS = ["1234567890", "QWERTY", "ASDFGH", "ZXCVBN"] as const;
export type CardPage = "main" | "group";
type Translate = (text: string) => string;
/** hint: the tooltip while disabled, saying why (the label stays on the key); about: the tooltip while enabled, saying what the key does (default: the label) */
export type CardCell = {
  label: string;
  run: (shift: boolean) => void;
  disabled?: boolean;
  selected?: boolean;
  hint?: string;
  about?: string | ((t: Translate) => string);
} | null;
export type Card = Record<string, CardCell>;

export const cardTooltip = (cell: CardCell | undefined, t: Translate): string | undefined => {
  if (!cell) {
    return undefined;
  }
  if (cell.disabled && cell.hint) {
    return t(cell.hint);
  }
  if (typeof cell.about === "function") {
    return cell.about(t);
  }
  const text = cell.about || cell.label;
  return text ? t(text) : undefined;
};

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
export const pinCenter = (view: BattleView, pinned: ReadonlySet<Ship["id"]>) => {
  // Reuse the pinned IDs while the selection is unchanged, even if reordered.
  if (view.selected.some((id) => !pinned.has(id))) {
    return null;
  }
  const selected = view.selected.length === pinned.size ? pinned : new Set(view.selected);
  let x = 0, y = 0, count = 0;
  for (const ship of view.ships) {
    if (!pinned.has(ship.id) || ship.docked || ship.retreated || ship.action === "destroyed") {
      continue;
    }
    // Losing ships is fine, manually deselecting a surviving ship releases the pin.
    if (!selected.has(ship.id)) {
      return null;
    }
    x += ship.pos.x;
    y += ship.pos.y;
    count++;
  }
  return count ? { cx: x / count, cy: y / count } : null;
};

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

/** A selected carrier or fighter can launch or recover its own living fighters. */
const hangarCards = (
  view: BattleView,
  selected: Ship["id"][],
  send: (c: BattleCommand) => void,
): Pick<Card, "R" | "T"> => {
  const selection = new Set(selected);
  const living = view.ships.filter((ship) => ship.side === "player" && !ship.retreated && ship.action !== "destroyed");
  const fighters = living.filter(
    (ship) => ship.carrierId !== null && (selection.has(ship.id) || selection.has(ship.carrierId)),
  );
  const deployed = fighters.filter((ship) => !ship.docked);
  const deployedIds = new Set(living.filter((ship) => !ship.docked).map((ship) => ship.id));
  const canReturn = deployed.some((ship) => ship.carrierId !== null && deployedIds.has(ship.carrierId));
  const canLaunch = fighters.some((ship) => ship.docked);

  let returnHint: string | undefined;
  if (selection.size === 0) {
    returnHint = "Select your fighters to send them back to their hangars";
  } else if (fighters.length === 0) {
    returnHint = "No fighters among the selected ships";
  } else if (deployed.length === 0) {
    returnHint = "The selected fighters are already in their hangars";
  } else if (!canReturn) {
    returnHint = "No hangar left for the selected fighters: their carriers are gone";
  }

  return {
    R: {
      label: "To hangars",
      run: () => send({ type: "toHangars", ships: selected }),
      disabled: !canReturn,
      hint: returnHint,
    },
    T: {
      label: "Launch fighters",
      run: () => send({ type: "launchFighters", ships: selected }),
      disabled: !canLaunch,
      hint:
        selection.size === 0
          ? "Select your carriers to launch their fighters"
          : "No fighters in the selected ships' hangars",
    },
  };
};

export const commandCard = (o: {
  view: BattleView;
  send: (c: BattleCommand) => void;
  armed: Armed;
  setArmed: (a: Armed) => void;
  page: CardPage;
  setPage: (p: CardPage) => void;
  creating: boolean;
  pinned: boolean;
  togglePin: () => void;
  healthBars: boolean;
  toggleHealthBars: () => void;
  setCreating: (c: boolean) => void;
  speed: number;
  setSpeed: (f: (typeof SPEED_KEYS)[number]) => void;
  /** Retreat was pressed without Shift: the key and the footer ask for Shift + Y to confirm */
  retreatAsk: boolean;
  setRetreatAsk: (a: boolean) => void;
}): Card => {
  const { view, send } = o;
  const sel = ownSelected(view), // orders go to the player's selected ships
    selectedIds = new Set(sel),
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
  const card: Card = { F: { label: "Health bars", selected: o.healthBars, run: o.toggleHealthBars } };
  // number row: the speeds, then groups 4..10 (0 = 10); Create group (G) arms them to store the selection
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
          send({ type: "selectGroup", slot: n, toggle: shift });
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
  card.Q = cmd(
    "Hold & fight",
    { type: "hold", ships: sel },
    true,
    "Stop here, turn to the nearest enemy and fire at it. The next order lifts it.",
  );
  card.W = cmd(
    "Wait for orders",
    { type: "wait", ships: sel },
    true,
    "Stop here and act only on your orders from now on: fire at what comes into the guns' arcs, never turn or chase on its own.",
  );
  const onField = view.ships.filter((s) => selectedIds.has(s.id) && !s.docked && !s.retreated && s.action !== "destroyed");
  const small = (s: Ship) =>
    s.typeNo === undefined ? s.hullClass === "fighter" : s.typeNo < FIRST_LARGE_TYPE;
  const leader = onField.find((s) => !small(s));
  const guards = onField.filter(small);
  const escorting = guards.length > 0 && guards.every((s) => s.order === "escort");
  card.E = {
    selected: escorting,
    label: "Escort",
    hint: "Select small and large ships on the field together",
    about: escorting ? "Stop escorting" : "Small ships follow the large ships and defend the group against attackers.",
    disabled: !escorting && (!leader || !guards.length),
    run: () => {
      if (escorting) {
        o.setArmed(null);
        send({ type: "cancelEscort", ships: guards.map((s) => s.id) });
      } else if (leader && guards.length) {
        o.setArmed(null);
        send({ type: "escort", ships: onField.map((s) => s.id), target: leader.id });
      }
    },
  };
  Object.assign(card, hangarCards(view, sel, send));
  let retreatHint: string | undefined;
  if (!view.canRetreat) {
    retreatHint = "No retreat: no star link your ships can jump back along";
  } else if (none) {
    retreatHint = "Select your ships to retreat";
  }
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
    hint: retreatHint,
  };
  // one key each toggles the autonomy and cycles the missile policy
  // (a ship on "one missile" turns to "forbidden" once it has fired it, sim)
  const first = view.ships.find((x) => selectedIds.has(x.id));
  const toggle = (label: string, nextLabel: string, c: BattleCommand, hint: string): CardCell => ({
    label: c.type === "autonomy" ? nextLabel : label,
    about: (t) => t("{0}. Press to switch to: {1}").replace("{0}", t(label)).replace("{1}", t(nextLabel)),
    run: () => send(c),
    disabled: none,
    hint,
  });
  const [aLabel, aNext] = AUTONOMY_MODES[first?.autonomy ?? "independent"];
  card.A = toggle(
    aLabel,
    AUTONOMY_MODES[aNext][0],
    { type: "autonomy", ships: sel, mode: aNext },
    "Select your ships to set how they act",
  );
  card.S = {
    label: "Keep straight",
    about: "Switch to Act on command and repeat each move in a straight line. Press S again to stop repeating.",
    hint: "Select your ships on the battlefield",
    disabled: !onField.length,
    selected: onField.length > 0 && onField.every((x) => x.continueStraight),
    run: () => send({ type: "continueStraight", ships: onField.map((x) => x.id) }),
  };
  const [mLabel, mNext] = MISSILE_MODES[first?.missiles ?? "allow"];
  card.D = toggle(
    mLabel,
    MISSILE_MODES[mNext][0],
    { type: "missiles", ships: sel, mode: mNext },
    "Select your ships to set their missile use",
  );
  card.Z = cmd("Select all", { type: "selectKind", kind: "all" }, false);
  card.X = cmd("Select all small", { type: "selectKind", kind: "fighters" }, false);
  card.C = cmd("Select all large", { type: "selectKind", kind: "large" }, false);
  card.V = {
    label: "Pin camera",
    hint: "Select one or more ships on the battlefield",
    disabled: !view.selected.length || !pinCenter(view, new Set(view.selected)),
    selected: o.pinned,
    run: o.togglePin,
  };
  card.G = { label: "Create group", run: () => o.setCreating(!o.creating), selected: o.creating, disabled: none };
  card.H = { label: "Group orders", run: () => o.setPage("group"), disabled: sel.length < 2 };
  return card;
};
