import { RACES } from "../../../game/engine/races";
import { conditionLabels } from "../../../game/engine/winConditions";
import { useEffect } from "react";
import "./GameOver.css";
import { Text } from "../../../components/Text/Text";
import { useGame, game } from "../../../app/state/store";
import { keyText, useT } from "../../../i18n/i18n";
import { setGameOverMusic } from "../../../audio";
import { assetUrl } from "../../../resources/assetUrl";

// The end of the game (native loop 004bf510): victory = backdrop COL4NEW + story WIN.RUS + music "victory", failure = PERNEW + LOSE.RUS + "failure".
// The music loops until a click; the click terminates the game and opens the main menu.
// The picture is a static file (public/ui/menu/gameover/<BACKDROP>.jpg); the story (native WIN.RUS / LOSE.RUS, decrypted by tools/assets/web_gameover.py) is "outcome.<outcome>" of json/lang/{en,uk}.json, paragraphs split by blank lines.
const BACKDROP = { victory: "COL4NEW", failure: "PERNEW" } as const;

export const GameOver = () => {
  const victory = useGame((g) => g.victory);
  const outcome = useGame((g) => g.gameOver);
  const t = useT();
  const lang = useGame((g) => g.settings.language);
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
      <img className="gameover__pic" src={assetUrl(`/ui/menu/gameover/${BACKDROP[outcome]}.jpg`)} alt="" />
      <div className="gameover__text">
        <Text size={28} bold>
          {t(outcome === "victory" ? "Victory" : "Defeat")}
        </Text>
        {victory && (
          <Text size={18}>
            {t(RACES[victory.winner].name)} — {t(conditionLabels[victory.condition])}
          </Text>
        )}
        {victory?.condition !== "technology" && <Text size={16}>{keyText(`outcome.${outcome}`, lang)}</Text>}
        <Text size={14}>{t("Click to continue")}</Text>
      </div>
    </div>
  );
};
