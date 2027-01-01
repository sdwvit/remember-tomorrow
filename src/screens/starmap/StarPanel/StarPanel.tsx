import { RACES } from "../../../game/engine/races";
import "./StarPanel.css";
import "../FleetPanel/FleetPanel.css";
import { ScrollBox } from "../../../components/ScrollBox/ScrollBox";
import { Text } from "../../../components/Text/Text";
import { game, useGame, type StarSystem } from "../../../app/state/store";
import { useT } from "../../../i18n/i18n";
import { queueText } from "../../../i18n/queueText";
import { assetUrl } from "../../../resources/assetUrl";
import { NEUTRAL_OWNER, PLANET_TYPE } from "../../../game/engine/nativeWords";

// Star details of the star map's right panel (native FUN_004a1130, one block per planet). Own planets: blue-violet text with Pop/Free numbers;
// other races' planets of an explored star: tan text without those numbers; a star the player has not explored: an empty (black) panel.
// Art: public/ui/economy/planets/ (tools/assets/web_planets.py). A planet sphere turns (its 31 frames, 32 for the rich planet's Earth) only while hovered.
// sphere size and layout are in StarPanel.css, in units of the panel width (cqw), so the panel scales with the window
const MOVIE_NORMAL = [4, 1, 0, 2, 6]; // Normal planet art variant, selected by planet id
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"]; // native shows I..III then "IV" (cap 4 planets per star); the web goes on
export const numeral = (i: number) => ROMAN[i] ?? String(i + 1);

// scenario type word (Russian) -> English label, translated through t()
const TYPE: Record<string, string> = {
  [PLANET_TYPE.rich]: "Rich",
  [PLANET_TYPE.poor]: "Poor",
  [PLANET_TYPE.normal]: "Normal",
};
const ROW = {
  pop: "Population: {n}",
  free: "Free: {n}",
  prod: "Production: {n}%",
  science: "Science: {n}%",
  growth: "Growth: {n}%",
} as const;
const sign = (n: number) => (n > 0 ? "+" : "") + n; // negative numbers carry their own minus

// native empire id -> main-menu race picture (public/races). Order = the owner-adjective table at exe 0x4dda20 (Sharatar, Erian, Dril, Gavak, Logan,
// Magellan, Human, Vagal, Urgan); Dril, Logan and Urgan are not playable: their pictures are user-supplied (assets/art/races), so every empire 0..8 has one.
const RACE_PHOTO: Record<number, string> = Object.fromEntries(RACES.map((r) => [r.slot, r.photo]));
export const leaderSrc = (empire: number): string => RACE_PHOTO[empire] ?? assetUrl(`/ui/economy/planets/leader${empire}.png`);

export const movieOf = (type: string, planetId: number): number => {
  if (type === PLANET_TYPE.rich) {
    return 3;
  }
  if (type === PLANET_TYPE.poor) {
    return 5;
  }
  return MOVIE_NORMAL[planetId % MOVIE_NORMAL.length];
};

// frames of each movie strip (web_planets.py): most movies have 31, the rich planet's Earth has 32 (cut from the gif)
export const FRAMES: Record<number, number> = { 3: 32 };
const Sphere = ({ movie }: { movie: number }) => (
  <div
    className="starpanel__sphere"
    data-movie={movie}
    style={
      {
        backgroundImage: `url(${assetUrl(`/ui/economy/planets/planet${movie}.png`)})`,
        "--frames": FRAMES[movie] ?? 31,
      } as React.CSSProperties
    }
  />
);

export const StarPanel = ({ system, playerRace }: { system: StarSystem; playerRace?: string }) => {
  const relicSlot = useGame(g => g.relics?.planets.find(p => p.starId === system.id)?.slot);
  const mine = playerRace ?? useGame.getState().playerRace;
  const t = useT();
  const row = (k: keyof typeof ROW, n: number) =>
    t(ROW[k]).replace("{n}", k === "pop" || k === "free" ? String(n) : sign(n));
  if (system.explored === false) {
    return (
      <ScrollBox className="starpanel starpanel--empty">
        <div className="fleetp">
          <Text size={16}>{t("Unknown system")}</Text>
        </div>
      </ScrollBox>
    );
  }
  const planets = system.planetList ?? [];
  return (
    <ScrollBox className="starpanel">
      <div className="starpanel__in">
        {planets.map((p, i) => {
          const e = system.planetEcon?.find((q) => q.id === p.id)?.econ;
          const own = p.owner === mine && mine !== "";
          const neutral = !own && (p.owner === NEUTRAL_OWNER || !e || e.empire >= 9); // nobody lives there: neutral colour, no leader
          const mod = (m: number | undefined) => (m === undefined ? 0 : Math.trunc(m * 100 - 100));
          const current = own && p.id != null ? game.planetQueue(p.id)[0] : undefined; // the item being built (a project or a ship)
          const type = /^normal[0-9]+$/i.test(p.type) ? PLANET_TYPE.normal : p.type;
          const tl = TYPE[type] ? t(TYPE[type]) : type;
          let planetKind = "is-other";
          if (own) {
            planetKind = "is-own is-link";
          } else if (neutral) {
            planetKind = "is-neutral";
          }
          return (
            <div
              key={p.id ?? i}
              className={`starpanel__planet ${planetKind}`}
              onClick={own && p.id != null ? () => game.openPlanet(p.id!) : undefined}
            >
              <div className="starpanel__head">
                {!neutral && e && e.empire >= 0 && e.empire < 9 && (
                  <img className="starpanel__leader" src={leaderSrc(e.empire)} alt="" />
                )}
                <Text className="starpanel__name" color={relicSlot === i ? "#ffd700" : undefined}>
                  {`${t(system.name)}-${numeral(i)}`}
                </Text>
              </div>
              <div className="starpanel__body">
                <div className="starpanel__pic">
                  <div className="starpanel__res">
                    {e?.resources.map(
                      (on, k) => on && <img key={k} src={assetUrl(`/ui/economy/planets/resource${k}.png`)} alt="" />,
                    )}
                  </div>
                  <Sphere movie={movieOf(p.type, p.id ?? i)} />
                </div>
                <div className="starpanel__rows">
                  <Text>({tl})</Text>
                  {own && e && <Text>{row("pop", Math.trunc(e.stockTotal))}</Text>}
                  {own && e && <Text>{row("free", Math.trunc(e.freeStock))}</Text>}
                  {e && mod(e.prodMod) !== 0 && <Text>{row("prod", mod(e.prodMod))}</Text>}
                  {e && mod(e.sciMod) !== 0 && <Text>{row("science", mod(e.sciMod))}</Text>}
                  {e && mod(e.popMod) !== 0 && <Text>{row("growth", mod(e.popMod))}</Text>}
                  {current && <Text className="starpanel__current">{queueText(current, t)}</Text>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </ScrollBox>
  );
};
