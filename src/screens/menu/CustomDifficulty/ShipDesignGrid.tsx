import { AgGridReact } from "ag-grid-react";
import type { ICellRendererParams } from "ag-grid-community";
import { GRID_MODULES, gridTheme } from "../../../components/ListWindow/gridConfig";
import { designStats, hullById } from "../../../game/engine/ai/designeditor";
import { fuelOf } from "../../../game/engine/ai/equip";
import type { AiDesigns, RaceDesignRow } from "../../../game/engine";
import { BODY_TYPE_NAMES, WIDTH_OF_TYPE } from "../../../game/ships/hulls";
import { useT } from "../../../i18n/i18n";

type Change = AiDesigns[string][number];
export type DesignEntry = { original: RaceDesignRow; change?: Change };

export const ShipDesignGrid = ({
  designs,
  changes,
  edit,
  remove,
}: {
  designs: RaceDesignRow[];
  changes: Change[];
  edit: (entry: DesignEntry, add: boolean) => void;
  remove: (change: Change) => void;
}) => {
  const t = useT();
  const rows = designs.flatMap((original) => {
    const matches = changes.filter(
      (c) =>
        c.type === original.type &&
        c.sub === original.sub &&
        c.previewStage === original.stage &&
        (!original.stage || c.draft.bodyId === original.bodyId),
    );
    return [matches.find((c) => !c.extra), ...matches.filter((c) => c.extra)].map((change) => {
      const draft = change?.draft;
      const edited = draft && designStats(draft.bodyId, draft.layers);
      const stats = edited ?? original;
      const id = draft?.bodyId ?? original.bodyId;
      const hull = id === undefined ? undefined : hullById(id);
      return {
        original,
        change,
        name: draft?.name ?? original.name,
        hull: hull ? t(BODY_TYPE_NAMES[hull.typeNo]) : "–",
        hullWidth: hull && WIDTH_OF_TYPE[hull.typeNo],
        attack: stats.attack,
        defence: stats.defence,
        armor: stats.health,
        shields: stats.shields,
        speed: edited ? edited.speed * 3 : original.speed, // engine travel speed is three times the Constructor speed
        range: draft ? fuelOf(draft.layers.flat()) : original.range,
      };
    });
  });
  type Row = (typeof rows)[number];
  return (
    <div className="custom-difficulty__designs">
      <AgGridReact<Row>
        modules={GRID_MODULES}
        theme={gridTheme}
        rowData={rows}
        defaultColDef={{ sortable: true, resizable: true, minWidth: 68, flex: 1 }}
        enableBrowserTooltips
        rowClassRules={{
          "is-editable": (p) => !!(p.data?.original.draft || p.data?.change),
          "is-edited": (p) => !!p.data?.change,
        }}
        onCellClicked={(e) => {
          if (e.column.getColId() !== "actions" && e.data && (e.data.original.draft || e.data.change)) {
            edit(e.data, false);
          }
        }}
        columnDefs={[
          { field: "name", headerName: t("Name"), minWidth: 112, flex: 2, tooltipField: "name" },
          {
            field: "hull",
            headerName: t("Class"),
            minWidth: 110,
            flex: 2,
            tooltipField: "hull",
            comparator: (_, __, a, b) =>
              (a.data?.hullWidth ?? Number.MAX_VALUE) - (b.data?.hullWidth ?? Number.MAX_VALUE),
          },
          {
            field: "attack",
            headerName: t("Attack rating"),
            minWidth: 106,
            valueFormatter: (p) => String(Number(p.value.toFixed(4))),
          },
          { field: "defence", headerName: t("Defence"), minWidth: 82 },
          { field: "armor", headerName: t("Armor") },
          { field: "shields", headerName: t("Shields"), minWidth: 80 },
          { field: "speed", headerName: t("Speed") },
          { field: "range", headerName: t("Range") },
          {
            colId: "actions",
            headerName: "",
            sortable: false,
            resizable: false,
            minWidth: 56,
            maxWidth: 56,
            cellRenderer: ({ data }: ICellRendererParams<Row>) => {
              if (!data || data.original.bodyId === undefined) {
                return null;
              }
              const change = data.change;
              return change?.extra ? (
                <button
                  type="button"
                  title={t("Remove design")}
                  aria-label={t("Remove design") + " " + data.name}
                  onClick={() => remove(change)}
                >
                  −
                </button>
              ) : (
                <button
                  type="button"
                  title={t("Add design")}
                  aria-label={t("Add design") + " " + data.name}
                  onClick={() => edit(data, true)}
                >
                  +
                </button>
              );
            },
          },
        ]}
      />
    </div>
  );
};
