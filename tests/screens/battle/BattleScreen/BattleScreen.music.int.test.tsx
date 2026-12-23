import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BattleScreen } from "../../../../src/screens/battle/BattleScreen/BattleScreen";
import { stubBattle } from "../../../helpers/stubBattle";

const calls: boolean[] = [];
vi.mock("../../../../src/audio", () => ({
  useBattleMusic: (on: boolean) => {
    calls.push(on);
  },
}));

describe("battle music", () => {
  it("a real battle asks for battle music, the Settings preview does not", () => {
    calls.length = 0;
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} />);
    expect(calls.every((c) => c)).toBe(true);
    expect(calls.length).toBeGreaterThan(0);
    calls.length = 0;
    render(<BattleScreen session={stubBattle()} onFinish={() => {}} preview />);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.some((c) => c)).toBe(false);
  });
});
