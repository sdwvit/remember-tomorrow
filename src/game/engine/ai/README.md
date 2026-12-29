# Empire AI and fleet simulation

This folder contains the game engine code that decides what computer-controlled empires do each turn. It also handles fleet movement for all empires and automated orders for player fleets.

## Following an AI turn

Start in [wiring.ts](wiring.ts), which registers the AI driver and research updates with the engine. [driver.ts](driver.ts) coordinates empire turns. [turn.ts](turn.ts) shows how one empire evaluates its situation and issues orders.

## Where to look

| Area | Starting points |
| --- | --- |
| Galaxy, empire, fleet and ship data | [model.ts](model.ts), [galaxy.ts](galaxy.ts) |
| Attack decisions and target selection | [willingness.ts](willingness.ts), [bsq.ts](bsq.ts), [targets.ts](targets.ts) |
| Fleet routes, movement and arrival | [fleetops.ts](fleetops.ts), [fleetmove.ts](fleetmove.ts), [orbit.ts](orbit.ts) |
| Player orders and automation | [playerorders.ts](playerorders.ts), [playerscout.ts](playerscout.ts), [playercolony.ts](playercolony.ts), [playertroops.ts](playertroops.ts) |
| Research and ship design | [science.ts](science.ts), [designs.ts](designs.ts), [createDesign.ts](createDesign.ts) |
| Game scripts and their access to engine state | [vmhost.ts](vmhost.ts), [scriptbind.ts](scriptbind.ts), [vm/](vm/) |

## Tests

Run the [AI tests](../../../../tests/game/engine/ai/) from the repository root with `npx vitest run tests/game/engine/ai`.
