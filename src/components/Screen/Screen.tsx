import { useEffect, useRef } from "react";
import type { ScreenName } from "../../app/routes";
import { StarMap } from "../../screens/starmap/StarMap/StarMap";
import { MainMenu } from "../../screens/menu/MainMenu/MainMenu";
import { Tech } from "../../screens/economy/Tech/Tech";
import { Diplomacy } from "../../screens/diplomacy/Diplomacy/Diplomacy";
import { Economy } from "../../screens/economy/Economy/Economy";
import { Constructor } from "../../screens/constructor/Constructor/Constructor";
import { Placeholder, PLACEHOLDER_TITLES } from "../../screens/menu/Placeholder/Placeholder";
import { Journal } from "../../screens/journal/Journal/Journal";
import { GameOver } from "../../screens/menu/GameOver/GameOver";
import { ScriptDialog } from "../../screens/diplomacy/ScriptDialog/ScriptDialog";
import { BattleScreen } from "../../screens/battle/BattleScreen/BattleScreen";
import { FloatingGameClock } from "../GameClock/GameClock";
import { useGame, game } from "../../app/store";

// The screen is store.screen (New game, Load game + slot and Continue go to the star map); the address follows it (router.ts: /, /starmap, /design, ...).
// No scaling wrapper: the screen is the viewport and the layout fills it.
export const Screen = () => {
  const name = useGame((g) => g.screen);
  const battle = useGame((g) => g.battle);
  const mapFocusN = useGame((g) => g.mapFocusN);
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
  let body;
  if (name === "menu") {
    body = <MainMenu />;
  } else if (name === "starmap") {
    body = <StarMap key={mapFocusN} />;
  } else if (name === "tech") {
    body = <Tech />;
  } else if (name === "design") {
    body = <Constructor />;
  } else if (name === "economy") {
    body = <Economy />;
  } else if (name === "diplomacy") {
    body = <Diplomacy />;
  } else {
    body = <Placeholder title={PLACEHOLDER_TITLES[name]} />;
  }
  return (
    <div className="screen">
      {/* the game clock stands still while a battle is open: the screen under it is not drawn at all (its camera and selection are kept in mapState) */}
      {!battle && body}
      {!battle && (name === "tech" || name === "diplomacy") && <FloatingGameClock />}
      {battle && <BattleScreen session={battle} onFinish={game.endBattle} />}
      <ScriptDialog />
      <Journal />
      <GameOver />
    </div>
  );
};
