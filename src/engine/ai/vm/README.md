# AI script VM (port of the native rtq.gen interpreter)

Owner: rt-w2. Goal: the web AI answers script statements ("GET MAY ATTACK n", "RACE n UPDATE AI INFO", ...) like the native game.

## Files

- `rtqtext.ts` — reader/writer of `public/script/rtq.rtq`, the text form (C-like pseudo-code) of rtq.gen + rtq.pht that the VM loads at runtime; regenerate from the game files with `tools/rtq-pseudo.mts`. Test: `rtqtext.test.ts`.
- `rtqgen.ts` — loader of the native `rtq.gen`/`rtq.pht` (only used by `tools/rtq-pseudo.mts` to convert the game files) (header, root block type 47, 281 rules, class block type 10).
- `../script.ts` — seams: `ScriptHost.ask` (engine -> VM) and `ScriptEngineState` (VM -> engine, one named method per native UserFunc id).
- `../../../../tools/native-save/native/dipsav.ts` — parser of the saved script world (`dipsav.11`): class tables, objects, world vars, tick tasks.

## Established facts

- Execute dispatcher `g_00442c90`, evaluate `g_0044a260`, calculate `g_004480b0`. Node layout: `[0]` type, `[2]` value, `[6]` next sibling, `[7]` first child.
- Control flags: `DAT_005b440c` return/stop, `DAT_005b4414` break, `DAT_005b43ec` handler done, `DAT_005b4410` loop exit.
- Value cell = `{int64 | string, isString}`; registers `DAT_005b4ae8` / `DAT_005b4b08`.
- Method id N runs rule N-1 (root type-9 children in file order).
- Truth values: -11111 true, -11110 false.
- UserFunc 19 sets the reply (b28 = 0, b30 = value).

## Handler status

Node kinds the script uses (counts of distinct kinds): done 41 / 45 (adds the conversation kinds 13/14/21/22/23/24/28/38/45/46/60/102/115).

- Done: rule/class block 8-11, block 47, if 12, while 51 (plain and range form), return 54, stop 15, return value 16, assign 26, inline call 27, UserFunc 49, call 90, method decl 88, enter/leave 103/104, attr 62/63/64, ON 72, inherit 107, emit event 70, compound assign 111/112, list insert/remove/clear 79/80/96, list length/get 95/84, plus the calc and truth kinds.
- Not done: calc 5 only if reached; the text form `T<digit>` of a time pattern; the secondary text buffer (Execute 0x10 / 0x16) and the computed `~IND` method name of copyMethod.
- Conversations block like native 0044ef60. The statement family of `Interpreter` is generators: a `showDialog` / `askMenu` yields a `DialogRequest` and the run parks (`pendingDialog`); `answerDialog(choice)` resumes it. A menu read inside an expression (condition, switch, assignment) is asked before the expression is evaluated. While a run is parked, event statements wait in a queue and run after the answer; `GET`/`IS` queries are answered at once. With a sync `ScriptDialog` passed to the constructor (tests, oracle) the answer is inline.
- The engine publishes `snapshot().dialog`, takes the `answerDialog` command (choice validated, committed to the command log), refuses `advanceTick` / `advanceStep` / `fleetOrder` while a conversation is open and stops the step loop after the step that opened it; the host clock waits and `ScriptDialog.tsx` shows the modal.
- Residual difference: the call stack above the run (the AI turn that asked) cannot suspend, so it continues with "no answer" for the rest of that step; events it sends meanwhile are queued. Nothing in today's engine flow opens a conversation (the player diplomacy screen is not wired to script statements yet), so `vm/dialog.test.ts` uses a synthetic script.
- Timers: `ADD 'T' n` patterns count down with `Interpreter.advanceTime` (native 0044b190, one unit per step 0044bbc0); sticky choices, run-once bodies and ON triggers use them.
- UserFunc ids: all of 19-77 and 80 wired (ids 78/79 do not exist natively); bound to the Galaxy by `../scriptbind.ts`. START WAR, CREATE ALLIANCE, GET RELATIONS VALUE, GET MAY ATTACK are tested in `interp.test.ts` against `memoryState.ts`.

## Native bugs fixed

- `resolveObject`: native 0043d6f0 logs "Assuming 'this'" for an uninitialised object ref but returns 0; ours returns the current this.

- Solve (`g_00447ae0`): `rand() % 0` crashes natively on a zero weight total; ours picks option 1.
- Settled: UserFunc 29 (declare war) really falls through into the proposal-pending clear (no break before case 0x24 in fn_0044d3a0.c, which is fulldiff-verified).

## Open seams

- Object model (classes, instances, attribute tables) is declared by `initClasses`; a loaded native save puts its values on top (`loadworld.ts`, see its header for the mapping).
- Not restored from dipsav, with the reasons: `world.ints` are the object-reference cells (LOCAL n): in native_save8 LOCAL 1 (the player) is 0 and the rest are leftovers of rule runs, every rule assigns them before reading, so nothing depends on them. The three file-level globals are the current room (one room, MAIN). `var N` lists: world objects 0..2 hold scratch lists of the last rule run (e.g. var 0 holds 2 races while all 9 exist) that rules refill before reading. Countdowns of timers inside live rules: the sample save has none (tickLists[0] counters are all -1); only the forgetting timers of sticky choices and run-once keys (tickLists[1]) are restored.
- Races: use `engine/races.ts` only. No local race tables.

## Oracle

`oracle.test.ts` replays the first tick of `native-save/fixtures/king/king_galaxy.json` scriptLog. The log holds the answer cells BEFORE each call, so the answer of entry i is in entry i+1 (u32 flag 0 = answered, i64 value at +8). Races 5, 7 matched before the Galaxy binding; the binding exists now (scriptbind.ts), so the second describe of `oracle.test.ts` runs the bound VM through `createEngine` (KING, `ai: true`, seeds 1..12) and compares the first `GET MAY ATTACK n` answer per race with the native row `0 1 1 0 0 0 - 0 1`: the deterministic races 0, 3, 4, 5, 7, 8 match on every seed; races 1 and 2 roll a weighted choice and match the native row for seeds 5, 8, 12. No host bug was found. The status list is at the top of `ai/script.ts`.

## Tests

`cd web && npx vitest run src/engine/ai/vm tools/native-save/native/dipsav.test.ts`

## Worst offenders for the later refactor pass

(none yet)
