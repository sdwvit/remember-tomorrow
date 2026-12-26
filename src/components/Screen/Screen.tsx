import { useEffect, useRef, type ComponentType } from "react";
import type { ScreenName } from "../../app/routing/routes";
import { StarMap } from "../../screens/starmap/StarMap/StarMap";
import { MainMenu } from "../../screens/menu/MainMenu/MainMenu";
import { Tech } from "../../screens/economy/Tech/Tech";
import { Diplomacy } from "../../screens/diplomacy/Diplomacy/Diplomacy";
import { Economy } from "../../screens/economy/Economy/Economy";
import { Constructor } from "../../screens/constructor/Constructor/Constructor";
import { Journal } from "../../screens/starmap/Journal/Journal";
import { GameOver } from "../../screens/menu/GameOver/GameOver";
import { ScriptDialog } from "../../screens/diplomacy/ScriptDialog/ScriptDialog";
import { BattleScreen } from "../../screens/battle/BattleScreen/BattleScreen";
import { FloatingGameClock } from "../GameClock/GameClock";
import { useGame, game } from "../../app/state/store";

const screens: Record<ScreenName, ComponentType> = {
  menu: MainMenu,
  starmap: StarMap,
  tech: Tech,
  design: Constructor,
  economy: Economy,
  diplomacy: Diplomacy,
};

// The screen is store.screen (New game, Load game + slot and Continue go to the star map); the address follows it (router.ts: /, /starmap, /design, ...).
// No scaling wrapper: the screen is the viewport and the layout fills it.
export const Screen = () => {
  const name = useGame((g) => g.screen);
  const battle = useGame((g) => g.battle);
  const battleNo = useGame((g) => g.battleNo);
  const talking = useGame((g) => g.dialog?.speakerRace != null);
  const back = useRef<ScreenName | null>(null);
  // A script conversation with a speaking race opens the diplomacy screen (the native audience); the screen the player was on comes back when it is answered.
  useEffect(() => {
    const cur = useGame.getState().screen;
    if (talking && cur !== "diplomacy") {
      back.current = cur;
      useGame.setState({ screen: "diplomacy" });
    } else if (!talking && back.current) {
      const to = back.current;
      back.current = null;
      if (useGame.getState().screen === "diplomacy") {
        useGame.setState({ screen: to });
      }
    }
  }, [talking]);
  const Body = screens[name];
  return (
    <div className="screen">
      {/* the game clock stands still while a battle is open: the screen under it is not drawn at all (its camera and selection are kept in mapState) */}
      {!battle && <Body />}
      {!battle && (name === "tech" || name === "diplomacy") && <FloatingGameClock />}
      {battle && <BattleScreen  key={battleNo} session={battle} onFinish={game.endBattle} />}
      <ScriptDialog />
      <Journal />
      <GameOver />
    </div>
  );
};
