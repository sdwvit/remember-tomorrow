import { useState } from "react";
import { game } from "../../../app/state/store";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { ScrollBox } from "../../../components/ScrollBox/ScrollBox";
import { useT } from "../../../i18n/i18n";
import type { MergerView, Terms } from "../../../game/engine/mergers";

export function Merger({ race, offer, close }: { race: string; offer: MergerView; close: () => void }) {
  const t = useT();
  const [terms, setTerms] = useState<Terms>();
  const { score, missing, factors, wars, conflicts, compensation, canPay } = offer;
  const eligible = !missing.length;
  const negotiate = score >= 60 && score < 80;
  let response = "We are ready to join your empire.";
  if (score < 40) {
    response = "We will remain independent.";
  } else if (score < 60) {
    response = "We decline. Maintain our alliance and strengthen your economy and fleet.";
  } else if (negotiate) {
    response = "We would join under either of these conditions.";
  }
  const labels = {
    union: t("Propose unification"),
    compensation: t("Compensation") + " · " + compensation + " " + t("Metal"),
    autonomy: t("Planetary autonomy"),
  };
  const options: Terms[] = negotiate ? ["compensation", "autonomy"] : ["union"];
  return (
    <div className="dip__row">
      <ScrollBox className="dip__reply">
        <div className="dip__about">
          <strong>
            {t("Unification")} · {t(race)} {eligible && `· ${score} / 80`}
          </strong>
          {!eligible ? (
            <>
              <span>{t("Requirements still to meet")}</span>
              {missing.map((label) => (
                <span key={label}>• {t(label)}</span>
              ))}
            </>
          ) : (
            <>
              <span>{t(response)}</span>
              <span>{factors.map(([label, n]) => t(label) + " " + (n > 0 ? "+" : "") + n).join(" · ")}</span>
              {negotiate && (
                <span>
                  {t("Compensation or autonomy adds the remaining points.")} +{80 - score} ·{" "}
                  {t("Autonomy doubles integration to 48 ticks.")}
                </span>
              )}
              <span>
                {t("Inherited wars")} · {wars.length ? wars.map((r) => t(r)).join(", ") : t("None")}
              </span>
              {!!conflicts.length && (
                <strong>
                  {t("Alliances that will end")} · {conflicts.map((r) => t(r)).join(", ")}
                </strong>
              )}
              <span>
                {t(
                  "Acquired planets lose 25% factory output and 15% material income for 24 ticks. Further mergers must wait 50 ticks and cost 10 willingness each.",
                )}
              </span>
            </>
          )}
        </div>
      </ScrollBox>
      <div className="dip__actions">
        {eligible &&
          score >= 60 &&
          options.map((option) => (
            <PlateButton
              key={option}
              className="dip__action"
              h={40}
              disabled={option === "compensation" && !canPay}
              onPress={() => {
                if (terms !== option) {
                  return setTerms(option);
                }
                game.diplomacyCommand({ type: "proposeMerger", race, terms: option });
              }}
            >
              {terms === option ? t("Confirm") + " · " + labels[option] : labels[option]}
            </PlateButton>
          ))}
        <PlateButton className="dip__action" h={40} onPress={close}>
          {t("Back to Politics")}
        </PlateButton>
      </div>
    </div>
  );
}
