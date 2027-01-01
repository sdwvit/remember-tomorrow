import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { BAND_LABEL } from "../../../game/diplomacy/diplomacy";
import type { VictorySummary } from "../../../game/engine/types";
import { RACES } from "../../../game/engine/races";
import { conditionLabels } from "../../../game/engine/winConditions";
import { EmpireChart } from "./EmpireChart";
import { useEffect, useState } from "react";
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

function EmpireSummary({ summary, technology }: { summary: VictorySummary; technology: boolean }) {
  const t = useT();
  const lang = useGame((g) => g.settings.language);
  const number = new Intl.NumberFormat(lang);
  const name = (race: number) => t(RACES[race].name);
  const [tab, setTab] = useState("Population");
  const story = !technology && keyText("outcome.victory", lang);
  const percent = summary.totalTechnologies ? Math.floor((100 * summary.technologies) / summary.totalTechnologies) : 0;
  const stats = [
    ["Years elapsed", (summary.elapsedTurns / 120).toLocaleString(lang, { maximumFractionDigits: 1 })],
    ["Colonies", number.format(summary.colonies)],
    ["Population", number.format(summary.population)],
    ["Ships", number.format(summary.ships)],
    [
      "Technologies",
      <>
        {percent}%{" "}
        <small>
          {summary.technologies}/{summary.totalTechnologies}
        </small>
      </>,
    ],
  ] as const;
  const groups = [
    [
      "Merged",
      summary.merged.map(({ race, into }) => (into === undefined ? name(race) : `${name(race)} → ${name(into)}`)),
    ],
    ["Eliminated", summary.eliminated.map(name)],
    ["Surviving rivals", summary.survivors.map(({ race, band }) => `${name(race)} — ${t(BAND_LABEL[band])}`)],
  ] as const;
  return (
    <>
      <dl className="gameover__stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <section className="gameover__history" onClick={(event) => event.stopPropagation()}>
        <nav>
          {["Population", "Fleet power", ...(story ? ["Epilogue"] : [])].map((label) => (
            <PlateButton
              key={label}
              ariaLabel={t(label)}
              selected={tab === label}
              onPress={() => setTab(label)}
              className={label === "Epilogue" ? "gameover__epilogue" : undefined}
              w={112}
              h={32}
            >
              {t(label)}
            </PlateButton>
          ))}
        </nav>
        {story && (
          <div className="gameover__story" hidden={tab !== "Epilogue"}>
            {story}
          </div>
        )}
        {tab !== "Epilogue" && summary.history.length > 0 && (
          <EmpireChart summary={summary} fleet={tab === "Fleet power"} />
        )}
      </section>
      <div className="gameover__rivals">
        {groups.map(([label, rivals]) => (
          <div key={label}>
            <strong>
              {t(label)} ({rivals.length})
            </strong>
            {rivals.length > 0 && <span>{rivals.join(", ")}</span>}
          </div>
        ))}
      </div>
    </>
  );
}

export const GameOver = () => {
  const shared = useGame((g) => g.sharedWin);
  const summary = useGame((g) => g.sharedWin?.summary ?? g.victorySummary);
  const victory = useGame((g) => (g.sharedWin ? g.sharedWin.victory : g.victory));
  const outcome = useGame((g) => (g.sharedWin ? "victory" : g.gameOver));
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
    <div
      className={`gameover gameover--${outcome}`}
      role="dialog"
      onClick={shared ? () => useGame.setState({ sharedWin: undefined }) : game.terminateGame}
      style={{ backgroundImage: `url("${assetUrl(`/ui/menu/gameover/${BACKDROP[outcome]}.jpg`)}")` }}
    >
      <div className="gameover__text panel-frame">
        <header>
          <Text size={32} bold>
            {t(outcome === "victory" ? "Victory" : "Defeat")}
          </Text>
          {victory && (
            <Text size={18}>
              {t(RACES[victory.winner].name)} — {t(conditionLabels[victory.condition])}
            </Text>
          )}
        </header>
        {outcome === "victory" && summary && (
          <EmpireSummary summary={summary} technology={victory?.condition === "technology"} />
        )}
        {(!summary || outcome === "failure") && victory?.condition !== "technology" && (
          <Text size={16}>{keyText(`outcome.${outcome}`, lang)}</Text>
        )}
        <Text className="gameover__continue" size={14}>
          {t("Click to continue")}
        </Text>
      </div>
    </div>
  );
};
