import { ContextMenu } from "./ContextMenu";
import { deleteSlot, loadSlotRecord, parseSlotBackup, restoreSlot } from "../../../app/state/persist";
import { refreshSlots, useGame } from "../../../app/state/store";
import { host } from "../../../host/host";
import { useT } from "../../../i18n/i18n";

export type SlotPosition = { n: number; x: number; y: number };

export function SlotMenu({ position: { n, x, y }, close }: { position: SlotPosition; close: () => void }) {
  const t = useT();
  const empty = useGame((g) => !g.slots[n - 1].date);
  const canChange = (slot: number) => {
    if (host.activeSlot() !== slot) {
      return true;
    }
    alert(t("This slot is in use. Save the running game to another slot first."));
    return false;
  };

  const backup = async (remove: boolean) => {
    close();
    try {
      const record = await loadSlotRecord(n);
      if (!record) {
        throw new Error("Empty slot");
      }
      const link = document.createElement("a");
      link.download = `slot${n}.json`;
      link.href = URL.createObjectURL(new Blob([JSON.stringify(record)], { type: "application/json" }));
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      link.click();
      // Browsers cannot tell us whether the download completed.
      if (
        remove &&
        canChange(n) &&
        confirm(t("Check that the backup downloaded. Delete slot {n}?").replace("{n}", String(n)))
      ) {
        await deleteSlot(n);
        await refreshSlots();
      }
    } catch {
      alert(t("Could not complete the backup or deletion."));
    }
  };

  const restore = () => {
    close();
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        return;
      }
      try {
        const record = parseSlotBackup(await file.text());
        if (!canChange(record.n)) {
          return;
        }
        const existing = await loadSlotRecord(record.n);
        const prompt = existing ? t("Overwrite slot {n} with this backup?") : t("Restore to slot {n}?");
        if ((existing || record.n !== n) && !confirm(prompt.replace("{n}", String(record.n)))) {
          return;
        }
        await restoreSlot(record);
        await refreshSlots();
      } catch {
        alert(t("Could not restore this save. Check the backup file."));
      }
    };
    input.click();
  };

  return (
    <ContextMenu x={x} y={y} close={close}>
      <button role="menuitem" disabled={empty} onClick={() => backup(false)}>
        {t("Backup")}
      </button>
      <button role="menuitem" disabled={empty} onClick={() => backup(true)}>
        {t("Backup & Delete")}
      </button>
      <button role="menuitem" onClick={restore}>
        {t("Restore from backup")}
      </button>
    </ContextMenu>
  );
}
