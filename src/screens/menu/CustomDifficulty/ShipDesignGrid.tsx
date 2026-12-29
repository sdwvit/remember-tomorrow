import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createGrid, type GridApi } from "ag-grid-community";
import { useGame } from "../../../app/state/store";
import type { ICellRendererParams } from "ag-grid-community";
import { GRID_MODULES, gridTheme } from "../../../components/ListWindow/gridConfig";
import { designStats, hullById } from "../../../game/engine/ai/designeditor";
import { fuelOf } from "../../../game/engine/ai/equip";
import type { AiDesigns, RaceDesignRow } from "../../../game/engine";
import { BODY_TYPE_NAMES, WIDTH_OF_TYPE } from "../../../game/ships/hulls";
import { tr } from "../../../i18n/i18n";

type Change = AiDesigns[string][number];
export type DesignEntry = { original: RaceDesignRow; change?: Change };

// Combat satellites and corvettes share a width. List satellites first.
const satellite = BODY_TYPE_NAMES.indexOf("Combat Satellite");
const compareHulls = (a = -1, b = -1) =>
  (WIDTH_OF_TYPE[a] ?? Number.MAX_VALUE) - (WIDTH_OF_TYPE[b] ?? Number.MAX_VALUE) ||
  Number(b === satellite) - Number(a === satellite);

const noChanges: Change[] = [];

export const ShipDesignGrid = ({
  designs,
  changes = noChanges,
  edit,
  remove,
}: {
  designs: RaceDesignRow[];
  changes?: Change[];
  edit: (entry: DesignEntry, add: boolean) => void;
  remove: (change: Change) => void;
}) => {
  const language = useGame((g) => g.settings.language);
  const t = (s: string) => tr(language, s);
  const [selected, setSelected] = useState(0);
  // Use the first matching build slot, preferring starting designs over previews.
  const templates = useMemo(() => {
    const byClass = new Map<number, RaceDesignRow>();
    for (const design of designs) {
      const hull = design.bodyId === undefined ? undefined : hullById(design.bodyId);
      if (hull && !byClass.has(hull.typeNo)) {
        byClass.set(hull.typeNo, design);
      }
    }
    return [...byClass].sort(([a], [b]) => compareHulls(a, b));
  }, [designs]);
  const template = templates.find(([type]) => type === selected) ?? templates[0];
  const rows = useMemo(
    () =>
      designs.flatMap((original) => {
        const matches = changes.filter(
          (c) =>
            c.type === original.type &&
            c.sub === original.sub &&
            c.previewStage === original.stage &&
            (!original.stage || c.draft.bodyId === original.bodyId),
        );

        return [
          matches.find((c) => !c.extra || c.previewEdit),
          ...matches.filter((c) => c.extra && !c.previewEdit),
        ].map((change) => {
          const draft = change?.draft;
          const edited = draft && designStats(draft.bodyId, draft.layers);
          const stats = edited ?? original;
          const id = draft?.bodyId ?? original.bodyId;
          const hull = id === undefined ? undefined : hullById(id);
          return {
            original,
            change,
            name: draft?.name ?? original.name,
            hull: hull ? tr(language, BODY_TYPE_NAMES[hull.typeNo]) : "–",
            hullType: hull?.typeNo,
            attack: stats.attack,
            defence: stats.defence,
            armor: stats.health,
            shields: stats.shields,
            speed: edited ? edited.speed * 3 : original.speed, // engine travel speed is three times the Constructor speed
            range: draft ? fuelOf(draft.layers.flat()) : original.range,
          };
        });
      }),
    [designs, changes, language],
  );
  type Row = (typeof rows)[number];
  const container = useRef<HTMLDivElement>(null);
  const grid = useRef<GridApi<Row> | null>(null);
  const actions = useRef({ edit, remove });
  useLayoutEffect(() => {
    actions.current = { edit, remove };
  });
  // Keep the grid and its sort state across race changes. AG Grid renders the cells directly.
  useLayoutEffect(() => {
    const t = (s: string) => tr(language, s);
    const api = createGrid<Row>(
      container.current!,
      {
        theme: gridTheme,
        overlayNoRowsTemplate: t("No ship designs are available for this race in this scenario."),
        defaultColDef: { sortable: true, resizable: true, minWidth: 68, flex: 1 },
        enableBrowserTooltips: true,
        rowBuffer: 3,
        rowClassRules: {
          "is-editable": (p) => p.data?.hullType !== undefined,
          "is-edited": (p) => !!p.data?.change,
        },
        onRowClicked: (e) => {
          if (e.data && e.data.hullType !== undefined && !(e.event?.target as HTMLElement)?.closest("button")) {
            actions.current.edit(e.data, false);
          }
        },
        columnDefs: [
          {
            field: "name",
            headerName: t("Name"),
            minWidth: 112,
            flex: 2,
            tooltipField: "name",
            cellRenderer: ({ data }: ICellRendererParams<Row>) => {
              const label = document.createElement("span");
              label.textContent = data?.name ?? "";
              const change = data?.change;
              if (change) {
                const button = document.createElement("button");
                button.type = "button";
                button.title = t(change.extra && !change.previewEdit ? "Remove design" : "Reset");
                button.setAttribute("aria-label", button.title + " " + data.name);
                button.textContent = change.extra && !change.previewEdit ? "−" : "↶";
                button.onclick = () => actions.current.remove(change);
                label.prepend(button);
              }
              return label;
            },
          },
          {
            field: "hull",
            headerName: t("Class"),
            minWidth: 110,
            flex: 2,
            tooltipField: "hull",
            initialSort: "asc",
            comparator: (_, __, a, b) => compareHulls(a.data?.hullType, b.data?.hullType),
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
        ],
      },
      { modules: GRID_MODULES },
    );
    grid.current = api;
    return () => {
      grid.current = null;
      api.destroy();
    };
  }, [language]);
  useLayoutEffect(() => {
    grid.current?.setGridOption("rowData", rows);
  }, [rows]);
  return (
    <>
      <div ref={container} className="custom-difficulty__designs" />
      <div className="custom-difficulty__add-design">
        <label>
          {t("Class")}
          <select disabled={!template} value={template?.[0]} onChange={(e) => setSelected(Number(e.target.value))}>
            {templates.map(([type]) => (
              <option key={type} value={type}>
                {t(BODY_TYPE_NAMES[type])}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!template} onClick={() => edit({ original: template[1] }, true)}>
          {t("Add design")}
        </button>
      </div>
    </>
  );
};
