import { useEffect } from "react";
import "./GameOver.css";
import { Text } from "../../../ui/Text";
import { useGame, game } from "../../../app/store";
import { useT } from "../../../lib/i18n";
import { setGameOverMusic } from "../../../audio";
import { GAME_OVER_TEXT } from "../gameOverText";
import { assetUrl } from "../../../lib/assetUrl";

// The end of the game (native loop 004bf510): victory = backdrop COL4NEW + story WIN.RUS + music "victory", failure = PERNEW + LOSE.RUS + "failure".
// The music loops until a click; the click terminates the game and opens the main menu.
// The picture is a static file (public/gameover/<BACKDROP>.png); the story is GAME_OVER_TEXT (gameOverText.ts, English; Ukrainian in json/lang/uk.json).
const BACKDROP = { victory: "COL4NEW", failure: "PERNEW" } as const;

export const GameOver = () => {
  const outcome = useGame((g) => g.gameOver);
  const t = useT();
  useEffect(() => {
    if (!outcome) {
      return;
    }
    setGameOverMusic(outcome);
    return () => setGameOverMusic(null);
  }, [outcome]);
  if (!outcome) {
    return null;
  }
  return (
    <div className={`gameover gameover--${outcome}`} role="dialog" onClick={game.terminateGame}>
      <img className="gameover__pic" src={assetUrl(`/ui/gameover/${BACKDROP[outcome]}.png`)} alt="" />
      <div className="gameover__text">
        <Text size={28} bold>
          {t(outcome === "victory" ? "Victory" : "Defeat")}
        </Text>
        <Text size={16}>{GAME_OVER_TEXT[outcome].map((p) => t(p)).join("\n\n")}</Text>
        <Text size={14}>{t("Click to continue")}</Text>
      </div>
    </div>
  );
};
