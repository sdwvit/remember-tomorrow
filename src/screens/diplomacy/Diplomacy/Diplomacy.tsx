import { Merger } from "./Merger";
import { useEffect, useRef, useState } from "react";
import "./Diplomacy.css";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { Text } from "../../../components/Text/Text";
import { ProgressSlider } from "../../../components/ProgressSlider/ProgressSlider";
import { Starfield } from "../../../components/Starfield/Starfield";
import { ScrollBox } from "../../../components/ScrollBox/ScrollBox";
import { useT } from "../../../i18n/i18n";
import { game, useGame } from "../../../app/state/store";
import { tr } from "../../../i18n/i18n";
import { useMusic } from "../../../audio";
import { raceTrack } from "../../../audio/tracks";
import { slotOfName, RACES, racePersonality } from "../../../game/engine/races";
import type { DialogView } from "../../../game/engine";
import {
  BAND_LABEL,
  STATUS_LABEL,
  TECH_LABEL,
  empireOf,
  loadRaceTexts,
  raceDescription,
  paragraphs,
  type RaceTexts,
} from "../../../game/diplomacy/diplomacy";
import type { DiplomacyEntry } from "../../../game/engine/diplomacy";
import { assetUrl } from "../../../resources/assetUrl";

// What the partnership level gives, in the words of the treaty dialog (rtq rule #104): 1 early-warning data, 2 refuelling (004aadd0), 3 and up repair as well.
const AGREEMENT_LABEL = ["None", "Early-warning data", "Refuels your ships", "Repairs and refuels your ships"];

// A list row: another empire, or our own (`own`: it has no relations with itself, so every relation field is empty and every action off).
type Row = DiplomacyEntry & { own?: boolean };
const relationLabel = (e: Row) =>
  e.own ? "Your empire" : e.fate ?? (e.met ? BAND_LABEL[e.band] : "Not met");
const ownRow = (race: string): Row => ({
  race,
  met: true,
  attitude: 0,
  attitudeMax: 1,
  band: "neutral",
  status: "neutral",
  partner: false,
  sharedScience: false,
  own: true,
});

/**
 * The empire the screen shows. Native 00434930 (a race is killed): when the screen shows the dead race, the selection moves to the player's own
 * empire (DAT_005b4ae4 = player) and the widgets are re-seated. Here the contact bit is dropped with the death, so a selected empire that is no longer met
 * (and is not us) falls back to our own.
 */
export const seatedRace = (rows: readonly Row[], selected: string | undefined, me: string): string => {
  const row = rows.find((e) => e.race === selected);
  return row && (row.own || row.met) ? row.race : me;
};

// One empire in the list: photo, name, relation state and the attitude bar. Selecting it opens the audience.
const Cell = ({
  e,
  selected,
  speaking,
  onPick,
}: {
  e: Row;
  selected: boolean;
  speaking?: boolean;
  onPick: (race: string) => void;
}) => {
  const t = useT();
  const info = empireOf(e.race);
  const name = t(info?.name ?? e.race);
  return (
    <button
      className={`dip__cell is-${e.band}${e.own ? " is-own" : ""}${selected ? " is-selected" : ""}${speaking ? " is-speaking" : ""}${e.met || speaking ? "" : " is-unmet"}`}
      aria-pressed={selected}
      disabled={!e.met}
      onClick={() => onPick(e.race)}
    >
      {info && <img className="dip__photo" src={info.photo} alt="" />}
      <span className="dip__caption">
        <Text bold className="dip__name">
          {name}
        </Text>
        <Text className={`dip__status is-${e.band}`}>
          {t(relationLabel(e))}
        </Text>
      </span>
    </button>
  );
};

// The native conversation clip of an empire (public/videos/<CODE>.webm, the code of its photo); the photo stays if the file cannot be played.
const Clip = ({ photo }: { photo: string }) => {
  const [failed, setFailed] = useState(false);
  const code = /\/([A-Z]+)\.\w+$/.exec(photo)?.[1];
  if (!code || failed) {
    return <img className="dip__photo is-large" src={photo} alt="" />;
  }
  return (
    <video
      className="dip__video is-large"
      src={assetUrl(`/videos/${code}.webm`)}
      poster={photo}
      autoPlay
      loop
      muted
      playsInline
      onError={() => setFailed(true)}
    />
  );
};

// The audience with the selected empire: attitude, agreements and the actions of the native dialog.
// Selected empire: its summary (read-only) and, once the conversation is started, the reply box and the actions of the native dialog.
const Audience = ({
  e,
  me,
  reply,
  about,
  talking,
  onStart,
  onEnd,
  script,
}: {
  e: Row;
  me?: string; // our race (native name): the colour of our answers
  reply: string | null;
  about: string;
  talking: boolean;
  onStart: () => void;
  onEnd: () => void;
  script?: DialogView;
}) => {
  const t = useT();
  const lang = useGame((g) => g.settings.language);
  const exchange = useGame((g) => (g.gameRules ?? g.settings).scientificExchange);
  const inDialog = useGame((g) => !!g.dialog); // no new audience while a game dialogue waits
  const say = (pieces: string[]) => pieces.map((p) => tr(lang, p)).join(""); // the script glues the pieces together
  const [preview, setPreview] = useState(false);
  useEffect(() => setPreview(false), [e.race, talking]);
  const [picked, setPicked] = useState<number | null>(null); // the chosen answer, sent by a second click on it
  const dialogKey = script ? `${script.text}|${script.options.map((o) => o.value).join(",")}` : "";
  useEffect(() => setPicked(null), [dialogKey]);
  const view = useGame((g) => g.diplomacy);
  const opponents = e.own
    ? view?.entries.filter((other) => other.status === "war").map((other) => other.race)
    : e.enemies;
  const enemyNames = opponents
    ?.filter((race) => !view?.entries.some((other) => other.race === race && other.fate))
    .map((race) => t(empireOf(race)?.name ?? race));
  const info = empireOf(e.race);
  const trait = info && racePersonality(info.code);
  const colonies = useGame((g) => {
    const slot = slotOfName(e.race);
    return g.systems.reduce((n, s) => n + (s.planetEcon?.filter((p) => p.econ.empire === slot).length ?? 0), 0);
  });
  const fleets = useGame((g) => g.fleets.filter((f) => f.owner === e.race).length);
  const raceColor = (race?: string) => RACES.find((x) => x.name === race)?.color;
  const merger = preview && e.merger && script && (
    <Merger key={e.race} race={e.race} offer={e.merger} close={() => setPreview(false)} />
  );
  let replyBlock = null;
  if (script) {
    replyBlock = (
      <div role="status" className="dip__dialog">
        <Text
          className="dip__speech"
          color={raceColor(e.race)}
        >{`— ${say(script.parts.length ? script.parts : [script.text])}`}</Text>
        {script.waitForChoice && (
          <div className="dip__choices" style={{ "--mine": raceColor(me) } as React.CSSProperties}>
            {script.options
              .filter((o) => o.label !== "in_the_favorable" || e.merger)
              .map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={`dip__choice${picked === o.value ? " is-picked" : ""}`}
                  aria-pressed={picked === o.value}
                  onClick={() => {
                    if (picked !== o.value) {
                      setPicked(o.value);
                    } else if (o.label === "in_the_favorable") {
                      // Keep Politics open while the player reviews the terms.
                      setPicked(null);
                      setPreview(true);
                    } else {
                      game.answerDialog(o.value);
                    }
                  }}
                >
                  {`— ${say(o.labelParts)}`}
                </button>
              ))}
          </div>
        )}
      </div>
    );
  } else if (reply) {
    replyBlock = (
      <div role="status">
        <Text className="dip__speech" color={raceColor(e.race)}>
          {reply
            .split(": ")
            .map((p) => t(p))
            .join(": ")}
        </Text>
      </div>
    );
  }
  return (
    <div
      className="dip__audience"
      role={talking ? "region" : undefined}
      aria-label={talking ? t("Audience") : undefined}
    >
      <div className="dip__info">
        <div className="dip__head">
          <div className="dip__who">
            <Text bold className="dip__title">
              {t(info?.name ?? e.race)}
            </Text>
            <Text className={`dip__status is-${e.band}`}>
              {t(relationLabel(e))}
            </Text>
          </div>
        </div>
        <div className="dip__facts">
          <div className="dip__col">
            {!e.own && (
              <>
                <Text className="dip__label">{t("Attitude")}</Text>
                <ProgressSlider
                  className="dip__attitude"
                  label={t("Attitude")}
                  value={e.attitude / e.attitudeMax}
                  disabled
                  onChange={() => {}}
                />
                <Text className="dip__value">{`${e.attitude}/${e.attitudeMax}`}</Text>
                <Text className="dip__label">{t("Status")}</Text>
                <Text className="dip__value is-wide">{t(STATUS_LABEL[e.status])}</Text>
              </>
            )}
            <Text className="dip__label">{t("At war with")}</Text>
            <Text className="dip__value is-wide dip__wars">{enemyNames?.join(", ") || t("None")}</Text>
          </div>
          {!e.own && (
            <div className="dip__col">
              <span className="dip__tip" title={t("Partners do not fight each other and share enemies.")}>
                <Text className="dip__label">{t("Military agreement")}</Text>
                <Text className="dip__value is-wide">{t(e.partner ? "Yes" : "No")}</Text>
              </span>
              <span
                className="dip__tip"
                title={t(
                  "Level 1: they share the stars they know. Level 2: your fleets refuel at their stars. Level 3: they are repaired there too.",
                )}
              >
                <Text className="dip__label">{t("Agreement level")}</Text>
                <Text className="dip__value is-wide">{t(AGREEMENT_LABEL[Math.min(e.partnerLevel ?? 0, 3)])}</Text>
              </span>
            </div>
          )}
          {(e.own || e.met) && (
            <div className="dip__col">
              <Text className="dip__label">{t("Colonies")}</Text>
              <Text className="dip__value is-wide">{colonies}</Text>
              <Text className="dip__label">{t("Fleets")}</Text>
              <Text className="dip__value is-wide">{fleets}</Text>
            </div>
          )}
          {!e.own && (
            <div className="dip__col">
              {e.tech && (
                <span className="dip__tip" title={t("Their scientists compared with yours.")}>
                  <Text className="dip__label">{t("Technology")}</Text>
                  <Text className={`dip__value is-wide is-${e.tech}`}>{t(TECH_LABEL[e.tech])}</Text>
                </span>
              )}
              <span
                className="dip__tip"
                title={t(
                  exchange
                    ? "Swaps up to a tenth of the smaller race's scientists with this partner; a scientist working abroad counts double."
                    : "Adds a quarter of your best partner's scientists to your research.",
                )}
              >
                <Text className="dip__label">{t("Joint research")}</Text>
                <Text className="dip__value is-wide">{t(e.sharedScience ? "Yes" : "No")}</Text>
              </span>
            </div>
          )}
        </div>
        {merger ||
          (talking ? (
            <div className="dip__row">
              <ScrollBox className="dip__reply">{replyBlock}</ScrollBox>
              {script ? (
                <div className="dip__actions">
                  <PlateButton
                    className="dip__action"
                    h={34}
                    disabled={script.waitForChoice} // a choice is confirmed by clicking the picked answer again; OK only moves a line without choices on
                    onPress={() => game.answerDialog(0)}
                  >
                    {t("OK")}
                  </PlateButton>
                </div>
              ) : (
                <div className="dip__actions">
                  <PlateButton
                    className="dip__action"
                    h={34}
                    disabled={inDialog || e.own || !e.met || e.status !== "neutral"}
                    onPress={() =>
                      game.diplomacyCommand({
                        type: "proposeAlliance",
                        race: e.race,
                      })
                    }
                  >
                    {t("Propose alliance")}
                  </PlateButton>
                  <PlateButton
                    className="dip__action"
                    h={34}
                    disabled={inDialog || e.own || !e.met || !(e.partner || e.status === "allied")}
                    onPress={() =>
                      game.diplomacyCommand({
                        type: "breakAgreement",
                        race: e.race,
                      })
                    }
                  >
                    {t("Break the military agreement")}
                  </PlateButton>
                  <PlateButton
                    className="dip__action"
                    h={34}
                    disabled={inDialog || e.own || !e.met || !e.sharedScience}
                    onPress={() =>
                      game.diplomacyCommand({
                        type: "stopJointResearch",
                        race: e.race,
                      })
                    }
                  >
                    {t("Stop joint scientific research")}
                  </PlateButton>
                  <PlateButton className="dip__action" h={34} disabled={inDialog} onPress={onEnd}>
                    {t("End conversation")}
                  </PlateButton>
                </div>
              )}
            </div>
          ) : (
            <div className="dip__row">
              <ScrollBox className="dip__reply">
                <div className="dip__about">
                  {paragraphs(about).map((p, i) => (
                    <Text key={i}>{p}</Text>
                  ))}
                  {trait && (
                    <Text bold>
                      {t("Personality")} · {t(trait.name)} · {t("Merger willingness")} {trait.modifier > 0 ? "+" : ""}
                      {trait.modifier}
                    </Text>
                  )}
                </div>
              </ScrollBox>
              <div className="dip__actions">
                <PlateButton className="dip__action" h={34} disabled={inDialog || e.own || !e.met} onPress={onStart}>
                  {t("Start conversation")}
                </PlateButton>
              </div>
            </div>
          ))}
      </div>
      <div className="dip__clip">
        {info &&
          (talking ? (
            <Clip key={e.race} photo={info.photo} />
          ) : (
            <img className="dip__photo is-large" src={info.photo} alt="" />
          ))}
      </div>
    </div>
  );
};

export const Diplomacy = () => {
  const t = useT();
  const view = useGame((g) => g.diplomacy);
  const reply = useGame((g) => g.diplomacyReply);
  const [sel, setSel] = useState(() => useGame.getState().diplomacyTarget);
  useEffect(() => {
    useGame.setState({ diplomacyTarget: undefined });
  }, []);
  const [talkingSelf, setTalking] = useState(false);
  const dialog = useGame((g) => g.dialog);
  const scriptRace = dialog && dialog.speakerRace != null ? RACES[dialog.speakerRace]?.name : undefined; // a script conversation: the audience with its speaker, opened by the game itself
  const talking = talkingSelf || scriptRace !== undefined;
  const lang = useGame((g) => g.settings.language);
  const [raceTexts, setRaceTexts] = useState<RaceTexts>();
  useEffect(() => {
    loadRaceTexts().then(setRaceTexts, () => {});
  }, []);
  const talkRef = useRef(false);
  talkRef.current = talking;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || useGame.getState().dialog || useGame.getState().battle) {
        return;
      } // a waiting script conversation must be answered; the battle screen owns the keys
      if (talkRef.current) {
        setTalking(false);
      } // Esc first ends the conversation (the empire stays selected), then leaves the screen
      else {
        game.toStarMap();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  const slot = (race: string) => slotOfName(race);
  const base: Row[] = view
    ? [ownRow(view.me), ...view.entries.map((e) => (e.race === scriptRace && !e.fate && !e.met ? { ...e, met: true } : e))]
    : []; // the conversation itself is the meeting
  if (view && scriptRace && !base.some((r) => r.race === scriptRace)) {
    base.push({ ...ownRow(scriptRace), own: false });
  } // the speaker is met by the conversation itself
  const rows: Row[] = view ? base.sort((a, b) => slot(a.race) - slot(b.race)) : []; // always the fixed order of RACES (Sharatars ... Urgans), our own empire in its place
  // Scoreboard navigation can highlight an unmet empire without granting contact.
  const unmet = rows.find(e => e.race === sel && !e.met && !e.fate);
  const cur = view ? (scriptRace ?? unmet?.race ?? seatedRace(rows, sel, view.me)) : undefined;
  const seatedOwn = !!view && cur === view.me;
  useEffect(() => {
    if (seatedOwn) {
      setTalking(false);
    }
  }, [seatedOwn]); // the dead empire's conversation ends with it
  const chosen = rows.find((e) => e.race === cur);
  useMusic(chosen && talking ? raceTrack(chosen.race) : undefined); // a started conversation plays that empire's own theme; the list alone keeps the screen music
  return (
    <div className="dip">
      <Starfield />
      <div className="dip__list">
        <Text bold className="dip__heading">
          {t("Diplomacy")}
        </Text>
        <ScrollBox className="dip__cells">
          <div className="dip__grid">
            {rows.map((e) => (
              <Cell
                key={e.race}
                e={e}
                selected={e.race === cur}
                speaking={e.race === scriptRace}
                onPick={(r) => {
                  setTalking(false);
                  setSel(r);
                }}
              />
            ))}
          </div>
        </ScrollBox>
      </div>
      <div className="dip__panel">
        {chosen?.met ? (
          <Audience
            e={chosen}
            me={view?.me}
            reply={reply}
            about={raceTexts ? raceDescription(raceTexts, chosen.race, lang) : ""}
            talking={talking}
            script={scriptRace === chosen.race ? (dialog ?? undefined) : undefined}
            onStart={() => {
              game.diplomacyClear();
              if (!game.talkTo(RACES.findIndex((r) => r.name === chosen.race))) {
                setTalking(true);
              }
            }}
            onEnd={() => setTalking(false)}
          />
        ) : (
          <Text className="dip__hint">{chosen ? t("Not met") : t("Select an empire to open an audience")}</Text>
        )}
      </div>
      <div className="dip__exit">
        <PlateButton w={145.5} h={42} disabled={!!dialog} onPress={game.toStarMap}>
          {t("Back")}
        </PlateButton>
      </div>
    </div>
  );
};
