// The battle screen's hotkeys as data (native help screen + ours): [key, action] where the action is an i18n string. The panel layout may show them later; BattleScreen implements them.
export type BattleKey = { key: string; action: string };
export const BATTLE_KEYS: readonly BattleKey[] = (
  [
    ["Arrows", "Scroll the view"],
    ["Numpad + / -", "Zoom in / out"],
    ["Home", "Whole arena"],
    ["Space", "Play / Pause (Start in deployment)"],
    ["= / -", "Faster / slower"],
    ["1 / 2 / 3", "Speed x1 / x4 / x16"],
    ["Esc", "Command panel"],
    ["Shift + Click", "Toggle ship selection"],
    ["Ctrl + Click", "Remove from selection"],
    ["Ctrl + A", "Select all"],
    ["Z", "Select all"],
    ["X", "Select all small"],
    ["C", "Select all large"],
    // ["L", "Add to selection (next click)"],
    ["F4 - F10", "Select group 4-10"],
    ["Shift + F4 - F10", "Toggle group selection"],
    ["Shift + 4..0", "Toggle group selection"],
    ["G", "Create group"],
    ["H", "Group orders"],
    ["Ctrl + 4..0", "Create group"],
    ["4..0", "Select group"],
  ] as const
).map(([key, action]) => ({ key, action }));
