import { useMemo } from "react";
import { BattleScreen } from "../BattleScreen/BattleScreen";
import { createDemoBattle } from "../demoBattle";

// Backdrop of the Settings dialog on its Battle category: a demo fight (demoBattle.ts, no engine, no game state) on the real battle canvas renderer,
// running live with the current battle settings (speed, projectiles, move orders).
export const BattlePreview = () => {
  const session = useMemo(createDemoBattle, []);
  return (
    <div className="settings__preview" inert aria-hidden="true">
      <BattleScreen session={session} onFinish={() => {}} preview />
    </div>
  );
};
