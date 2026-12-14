// The Russian words the native scenario and save files write for planet types, star colours and the neutral owner.
// The only place they are spelled out: the rest of the code uses the English names below.
export const PLANET_TYPE = { rich: "Богатая", normal: "Нормальная", poor: "Бедная" } as const;
export type PlanetTypeWord = (typeof PLANET_TYPE)[keyof typeof PLANET_TYPE];

export const STAR_COLOUR = {
  yellow: "Желтый",
  blue: "Синий",
  lightBlue: "Голубой",
  green: "Зеленый",
  violet: "Фиолетовый",
  white: "Белый",
  orange: "Оранжевый",
  red: "Красный",
} as const;

/** Star size words of `type "<colour> <size>"`, size class 0..2. */
export const STAR_SIZE_WORDS = ["карлик", "гигант", "супергигант"] as const;

/** The owner word of a planet or star nobody owns. */
export const NEUTRAL_OWNER = "Ничья";

// Native project window texts (planet economy screen); nativeText.ts translates them, the engine matches on them.
/** PTR_DAT_004e1b68[0..10]: the project kinds the window lists (index = item kind). */
export const PROJECT_KINDS = [
  "Риидиумный Комплекс",
  "Плутониевая Шахта",
  "Железная Шахта",
  "Органическая Шахта ",
  "Трансфер",
  "Космопорт",
  "Лаборатория",
  "Аграрный Комплекс",
  "Планетарный Завод",
  "Орбитальный Завод",
  "Академия",
] as const;
/** 004cb964..: the automaton types in menu order. */
export const AUTOMATON_TYPES = ["Сбалансированная", "Научная", "Аграрная", "Промышленная"] as const;
export const SHIP = "Корабль"; // 004cb8ec
export const AUTOMATE = "Автоматизировать"; // 004cb924
export const CHANGE_AUTOMATON = "Сменить Тип Автомат."; // 004cb938
export const CANCEL_AUTOMATON = "Отменить Автомат."; // 004cb99c
export const NEW_PROTOTYPE = "Новый Прототип"; // 004cb410: first row of the ship picker, opens the design screen
export const LACKING = " (не хватает ресурсов)"; // 004cb74c
export const MONTHS_SUFFIX = "мес."; // after the month count of a queue row
export const COLONY_COMPLEX = "Колониальный Комплекс";
/** PTR_DAT_004e1b44: the short names of the 8 resource kinds in the cost list. */
export const COST_LABELS = ["Бур", "Рии", "Жел", "Орг", "Плт", "Пит", "Спц", "Раб"] as const;
/** 0042c2a0: the "Информация" description per building kind: title line, then text. */
export const BUILDING_TEXT: Record<number, string> = {
  0: "РИИДИУМНЫЙ ПРОМЫШЛЕННЫЙ КОМПЛЕКС (РПК)\nВысокотехнологический завод добычи риидиумной руды и производства риидиума. Использует бурмитон.",
  1: "ШАХТА ГЛУБОКОГО БУРЕНИЯ\nБуровая установка предназначенная,в зависимости от специализации, для добычи плутония, железа и органических материалов.",
  4: "ТРАНСФЕР\nУстановка для добычи бурмитона.Для производства требуются все виды ресурсов. В качестве потребляемой энергии использует бурмитон.",
  5: "КОСМОПОРТ\nОбеспечивает автоматическую доставку недостающих ресурсов с других колоний.",
  6: "НАУЧНЫЕ КОМПЛЕКСЫ\nНаучно - исследовательские институты,продвигающие научные изыскания во всех доступных областях.",
  7: "АГРАРНЫЕ КОМПЛЕКСЫ\nВысокопродуктивные системы необходимые для производства продуктов питания.Могут устанавливаться только на планетах земного типа.",
  8: "ПЛАНЕТАРНЫЕ ЗАВОДЫ\nЗаводы для сборки и обслуживания малых космических кораблей,легких орбитальных платформ,боевых спутников, станций ближнего обнаружения и оповещения, а также планетарных энергетических щитов и сил наземной обороны",
  9: "ОРБИТАЛЬНЫЕ ЗАВОДЫ\nСтанции для сборки, ремонта и обслуживания крупных космических кораблей, тяжелых орбитальных платформ и станций дальнего оповещения и обнаружения.",
};

export const COLONY_COMPLEX_TEXT = "КОЛОНИАЛЬНЫЙ КОМПЛЕКС\n Обеспечивает начальное развитие колонии";
export const BUILDING_MENU_WORDS = {
  info: "Информация",
  destroyOne: "Уничтожить Один",
  destroyAll: "Уничтожить Все",
  destroy: "Уничтожить",
} as const;

// The native race headings of game/lang/*.tsv, one per empire (the first line of a race description).
export const RACE_HEADING = {
  SHARA: "ШАРАТАРЫ",
  ERIAN: "ЭРИАНЦЫ",
  DRIL: "ДРИЛЫ",
  GAVAK: "ГАВАКЕНЫ",
  LOGAN: "ЛОГАНЕ (ОГРЫЗКИ)",
  MAGEL: "МАГЕЛАНЦЫ",
  HUMAN: "ЛЮДИ",
  VAGAL: "ВАГАЛАРЫ",
  URGAN: "УРГАНЫ",
} as const;

/** Native text table 004e1d98 (script id 71): the hull class names by size index. */
export const HULL_CLASS_NAMES = [
  "Истребитель",
  "Перехватчик",
  "Тяжелый истребитель",
  "Штурмовой Шаттл",
  "Корвет",
  "Легкий крейсер",
  "Тяжелый крейсер",
  "Линейный крейсер",
  "Дредноут",
  "Боевой спутник",
  "Орбитальная платформа",
];
/** Native text table 004e20f0 (script id 72): the resource names (stock order, plus time). */
export const RESOURCE_NAMES = ["Бурмитон", "Риидиум", "Сталь", "Органика", "Плутоний", "Время"];
