import type { Command, CommandResult } from "../types";
import type { EngineCtx } from "../context";
import { advance, answerDialog, checkContacts, setClock, talkTo } from "./clock";
import { diplomacyCommand } from "./diplomacy";
import { researchCommand } from "./research";
import { loadHangars, destroyShips, fleetOrder, splitFleet, transferShips } from "./fleet";
import {
  buildingActionCommand,
  cancelProjectCommand,
  projectChooseCommand,
  spaceportTransfer,
  tickOutput,
} from "./economy";
import { deleteDesign, saveDesign } from "./designs";
import { accepted, fail } from "./result";
import { battleResult } from "./battle";
import { journalCommand } from "./journal";

/** Routes a command to its handler. A rejected command changes nothing and keeps the revision. */
export function dispatchCommand(ctx: EngineCtx, cmd: Command): CommandResult {
  if (cmd.type === "answerDialog") {
    return answerDialog(ctx, cmd);
  }
  if (cmd.type === "talkTo") {
    return talkTo(ctx, cmd);
  }
  if (
    ctx.aiScript?.pendingDialog?.() &&
    (cmd.type === "advanceTick" ||
      cmd.type === "advanceStep" ||
      cmd.type === "fleetOrder" ||
      cmd.type === "splitFleet" ||
      cmd.type === "emptyHangars" ||
      cmd.type === "fillHangars" ||
      cmd.type === "putIntoHangar" ||
      cmd.type === "destroyShips" ||
      cmd.type === "transferShips")
  ) {
    return fail(ctx, "refused", "a conversation is open: answer it first");
  } // native blocks in the menu
  if (
    ctx.gameOver &&
    (cmd.type === "advanceTick" ||
      cmd.type === "advanceStep" ||
      cmd.type === "fleetOrder" ||
      cmd.type === "splitFleet" ||
      cmd.type === "emptyHangars" ||
      cmd.type === "fillHangars" ||
      cmd.type === "putIntoHangar" ||
      cmd.type === "destroyShips" ||
      cmd.type === "transferShips")
  ) {
    return fail(ctx, "refused", `the game is over: ${ctx.gameOver}`);
  } // native leaves the main loop and terminates the game
  if (
    ctx.battle.pending &&
    (cmd.type === "advanceTick" ||
      cmd.type === "advanceStep" ||
      cmd.type === "fleetOrder" ||
      cmd.type === "splitFleet" ||
      cmd.type === "emptyHangars" ||
      cmd.type === "fillHangars" ||
      cmd.type === "putIntoHangar" ||
      cmd.type === "destroyShips" ||
      cmd.type === "transferShips")
  ) {
    return fail(ctx, "refused", "a battle is waiting: play it first");
  } // native blocks in the battle screen
  switch (cmd.type) {
    case "advanceTick":
    case "advanceStep":
      return advance(ctx, cmd);
    case "setNotification":
    case "markEventsRead":
    case "clearEvents":
      return journalCommand(ctx, cmd);
    case "battleResult":
      return battleResult(ctx, cmd);
    case "recoverAttitudes":
      ctx.diplomacy.recoverAttitudes();
      return accepted(ctx, cmd, "diplomacy");
    case "setScientificExchange": {
      ctx.galaxy.scientificExchange = cmd.on;
      const result = accepted(ctx, cmd, "research");
      ctx.refreshTotal();
      return result;
    }
    case "setSeparateColonyFleets":
      ctx.galaxy.separateColonyFleets = cmd.on;
      return accepted(ctx, cmd, "fleet");
    case "checkContacts":
      return checkContacts(ctx, cmd);
    case "meetRace":
    case "proposeMerger":
    case "proposeAlliance":
    case "breakAgreement":
    case "stopJointResearch":
      return diplomacyCommand(ctx, cmd);
    case "setPaused":
    case "setSpeed":
      return setClock(ctx, cmd);
    case "setScientistShare":
    case "setTechWeight":
    case "setTechShare":
    case "setTechLock":
    case "resetQuotas":
    case "setDisciplineShare":
      return researchCommand(ctx, cmd);
    case "fleetOrder":
      return fleetOrder(ctx, cmd);
    case "splitFleet":
      return splitFleet(ctx, cmd);
    case "emptyHangars":
    case "fillHangars":
    case "putIntoHangar":
      return loadHangars(ctx, cmd);
    case "destroyShips":
      return destroyShips(ctx, cmd);
    case "transferShips":
      return transferShips(ctx, cmd);
    case "projectChoose":
      return projectChooseCommand(ctx, cmd);
    case "cancelProject":
      return cancelProjectCommand(ctx, cmd);
    case "saveDesign":
      return saveDesign(ctx, cmd);
    case "deleteDesign":
      return deleteDesign(ctx, cmd);
    case "buildingAction":
      return buildingActionCommand(ctx, cmd);
    case "spaceportTransfer":
      return spaceportTransfer(ctx, cmd);
    case "tickOutput":
      return tickOutput(ctx, cmd);
    default:
      return fail(ctx, "invalid-command", "unknown command");
  }
}
