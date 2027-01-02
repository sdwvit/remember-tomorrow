import { ContextMenu } from "./ContextMenu";
import { useEffect, useState } from "react";
import { preload } from "react-dom";
import { Row } from "../../../components/Row/Row";
import { Col } from "../../../components/Box/Box";
import { Text } from "../../../components/Text/Text";
import { Button } from "../../../components/Button/Button";
import { ScrollBox } from "../../../components/ScrollBox/ScrollBox";
import { Frame } from "../../../components/Frame/Frame";
import { ArtButton, LevelButton, SlotButton } from "../../../components/ArtButton/ArtButton";
import { PlateButton } from "../../../components/PlateButton/PlateButton";
import { useT } from "../../../i18n/i18n";
import { CustomDifficulty } from "../CustomDifficulty/CustomDifficulty";
import { Settings } from "../Settings/Settings";
import { SlotMenu, type SlotPosition } from "./SlotMenu";
import "./MainMenu.css";
import { useGame, game, canContinue as canContinueSel, canSave, canStart } from "../../../app/state/store";
import { assetUrl } from "../../../resources/assetUrl";

// The difficulty row is DIFF_ROW_H tall at full size and scales down with the window; its buttons are shares of it.
const newGameLabel = (mode: string | null, ok: boolean) => {
  if (mode === "new") {
    return "Pick a save slot for the new game";
  }
  return ok ? "New game" : "Select scenario for new game";
};
// Every save slot has the same box (concept art is 800 px tall, about 0.7-0.8 wide to high, cropped to fit); 4 slots plus gaps fill the column.
const SLOT_W = 130;
const SLOT_H = 159; // 130 x 159 keeps the 80:98 ratio
const SLOT_H_TALL = SLOT_H + 60; // slots 4 and 8 (the bottom ones, with the big cut corner) are taller
const DIFF_ROW_H = 160; // every difficulty picture is this tall (the width keeps its ratio)

// The pictures (race art, save slots, difficulty row) scale together by one factor k, applied as CSS zoom, so shapes, the 24 px corner clips and
// ratios look the same at every size. k = 1 at full size (1344x840 and up); it follows the smaller of what the height and the width allow:
//   height: slots column 720 (3 x 159 + 219 + gaps) + difficulty row 320 + 10 gap + 40 frame padding + about 60 of title and list minimum
//   width: the 2x difficulty row (about 1880) + 40 frame padding, or four 150 px columns + 4 gaps + the centre column 340 + 40 frame padding
// Race art goes below k = 0.5 (about 720 px wide / 450 px high), the slots below k = 0.35 (about 580 px wide / 350 px high).
export const menuScale = (w: number, h: number) => {
  const k = Math.min(1, (h - 110) / 1040, (w - 420) / 640, (w - 40) / 1880);
  return { k: Math.max(0.2, k), races: k >= 0.5, slots: k >= 0.35 };
};
const useMenuScale = () => {
  const [s, set] = useState(() => menuScale(window.innerWidth, window.innerHeight));
  useEffect(() => {
    const on = () => set(menuScale(window.innerWidth, window.innerHeight));
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  // the stylesheet reads the factor and the two hide flags from the root element
  useEffect(() => {
    const r = document.documentElement;
    r.style.setProperty("--menu-k", String(s.k));
    r.dataset.menuRaces = s.races ? "1" : "0";
    r.dataset.menuSlots = s.slots ? "1" : "0";
    return () => {
      r.style.removeProperty("--menu-k");
      delete r.dataset.menuRaces;
      delete r.dataset.menuSlots;
    };
  }, [s]);
  return s;
};

// The rest of the layout (title shape, scenario list, button column) is in MainMenu.css.

const scenarioId = (file: string) => file.replace(/\.scn$/i, "");

export function MainMenu() {
  // CSS only requests these plates on the first hover and press.
  preload(assetUrl("/ui/common/plates/hover.png"), { as: "image", fetchPriority: "low" });
  preload(assetUrl("/ui/common/plates/pressed.png"), { as: "image", fetchPriority: "low" });
  const scenarios = useGame((g) => g.scenarios);
  const lang = useGame((g) => g.settings.language);
  const t = useT();
  const canContinue = useGame(canContinueSel);
  const saveOn = useGame(canSave);
  const inGame = useGame((g) => g.inGame);
  useMenuScale();
  // UI-only state stays local until we commit.
  const [selection, setSelection] = useState(() => {
    const params = new URLSearchParams(location.search);
    const difficulty = params.get("difficulty");
    return {
      id: params.get("scenario"),
      race: params.get("race") ?? "HUMAN",
      level: difficulty === "EASY" || difficulty === "HARD" ? difficulty : "NORM",
      custom: !inGame && params.get("custom") === "1",
    };
  });
  // Resolve the id when the host supplies the scenario list. Full .SCN links belong to the router.
  const index = scenarios.findIndex(({ file }) => scenarioId(file) === selection.id);
  const scenario = index < 0 ? null : index;
  const level = selection.level;
  // the picked scenario decides which races are playable; with none picked, none are
  const allowed = scenario === null ? [] : (scenarios[scenario]?.races ?? []);
  const race = scenario === null || allowed.includes(selection.race) ? selection.race : (allowed[0] ?? "HUMAN");
  const update = (changes: Partial<typeof selection>) => {
    const next = { ...selection, race, ...changes };
    setSelection(next);
    const url = new URL(location.href);
    const params = url.searchParams;
    if (next.id) {
      params.set("scenario", next.id);
      params.set("race", next.race);
      params.set("difficulty", next.level);
    } else {
      params.delete("scenario");
      params.delete("race");
      params.delete("difficulty");
    }
    if (next.custom) params.set("custom", "1");
    else params.delete("custom");
    history.replaceState(history.state, "", url);
  };
  const setRace = (race: string) => update({ race });
  const setLevel = (level: string) => update({ level });
  const [difficultyMenu, setDifficultyMenu] = useState<{ level: string; x: number; y: number } | null>(null);
  const showDifficultyMenu = (level: string) => (event: React.MouseEvent) => {
    if (canStart(scenario)) setDifficultyMenu({ level, x: event.clientX, y: event.clientY });
  };
  // in a game the menu shows that game: its scenario, race and level selected, nothing else pickable (Terminate game first)
  const running = useGame((g) => g.running);
  const engineError = useGame((g) => g.engineError);
  const live = inGame && running !== null;
  const slotsMode = useGame((g) => g.slotsMode);
  const [slotMenu, setSlotMenu] = useState<SlotPosition | null>(null);
  const modal = slotsMode !== null; // Save / Load open: only the slots stay active (Esc or picking a slot leaves it)
  const shownScenario = live ? scenarios.findIndex((x) => x.file === running.scenario) : scenario;
  const shownRace = live ? running.race : race;
  const shownLevel = live ? running.level : level;
  const playable = (r: string) => !live && allowed.includes(r);
  const dim = (r: string) => modal || (live ? r !== running.race : !playable(r)); // art that is not the running / pickable one
  useEffect(() => game.slotsOff, []); // leaving the menu cancels Save / Load mode
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && useGame.getState().slotsMode && game.slotsOff();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  useEffect(() => {
    if (slotsMode !== "load") {
      return;
    }
    const open = (event: MouseEvent) => {
      const slot = event.target instanceof Element && event.target.closest<HTMLElement>(".menu__slots [data-slot]");
      if (!slot) {
        return;
      }
      event.preventDefault();
      setSlotMenu({ n: Number(slot.dataset.slot), x: event.clientX, y: event.clientY });
    };
    window.addEventListener("contextmenu", open);
    return () => {
      window.removeEventListener("contextmenu", open);
      setSlotMenu(null);
    };
  }, [slotsMode]);

  return (
    <Frame grow={1} pad={20}>
      <Settings />
      {slotsMode === "load" && slotMenu && <SlotMenu position={slotMenu} close={() => setSlotMenu(null)} />}
      {difficultyMenu && !modal && !live && (
        <ContextMenu x={difficultyMenu.x} y={difficultyMenu.y} close={() => setDifficultyMenu(null)}>
          <button
            role="menuitem"
            onClick={() => {
              setDifficultyMenu(null);
              update({ level: difficultyMenu.level, custom: true });
            }}
          >
            {t("Custom difficulty")}
          </button>
        </ContextMenu>
      )}
      {selection.custom && scenario !== null && !live && (
        <CustomDifficulty
          start={{ scenario: scenarios[scenario].file, race, level }}
          onCancel={() => update({ custom: false })}
        />
      )}
      <Col className="menu__body" shrink>
        <Row className="menu__main" shrink>
          <Col className="menu__races">
            <ArtButton
              className="art--cut-br-50"
              photo={assetUrl("/ui/common/races/HUMAN.jpg")}
              w={143}
              h={169}
              selected={shownRace === "HUMAN"}
              label={t("Humans")}
              inert={dim("HUMAN")}
              disabled={live || modal}
              onPress={() => setRace("HUMAN")}
            />
            <ArtButton
              className="art--cut-tr-50"
              photo={assetUrl("/ui/common/races/VAGAL.jpg")}
              flip
              w={124}
              h={115}
              selected={shownRace === "VAGAL"}
              label={t("Vagals")}
              inert={dim("VAGAL")}
              disabled={live || modal}
              onPress={() => setRace("VAGAL")}
            />
            <ArtButton
              className="art--cut-br-100"
              labelTop
              photo={assetUrl("/ui/common/races/SHARA.jpg")}
              w={126}
              h={223}
              selected={shownRace === "SHARA"}
              label={t("Sharatars")}
              inert={dim("SHARA")}
              disabled={live || modal}
              onPress={() => setRace("SHARA")}
            />
          </Col>
          <Col className="menu__slots">
            <SlotButton n={1} w={SLOT_W} h={SLOT_H} />
            <SlotButton n={2} w={SLOT_W} h={SLOT_H} />
            <SlotButton n={3} w={SLOT_W} h={SLOT_H} />
            <SlotButton n={4} w={SLOT_W} h={SLOT_H_TALL} />
          </Col>
          <Col className="menu__centre" shrink>
            <Col className="menu__title" shrink>
              {/* the outline: the same shape filled with the frame colour, the black shape one pixel inside it */}
              <Col className="menu__title-inner" shrink>
                <Text className="menu__title-text" bold>
                  {t("Scenarios")}
                </Text>
              </Col>
            </Col>
            <ScrollBox className="menu__scenarios" shrink>
              {scenarios.map(({ file, en, uk }, i) => (
                <Row key={file} className="menu__scenario-row">
                  <Button
                    disabled={live || modal}
                    onPress={() => {
                      const next = scenario === i ? null : i;
                      const races = scenarios[i].races;
                      update({
                        id: next === null ? null : scenarioId(file),
                        race: races.includes(race) ? race : (races[0] ?? "HUMAN"),
                      });
                    }}
                  >
                    <Text className={`menu__scenario${i === shownScenario ? " is-picked" : ""}`}>
                      {lang === "uk" ? (uk ?? en) : en}
                    </Text>
                  </Button>
                </Row>
              ))}
            </ScrollBox>
            <Col className="menu__buttons" shrink>
              {!inGame && (
                <PlateButton
                  className="menu__button"
                  disabled={modal || !canStart(scenario)}
                  onPress={() => {
                    scenario !== null &&
                      game.chooseNewGameSlot({
                        scenario: scenarios[scenario].file,
                        race,
                        level,
                      });
                  }}
                >
                  {t(newGameLabel(slotsMode, canStart(scenario)))}
                </PlateButton>
              )}
              {engineError && (
                <div role="alert">
                  <Text size={12}>{t(engineError)}</Text>
                </div>
              )}
              <PlateButton className="menu__button" disabled={modal || !canContinue} onPress={game.continueGame}>
                {t("Continue")}
              </PlateButton>
              {inGame && (
                <PlateButton className="menu__button" disabled={modal || !saveOn} onPress={game.saveGame}>
                  {t("Save game")}
                </PlateButton>
              )}
              <PlateButton className="menu__button" disabled={modal} onPress={game.loadGame}>
                {t("Load game")}
              </PlateButton>
              {inGame && (
                <PlateButton className="menu__button" disabled={modal} onPress={game.surrender}>
                  {t("Surrender")}
                </PlateButton>
              )}
              {inGame && (
                <PlateButton
                  className="menu__button"
                  disabled={modal}
                  onPress={() => {
                    game.terminateGame();
                    update({ id: null, race: "HUMAN", level: "NORM", custom: false });
                  }}
                >
                  {t("Terminate game")}
                </PlateButton>
              )}
              <PlateButton className="menu__button" disabled={modal} onPress={game.options}>
                {t("Settings")}
              </PlateButton>
            </Col>
          </Col>
          <Col className="menu__slots">
            <SlotButton n={5} w={SLOT_W} h={SLOT_H} />
            <SlotButton n={6} w={SLOT_W} h={SLOT_H} />
            <SlotButton n={7} w={SLOT_W} h={SLOT_H} />
            <SlotButton n={8} w={SLOT_W} h={SLOT_H_TALL} />
          </Col>
          <Col className="menu__races">
            <ArtButton
              className="art--cut-bl-50"
              photo={assetUrl("/ui/common/races/MAGEL.png")}
              w={146}
              h={171}
              selected={shownRace === "MAGEL"}
              label={t("Magellans")}
              inert={dim("MAGEL")}
              disabled={live || modal}
              onPress={() => setRace("MAGEL")}
            />
            <ArtButton
              className="art--cut-tl-50"
              photo={assetUrl("/ui/common/races/ERIAN.jpg")}
              w={130}
              h={115}
              selected={shownRace === "ERIAN"}
              label={t("Erians")}
              inert={dim("ERIAN")}
              disabled={live || modal}
              onPress={() => setRace("ERIAN")}
            />
            <ArtButton
              className="art--cut-bl-100"
              labelTop
              photo={assetUrl("/ui/common/races/GAVAK.jpg")}
              w={137}
              h={229}
              selected={shownRace === "GAVAK"}
              label={t("Gavaks")}
              inert={dim("GAVAK")}
              disabled={live || modal}
              onPress={() => setRace("GAVAK")}
            />
          </Col>
        </Row>
        <Row className="menu__levels" shrink>
          <LevelButton
            pic="EASY"
            label={t("Weak enemies")}
            labelLeft="5%"
            indent={[1.5, 0]}
            of={DIFF_ROW_H}
            inert={live ? shownLevel !== "EASY" : scenario === null}
            disabled={live || modal}
            w={214}
            h={160}
            selected={shownLevel === "EASY"}
            onPress={() => setLevel("EASY")}
            onContextMenu={showDifficultyMenu("EASY")}
          />
          <LevelButton
            pic="NORM"
            label={t("Experienced enemies")}
            indent={[0, 2]}
            of={DIFF_ROW_H}
            inert={live ? shownLevel !== "NORM" : scenario === null}
            disabled={live || modal}
            w={483}
            h={160}
            selected={shownLevel === "NORM"}
            onPress={() => setLevel("NORM")}
            onContextMenu={showDifficultyMenu("NORM")}
          />
          <LevelButton
            pic="HARD"
            label={t("Real enemies")}
            labelRight="5%"
            of={DIFF_ROW_H}
            inert={live ? shownLevel !== "HARD" : scenario === null}
            disabled={live || modal}
            w={222}
            h={160}
            selected={shownLevel === "HARD"}
            onPress={() => setLevel("HARD")}
            onContextMenu={showDifficultyMenu("HARD")}
          />
        </Row>
      </Col>
    </Frame>
  );
}
