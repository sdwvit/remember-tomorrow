import { RACES } from "../../../engine/races";
import "./StarPanel.css";
import { ScrollBox, Text } from "../../../ui";
import { game, useGame, type StarSystem } from "../../../app/store";
import { assetUrl } from "../../../lib/assetUrl";

// Star details of the star map's right panel (native FUN_004a1130, one block per planet). Own planets: blue-violet text with Pop/Free numbers;
// other races' planets of an explored star: tan text without those numbers; a star the player has not explored: an empty (black) panel.
// Art: web/public/ui/planets/ (tools/assets/web_planets.py). A planet sphere turns (its 31 frames, 32 for the rich planet's Earth) only while hovered.
// sphere size and layout are in StarPanel.css, in units of the panel width (cqw), so the panel scales with the window
const MOVIE_NORMAL = [4, 1, 0, 2]; // PLANTYPE.INI: the four "Нормальная" variants (which one a planet gets is not in the scenario file: by planet id)
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"]; // native shows I..III then "IV" (cap 4 planets per star); the web goes on
export const numeral = (i: number) => ROMAN[i] ?? String(i + 1);

// scenario type name (Russian) -> English label / Ukrainian label (game/lang)
const TYPE: Record<string, [string, string]> = {
  Богатая: ["Rich", "Багата"],
  Бедная: ["Poor", "Бідна"],
  Нормальная: ["Normal", "Нормальна"],
};
const ROW: Record<string, [string, string]> = {
  "Pop: {n}": ["Population: {n}", "Населення: {n}"],
  "Free: {n}": ["Free: {n}", "Вільно: {n}"],
  "Prod: {n}": ["Production: {n}%", "Виробництво: {n}%"],
  "Science: {n}": ["Science: {n}%", "Наука: {n}%"],
  "Growth: {n}": ["Growth: {n}%", "Приріст: {n}%"],
};
const sign = (n: number) => (n > 0 ? "+" : "") + n; // negative numbers carry their own minus

// native empire id -> main-menu race picture (public/races). Order = the owner-adjective table at exe 0x4dda20 (Sharatar, Erian, Dril, Gavak, Logan,
// Magellan, Human, Vagal, Urgan); Dril, Logan and Urgan are not playable: their pictures are user-supplied (assets/art/races), so every empire 0..8 has one.
const RACE_PHOTO: Record<number, string> = Object.fromEntries(
  RACES.map((r) => [r.slot, r.photo]),
);
export const leaderSrc = (empire: number): string =>
  RACE_PHOTO[empire] ?? assetUrl(`/ui/planets/leader${empire}.png`);

export const movieOf = (type: string, planetId: number): number =>
  type === "Богатая" ? 3 : type === "Бедная" ? 5 : MOVIE_NORMAL[planetId % 4];

// frames of each movie strip (web_planets.py): the 8 PLANTYPE movies have 31, the rich planet's Earth has 32 (cut from the gif)
export const FRAMES: Record<number, number> = { 3: 32 };
const Sphere = ({ movie }: { movie: number }) => (
  <div
    className="starpanel__sphere"
    data-movie={movie}
    style={
      {
        backgroundImage: `url(/ui/planets/planet${movie}.png)`,
        "--frames": FRAMES[movie] ?? 31,
      } as React.CSSProperties
    }
  />
);

export const StarPanel = ({
  system,
  playerRace,
}: {
  system: StarSystem;
  playerRace?: string;
}) => {
  const lang = useGame((g) => g.settings.language);
  const mine = playerRace ?? useGame.getState().playerRace;
  const li = lang === "uk" ? 1 : 0;
  const row = (k: string, n: number) =>
    ROW[k][li].replace(
      "{n}",
      k === "Pop: {n}" || k === "Free: {n}" ? String(n) : sign(n),
    );
  if (system.explored === false)
    return <ScrollBox className="starpanel starpanel--empty" />;
  const planets = system.planetList ?? [];
  return (
    <ScrollBox className="starpanel">
      <div className="starpanel__in">
        {planets.map((p, i) => {
          const e = system.planetEcon?.find((q) => q.id === p.id)?.econ;
          const own = p.owner === mine && mine !== "";
          const neutral = !own && (p.owner === "Ничья" || !e || e.empire >= 9); // nobody lives there: neutral colour, no leader
          const mod = (m: number | undefined) =>
            m === undefined ? 0 : Math.trunc(m * 100 - 100);
          const tl = TYPE[p.type]?.[li] ?? p.type;
          return (
            <div
              key={p.id ?? i}
              className={`starpanel__planet ${own ? "is-own is-link" : neutral ? "is-neutral" : "is-other"}`}
              onClick={
                own && p.id != null ? () => game.openPlanet(p.id!) : undefined
              }
            >
              <div className="starpanel__head">
                {!neutral && e && e.empire >= 0 && e.empire < 9 && (
                  <img
                    className="starpanel__leader"
                    src={leaderSrc(e.empire)}
                    alt=""
                  />
                )}
                <Text className="starpanel__name">{`${system.name}-${numeral(i)}`}</Text>
              </div>
              <div className="starpanel__body">
                <div className="starpanel__pic">
                  <div className="starpanel__res">
                    {e?.resources.map(
                      (on, k) =>
                        on && (
                          <img
                            key={k}
                            src={assetUrl(`/ui/planets/resource${k}.png`)}
                            alt=""
                          />
                        ),
                    )}
                  </div>
                  <Sphere movie={movieOf(p.type, p.id ?? i)} />
                </div>
                <div className="starpanel__rows">
                  <Text>({tl})</Text>
                  {own && e && (
                    <Text>{row("Pop: {n}", Math.trunc(e.stockTotal))}</Text>
                  )}
                  {own && e && (
                    <Text>{row("Free: {n}", Math.trunc(e.freeStock))}</Text>
                  )}
                  {e && mod(e.prodMod) !== 0 && (
                    <Text>{row("Prod: {n}", mod(e.prodMod))}</Text>
                  )}
                  {e && mod(e.sciMod) !== 0 && (
                    <Text>{row("Science: {n}", mod(e.sciMod))}</Text>
                  )}
                  {e && mod(e.popMod) !== 0 && (
                    <Text>{row("Growth: {n}", mod(e.popMod))}</Text>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </ScrollBox>
  );
};
