import { raceMarker } from "./raceMarker";
import { useEffect, useRef } from "react";
import type { AgLineSeriesOptions } from "ag-charts-community";
import type { VictorySummary } from "../../../game/engine/types";
import { RACES } from "../../../game/engine/races";
import { useGame } from "../../../app/state/store";
import { keyText, tr } from "../../../i18n/i18n";

type Point = { turn: number; value: number; last: boolean; technologies?: string[] };

export const metrics = ["Population", "Fleet power", "Score"] as const;
export type Metric = (typeof metrics)[number];

export function EmpireChart({ summary, metric }: { summary: VictorySummary; metric: Metric }) {
  const duration = Math.max(1, summary.elapsedTurns);
  const bounds = useRef({ start: 0, width: duration });
  useEffect(() => {
    bounds.current = { start: 0, width: duration };
  }, [summary, duration]);
  const ref = useRef<HTMLDivElement>(null);
  const lang = useGame((g) => g.settings.language);
  useEffect(() => {
    const container = ref.current!;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const shapes = summary.history.map(({ end }) => (end === "Merged" ? "diamond" : end ? "cross" : "circle"));
    const portraits = summary.history.map(({ samples }, race) =>
      samples.length ? raceMarker(RACES[race]) : undefined,
    );
    void Promise.all([import("ag-charts-community"), Promise.all(portraits)]).then(
      ([{ AgCharts, AllCommunityModule, ModuleRegistry }, icons]) => {
        if (cancelled) {
          return;
        }
        ModuleRegistry.registerModules([AllCommunityModule]);
        const t = (key: string) => tr(lang, key);
        const number = new Intl.NumberFormat(lang);
        const series: AgLineSeriesOptions<Point>[] = [];
        summary.history.forEach(({ samples, end, unlocks }, race) => {
          const ticks = new Map(metric === "Score" ? unlocks : []);
          const index = metrics.indexOf(metric) + 1;
          const points = samples.flatMap((sample, i) => {
            const value = sample[index];
            return value === undefined
              ? []
              : [
                  {
                    turn: sample[0] - summary.startTurn,
                    value,
                    technologies: ticks.get(sample[0]),
                    last: i === samples.length - 1,
                  },
                ];
          });
          if (!points.length) {
            return;
          }
          const { name, color } = RACES[race];
          const into = end === "Merged" ? summary.merged.find((entry) => entry.race === race)?.into : undefined;
          const recipient = into === undefined ? "" : ` → ${t(RACES[into].name)}`;
          const icon = icons[race];
          const shape = shapes[race];
          series.push({
            type: "line",
            xKey: "turn",
            yKey: "value",
            yName: t(name),
            stroke: color,
            strokeWidth: 2,
            data: points,
            interpolation: { type: "smooth" },
            label: {
              enabled: !!recipient,
              formatter: ({ datum }) => (datum.last ? recipient.trim() : ""),
            },
            marker: {
              enabled: true,
              fill: icon ? { type: "image", url: icon, fit: "contain", repeat: "no-repeat" } : color,
              stroke: icon ? color : "#fff",
              strokeWidth: 1,
              shape: icon ? "square" : shape,
              itemStyler: ({ datum }) =>
                datum.last
                  ? { size: icon ? 22 : 0 }
                  : { size: datum.technologies ? 7 : 0, shape, fill: color, stroke: "#fff" },
            },
            tooltip: {
              renderer: ({ datum }) => ({
                title: t(name) + (datum.last && end ? " · " + t(end) + recipient : ""),
                data: [
                  { label: t("Turn"), value: number.format(datum.turn) },
                  { label: t(metric), value: number.format(datum.value) },
                  ...(datum.technologies
                    ? [
                        {
                          label: t("Technologies"),
                          value: datum.technologies.map((id: string) => keyText("tech." + id, lang) || id).join(", "),
                        },
                      ]
                    : []),
                ],
              }),
            },
          });
        });
        const { start: min, width: span } = bounds.current;
        const chart = AgCharts.create({
          container,
          theme: "ag-default-dark",
          background: { visible: false },
          series,
          padding: { top: 10, right: 22, left: 6, bottom: 4 },
          axes: {
            x: {
              min,
              max: min + span,
              nice: false,
              gridLine: { enabled: false },
              line: { enabled: true },
              type: "number",
              label: { formatter: ({ value }) => number.format(value / 120) },
              title: { text: t("Years elapsed") },
            },
            y: { type: "number", min: 0, gridLine: { enabled: false }, line: { enabled: true } },
          },
          legend: { position: "bottom", spacing: 10, item: { marker: { size: 20 }, label: { fontSize: 11 } } },
        });
        let frame: number | undefined;
        const applyBounds = () => {
          frame = undefined;
          const { start: min, width } = bounds.current;
          void chart.updateDelta({ axes: { x: { type: "number", min, max: min + width } } });
        };
        const moveTo = (offset: number, width: number) => {
          const min = Math.max(0, Math.min(duration - width, offset));
          if (bounds.current.start === min && bounds.current.width === width) return;
          bounds.current = { start: min, width };
          frame ??= requestAnimationFrame(applyBounds);
        };
        let drag: { x: number; start: number; scale: number } | undefined;
        const stopDrag = () => {
          drag = undefined;
          window.removeEventListener("mousemove", pan);
          window.removeEventListener("mouseup", stopDrag);
          window.removeEventListener("blur", stopDrag);
        };
        const pan = (event: MouseEvent) => {
          if (!drag) return;
          if (!(event.buttons & 1)) return stopDrag();
          moveTo(drag.start + (drag.x - event.clientX) * drag.scale, bounds.current.width);
        };
        const startDrag = (event: MouseEvent) => {
          const { start, width } = bounds.current;
          if (event.button !== 0 || width >= duration) return;
          event.preventDefault();
          const pixels = container.getBoundingClientRect().width || container.clientWidth;
          drag = { x: event.clientX, start, scale: width / pixels };
          window.addEventListener("mousemove", pan);
          window.addEventListener("mouseup", stopDrag);
          window.addEventListener("blur", stopDrag);
        };
        const onWheel = (event: WheelEvent) => {
          if (!event.deltaY || duration <= 1) return;
          event.preventDefault();
          const rect = container.getBoundingClientRect();
          const anchor = Math.max(0, Math.min(1, (event.clientX - rect.left) / (rect.width || container.clientWidth)));
          const { start, width } = bounds.current;
          const delta = event.deltaMode ? event.deltaY * 32 : event.deltaY;
          const factor = 2 ** (Math.max(-100, Math.min(100, delta)) / 100);
          const nextWidth = Math.max(1, Math.min(duration, width * factor));
          if (nextWidth === width) return;
          stopDrag();
          moveTo(start + anchor * (width - nextWidth), nextWidth);
        };
        container.addEventListener("mousedown", startDrag, true);
        container.addEventListener("wheel", onWheel, { passive: false, capture: true });
        dispose = () => {
          if (frame !== undefined) cancelAnimationFrame(frame);
          stopDrag();
          container.removeEventListener("mousedown", startDrag, true);
          container.removeEventListener("wheel", onWheel, true);
          chart.destroy();
        };
      },
    );
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [summary, metric, lang, duration]);
  return <div className="gameover__chart" ref={ref} />;
}
