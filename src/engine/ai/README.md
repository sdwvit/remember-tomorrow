# AI ship design machinery (w1)

Files: `createDesign.ts` (00406240), `designList.ts` (design list nodes, pickers, 00404a80/00404be0/004058c0 ...), `fitmap.ts` (fit value 004047d0),
`bodies.ts` (body selectors 00404570/00494b00/..), `bodyTable.ts` (from `public/json/design/hulls.json` + `cellinfo/`, loaded by `engine/data.ts`), `designs.ts` (race design table + lazy filler 00494df0),
`../../../tools/native-save/native/designs.ts` (designs.dat loader 004035b0 / writer 004094d0, cipher 00487910).

## State

- `createDesign` replays 54 native trace calls (`native-save/fixtures/king/king_design_trace.json`); call 23 is a known difference (`it.fails`, see below).
- `designs.ts`: `designFor` / `createDesignDirect` call `createDesign` through `designContext` (rng, body world, CreateEnv hooks, `scienceRace` = DAT_005b4517).
  The host must set `designContext.current` before the AI step; without it a missing design throws. `toShipDesign` maps the record (speed = +0x30 = `f30`).
- `lazyDesignArgs` is the (type, sub) table of 00494df0. Type 0 sub >= 6 and type 5 sub >= 6 store past the 6 slots of the type (native layout, kept: sub comes from plan nodes / loops over 0..5 in all callers I checked, none can be shown to pass >= 6; revisit when plans.ts bounds `sub`).
  Type 3 reads body 10 of DAT_005b4517 = `science.designRace` (loaded from science.dat, set by validate_race_design 004a0d..); kept native, it is not garbage.

## Facts

- Work body `w` (native local_38) = race 6 body of the same size unless the race's own `tallies[1] > 0x6e`; scanner / generator / hangar / engine / fuel pickers get `w.tallies[1|2]`.
- Percent rolls in the exe use the integer rand value; the C port feeds float BITS (RT_I bug). `CreateEnv.portFloatBitsQuirk` reproduces the port (tests only).
- Node cost = -powerCons (generators +3000 supply, consumers negative); turret budget = generator potential at free cells + (-sum of list costs), per slot budget + turret powerCons.
- Call 23 (type 4, race 3, trace taken from the C-port ELF): my 00404be0 in/out sequence equals native (822:33000, 543:12000, 507:9000) and the exe asm of the budget code matches, yet native allows one more
  generator's worth (3000) of turret budget. Not in 00404be0. Likely port/trace-build difference; rand parity is no longer a goal (user decision 2026-12-13), so the test stays `it.fails`.
- Design id counter (DAT_005b4050), generation counter (DAT_00501328), build time (431620) and race name (422350) are CreateEnv hooks; the engine wires build time and race name (`engine/index.ts` designHooks).

## Open

- All seven calls of the native step 004a0e50 are registered (`step.ts` STEP_ORDER; 0042ccf0 and 0048bb80 in `engine/index.ts`, the rest in `wiring.ts`).
- Soak: `newgame.test.ts` plays 4 years of a KING new game; a 20-year run on 3 seeds ends with 5-6 planets per AI empire and 126-139 fleets, no errors.
- A design made in the game carries `bodyId` (ship order item type = bodyId + 1000, 004234c0). A new ship's group count is the design health ([design+0x48] -> [group+0x24]).

## Run tests

`cd web && npx vitest run src/engine/ai` (about 1 s); `npx tsc -p .` (ignore scenario.check / pep.test errors of others).

## Science model (science.ts, 0048bb80 / 0048b310)

- `stepScience(ctx)` = 0048bb80 (per step, non-player races); `spreadScientists` = 0048b310; `effectiveScientists` = 0048dcf0 (own count + quarter of the biggest count among present empires sharing research, `RaceRow.scientific`); `techStillNeeded` = 0048a610 (+0048a560); weights = 0048a850 / 0048a7f0.
- Core techs: DAT_005868d4 MATHEMATICS (gets leftovers), 005868c0 PHYSICS, 005868cc BIOLOGY, 005868bc CHEMISTRY (0048a930).
- Data: `buildScienceModel(ScienceState)` pairs science.dat blocks with the tech tree (`TECH_TREE`, from `public/json/TECH.json`) by position; `g.science` (empty until the engine fills it; `stepScience` is a no-op then). The economy writes `g.science.scientists[race]`.
- Rolls come from `ctx.rng` (no draw parity). Not ported: the debug log line "Test science model ...". Tech `kind` (+0x10) is 0 for all tree techs (assumption: other kinds are not in TECH.ALL).
- Plain JS numbers everywhere (user decision 2026-12-13: no float32 emulation).
- Tests: `science.test.ts` (hand-built; no native oracle yet, waiting for the Linux-build dump).

## Refactor pass: worst offenders in my area (user feedback 2026-12-13: archaic, too complicated)

New or touched code follows: names say what they do (address in one comment line), named unions instead of numeric kinds, Set / typed fields instead of masks, arrays instead of linked nodes unless the list order is behaviour, no emulated overflow. science.ts is already in that style (small functions, no imul / fround). To do, worst first, with the tests (`npx vitest run src/engine/ai`) as the safety net:

1. `createDesign.ts` (00406240): one very long function with numeric `code` flags (0x14, 0x294...), `type` 0..6 numbers, `kind` numbers, `{v:number}` out-params; split per design step (budget, turrets, shields, fill), give the flags a named set, replace `lazyDesignArgs` hex codes with named options.
2. `designList.ts`: `Node` linked list with `next`, numeric `kind` / `flag`, WF_* bit flags: make it an array of entries with `kind: "weapon" | "engine" | ...`, weapon flags a Set.
3. `fitmap.ts`: cursor / map objects mirror 00422180; the cell kind 0..6 should be a union.
4. `designs.ts`: DESIGN_TYPES / sub numbers of `designFor` (type 0..6, sub 0..5) should be named; the (type, sub) table in `lazyDesignArgs`.
5. `bodyTable.ts` / `bodies.ts`: race * 11 + typeNo indexing, `tallies[n]` by number: named fields.
   Open native-parity facts stay in the comments (call 23, type 0/5 sub >= 6, DAT_005b4517).

## Order helpers added (batch 2026-12-13)

- `designs.ts` `idleFleetsFillHangarLimit` = 004987d0 (hangar limit of the race's type 4 / sub 0 design vs idle fleets at a star; native null deref for a player without that design fixed -> false).
- `playercolony.ts` = 0049ba50 / 0049b850: automatic orders of the PLAYER's idle colony fleets, called by the AI driver 0049ffa0 (called by `driver.ts`, registered as step 0049ffa0 in `wiring.ts`).
- Not ported on purpose: 0049f2e0 (called from UI 0044d3a0), 004a01d0 (AI state reset for new game / load: plans, serial counter DAT_005b4588), 0040a900 (ship-window body statistic, UI), the other unlisted c16 helpers 4a0370..4a2910 (UI / script / camera, not AI decisions).
- `driver.ts`: `runAiDriver(ctx, { empireTurn: aiTurn, killRace })` = 0049ffa0 (strength sums, per-empire turn, dead-empire cleanup; returns `playerEliminated` = DAT_005b44ea and `lastEmpireStanding` = DAT_005b44eb) and `resetAiState(g)` = 004a01d0. The engine wires `empireTurn` to turn.ts `aiTurn`, `killRace` is 00434930 (c05 script module, message "KILLED RACE %d" + diplomacy cleanup; `killrace.ts`). The UI refresh flag DAT_005230ff is dropped.

## Design world and native save install

- `designworld.ts`: `makeDesignContext(g, rng, hooks)` builds the body table, the tech flags (body type -> tech id, from 0048a930; item availability = the item's tech `open[race]` in `g.science`) and the CreateEnv of createDesign. `wiring.ts` installs it as `designContext` before every AI step; the engine passes `designHooks` (`buildTime` = 00431620 is still a throwing seam in `engine/index.ts`, rt-w3's economy; `raceName` = native race name, cosmetic).
- `nativeDesigns.ts` / `nativeState.ts`: designs.dat + aistate.dat id table -> `g.designs`, science.dat -> `g.science`, `g.nextDesignId`. `loadNativeSave(files, seed, equip)` returns them in `init.aiSave` (needs the equipment catalogue for designs.dat). Capacity / speed / range of a stored design come from the stored fields (not oracle-checked yet).
- `renewDesigns` (`designrenewal.ts`, 004a0d20) increments `g.designGeneration` and clears the type's slots; with AISkill 2 it calls `switchFleetsToNewDesigns` (00496250). `scienceRace` (DAT_005b4517) is `g.science.designRace`.

## Engine wiring and the AI turn (w3)

- `turn.ts` is the turn of one AI empire (0049f590); `driver.ts` runs it per empire every step (0049ffa0); `wiring.ts` registers science + driver in the step table; `../aiHost.ts` is the engine's TurnHost.
- `createEngine({ ..., ai: true })` builds the Galaxy once (`buildGalaxy`), fills `g.planets` (the economy planets, native order, `EconPlanet.star` set), installs a native save (`installNativeAiState`, `installFleetGroups`, `applyAiState`) and wires the steps. Off by default.
- Economy numbers for the AI: `../economy/buildtime.ts` (00431620 build time range, 004316f0 carrier build time, 004237c0 / 00423770).
- Run: `npx vitest run src/engine/ai/endtoend` (native_save8, 24 months, and KING, 12 months: behavioural only, no native comparison).
- NATIVE BUG FIXED: none new. reach.ts `relaxRoutes` (004aed80) tightened the limit at intermediate stars (port bug, stale predecessor chains made routes with missing links); now only at the destination.
- Seams: done = colonize 0042f850 (`economy/colonize.ts`), economy-built AI ships (`economy/shiporders.ts`: 004230e0 / 004234c0 / 004ae5b0), `killRace` 00434930 (`killrace.ts`; the diplomacy-screen re-seat is `seatedRace` in Diplomacy.tsx). `interactiveBattle` parks the player's fight in a slot (`../battle/pending.ts`): `engine.pendingBattle()` gives the session, the `battleResult` command applies the losses; AI-vs-AI fights stay the brief battle. Still open: script VM answers (rt-w1 binds them), `g.science.scientists` is not written by the economy, a new game fills no `g.designs` / `g.science`.
- Oracle harness: `build/oracle/science_dump.py` runs the native Linux build, loads a save and dumps the science state at chosen steps (`science_save8.json`, `science_save8_runs.json`).
- New game science: `newGameScienceModel()` (core sciences open for all empires, rest closed, no scientists) is installed by `engine/index.ts` when there is no `aiSave`; every economy month `setScientists` feeds `tables.prov[e].total` into `g.science.scientists`. The research queue `researchQueue` (0048bf50, every 0x30 ticks via wiring) grows points by the scientists, opens techs (0048a150, 7-run pause only for the player / AISkill 0), counts new techs for design renewal and respreads scientists (0048bea0). Oracle: points grow by the scientist count at each run; scientist counts change when the economy rewrites them (checked on save8 dumps).
- Science oracle: `science.oracle.test.ts` checks the model against build/oracle/science_save8.json (native Linux build, 6 dumps over 200 ticks; compact copy in tools/native-save/fixtures/king/science_oracle_save8.json): spread sums = effective counts, a consistent state stays unchanged, a rescale ends in the native totals, no unlock/pause in the window. Points (+0xb4) are not compared (element type undecoded).

## Fleet movement and the script world

- `fleetmove.ts`: the per-step fleet movement 004adb10 / 004ada90 / 004aad10 (progress by 3 x speed, range burn, orbit entry on arrival, route continuation); player fleets move through it too.
- `scriptbind.ts`: binds the script VM's engine seam (`ScriptEngineState`) to the galaxy (diplomacy rows, research goal, enumerations, planet / resource reads, designs, invasion plan drop, id 65 test battle auto-resolved by the brief-battle strength formula). `Handles` turn stars / fleets / groups / designs into the numbers the script world holds.
- `vmhost.ts`: `makeVmScriptHost` runs rtq.gen in the VM (`vm/`), registers the races like the native new game and answers `ScriptHost.ask`. Script bytes come from `public/script` (`tools/assets/script_data.py`, loaded by `game/scriptData.ts`); without them the AI runs with unanswered statements. Event arguments name their world cell (`ScriptArg.kind` = cell, Star / Fleet values become handles).
- Deviations: conversations only open when the player is a party (the script branches on the player race, cell 22, set by SET PLAYER RACE from `g.player`; AI-vs-AI first contacts just set the met flag). The VM parks on the player's side of a conversation (`snapshot().dialog`); the UI (`ScriptDialog.tsx`) answers with the `answerDialog` command, and ticks / fleet orders are refused while one is open. A loaded native save restores the script world from dipsav (vm/loadworld.ts); the remembered weighted choices, run-once keys and their forgetting timers are restored. Not loaded on purpose: world.ints, room globals, `var N` scratch lists, countdowns of timers inside live rules (reasons in vm/README.md). The script clock (`ScriptHost.tick`, step 0044bbc0 every 10th tick) counts `ADD 'T' n` patterns down: ON triggers with a time pattern, and sticky choices / run-once bodies forget after n units.

## Names and helpers (w3, quality pass 2026-12-13)

- `model.ts`: `GroupKind` (Fighter, Colonizer, ColonyShip, Defender, Attacker, BigAttacker, Invader, StateSeven) and `GroupState` (Free, FreeStarTrip, Colonize, Attack, GoToStar, Supply, StateSevenTrip, HoldStar, Refill, AwaitInvasion) name the native group numbers; a state's meaning is per handler (`orderhandlers.ts`). `inMask(mask, empire)` is the empire-bitmask test (race enemies / allies, star presence / owner / known masks); `bit(e)` builds a mask.
- `science.ts` `openStartingTechs` opens the new-game starting techs; `../fleetViews.ts` turns fleets into the star-map fleet icons (FleetIcon) and the fleet panel rows.
- Building window (economy hub): `../economy/projects.ts` `buildingMenu` / `buildingInfo` / `buildingAction` port 0042c760 and its callback 0042c2a0 (destroy one / all with the last-yard guard, refund into the planet stock).
