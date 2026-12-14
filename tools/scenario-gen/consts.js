/**
 * @typedef {{ isStar: boolean, name: string, tunnels: Set<Star>, owner: string, x: number, y: number }} Star
 *
 * @typedef {Array<Array<Star | null | 1>>} Bitmap
 */
export const RACES = [
  "Шаратары",
  "Эрианцы",
  "Дрилы",
  "Гавакены",
  "Логане",
  "Магеланцы",
  "Чуловеки",
  "Вагалары",
  "Урганы",
];
export const MAX_PLANETS_PRE_STAR = 4;
export const PLANET_QUALITY = [
  "Нормальная1",
  "Нормальная2",
  "Бедная",
  "Нормальная",
  "Нормальная3",
  "Богатая",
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
export const NEUTRAL = "Ничья";
export const PLANET_TYPES = ["карлик", "супергигант", "гигант"];
export const PLANET_COLORS = [
  "Желтый",
  "Синий",
  "Голубой",
  "Зеленый",
  "Фиолетовый",
  "Белый",
  "Оранжевый",
  "Красный",
];
