// Message log of the native game (00491900 log_message_to_buffer, 00490e50 purge). TS port, faithful ring semantics.
import type { Fleet, Galaxy, LogEvent, MessageLog, Star } from "./model";

export const MESSAGE_RING = 1024;
/** The message kinds. 0..10 are the native kinds (first argument of 00491900; 1 and 2 are never posted); native kind 10 (diplomacy) is split into war (10) and alliance (11),
 *  12 is web-only (a battle of the player starts). */
export const MESSAGE_KIND = {
  research: 0, // "Открыта новая область исследований: %s" / "Внедрена новая технология производства (%s)"
  fleetUpkeepShort: 3, // "Не хватает ресурсов для содержания флота."
  fleetLost: 4, // "Флот уничтожен из-за недостачи ресурсов." (ref: star)
  buildingBuilt: 5, // "Здание построено: %s" (ref: star)
  fleetBuilt: 6, // "Флот построен: %s" (ref: star)
  fleetArrived: 7, // "Флот достиг звезды назначения: %s" (ref: fleet)
  raceDestroyed: 8, // "Раса полностью уничтожена: %s"
  planetCaptured: 9, // "Планета захвачена: %s" (ref: star)
  war: 10, // "%s объявили нам войну!" / "%s и %s вступили в войну!" (between any two races the player knows)
  alliance: 11, // "%s и %s вступили в альянс"
  battle: 12, // web-only: "Бой у звезды: %s" (ref: star), a battle of the player is about to be played
} as const;
export type MessageKind = (typeof MESSAGE_KIND)[keyof typeof MESSAGE_KIND];

/** The notification settings rows (kind, short name, label for the settings screen). */
export const NOTIFICATIONS: readonly {
  kind: MessageKind;
  name: keyof typeof MESSAGE_KIND;
  label: string;
}[] = [
  { kind: 0, name: "research", label: "New research" },
  {
    kind: 3,
    name: "fleetUpkeepShort",
    label: "Not enough resources to keep the fleet",
  },
  {
    kind: 4,
    name: "fleetLost",
    label: "Fleet destroyed for lack of resources",
  },
  { kind: 5, name: "buildingBuilt", label: "Building built" },
  { kind: 6, name: "fleetBuilt", label: "Fleet built" },
  { kind: 7, name: "fleetArrived", label: "Fleet reached its destination" },
  { kind: 8, name: "raceDestroyed", label: "Race destroyed" },
  { kind: 9, name: "planetCaptured", label: "Planet captured" },
  { kind: 10, name: "war", label: "War declared" },
  { kind: 11, name: "alliance", label: "Alliance made" },
  { kind: 12, name: "battle", label: "Battle started" },
];
export const MESSAGE_KINDS: readonly MessageKind[] = NOTIFICATIONS.map((n) => n.kind);
/** DAT_004ddc60 (kinds that open the journal when posted; here they also pause the clock). Every event is always logged; the web game starts with no kind opening it (the native new game sets 0xffffffff, a loaded native save 0x100). */
export const MESSAGE_NOTIFY_INITIAL: readonly number[] = [];

export const emptyMessages = (): MessageLog => ({
  texts: Array<string>(MESSAGE_RING).fill(""),
  ref: Array<Fleet | Star | null>(MESSAGE_RING).fill(null),
  kind: Array<number>(MESSAGE_RING).fill(0),
  count: 0,
  notifyKinds: new Set(MESSAGE_NOTIFY_INITIAL),
  pauseEvent: null,
  pausedBy: null,
  events: [],
  eventSerial: 1,
  tick: 0,
  upkeepWarned: false,
  newFlag: false,
});

/** 00491900(kind, ref, text): text is already formatted. When the ring is full (count 0x3ff) the TEXTS 512..1022 move to 0..510 and the sources are blanked
 *  (the ref and kind arrays are not touched) and count becomes 0x200. The text is cut to 99 chars (byte +99 = 0). */
export function logMessage(g: Galaxy, kind: number, ref: Fleet | Star | null, text: string, args: string[] = []): void {
  const m = g.messages;
  const event = pushEvent(m, kind, ref, text, args);
  if (m.notifyKinds.has(kind)) {
    m.pauseEvent ??= event;
  } // such a kind also stops the clock at the end of this step
  if (m.count === 0x3ff) {
    for (let i = 0x200; i < 0x3ff; i++) {
      m.texts[i - 0x200] = m.texts[i];
      m.texts[i] = "";
    }
    m.count = 0x200;
  }
  const i = m.count;
  m.texts[i] = text.slice(0, 99);
  m.ref[i] = ref;
  m.kind[i] = kind;
  m.count = i + 1;
  if (m.notifyKinds.has(kind)) {
    m.newFlag = true;
  }
}

/** 00490e50(fleet): blank the ref of every logged message that names the fleet (called by 004aa9b0 before the fleet dies). */
export function purgeFleetMessages(g: Galaxy, fleet: Fleet): void {
  const m = g.messages;
  for (const e of m.events) {
    if (e.fleet === fleet) {
      e.fleet = null;
    }
  }
  for (let i = 0; i < m.count; i++) {
    if (m.ref[i] === fleet) {
      m.ref[i] = null;
    }
  }
}

/** The data copy of a posted message (not native): refs are split into star / fleet; `args` are the template arguments (names). */
function pushEvent(m: MessageLog, kind: number, ref: Fleet | Star | null, text: string, args: string[]): LogEvent {
  const isFleet = ref !== null && "groups" in ref;
  const event: LogEvent = {
    id: m.eventSerial++,
    kind,
    tick: m.tick,
    text: text.slice(0, 99),
    args,
    star: ref !== null && !isFleet ? (ref as Star) : null,
    fleet: isFleet ? (ref as Fleet) : null,
    read: false,
  };
  m.events.push(event);
  if (m.events.length > MESSAGE_RING) {
    m.events.splice(0, m.events.length - MESSAGE_RING);
  }
  return event;
}

/** Notification setting of a kind: true = a posted message of the kind pauses the game and opens the journal (the native filter bit of 00491f00 / 00491b70; every message is logged either way). */
export const notificationOn = (g: Galaxy, kind: number): boolean => g.messages.notifyKinds.has(kind);

export function setNotification(g: Galaxy, kind: number, on: boolean): void {
  const m = g.messages;
  if (on) {
    m.notifyKinds.add(kind);
  } else {
    m.notifyKinds.delete(kind);
  }
}

/** Marks the events up to `upToId` (all when omitted) as read and lowers the popup flag (native 00491450 clears 005b4512 when the window opens). */
export function markEventsRead(g: Galaxy, upToId?: number): void {
  for (const e of g.messages.events) {
    if (upToId === undefined || e.id <= upToId) {
      e.read = true;
    }
  }
  g.messages.newFlag = false;
}

export function clearEvents(g: Galaxy): void {
  g.messages.events = [];
  g.messages.newFlag = false;
}

/** The first pause-setting event posted since the last call (the clock takes it at the end of a run). */
export function takePauseEvent(g: Galaxy): LogEvent | null {
  const e = g.messages.pauseEvent;
  g.messages.pauseEvent = null;
  return e;
}
