// The native race descriptions are single blocks of text (only the human one has a break). Each phrase below starts a new
// paragraph where the topic changes: appearance, history, character, advice for negotiations. Written by hand per language.
export const PARAGRAPH_STARTS: string[] = [
  // en
  "Incredibly cunning", // Sharatars
  "Even the most experienced Erian", // Erians
  "The Drils would most likely",
  "During the First Galactic War the Drils",
  "Dril diplomacy rests", // Drils
  "Possessing a small",
  "Gavakens bear no grudges",
  "In negotiations with Gavakens", // Gavakens
  "First contact with the Logans",
  "Distinguished by high intelligence",
  "In 500 BNE",
  "The aggressive policy of the Scraps",
  "By the time humanity appeared",
  "Negotiations with the Scraps", // Logans
  "Some believe the ancestors",
  "Whether this is true",
  "In negotiations with the Magellans", // Magellans
  "Extremely advanced medicine",
  "Nevertheless the Vagalar",
  "In negotiations with Vagalars", // Vagalars
  "Urgans are prolific",
  "Negotiating with this race", // Urgans
  // uk
  "Неймовірно хитрі",
  "Навіть найдосвідченішим",
  "Дріли, швидше за все",
  "Під час Першої Галактичної війни",
  "Дипломатія дрілів",
  "Маючи невеликий",
  "Гавакени не злопам'ятні",
  "У переговорах із гавакенами",
  "Перший контакт із логанами",
  "Відрізняючись високим",
  "П'ятсот років до Нової ери",
  "Агресивна політика огризків",
  "На момент появи",
  "Переговори з огризками",
  "Дехто вважає",
  "Правда це чи ні",
  "У переговорах із магеланцями",
  "Надзвичайно розвинена",
  "Але, тим не менш",
  "У переговорах із вагаларами",
  "Урґани плодючі",
  "Вести переговори з цією расою",
];
/** The text with a line break before each paragraph start. */
export const withParagraphs = (text: string): string =>
  PARAGRAPH_STARTS.reduce((t, p) => t.replace(` ${p}`, `\n${p}`), text);
