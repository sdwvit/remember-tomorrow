import { useEffect, useRef } from "react";
import type { AgLineSeriesOptions } from "ag-charts-community";
import type { VictorySummary } from "../../../game/engine/types";
import { RACES } from "../../../game/engine/races";
import { useGame } from "../../../app/state/store";
import { tr } from "../../../i18n/i18n";

type Point = { turn: number; value: number; last: boolean };

export function EmpireChart({ summary, fleet }: { summary: VictorySummary; fleet: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const lang = useGame((g) => g.settings.language);
  useEffect(() => {
    const container = ref.current!;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void import("ag-charts-community").then(({ AgCharts, AllCommunityModule, ModuleRegistry }) => {
      if (cancelled) {
        return;
      }
      ModuleRegistry.registerModules([AllCommunityModule]);
      const t = (key: string) => tr(lang, key);
      const number = new Intl.NumberFormat(lang);
      const series: AgLineSeriesOptions<Point>[] = [];
      summary.history.forEach(({ samples, end }, race) => {
        if (!samples.length) {
          return;
        }
        const { name, color } = RACES[race];
        series.push({
          type: "line",
          xKey: "turn",
          yKey: "value",
          yName: t(name),
          stroke: color,
          strokeWidth: 2,
          data: samples.map((sample, i) => ({
            turn: sample[0] - summary.startTurn,
            value: sample[fleet ? 2 : 1],
            last: i === samples.length - 1,
          })),
          interpolation: { type: "step", position: "end" },
          marker: {
            enabled: true,
            fill: color,
            stroke: "#fff",
            strokeWidth: 1,
            shape: end === "Merged" ? "diamond" : end ? "cross" : "circle",
            itemStyler: ({ datum }) => ({ size: datum.last ? (end ? 9 : 6) : 0 }),
          },
          tooltip: {
            renderer: ({ datum }) => ({
              title: t(name) + (datum.last && end ? " · " + t(end) : ""),
              data: [
                { label: t("Turn"), value: number.format(datum.turn) },
                { label: t(fleet ? "Fleet power" : "Population"), value: number.format(datum.value) },
              ],
            }),
          },
        });
      });
      const chart = AgCharts.create({
        container,
        theme: "ag-default-dark",
        background: { visible: false },
        series,
        padding: { top: 10, right: 16, left: 6, bottom: 4 },
        axes: {
          x: {
            type: "number",
            label: { formatter: ({ value }) => number.format(value / 120) },
            title: { text: t("Years elapsed") },
          },
          y: { type: "number", min: 0 },
        },
        legend: { position: "bottom", spacing: 10, item: { label: { fontSize: 11 } } },
      });
      dispose = () => chart.destroy();
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [summary, fleet, lang]);
  return <div className="gameover__chart" ref={ref} />;
}
