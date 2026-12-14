// Story texts of the game-over screens (native WIN.RUS / LOSE.RUS, decrypted by
// tools/assets/web_gameover.py into public/gameover/*.ru.txt). Paragraph structure follows the source.
import type { GameOutcome } from "../../engine/types";

export interface GameOverStory {
  /** Russian original, kept as the lookup key like nativeText.ts. */
  ru: string[];
  en: string[];
  uk: string[];
}

export const GAME_OVER_TEXT: Record<GameOutcome, GameOverStory> = {
  victory: {
    ru: [
      "Последняя, финальная битва завершилась полным поражением Ваших противников. Остатки их некогда могучего флота были развеяны по просторам вселенной, а воины планетарной обороны спешили сдаться в плен Вашим победоносным войскам, уповая на Ваше милосердие по отношению к поверженному врагу. Вся необъятная галактика лежит, покорная, пред Вашими ногами. День последней битвы и окончательной и безоговорочной капитуляции противника отныне объявлен Великим всегалактическим праздником, а Ваше имя навсегда войдет в историю цивилизации как имя величайшего правителя, когда-либо рожденного на свет. На всех планетах и во всех городах Вашим именем будут называть главные улицы, а на главных площадях будут установлены монументы в Вашу честь. Да здравствует победитель, покоритель Вселенной!",
    ],
    en: [
      "The last, final battle ended in the total defeat of your enemies. The remnants of their once mighty fleet were scattered across the expanse of the universe, and the warriors of the planetary defenses hurried to surrender to your victorious troops, counting on your mercy toward a beaten foe. The whole boundless galaxy lies humbled at your feet. The day of the last battle and the enemy's final, unconditional surrender is henceforth proclaimed the Great Galactic Holiday, and your name will go down in the history of civilization forever as that of the greatest ruler ever born. On every planet and in every city the main streets will bear your name, and monuments in your honor will stand in the main squares. Long live the victor, the conqueror of the Universe!",
    ],
    uk: [
      "Остання, фінальна битва завершилася повною поразкою Ваших супротивників. Рештки їхнього колись могутнього флоту були розвіяні по просторах всесвіту, а воїни планетарної оборони поспішали здатися в полон Вашим переможним військам, сподіваючись на Ваше милосердя до переможеного ворога. Уся неосяжна галактика лежить, покірна, перед Вашими ногами. День останньої битви та остаточної й безумовної капітуляції супротивника відтепер оголошено Великим всегалактичним святом, а Ваше ім'я назавжди ввійде в історію цивілізації як ім'я найвеличнішого правителя, коли-небудь народженого на світ. На всіх планетах і в усіх містах Вашим ім'ям називатимуть головні вулиці, а на головних площах встановлять монументи на Вашу честь. Хай живе переможець, підкорювач Всесвіту!",
    ],
  },
  failure: {
    ru: [
      "Вражеские корабли заполонили орбиту. Все население планеты, включая женщин и стариков, взяло в руки оружие, готовясь достойно встретить захватчиков. Но проходили дни и недели, корабли врага спокойно кружили на орбите, время от времени сбрасывая на планету бомбу-другую. Казалось, враги просто забыли о существовании планеты и захватывать ее вовсе и не собираются...",
      "Через несколько недель после начала осады, когда стали подходить к концу запасы продовольствия и бурмитона, у многих начали сдавать нервы. Народ вдруг четко осознал, что это - конец всего. Неожиданно очень популярны стали идеи успеть в течении нескольких недель, пока противник еще колеблется, взять от жизни все что только можно. Пошла волна пьянста, разгула, разбоя. Еще вчера такой сплоченный, народ на глазах превращался в толпу, где каждый сам за себя. Поднялась оппозиция, громогласно обвиняющая Вас во всех грехах и предлагающая выдать Вас противнику в обмен на гарантию мира. За идею ухватились, как утопающий за соломинку, и уже той же ночью Вы были схвачены и доставлены на борт вражеского флагмана. Через час после этого началось вторжение. По окончанию операции по захвату планеты Вы были переведены в личный зоопарк командующего неприятельским флотом, где и содержались в качестве экспоната как последний представитель Вашей расы.",
    ],
    en: [
      "Enemy ships filled the orbit. The entire population of the planet, women and old men included, took up arms, preparing to meet the invaders with dignity. But days and weeks went by, and the enemy ships circled calmly in orbit, now and then dropping a bomb or two on the planet. It seemed the enemy had simply forgotten the planet existed and had no intention of taking it at all...",
      "A few weeks into the siege, as the stocks of food and burmiton were running out, many began to lose their nerve. The people suddenly realized, clearly, that this was the end of everything. Ideas of making the most of life while the enemy still hesitated, in the few weeks that were left, unexpectedly became very popular. A wave of drunkenness, debauchery and banditry began. Only yesterday so united, the people turned before your eyes into a mob where everyone was for themselves. An opposition rose, loudly accusing you of every sin and proposing to hand you over to the enemy in exchange for a guarantee of peace. They seized on the idea like a drowning man on a straw, and that very night you were captured and taken aboard the enemy flagship. An hour later the invasion began. When the operation to take the planet was over, you were moved to the private zoo of the enemy fleet's commander, where you were kept as an exhibit, the last representative of your race.",
    ],
    uk: [
      "Ворожі кораблі заполонили орбіту. Усе населення планети, включно з жінками та стариками, взяло до рук зброю, готуючись гідно зустріти загарбників. Але минали дні й тижні, кораблі ворога спокійно кружляли на орбіті, час від часу скидаючи на планету бомбу-другу. Здавалося, вороги просто забули про існування планети й захоплювати її зовсім не збираються...",
      "Через кілька тижнів після початку облоги, коли запаси продовольства й бурмітону добігали кінця, у багатьох почали здавати нерви. Народ раптом чітко усвідомив, що це - кінець усього. Несподівано дуже популярними стали ідеї встигнути за кілька тижнів, поки противник ще вагається, взяти від життя все, що тільки можна. Пішла хвиля пияцтва, гульні, розбою. Ще вчора такий згуртований, народ на очах перетворювався на натовп, де кожен сам за себе. Піднялася опозиція, що на весь голос звинувачувала Вас у всіх гріхах і пропонувала видати Вас противникові в обмін на гарантію миру. За цю ідею вхопилися, як потопельник за соломинку, і вже тієї ж ночі Вас схопили й доставили на борт ворожого флагмана. Через годину після цього почалося вторгнення. Після завершення операції із захоплення планети Вас перевели до особистого зоопарку командувача ворожого флоту, де тримали як експонат, останнього представника Вашої раси.",
    ],
  },
};
