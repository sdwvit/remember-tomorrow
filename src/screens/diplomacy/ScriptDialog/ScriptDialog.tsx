import "./ScriptDialog.css";
import { Text } from "../../../ui";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../lib/i18n";
import { useGame, game } from "../../../app/store";

const optionHeight = (label: string) =>
  44 + 20 * (Math.ceil(label.length / 46) - 1); // the label wraps (ScriptDialog.css), about 42 characters a line

// A script conversation (native 0044ef60): the text the script said and its options; the game waits for the answer. A show-only conversation has one button.
export const ScriptDialog = () => {
  const dialog = useGame((g) => g.dialog);
  const t = useT();
  if (!dialog || dialog.speakerRace != null) return null; // a dialog with a speaking race is shown by AudienceDialog
  return (
    <div className="script-dialog" role="dialog">
      <div className="script-dialog__panel">
        <Text size={18}>{dialog.text}</Text>
        <div className="script-dialog__options">
          {dialog.waitForChoice ? (
            dialog.options.map((o) => (
              <PlateButton
                key={o.value}
                h={optionHeight(o.label)}
                onPress={() => game.answerDialog(o.value)}
              >
                {o.label}
              </PlateButton>
            ))
          ) : (
            <PlateButton h={44} onPress={() => game.answerDialog(0)}>
              {t("OK")}
            </PlateButton>
          )}
        </div>
      </div>
    </div>
  );
};
