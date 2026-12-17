// Texts the engine takes from the native game in Russian (building names, project and building menus, cost labels, descriptions), with their English and Ukrainian.
// The UI shows them through t(); tr() looks a Russian string up here first. A text not listed stays as the game wrote it.
export const NATIVE_TEXT: Record<string, { en: string; uk: string }> = {
  // building kinds (name table 0x4e1b68)
  "Риидиумный Комплекс": { en: "Riidium Complex", uk: "Риїдієвий комплекс" },
  "Плутониевая Шахта": { en: "Plutonium Mine", uk: "Плутонієва шахта" },
  "Железная Шахта": { en: "Iron Mine", uk: "Залізна шахта" },
  "Органическая Шахта": { en: "Organics Mine", uk: "Органічна шахта" },
  "Трансфер": { en: "Transfer", uk: "Трансфер" },
  "Космопорт": { en: "Spaceport", uk: "Космопорт" },
  "Лаборатория": { en: "Laboratory", uk: "Лабораторія" },
  "Аграрный Комплекс": { en: "Agrarian Complex", uk: "Аграрний комплекс" },
  "Планетарный Завод": { en: "Planetary Factory", uk: "Планетарний завод" },
  "Орбитальный Завод": { en: "Orbital Factory", uk: "Орбітальний завод" },
  "Академия": { en: "Academy", uk: "Академія" },
  "Колониальный Комплекс": {
    en: "Colony Complex",
    uk: "Колоніальний комплекс",
  },
  // project window
  "Корабль": { en: "Ship", uk: "Корабель" },
  "Автоматизировать": { en: "Automate", uk: "Автоматизувати" },
  "Сменить Тип Автомат.": {
    en: "Change automaton type",
    uk: "Змінити тип автомата",
  },
  "Отменить Автомат.": { en: "Cancel automaton", uk: "Скасувати автомат" },
  "Новый Прототип": { en: "New prototype", uk: "Новий прототип" },
  "Сбалансированная": { en: "Balanced", uk: "Збалансована" },
  "Научная": { en: "Scientific", uk: "Наукова" },
  "Аграрная": { en: "Agrarian", uk: "Аграрна" },
  "Промышленная": { en: "Industrial", uk: "Промислова" },
  "Произв:": { en: "Output:", uk: "Вироб.:" },
  "Время:": { en: "Time:", uk: "Час:" },
  "Затраты на строительство:": {
    en: "Construction cost:",
    uk: "Витрати на будівництво:",
  },
  "Бур": { en: "Bur", uk: "Бур" },
  "Рии": { en: "Rii", uk: "Рії" },
  "Жел": { en: "Iro", uk: "Зал" },
  "Орг": { en: "Org", uk: "Орг" },
  "Плт": { en: "Plt", uk: "Плт" },
  "Пит": { en: "Food", uk: "Жив" },
  "Спц": { en: "Spc", uk: "Спц" },
  "Раб": { en: "Wrk", uk: "Роб" },
  // building window (0042c760)
  "Информация": { en: "Information", uk: "Інформація" },
  "Уничтожить": { en: "Destroy", uk: "Знищити" },
  "Уничтожить Один": { en: "Destroy one", uk: "Знищити одну" },
  "Уничтожить Все": { en: "Destroy all", uk: "Знищити всі" },
  // descriptions (EINFOW2)
  "РИИДИУМНЫЙ ПРОМЫШЛЕННЫЙ КОМПЛЕКС (РПК)": {
    en: "RIIDIUM INDUSTRIAL COMPLEX (RIC)",
    uk: "РИЇДІЄВИЙ ПРОМИСЛОВИЙ КОМПЛЕКС (РПК)",
  },
  "Высокотехнологический завод добычи риидиумной руды и производства риидиума. Использует бурмитон.": {
    en: "A high-tech plant for mining riidium ore and producing riidium. Uses burmiton.",
    uk: "Високотехнологічний завод видобутку риїдієвої руди та виробництва риїдію. Використовує бурмітон.",
  },
  "ШАХТА ГЛУБОКОГО БУРЕНИЯ": {
    en: "DEEP DRILLING MINE",
    uk: "ШАХТА ГЛИБОКОГО БУРІННЯ",
  },
  "Буровая установка предназначенная,в зависимости от специализации, для добычи плутония, железа и органических материалов.":
    {
      en: "A drilling rig that, depending on its specialization, extracts plutonium, iron and organic materials.",
      uk: "Бурова установка, що залежно від спеціалізації видобуває плутоній, залізо та органічні матеріали.",
    },
  "ТРАНСФЕР": { en: "TRANSFER", uk: "ТРАНСФЕР" },
  "Установка для добычи бурмитона.Для производства требуются все виды ресурсов. В качестве потребляемой энергии использует бурмитон.":
    {
      en: "A plant for extracting burmiton. Production needs every kind of resource. Burmiton is widely used as an energy source.",
      uk: "Установка для видобутку бурмітону. Для виробництва потрібні всі види ресурсів. Бурмітон широко використовується як джерело енергії.",
    },
  "КОСМОПОРТ": { en: "SPACEPORT", uk: "КОСМОПОРТ" },
  "Обеспечивает автоматическую доставку недостающих ресурсов с других колоний.": {
    en: "Automatically delivers missing resources from other colonies.",
    uk: "Забезпечує автоматичну доставку бракуючих ресурсів з інших колоній.",
  },
  "НАУЧНЫЕ КОМПЛЕКСЫ": { en: "SCIENCE COMPLEXES", uk: "НАУКОВІ КОМПЛЕКСИ" },
  "Научно - исследовательские институты,продвигающие научные изыскания во всех доступных областях.": {
    en: "Research institutes that advance scientific work in every available field.",
    uk: "Науково-дослідні інститути, що просувають наукові розвідки в усіх доступних галузях.",
  },
  "АГРАРНЫЕ КОМПЛЕКСЫ": { en: "AGRARIAN COMPLEXES", uk: "АГРАРНІ КОМПЛЕКСИ" },
  "Высокопродуктивные системы необходимые для производства продуктов питания.Могут устанавливаться только на планетах земного типа.":
    {
      en: "Highly productive systems needed to produce food. They can only be built on Earth-type planets.",
      uk: "Високопродуктивні системи для виробництва продуктів харчування. Можуть встановлюватися лише на планетах земного типу.",
    },
  "ПЛАНЕТАРНЫЕ ЗАВОДЫ": { en: "PLANETARY FACTORIES", uk: "ПЛАНЕТАРНІ ЗАВОДИ" },
  "Заводы для сборки и обслуживания малых космических кораблей,легких орбитальных платформ,боевых спутников, станций ближнего обнаружения и оповещения, а также планетарных энергетических щитов и сил наземной обороны":
    {
      en: "Factories for building and servicing small spacecraft, light orbital platforms, combat satellites, short-range detection and warning stations, as well as planetary energy shields and ground defence forces.",
      uk: "Заводи для збирання й обслуговування малих космічних кораблів, легких орбітальних платформ, бойових супутників, станцій ближнього виявлення й оповіщення, а також планетарних енергетичних щитів і сил наземної оборони.",
    },
  "ОРБИТАЛЬНЫЕ ЗАВОДЫ": { en: "ORBITAL FACTORIES", uk: "ОРБІТАЛЬНІ ЗАВОДИ" },
  "Станции для сборки, ремонта и обслуживания крупных космических кораблей, тяжелых орбитальных платформ и станций дальнего оповещения и обнаружения.":
    {
      en: "Stations for building, repairing and servicing large spacecraft, heavy orbital platforms and long-range warning and detection stations.",
      uk: "Станції для збирання, ремонту й обслуговування великих космічних кораблів, важких орбітальних платформ і станцій далекого оповіщення та виявлення.",
    },
  "КОЛОНИАЛЬНЫЙ КОМПЛЕКС": {
    en: "COLONY COMPLEX",
    uk: "КОЛОНІАЛЬНИЙ КОМПЛЕКС",
  },
  "Обеспечивает начальное развитие колонии": {
    en: "Provides the initial development of the colony.",
    uk: "Забезпечує початковий розвиток колонії.",
  },
};
