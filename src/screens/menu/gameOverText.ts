// Story texts of the game-over screens (native WIN.RUS / LOSE.RUS, decrypted by tools/assets/web_gameover.py). Paragraph structure follows the source.
// English here; the Ukrainian paragraphs are "ui.<English paragraph>" entries of public/json/lang/uk.json.
import type { GameOutcome } from "../../engine";

export const GAME_OVER_TEXT: Record<GameOutcome, string[]> = {
  victory: [
    "The last, final battle ended in the total defeat of your enemies. The remnants of their once mighty fleet were scattered across the expanse of the universe, and the warriors of the planetary defenses hurried to surrender to your victorious troops, counting on your mercy toward a beaten foe. The whole boundless galaxy lies humbled at your feet. The day of the last battle and the enemy's final, unconditional surrender is henceforth proclaimed the Great Galactic Holiday, and your name will go down in the history of civilization forever as that of the greatest ruler ever born. On every planet and in every city the main streets will bear your name, and monuments in your honor will stand in the main squares. Long live the victor, the conqueror of the Universe!",
  ],
  failure: [
    "Enemy ships filled the orbit. The entire population of the planet, women and old men included, took up arms, preparing to meet the invaders with dignity. But days and weeks went by, and the enemy ships circled calmly in orbit, now and then dropping a bomb or two on the planet. It seemed the enemy had simply forgotten the planet existed and had no intention of taking it at all...",
    "A few weeks into the siege, as the stocks of food and burmiton were running out, many began to lose their nerve. The people suddenly realized, clearly, that this was the end of everything. Ideas of making the most of life while the enemy still hesitated, in the few weeks that were left, unexpectedly became very popular. A wave of drunkenness, debauchery and banditry began. Only yesterday so united, the people turned before your eyes into a mob where everyone was for themselves. An opposition rose, loudly accusing you of every sin and proposing to hand you over to the enemy in exchange for a guarantee of peace. They seized on the idea like a drowning man on a straw, and that very night you were captured and taken aboard the enemy flagship. An hour later the invasion began. When the operation to take the planet was over, you were moved to the private zoo of the enemy fleet's commander, where you were kept as an exhibit, the last representative of your race.",
  ],
};
