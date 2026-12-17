import { partnerBonus } from "../scientificExchange";
import type { Engine, PlanetId } from "../types";
import type { EngineCtx } from "../context";
import { fleetTable } from "../ai/fleettable";
import { planetStats } from "../economy/planetStats";
import {
  planetListRow,
  sortPlanetList,
  spaceportDestinations,
  spaceportResources,
  stockOf,
  type PlanetListSort,
} from "../economy/planetList";
import {
  buildingInfo,
  buildingMenu,
  planetBuildings,
  planetQueue,
  projectChoices,
  projectInfo,
  projectMenu,
} from "../economy/projects";

// Names of the Economy screen, kind k = stock[k]
const RESOURCE_LABELS = ["Burmiton", "Riidium", "Metal", "Organics", "Plutonium", "Provisions"];

type PlanetViewMethods = Pick<
  Engine,
  | "planetStats"
  | "spaceportFleets"
  | "planetList"
  | "projectMenu"
  | "projectInfo"
  | "buildingMenu"
  | "buildingInfo"
  | "planetBuildings"
  | "planetQueue"
  | "projectChoices"
  | "spaceportMenu"
>;

/** The read-only planet / economy screens: planet stats, planet list, project and building windows, queue, spaceport (native 0042b370 / 0042bf00). */
export function planetViews(ctx: EngineCtx): PlanetViewMethods {
  const isLocal = (planetId: PlanetId) => {
    const p = ctx.econPlanets[planetId];
    return p && ctx.econ && p.owner === ctx.econ.localEmpire ? p : undefined;
  };
  return {
    planetStats(planetId) {
      const p = ctx.econPlanets[planetId];
      if (!p || !ctx.tables || !ctx.econ) return undefined;
      const totals = ctx.tables.prov.map((t) => t.total);
      const bonus = partnerBonus(ctx.galaxy.races, totals, ctx.econ.localEmpire, !!ctx.galaxy.scientificExchange);
      return planetStats(ctx.tables, p, ctx.econ.localEmpire, bonus);
    },
    spaceportFleets(planetId) {
      const g = ctx.aiGalaxy;
      const star = g?.stars.find((s) => s.id === ctx.planets[planetId]?.starId);
      return g && star ? fleetTable(g.fleets, star, g.player) : [];
    },
    planetList(sort: PlanetListSort) {
      return sortPlanetList(
        ctx.ownedPlanets().map((p) => planetListRow(p.planetId, ctx.planetLabel(p), ctx.planets[p.planetId].name, p)),
        sort,
      );
    },
    projectMenu(planetId) {
      const p = isLocal(planetId);
      return p && ctx.plannerData ? projectMenu(p, ctx.plannerData) : [];
    },
    projectInfo(planetId, item) {
      const p = ctx.econPlanets[planetId];
      return p && ctx.plannerData ? projectInfo(p, ctx.plannerData, item) : null;
    },
    buildingMenu(planetId, kind) {
      const p = isLocal(planetId);
      return p ? buildingMenu(p, kind) : [];
    },
    buildingInfo(kind) {
      return buildingInfo(kind);
    },
    planetBuildings(planetId) {
      const p = ctx.econPlanets[planetId];
      return p ? planetBuildings(p) : null;
    },
    planetQueue(planetId) {
      const p = ctx.econPlanets[planetId];
      return p ? planetQueue(p) : null;
    },
    projectChoices(planetId, item) {
      const p = isLocal(planetId);
      return p && ctx.aiGalaxy ? projectChoices(ctx.aiGalaxy, p, item) : [];
    },
    spaceportMenu(planetId, resource) {
      const from = isLocal(planetId);
      if (!from) {
        return [];
      }
      if (resource === undefined) {
        return spaceportResources(from, ctx.ownedPlanets().filter((p) => p !== from).length).map((k) => ({
          id: k,
          label: RESOURCE_LABELS[k],
          stock: Math.trunc(stockOf(from, k)),
        }));
      }
      if (!(stockOf(from, resource) > 0)) {
        return [];
      }
      const others = ctx.ownedPlanets().filter((p) => p !== from);
      return spaceportDestinations(
        others.map((p) => ({
          planet: p,
          id: p.planetId,
          label: ctx.planetLabel(p),
        })),
      ).map(({ id, label }) => ({ id, label }));
    },
  };
}
