import {
  conditionLabels,
  DEFAULT_WIN_CONDITIONS,
  WIN_CONDITIONS,
  type WinCondition,
} from "../../../game/engine/winConditions";
import { useEffect, useMemo, useState } from "react";
import "./CustomDifficulty.css";
import { Checkbox } from "../../../components/Checkbox/Checkbox";
import { Text } from "../../../components/Text/Text";
import { Constructor, type DesignEdit } from "../../constructor/Constructor/Constructor";
import { designStats } from "../../../game/engine/ai/designeditor";
import type { AiDesigns } from "../../../game/engine";
import type { RaceDesignRow } from "../../../game/engine";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../i18n/i18n";
import { game } from "../../../app/state/store";
import type { AiSetupPreview } from "../../../game/engine/preview";
import type { AiTuning } from "../../../game/engine";
import type { AiTuningKey, AiTuningValues } from "../../../game/engine";

// Custom difficulty (Shift+click on a difficulty in the main menu): the AI parameters of each race and the designs the races start with, edited before the new game.
// The values start from the chosen difficulty; only the ones the player changed are sent to the engine (aiTuning), so the rest keep the native defaults.
type DesignDraft = NonNullable<RaceDesignRow["draft"]>;
const slotKey = (d: { race: string; type: number; sub: number }) => `${d.race}/${d.type}/${d.sub}`;
type Start = { scenario: string; race: string; level: string };

export const CustomDifficulty = ({ start, onCancel }: { start: Start; onCancel: () => void }) => {
  const [wins, setWins] = useState<readonly WinCondition[]>(DEFAULT_WIN_CONDITIONS);
  const t = useT();
  const [preview, setPreview] = useState<AiSetupPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, DesignDraft>>({}); // edited starting designs by `race/type/sub`
  const [editing, setEditing] = useState<RaceDesignRow | null>(null); // the design open in the Constructor
  const [values, setValues] = useState<Record<string, AiTuningValues>>({});
  useEffect(() => {
    let live = true;
    game.previewAiSetup(start).then(
      (p) => {
        if (live) {
          setPreview(p);
          setValues(structuredClone(p.tuning));
        }
      },
      (e) => {
        if (live) {
          setError(String(e?.message ?? e));
        }
      },
    );
    return () => {
      live = false;
    };
  }, [start.scenario, start.race, start.level]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCancel]);

  const set = (race: string, key: AiTuningKey, v: number) =>
    setValues((all) => ({ ...all, [race]: { ...all[race], [key]: v } }));
  const begin = () => {
    if (!preview) {
      return;
    }
    const changed: AiTuning = {}; // only what differs from the defaults of the difficulty
    for (const [race, row] of Object.entries(values)) {
      const diff: Partial<AiTuningValues> = {};
      for (const p of preview.params) {
        if (row[p.key] !== preview.tuning[race][p.key]) {
          diff[p.key] = row[p.key];
        }
      }
      if (Object.keys(diff).length) {
        changed[race] = diff;
      }
    }
    const aiDesigns: AiDesigns = {};
    for (const d of preview.designs) {
      const draft = edits[slotKey(d)];
      if (draft) {
        (aiDesigns[d.race] ??= []).push({ type: d.type, sub: d.sub, draft });
      }
    }
    game.chooseNewGameSlot({
      ...start,
      winConditions: wins === DEFAULT_WIN_CONDITIONS ? undefined : [...wins],
      aiTuning: Object.keys(changed).length ? changed : undefined,
      aiDesigns: Object.keys(aiDesigns).length ? aiDesigns : undefined,
    });
    onCancel();
  };
  // one stable object per open design: the Constructor reloads its draft when it changes
  const session = useMemo<DesignEdit | null>(
    () =>
      editing &&
      editing.draft && {
        draft: edits[slotKey(editing)] ?? editing.draft,
        onSave: (d) => {
          setEdits((all) => ({
            ...all,
            [slotKey(editing)]: {
              name: d.name,
              bodyId: d.bodyId,
              layers: d.layers,
            },
          }));
          setEditing(null);
        },
        onCancel: () => setEditing(null),
      },
    [editing],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const races = preview ? Object.keys(preview.tuning) : [];
  return (
    <div className="custom-difficulty" role="dialog" aria-label={t("Custom difficulty")}>
      <div className="custom-difficulty__panel">
        <Text size={22}>{t("Custom difficulty")}</Text>
        {error && (
          <Text size={16} className="custom-difficulty__error">
            {error}
          </Text>
        )}
        {!preview && !error && <Text size={16}>{t("Loading...")}</Text>}
        {WIN_CONDITIONS.map((rule) => (
          <label key={rule} className="custom-difficulty__flag">
            <Checkbox
              label={t(conditionLabels[rule])}
              checked={wins.includes(rule)}
              onChange={(on) => setWins((old) => (on ? [...old, rule] : old.filter((x) => x !== rule)))}
            />
            <Text size={14}>{t(conditionLabels[rule])}</Text>
          </label>
        ))}
        {preview && (
          <div className="custom-difficulty__races">
            {races.map((race) => (
              <section key={race} className="custom-difficulty__race">
                <Text size={18} bold>
                  {t(race)}
                </Text>
                <div className="custom-difficulty__params">
                  {preview.params.map((p) =>
                    p.min === 0 && p.max === 1 ? (
                      <label key={p.key} title={p.help} className="custom-difficulty__flag">
                        <Checkbox
                          label={t(p.label)}
                          checked={(values[race]?.[p.key] ?? p.default) === 1}
                          onChange={(v) => set(race, p.key, v ? 1 : 0)}
                        />
                        <Text size={14}>{t(p.label)}</Text>
                      </label>
                    ) : (
                      <label key={p.key} title={p.help}>
                        <Text size={14}>{t(p.label)}</Text>
                        <input
                          type="number"
                          min={p.min}
                          max={p.max}
                          step={p.step}
                          value={values[race]?.[p.key] ?? p.default}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            if (Number.isFinite(n)) {
                              set(race, p.key, Math.min(p.max, Math.max(p.min, n)));
                            }
                          }}
                        />
                      </label>
                    ),
                  )}
                </div>
                <table className="custom-difficulty__designs">
                  <tbody>
                    {preview.designs
                      .filter((d) => d.race === race)
                      .map((d) => {
                        const mine = edits[slotKey(d)];
                        const st = mine ? designStats(mine.bodyId, mine.layers) : null;
                        return (
                          <tr
                            key={`${d.type}-${d.sub}`}
                            className={`custom-difficulty__design${mine ? " is-edited" : ""}${d.draft ? " is-editable" : ""}`}
                            onClick={() => d.draft && setEditing(d)}
                            title={d.draft ? t("Edit in the Constructor") : t("This design cannot be edited")}
                          >
                            <td>{mine?.name ?? d.name}</td>
                            <td>
                              {st ? `${st.attack}/${st.defence}/${st.health}` : `${d.attack}/${d.defence}/${d.health}`}
                            </td>
                            <td>{(st ? st.speed : d.speed) ?? "-"}</td>
                            <td>{d.range ?? "-"}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        )}
        {session && (
          <div className="custom-difficulty__editor">
            <Constructor edit={session} />
          </div>
        )}
        <div className="custom-difficulty__buttons">
          <PlateButton h={44} disabled={!preview} onPress={begin}>
            {t("New game")}
          </PlateButton>
          <PlateButton h={44} onPress={onCancel}>
            {t("Cancel")}
          </PlateButton>
        </div>
      </div>
    </div>
  );
};
