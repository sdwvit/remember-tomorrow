# Interactive tactical battle (RT-190)

Owner: rt-w1. The player's fights at a star are played by the player; AI-vs-AI fights stay the brief battle (`../ai/battle.ts`).

## Flow

1. `../ai/orbit.ts` calls `BattleHost.interactiveBattle`; `../aiHost.ts` parks the fight in `ctx.battle` (`pending.ts`).
2. `engine.pendingBattle()` returns the `BattleSession` (`types.ts` is the contract with the screen). While it waits, `advanceTick` / `advanceStep` / `fleetOrder` are refused.
3. The screen sends `BattleCommand`s and calls `step(ticks)`; when `view().result` is set it dispatches `{ type: "battleResult", result }`, which applies the survivors to the fleets (`applyBattleResult`).

## Files

- `types.ts` contract. `sides.ts` side lists (004aae30). `combat.ts` design numbers. `ship.ts` ship records (0045bcc0). `sim.ts` frame step. `session.ts` session. `pending.ts` slot and losses.

## Start positions

- `placement.ts` ports 0045cc80 (+ 0045c2f0 / 0045c770 / 0045c600 / 0045ca30): every stack gets a random anchor in its side's band (W/9 .. W/9 + B on the left, W/2 .. W/2 + B on the right, B = W/2 - W/4.5, y anywhere), up to 30 tries to clear its side's earlier boxes, then the big hulls (body type >= 4) that overlap a ship are thrown again. Native: the player always takes the right band; ours gives the left band to the attacker and the right one to the defender. A defending AI starts with its hangars launched (no native counterpart).

## Deployment and commands

- When the player is attacked (`playerAttacked`, the foreign fleet entered) the session starts in deployment: `view().deployment`, the clock is stopped, `move` and `formation` place ships at once, `launchFighters` / `assignHangar` rearrange hangars, `start` begins the fight. Retreat stays possible. Native: the frame loop runs `UI+0x320` sub-iterations per frame, 0 = paused (0045ac70, 00470050); the banner is 0046dbe0.
- Command ids of the native panel (dispatcher 00474d60, menu builder 00475e20): select all small / large / all / add, deselect, groups, move, attack, to hangars (order 8), retreat (2), escort, wait (6), act independently (5), act on command (9), missiles allow / one / forbid (00474bb0 / 00474be0), create group, match speed (004735a0), normal speed (00473620), formations (00477ee0 -> 004773f0), launch fighters (00473b40).
- Hangar fighters start docked in the carrier (`docked`), cannot be hit and do not fire; a docked fighter of an independent carrier launches when an enemy comes within 160 units, and at once when the carrier is gone.
- Formations are ported from 004773f0 (`formation.ts`): spacing = twice the mean ship radius; Front, Phalanx, Hammer, Wedge, Reinforced phalanx and Triple hammer follow the native slot recurrences; a slot is the leader's position plus the lateral/rank pair rotated by the leader's heading (004545b0: x = cos*lateral + sin*rank, y = cos*rank - sin*lateral, heading index 0..63 in 64ths of a turn), so rank 'behind' depends on the native heading origin, which was not pinned down; we put ranks behind the leader. Menu ids 0x23 (orthogonal reprojection, 004773f0 case 8) and 0x24 (tight front) are unreachable: the dispatcher 00474d60 only routes 0x1b..0x23 and no menu entry or AI call (00456dc0 picks 0x1d/0x1e/0x1f/0x21/0x22) produces them, so they are not ported. Launch (00473800): a fighter appears at the carrier's centre scattered 15..59 units, as an idle ship.
- Read from 00472e00: Wait (case 6) = stop in place + "act on command" (the ship still fires); Escort (case 3) applies to small ships only; Retreat (case 2) applies to ships with a retreat ability and no carrier; "act independently" (case 5) sets the independent flag (+0xac); the order state lives at ship +0x70.
- Retreat (0045e760, 00472580, 00457d40 states 8 / 9): the selected ships (none selected = all) that can retreat (design range reaches the retreat link) and are not a carrier's fighters turn to the field corner farthest from them and fly straight off the field, not wrapping, their speed growing 0.5% per native frame; a ship whose box is wholly off the field has left (`retreated`), with the fighters docked in it. It does not fire on the way and can still be hit. The battle ends "retreated" when the player's side has no ship left on the field and some retreated (none = "lost"). The Retreat button is enabled only while a ship can still retreat. APPROXIMATION: the ship faces the corner at once (native turns at its turn rate first) and measures from its centre, not its box corner.

## Model

- hp = the group's health (native group +0x24, our `count`; ship record +0x44). Impact 004720f0: the shield takes the damage first, what it cannot absorb comes off hp in full (ship record +0x58 is 1.0; the design's pass share is not read by impacts).
- One sim tick = 1 native frame (40 a real second at speed 1; the screen steps the sim from requestAnimationFrame, so ships move every frame); speeds and periods tuned for the old 4-frame tick are scaled by `TUNED_TICK_SHARE`; arena 768 x 576 shows the whole native field, sized per battle from the ship widths and the longest weapon reach (0045d970: 4096 x 3072 at least, 49152 x 36864 at most). Weapon ranges, ship widths and projectile speeds share the native unit and are scaled together (`fieldScaleOf`), so a 900 blaster reaches 169 units in the smallest field and a light cruiser (800 wide) is 150 units across.

## Approximations and deviations

- "act on command" (no automatic chase) and the auto-launch range (160) are our own: no native auto-launch was found (00473800 is only reached from the launch commands 00473a90/00473b40). Native launch has no capacity limit and no assign command: it releases every docked fighter of the chosen group (a fighter must be in the carrier's hangar list); `assignHangar` is our deployment-only addition for the user's "rearrange hangars" description.
- Projectile flight, ship speed scale and shield recharge are tuned, not read from native code. The field wraps at its edges left-right and top-bottom like the native one (00469680; `ship.ts` wrapPos / delta / wrapDist, the grid of `field.ts` is a torus, the screen draws every copy of the field that shows and its camera pans without end); the native field also grows until the ships fit the screen scale (DAT_0051a428 / DAT_0051a438), ours is sized only by 0045d970. Native shots home; ours fly straight (and can miss), except while no big ship (body type >= 3) with guns is left on the field (checked once a real second): then bolts home, so small craft circling each other still hit. The native fire check is Manhattan distance from the muzzle (00457170); ours is straight-line distance from the hull edge, so ships do not stall at a standoff point.
- A battle ends when one side has no ship left on the field, or as "retreated" after 20 real minutes of fighting (`BATTLE_MS`, paused and deployment time not counted), or as "retreated" (stalemate) when no damage (shield or hull) is done for 5 real minutes of fighting (`STALEMATE_MS`; the last-damage time moves at most once a second). There is no tick cap.
- A retreat sends the surviving player fleets to the retreat link star (planRoute + setFleetRoute); no route = the fleet is lost. The opponent never retreats. "BATTLE FINISHED" goes to the script VM (star, opponent, won).
