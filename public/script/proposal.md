# Civilization merger proposal

Draft for [DecideOnMergeDialog](rtq.rtq). The current rule rolls for acceptance when relations exceed 6. This proposal replaces that roll with a predictable decision based on trust, relative strength and the benefits of joining the player's empire.

## Eligibility

The other civilization will consider a proposal only when all of these conditions hold.

- Relations are at least 8 out of 9.
- The alliance has lasted at least 24 consecutive ticks.
- Both an economic treaty and joint scientific research are active.
- The two civilizations have been at peace with each other for at least 100 ticks, or have never fought each other.
- The player is at least as powerful as the other civilization.
- At least 50 ticks have passed since the player's last merger, if any.

For the overall power check, use the existing bilateral estimate in `EstimateChanceToWin`, which weights economic power at 75% and fleet strength at 25%. Treat equal strength as eligible.

## Willingness to merge

Start at zero. Use only the highest qualifying tier in each of the first four rows. Add all applicable circumstances and penalties. Strength ratios compare the player's strength with the other civilization's.

| Factor | Points |
| --- | --- |
| Relations | 8 gives +10, 9 gives +20 |
| Continuous alliance | 24–49 ticks give +5, 50–99 give +10, 100 or more give +20 |
| Economic strength | At least 1.5× gives +10, 2× gives +20, 4× gives +30 |
| Fleet strength | At least 1.5× gives +5, 2× gives +10, 4× gives +15 |
| They own exactly one planet | +15 |
| They are losing a war | +20 |
| They recently lost their homeworld | +20 |
| The player helped them in a war | +15 |
| The player is technologically far ahead | +10 |
| They are technologically ahead | −15 |
| They have other powerful allies | −15 |
| They rank among the three strongest civilizations | −25 |
| The player previously broke a treaty with them | −20 |
| Previous civilizations absorbed by the player | −10 each, permanently |

| Score | Decision |
| --- | --- |
| Below 40 | Firm refusal |
| 40–59 | Decline and explain what would improve the relationship |
| 60–79 | Open to concessions such as financial compensation or planetary autonomy |
| 80 or more | Accept |

Repeating a proposal under identical conditions produces the same answer. Until negotiations are available, a score of 60–79 falls short of acceptance.

## Example decisions

Assume all eligibility checks pass and no unlisted modifiers apply.

| Situation | Calculation | Result |
| --- | --- | --- |
| Peaceful integration | Relations 9 (+20), alliance of 100 ticks (+20), 4× economy (+30), 2× fleet (+10) | 80, accept |
| Protection from extinction | Relations 9 (+20), alliance of 24 ticks (+5), 2× economy (+20), losing a war (+20), one planet left (+15) | 80, accept and inherit the war |
| Union of similarly powerful allies | Relations 9 (+20), alliance of 100 ticks (+20), wartime assistance (+15), player far ahead in technology (+10) | 65, negotiate |

## Integration

The player gains the other civilization's planets, population, fleets and technology and immediately inherits its ongoing wars. For the first 24 ticks, acquired planets produce 25% less and yield 15% less tax income. The 50-tick cooldown applies to all further mergers. Each completed merger also reduces future willingness by 10 points across all remaining civilizations.

## Diplomacy screen

Show unmet eligibility requirements before the player proposes a merger. Once eligible, show the score, acceptance threshold and each contributing factor. Preview inherited wars and integration costs before confirmation.

> **Propose unification · 65 / 80**
>
> Excellent relations +20 · Long-standing alliance +20 · Economic superiority +20 · Military superiority +5
>
> “We value our friendship, but our people are not yet prepared to relinquish their independence.”
>
> **Negotiate terms** · **Leave**

## Optional personality modifiers

Assign one modifier per civilization based on its lore.

| Personality | Points |
| --- | ---: |
| Diplomatic | +10 |
| Mercantile | +5 |
| Pragmatic | 0 |
| Militaristic | −10 |
| Xenophobic | −20 |
| Fanatically independent | −30 |

## Rollout and open questions

Start with eligibility, deterministic scoring, inherited wars and the merger cooldown. Add negotiated concessions and personality modifiers later.

Before implementation, define how to measure a losing war, meaningful wartime assistance, a recent homeworld loss and a powerful ally. Decide how to initialize missing treaty history in existing saves, how to resolve inherited wars against current allies and how concessions close the gap to 80. Playtest the thresholds and integration costs across small and large galaxies.
