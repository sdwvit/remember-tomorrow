import { useEffect } from "react";
import "./Placeholder.css";
import { Text } from "../../../ui";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../lib/i18n";
import { game, type ScreenName } from "../../../app/store";

// Stand-in for the constructor, diplomacy, economy and tech screens until they are built: same map frame, a title, Back.
export const PLACEHOLDER_TITLES: Record<
  Exclude<ScreenName, "menu" | "starmap">,
  string
> = {
  design: "Constructor",
  diplomacy: "Diplomacy",
  economy: "Economy",
  tech: "Tech",
};

export const Placeholder = ({ title }: { title: string }) => {
  const t = useT();
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === "Escape" && game.toStarMap();
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  return (
    <div className="placeholder">
      <div className="placeholder__frame">
        <Text size={28} bold>
          {t(title)}
        </Text>
        <Text size={16} className="placeholder__note">
          {t("Not implemented yet")}
        </Text>
        <div className="placeholder__back">
          <PlateButton grow={1} h={34} onPress={game.toStarMap}>
            {t("Back")}
          </PlateButton>
        </div>
      </div>
    </div>
  );
};
