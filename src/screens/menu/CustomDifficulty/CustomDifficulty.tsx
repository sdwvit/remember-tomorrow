import {
  conditionLabels,
  DEFAULT_WIN_CONDITIONS,
  WIN_CONDITIONS,
  type WinCondition,
} from "../../../game/engine/winConditions";
import { useEffect, useMemo, useState } from "react";
import { SPEED_FRAMES, stepsPerSecond } from "../../../game/engine/types";
import { RACES } from "../../../game/engine/races";
import "./CustomDifficulty.css";
import { NumberInput } from "../../../components/NumberInput/NumberInput";
import { Checkbox } from "../../../components/Checkbox/Checkbox";
import { Text } from "../../../components/Text/Text";
import { Constructor, type DesignEdit } from "../../constructor/Constructor/Constructor";
import { hullById, withArmour } from "../../../game/engine/ai/designeditor";
import { BODY_TYPE_NAMES } from "../../../game/ships/hulls";
import { ShipDesignGrid, type DesignEntry } from "./ShipDesignGrid";
import type { AiDesigns } from "../../../game/engine";

import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../i18n/i18n";
import { defaultGameRules, game } from "../../../app/state/store";
import type { AiSetupPreview } from "../../../game/engine/preview";
import type { AiTuning } from "../../../game/engine";
import type { AiTuningKey, AiTuningValues } from "../../../game/engine";

// Custom difficulty (from the difficulty context menu): the AI parameters of each race and the designs the races start with, edited before the new game.
// The values start from the chosen difficulty; only the ones the player changed are sent to the engine (aiTuning), so the rest keep the native defaults.
const gameplayRules = [
  {
    key: "attitudeRecovery",
    label: "Attitude recovery",
    help: "Every 100 game years, relations below neutral improve by 1 point until they reach neutral. Relations do not recover during war.",
  },
  {
    key: "scientificExchange",
    label: "New Scientific exchange",
    help: "Replaces the original joint-research bonus. Each scientific agreement swaps up to a tenth of the smaller race's scientists between the partners (at least one), and a scientist working abroad counts double. Gives up to +10% research per agreement; when a race runs out of scientists, the oldest agreements are served first.",
  },
] as const;
const yearsAtFullSpeed = Math.round((15 * 60 * stepsPerSecond(SPEED_FRAMES.length - 1)) / 120);

type Start = { scenario: string; race: string; level: string };

export const CustomDifficulty = ({ start, onCancel }: { start: Start; onCancel: () => void }) => {
  const [gameRules, setGameRules] = useState(defaultGameRules);
  const [wins, setWins] = useState<readonly WinCondition[]>(DEFAULT_WIN_CONDITIONS);
  const t = useT();
  const [preview, setPreview] = useState<AiSetupPreview | null>(null);
  const [revealRelics, setRevealRelics] = useState(false);
  const [target, setTarget] = useState<string>();
  const [year, setYear] = useState<string>();
  const date = preview?.startDate;
  const tieHelp = t("If leaders tie, play continues until one leads alone.");
  const victoryHelp: Record<WinCondition, string> = {
    relics: t("Hold all gold relic planets for 100 years. Losing one resets the timer. Relics double resource production."),
    conquest: t("Be the last empire with a colony or fleet at a star."),
    technology: t(
      "Unlock all applied technologies, then finish Temporal Engineering before your rivals. Losing a colony resets your progress in Temporal Engineering.",
    ),
    scoreTarget: [
      t("Enter a positive whole number. The first sole leader at or above the target wins."),
      tieHelp,
      t(
        "Try 180,000 points for a longer game. After 15 minutes at full speed, AI leaders scored about 178,000 to 212,000 in three simulations.",
      ),
    ].join("\n"),
    scoreDeadline: [
      t(
        "Enter a year. The highest score on December 28 wins. For about 15 minutes at full speed without pauses, choose {year}.",
      ).replace("{year}", date ? String(date.year + yearsAtFullSpeed) : ""),
      tieHelp,
    ].join("\n"),
  };
  const deadlineYear = year ?? (date ? date.year + 20 : "");
  const scoreTarget = wins.includes("scoreTarget") ? Number(target ?? preview?.suggestedTarget) : undefined;
  // December 28 is the last playable day of the selected year.
  const scoreDeadline =
    wins.includes("scoreDeadline") && date
      ? date.tick + (Number(deadlineYear) - date.year) * 120 + (12 - date.month) * 10 + (28 - date.day) / 3
      : undefined;
  const invalidTarget = scoreTarget !== undefined && (!Number.isSafeInteger(scoreTarget) || scoreTarget <= 0);
  const invalidDate =
    scoreDeadline !== undefined &&
    (!Number.isSafeInteger(Number(deadlineYear)) ||
      !Number.isSafeInteger(scoreDeadline) ||
      scoreDeadline <= date!.tick);
  const [error, setError] = useState<string | null>(null);
  const [aiDesigns, setDesigns] = useState<AiDesigns>({});
  const [session, setSession] = useState<DesignEdit | null>(null);
  const [race, selectRace] = useState<string | null>(null);
  const [base, setBase] = useState<Partial<AiTuningValues>>({});
  const [overrides, setOverrides] = useState<AiTuning>({});

  useEffect(() => {
    let live = true;
    game.previewAiSetup(start).then(
      (p) => {
        if (live) {
          setPreview(p);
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
    if (session) {
      return;
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCancel, session]);

  const set = (key: AiTuningKey, value?: number) => {
    if (!race) {
      setBase((old) => ({ ...old, [key]: value }));
      return;
    }
    setOverrides((old) => {
      const row = { ...old[race] };
      if (value === undefined) {
        delete row[key];
      } else {
        row[key] = value;
      }
      return { ...old, [race]: row };
    });
  };
  const begin = () => {
    if (!preview || invalidTarget || invalidDate) {
      return;
    }
    const changed: AiTuning = {}; // only what differs from the defaults of the difficulty
    for (const [race, defaults] of Object.entries(preview.tuning)) {
      const row = { ...defaults, ...base, ...overrides[race] };
      const diff: Partial<AiTuningValues> = {};
      for (const p of preview.params) {
        if (row[p.key] !== defaults[p.key]) {
          diff[p.key] = row[p.key];
        }
      }
      if (Object.keys(diff).length) {
        changed[race] = diff;
      }
    }
    game.chooseNewGameSlot({
      ...start,
      gameRules,
      revealRelics: wins.includes("relics") && revealRelics,
      scoreTarget,
      scoreDeadline,
      winConditions: wins === DEFAULT_WIN_CONDITIONS ? undefined : [...wins],
      aiTuning: Object.keys(changed).length ? changed : undefined,
      aiDesigns: Object.keys(aiDesigns).length ? aiDesigns : undefined,
    });
    onCancel();
  };
  const editDesign = ({ original, change }: DesignEntry, add: boolean) => {
    const hull = original.bodyId === undefined ? undefined : hullById(original.bodyId);
    const draft =
      change?.draft ??
      original.draft ??
      (hull
        ? withArmour({
            name: original.name || t(BODY_TYPE_NAMES[hull.typeNo]),
            bodyId: hull.id,
            layers: Array.from({ length: hull.layers }, () => []),
          })
        : null);
    if (!draft) {
      return;
    }
    const { race, type, sub } = original;
    const list = aiDesigns[race] ?? [];
    const number = list.filter((c) => c.extra && c.type === type && c.sub === sub).length + 2;
    setSession({
      draft: add ? { ...draft, name: draft.name + " " + number } : draft,
      onSave: (saved) => {
        const next = {
          type,
          sub,
          draft: saved,
          extra: add || !!original.stage || change?.extra,
          previewStage: original.stage,
          previewEdit: !!original.stage && !add && (!change || change.previewEdit),
        };
        setDesigns({
          ...aiDesigns,
          [race]: change && !add ? list.map((c) => (c === change ? next : c)) : [...list, next],
        });
        setSession(null);
      },
      onCancel: () => setSession(null),
    });
  };
  const removeDesign = (change: AiDesigns[string][number]) => {
    if (!race) {
      return;
    }
    const next = { ...aiDesigns, [race]: aiDesigns[race].filter((c) => c !== change) };
    if (!next[race].length) {
      delete next[race];
    }
    setDesigns(next);
  };
  const tabs = [null, ...RACES.filter((r) => preview?.tuning[r.name])];
  const enabledTabs = tabs.filter((tab) => !tab || preview?.presentRaces.includes(tab.name));
  const values = { ...preview?.tuning[race ?? RACES[0].name], ...base, ...(race ? overrides[race] : {}) };
  const mode = values.designMode ?? 1;
  const designs = useMemo(
    () =>
      preview && race ? [...preview.designs.filter((d) => d.race === race), ...preview.laterDesigns(race, mode)] : [],
    [preview, race, mode],
  );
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
        {preview && (
          <div className="custom-difficulty__races">
            <div role="tablist" aria-orientation="vertical" aria-label={t("Custom difficulty")}>
              {tabs.map((tab, index) => {
                const name = tab?.name ?? null;
                const position = enabledTabs.indexOf(tab);
                return (
                  <button
                    type="button"
                    role="tab"
                    disabled={position < 0}
                    key={index}
                    id={`difficulty-tab-${index}`}
                    aria-selected={race === name}
                    tabIndex={race === name ? 0 : -1}
                    aria-controls="difficulty-settings"
                    onClick={() => selectRace(name)}
                    onKeyDown={(e) => {
                      const next = {
                        ArrowDown: (position + 1) % enabledTabs.length,
                        ArrowUp: (position + enabledTabs.length - 1) % enabledTabs.length,
                        Home: 0,
                        End: enabledTabs.length - 1,
                      }[e.key];
                      if (next === undefined) {
                        return;
                      }
                      e.preventDefault();
                      selectRace(enabledTabs[next]?.name ?? null);
                      e.currentTarget.parentElement
                        ?.querySelectorAll("button")
                        [tabs.indexOf(enabledTabs[next])].focus();
                    }}
                  >
                    {tab && <img width={32} height={32} src={tab.photo} alt="" />}
                    {t(name ?? "Main")}
                    {name && Object.keys(overrides[name] ?? {}).length > 0 && <span aria-hidden="true">●</span>}
                  </button>
                );
              })}
            </div>
            <section
              key={race ?? "main"}
              role="tabpanel"
              id="difficulty-settings"
              aria-labelledby={`difficulty-tab-${tabs.findIndex((tab) => (tab?.name ?? null) === race)}`}
              className="custom-difficulty__race"
            >
              {!race && (
                <>
                  <Text size={18} bold>
                    {t("Gameplay")}
                  </Text>
                  {gameplayRules.map(({ key, label, help }) => (
                    <label key={key} title={t(help)} className="custom-difficulty__flag">
                      <Checkbox
                        label={t(label)}
                        checked={gameRules[key]}
                        onChange={(on) => setGameRules((old) => ({ ...old, [key]: on }))}
                      />
                      <Text size={14}>{t(label)}</Text>
                    </label>
                  ))}
                  <Text size={18} bold>
                    {t("Victory conditions")}
                  </Text>
                  {WIN_CONDITIONS.map((rule) => (
                    <div key={rule} className="custom-difficulty__victory">
                      <label className="custom-difficulty__flag" title={victoryHelp[rule]}>
                        <Checkbox
                          label={t(conditionLabels[rule])}
                          checked={wins.includes(rule)}
                          onChange={(on) => setWins((old) => (on ? [...old, rule] : old.filter((x) => x !== rule)))}
                        />
                        <Text size={14}>{t(conditionLabels[rule])}</Text>
                      </label>
                      {rule === "relics" && wins.includes(rule) && (
                        <label title={t("All players start with relic systems explored.")}>
                          <Checkbox label={t("Reveal relics")} checked={revealRelics} onChange={setRevealRelics} />
                          <Text size={14}>{t("Reveal relics")}</Text>
                        </label>
                      )}
                      {rule === "scoreTarget" && (
                        <label title={victoryHelp[rule]}>
                          {t("Points")}
                          <NumberInput
                            title={victoryHelp[rule]}
                            aria-description={victoryHelp[rule]}
                            min={1}
                            value={target ?? preview.suggestedTarget}
                            onChange={setTarget}
                          />
                        </label>
                      )}
                      {rule === "scoreDeadline" && (
                        <label title={victoryHelp[rule]}>
                          {t("Year")}
                          <NumberInput
                            title={victoryHelp[rule]}
                            aria-description={victoryHelp[rule]}
                            min={date?.year}
                            value={deadlineYear}
                            onChange={setYear}
                          />
                        </label>
                      )}
                    </div>
                  ))}
                  {invalidTarget && <Text size={14}>{t("Enter a positive whole number.")}</Text>}
                  {invalidDate && <Text size={14}>{t("Choose a future date.")}</Text>}
                </>
              )}
              <Text size={18} bold>
                {race ? t(race) : t("Base values")}
              </Text>
              <Text size={14}>
                {race ? t("Edit a value to override Main.") : t("Applies to all races unless overridden.")}
              </Text>
              <div className="custom-difficulty__params">
                {preview.params.map((p) => (
                  <div key={p.key} className="custom-difficulty__field">
                    {p.min === 0 && p.max === 1 ? (
                      <label title={t(p.help)} className="custom-difficulty__flag">
                        <Checkbox
                          label={t(p.label)}
                          checked={(values[p.key] ?? p.default) === 1}
                          onChange={(v) => set(p.key, v ? 1 : 0)}
                        />
                        <Text size={14}>{t(p.label)}</Text>
                      </label>
                    ) : (
                      <label title={t(p.help)}>
                        <Text size={14}>{t(p.label)}</Text>
                        <NumberInput
                          min={p.min}
                          max={p.max}
                          step={p.step}
                          value={values[p.key] ?? p.default}
                          onChange={(value) => {
                            const n = Number(value);
                            if (Number.isFinite(n)) {
                              set(p.key, Math.min(p.max, Math.max(p.min, n)));
                            }
                          }}
                        />
                      </label>
                    )}
                    {race && overrides[race]?.[p.key] !== undefined && (
                      <button type="button" aria-label={t("Inherit") + " " + t(p.label)} onClick={() => set(p.key)}>
                        {t("Inherit")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {race && (
                <>
                  <Text size={18} bold>
                    {t("Ship designs")}
                  </Text>
                  <Text size={14} className="custom-difficulty__design-help">
                    {t(
                      "Click a row to edit it. Saved designs are highlighted. Mid and late designs are examples. Saving one adds a variant to the build rotation. Custom ships can be built before research.",
                    )}
                  </Text>
                  <ShipDesignGrid designs={designs} changes={aiDesigns[race]} edit={editDesign} remove={removeDesign} />
                </>
              )}
            </section>
          </div>
        )}
        {session && (
          <div className="custom-difficulty__editor">
            <Constructor edit={session} />
          </div>
        )}
        <div className="custom-difficulty__buttons">
          <PlateButton h={44} disabled={!preview || invalidTarget || invalidDate} onPress={begin}>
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
