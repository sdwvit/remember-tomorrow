# Engineering reflections

## Constructor persistence follow-ups

- Consider keeping the Constructor's initial shipyard list in its loading state until saved designs, hidden stock designs, and the URL have been resolved. The stock list currently becomes interactive as soon as design data loads, while the URL restoration waits for IndexedDB. A user opening a saved design could interact with the initial list during that interval.
- Consider making offline design renames and stock design visibility changes atomic in `designStore.ts`. They currently span multiple IndexedDB transactions, so an interrupted operation can leave both names present or restore a stock entry unexpectedly.

## RT-203 — Fleet journeys

- Document the fleet route lifecycle in `src/game/engine/ai/README.md`. Route planning, movement, cancellation, orbit entry, and battle retreat are spread across several files. A short description of which function owns each transition and which fleet fields it must update would make changes to travel safer.
- Consolidate the route lifecycle around a single entry point for changing the remaining path. `fleetops.ts`, `orbit.ts`, `ordercancel.ts`, and `fleetsort.ts` manipulate route state separately. Keeping the destination, transit membership, progress, and any route-specific metadata synchronized currently requires remembering every writer.
- Review interactive battles during multi-hop travel. `enterOrbit` can queue a battle while `moveFleet` immediately starts the next hop. `retreatFleets` then skips fleets that are already underway, and restoring a pending battle rebuilds its sides from the star's resident fleets. Consider explicitly deferring onward movement until the battle result has been applied, and cover retreat and mid-battle saves.
- Strengthen the fleet-order command tests with controlled small maps and guaranteed player fleets. Some tests in `fleetOrder.test.ts` return early when the scenario has no suitable fleet or the route is refused, which lets the test pass without exercising the intended command. A shared fixture builder for tiny galaxies would also reduce scenario-dependent setup across route, battle, and AI tests.


## RT-200 — Break down fleets

- `ShipGroup.count` represents a ship's hit points in player fleets. Fleet formation code should move the existing groups and their attached fighters, so hull damage, fuel, cargo, and design reference counts survive every operation. Clarify the field's comment in the model to prevent confusion with ship quantities.
- `FleetMenuItem` and the `fleetOrder` command both declare the set of order names. Deriving the command's order type from the menu type would reduce the chance that a new action is exposed in one place but overlooked in another.
- Fleet formation actions currently keep fleet-level automation on the original record when ships are moved. Document the intended behavior for auto-scouting and auto-troops across splitting, breaking down, and transferring ships, including when the original fleet loses its capable ships.
