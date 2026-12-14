import { useEffect, useRef, useState } from "react";
import "./Diplomacy.css";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { Text, ProgressSlider, Starfield, ScrollBox } from "../../../ui";
import { useT } from "../../../lib/i18n";
import { game, useGame } from "../../../app/store";
import { tr } from "../../../lib/i18n";
import { useMusic } from "../../../audio";
import { raceTrack } from "../../../audio/tracks";
import { slotOfNativeName, RACES } from "../../../engine/races";
import type { DialogView } from "../../../engine/types";
import {
  BAND_LABEL,
  STATUS_LABEL,
  empireOf,
  loadRaceTexts,
  raceDescription,
  paragraphs,
  type RaceTexts,
} from "../../../game/diplomacy";
import type { DiplomacyEntry } from "../../../engine/diplomacy";
import { assetUrl } from "../../../lib/assetUrl";

const optionHeight = (label: string) =>
  28 + 14 * (Math.ceil(label.length / 32) - 1); // a script option wraps inside its plate (a quarter of the panel wide, small font): about 32 characters a line

// A list row: another empire, or our own (`own`: it has no relations with itself, so every relation field is empty and every action off).
type Row = DiplomacyEntry & { own?: boolean };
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
export const seatedRace = (
  rows: readonly Row[],
  selected: string | undefined,
  me: string,
): string => {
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
          {e.own ? t("Your empire") : t(e.met ? BAND_LABEL[e.band] : "Not met")}
        </Text>
      </span>
    </button>
  );
};

// The native conversation clip of an empire (public/videos/<CODE>.webm, the code of its photo); the photo stays if the file cannot be played.
const Clip = ({ photo }: { photo: string }) => {
  const [failed, setFailed] = useState(false);
  const code = /\/([A-Z]+)\.\w+$/.exec(photo)?.[1];
  if (!code || failed)
    return <img className="dip__photo is-large" src={photo} alt="" />;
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
  reply,
  about,
  talking,
  onStart,
  onEnd,
  script,
}: {
  e: Row;
  reply: string | null;
  about: string;
  talking: boolean;
  onStart: () => void;
  onEnd: () => void;
  script?: DialogView;
}) => {
  const t = useT();
  const lang = useGame((g) => g.settings.language);
  const say = (pieces: string[]) => pieces.map((p) => tr(lang, p)).join(""); // the script glues the pieces together
  const info = empireOf(e.race);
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
              {e.own
                ? t("Your empire")
                : t(e.met ? BAND_LABEL[e.band] : "Not met")}
            </Text>
          </div>
        </div>
        {!e.own && (
          <div className="dip__facts">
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
            <Text className="dip__value is-wide">
              {t(STATUS_LABEL[e.status])}
            </Text>
            <Text className="dip__label">{t("Military agreement")}</Text>
            <Text className="dip__value is-wide">
              {t(e.partner ? "Yes" : "No")}
            </Text>
            <Text className="dip__label">{t("Joint research")}</Text>
            <Text className="dip__value is-wide">
              {t(e.sharedScience ? "Yes" : "No")}
            </Text>
          </div>
        )}
        {talking ? (
          <>
            <ScrollBox className="dip__reply">
              {script ? (
                <div role="status">
                  <Text>
                    {say(script.parts.length ? script.parts : [script.text])}
                  </Text>
                </div>
              ) : reply ? (
                <div role="status">
                  <Text>
                    {reply
                      .split(": ")
                      .map((p) => t(p))
                      .join(": ")}
                  </Text>
                </div>
              ) : null}
            </ScrollBox>
            {script ? (
              <div className="dip__actions">
                {script.waitForChoice ? (
                  script.options.map((o) => (
                    <PlateButton
                      key={o.value}
                      className="dip__action dip__action--script"
                      h={optionHeight(say(o.labelParts))}
                      onPress={() => game.answerDialog(o.value)}
                    >
                      {say(o.labelParts)}
                    </PlateButton>
                  ))
                ) : (
                  <PlateButton
                    className="dip__action"
                    h={34}
                    onPress={() => game.answerDialog(0)}
                  >
                    {t("OK")}
                  </PlateButton>
                )}
              </div>
            ) : (
              <div className="dip__actions">
                <PlateButton
                  className="dip__action"
                  h={34}
                  disabled={e.own || !e.met || e.status !== "neutral"}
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
                  disabled={
                    e.own || !e.met || !(e.partner || e.status === "allied")
                  }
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
                  disabled={e.own || !e.met || !e.sharedScience}
                  onPress={() =>
                    game.diplomacyCommand({
                      type: "stopJointResearch",
                      race: e.race,
                    })
                  }
                >
                  {t("Stop joint scientific research")}
                </PlateButton>
                <PlateButton className="dip__action" h={34} onPress={onEnd}>
                  {t("End conversation")}
                </PlateButton>
              </div>
            )}
          </>
        ) : (
          <>
            <ScrollBox className="dip__reply">
              <div className="dip__about">
                {paragraphs(about).map((p, i) => (
                  <Text key={i}>{p}</Text>
                ))}
              </div>
            </ScrollBox>
            <div className="dip__actions">
              <PlateButton
                className="dip__action"
                h={34}
                disabled={e.own || !e.met}
                onPress={onStart}
              >
                {t("Start conversation")}
              </PlateButton>
            </div>
          </>
        )}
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
  const [sel, setSel] = useState<string>();
  const [talkingSelf, setTalking] = useState(false);
  const dialog = useGame((g) => g.dialog);
  const scriptRace =
    dialog && dialog.speakerRace != null
      ? RACES[dialog.speakerRace]?.nativeName
      : undefined; // a script conversation: the audience with its speaker, opened by the game itself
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
      if (e.key !== "Escape" || useGame.getState().dialog) return; // a waiting script conversation must be answered
      if (talkRef.current)
        setTalking(false); // Esc first ends the conversation (the empire stays selected), then leaves the screen
      else game.toStarMap();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  const slot = (race: string) => slotOfNativeName(race);
  const base: Row[] = view
    ? [
        ownRow(view.me),
        ...view.entries.map((e) =>
          e.race === scriptRace && !e.met ? { ...e, met: true } : e,
        ),
      ]
    : []; // the conversation itself is the meeting
  if (view && scriptRace && !base.some((r) => r.race === scriptRace))
    base.push({ ...ownRow(scriptRace), own: false }); // the speaker is met by the conversation itself
  const rows: Row[] = view
    ? base.sort((a, b) => slot(a.race) - slot(b.race))
    : []; // always the fixed order of RACES (Sharatars ... Urgans), our own empire in its place
  const cur = view ? (scriptRace ?? seatedRace(rows, sel, view.me)) : undefined; // entering the screen selects our own empire
  const seatedOwn = !!view && cur === view.me;
  useEffect(() => {
    if (seatedOwn) setTalking(false);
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
        {chosen ? (
          <Audience
            e={chosen}
            reply={reply}
            about={
              raceTexts ? raceDescription(raceTexts, chosen.race, lang) : ""
            }
            talking={talking}
            script={
              scriptRace === chosen.race ? (dialog ?? undefined) : undefined
            }
            onStart={() => {
              game.diplomacyClear();
              if (
                !game.talkTo(
                  RACES.findIndex((r) => r.nativeName === chosen.race),
                )
              )
                setTalking(true);
            }}
            onEnd={() => setTalking(false)}
          />
        ) : (
          <Text className="dip__hint">
            {t("Select an empire to open an audience")}
          </Text>
        )}
      </div>
      <div className="dip__exit">
        <PlateButton
          w={145.5}
          h={42}
          disabled={!!dialog}
          onPress={game.toStarMap}
        >
          {t("Back")}
        </PlateButton>
      </div>
    </div>
  );
};
