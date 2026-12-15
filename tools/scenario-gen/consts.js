/**
 * @typedef {{ isStar: boolean, name: {en: string, uk: string}, tunnels: Set<Star>, owner: string, x: number, y: number }} Star
 *
 * @typedef {Array<Array<Star | null | 1>>} Bitmap
 */
// English keys of the scenario files (scn-to-json.js lists the original Russian words they stand for).
export const RACES = [
  "Sharatars",
  "Erians",
  "Drils",
  "Gavakens",
  "Loganes",
  "Magellanians",
  "Humans",
  "Vagalars",
  "Urgans",
];
export const MAX_PLANETS_PRE_STAR = 4;
export const PLANET_QUALITY = [
  "Normal1",
  "Normal2",
  "Poor",
  "Normal",
  "Normal3",
  "Rich",
];
export const HEIGHT = 300;
export const WIDTH = 300;
export const DENSITY = 0.7;
export const THRESHOLD = 125;
export const SCENARIO_NAME = "my-scenario";
export const MIN_TUNNELS_PER_STAR = 1;
export const PREFIXES = [
  "Альфа",
  "Бета",
  "Гамма",
  "Дельта",
  "Епсилон",
  "Дзета",
  "Ета",
  "Тета",
  "Йота",
  "Каппа",
  "Лямбда",
  "Мю",
  "Ню",
  "Ксі",
  "Омікрон",
  "Пі",
  "Ро",
  "Тау",
  "Іпсилон",
  "Фі",
  "Хі",
  "Псі",
  "Омега",
];
// English of the custom star names (same order as PREFIXES / SUFFIXES); the Ukrainian ones are the lists below.
export const PREFIXES_EN = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta", "Iota", "Kappa", "Lambda", "Mu", "Nu", "Xi", "Omicron", "Pi", "Rho", "Tau", "Upsilon", "Phi", "Chi", "Psi", "Omega"];
export const SUFFIXES_EN = ["Rat", "Ox", "Tiger", "Rabbit", "Dragon", "Snake", "Horse", "Goat", "Monkey", "Rooster", "Dog", "Pig", "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces", "Amphibians"];
export const SUFFIXES = [
  "Щура",
  "Бика",
  "Тигра",
  "Кролика",
  "Дракона",
  "Змії",
  "Коня",
  "Кози",
  "Мавпи",
  "Півня",
  "Собаки",
  "Свині",
  "Овна",
  "Тельця",
  "Близнюків",
  "Рака",
  "Лева",
  "Діви",
  "Терезів",
  "Скорпіона",
  "Стрільця",
  "Козерогу",
  "Водолія",
  "Риб",
  "Амфібій",
  "Рептилій",
  "Птахів",
  "Ссавців",
  "Безхребетні",
  "Комахи",
  "Молюски",
  "Коралів",
  "Павуків",
  "Первиннотрахейних",
  "Мечохвостів",
].slice(0, 25);
export const RADIUS =
  Math.round(
    Math.sqrt(
      (WIDTH * HEIGHT) /
        (Math.sqrt(DENSITY) * PREFIXES.length * SUFFIXES.length),
    ),
  ) - 5;
export const SCALING_FACTOR = RADIUS * 100;
export const NEUTRAL = "Neutral";
export const PLANET_TYPES = ["dwarf", "supergiant", "giant"];
export const PLANET_COLORS = [
  "Yellow",
  "Blue",
  "Light blue",
  "Green",
  "Violet",
  "White",
  "Orange",
  "Red",
];
