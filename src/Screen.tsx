import { useEffect, useRef } from "react";
import type { ScreenName } from "./routes";
import { StarMap } from "./StarMap";
import { MainMenu } from "./MainMenu";
import { Tech } from "./Tech";
import { Diplomacy } from "./Diplomacy";
import { Economy } from "./Economy";
import { Constructor } from "./Constructor";
import { Placeholder, PLACEHOLDER_TITLES } from "./Placeholder";
import { Journal } from "./Journal";
import { GameOver } from "./GameOver";
import { ScriptDialog } from "./ScriptDialog";
import { BattleScreen } from "./BattleScreen";
import { FloatingGameClock } from "./GameClock";
import { useGame, game } from "./store";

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
    if (talking && cur !== "diplomacy") { back.current = cur; useGame.setState({ screen: "diplomacy" }); }
    else if (!talking && back.current) { const to = back.current; back.current = null; if (useGame.getState().screen === "diplomacy") useGame.setState({ screen: to }); }
  }, [talking]);
  return (
    <div className="screen">
      {name === "menu" ? <MainMenu /> : name === "starmap" ? <StarMap key={mapFocusN} />
        : name === "tech" ? <Tech /> : name === "design" ? <Constructor /> : name === "economy" ? <Economy /> : name === "diplomacy" ? <Diplomacy /> : <Placeholder title={PLACEHOLDER_TITLES[name]} />}
      {(name === "tech" || name === "diplomacy") && <FloatingGameClock />}
      {battle && <BattleScreen session={battle} onFinish={game.endBattle} />}
      <ScriptDialog />
      <Journal />
      <GameOver />
    </div>
  );
};
