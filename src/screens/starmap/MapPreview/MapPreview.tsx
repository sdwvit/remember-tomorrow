import { useEffect, useState } from "react";
import { StarMap } from "../StarMap/StarMap";
import { useGame, type Tunnel } from "../../../app/state/store";
import { toSystems } from "../../../host/host";
import { parseScenarioFull } from "../../../game/scenarios/scenarioFull";
import type { Snapshot } from "../../../game/engine";
import { assetUrl } from "../../../resources/assetUrl";

// Backdrop of the Settings dialog on its Map category, so depthShade / mapContrast / background / star names show at once.
// A loaded game: that game's real map (store data). No game: a sample scenario read straight from its bytes, no engine, no host, no store writes.
const SAMPLE = "TheKingOnAHill.SCN";
type Sample = {
  systems: ReturnType<typeof toSystems>;
  tunnels: Tunnel[];
  file: string;
};
const cache = new Map<string, Promise<Sample>>();
export const resetMapPreviewCache = () => cache.clear();

const load = (file: string): Promise<Sample> => {
  let p = cache.get(file);
  if (!p) {
    p = fetch(assetUrl(`/api/scenario/${encodeURIComponent(file)}`))
      .then((r) => {
        if (!r.ok) {
          throw new Error(`scenario ${file}: HTTP ${r.status}`);
        }
        return r.arrayBuffer();
      })
      .then((b) => {
        const scn = parseScenarioFull(new Uint8Array(b));
        const snap = {
          stars: [],
          planets: [],
          fleets: [],
        } as unknown as Snapshot; // toSystems falls back to the scenario's own stars
        return {
          systems: toSystems(snap, scn, scn.playerRace),
          tunnels: scn.tunnels,
          file,
        };
      });
    cache.set(file, p);
    p.catch(() => cache.delete(file));
  }
  return p;
};

const Sample = () => {
  const first = useGame((g) => g.scenarios[0]?.file);
  const [data, setData] = useState<Sample | null>(null);
  useEffect(() => {
    let live = true;
    load(SAMPLE)
      .catch(() => (first && first !== SAMPLE ? load(first) : Promise.reject()))
      .then(
        (d) => live && setData(d),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [first]);
  return data ? <StarMap preview systems={data.systems} tunnels={data.tunnels} scenarioFile={data.file} /> : null;
};

export const MapPreview = () => {
  const loaded = useGame((g) => g.inGame && g.systems.length > 0);
  return (
    <div className="settings__preview" inert aria-hidden="true">
      {loaded ? <StarMap preview /> : <Sample />}
    </div>
  );
};
