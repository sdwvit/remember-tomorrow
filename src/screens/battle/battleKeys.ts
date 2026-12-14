// The battle screen's hotkeys as data (native help screen + ours): [key, action] where the action is an i18n string. The panel layout may show them later; BattleScreen implements them.
export type BattleKey = { key: string; action: string };
export const BATTLE_KEYS: readonly BattleKey[] = (
  [
    ["Arrows", "Scroll the view"],
    ["+ / -", "Zoom in / out"],
    ["Home", "Whole arena"],
    ["Space", "Play / Pause (Start in deployment)"],
    ["Shift + / Shift -", "Faster / slower"],
    ["Esc", "Command panel"],
    ["Shift + Click", "Add to selection"],
    ["Ctrl + Click", "Remove from selection"],
    ["Ctrl + A", "Select all"],
    ["L", "Add to selection (next click)"],
    ["X, Backspace", "Deselect"],
    ["F1 - F10", "Select group 1-10"],
    ["Shift + F1 - F10", "Add group to selection"],
    ["Ctrl + 1..0", "Create group"],
    ["1..0", "Select group"],
  ] as const
).map(([key, action]) => ({ key, action }));
