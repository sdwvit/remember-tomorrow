import { useEffect, useRef, useState, type ReactNode } from "react";
import "./ResourceGate.css";
import { useT } from "../../../i18n/i18n";
import { resourcesPresent } from "../../../resources/probe";
import { pickFolder } from "../../../resources/pick";
import { installResources, registerWorker } from "../../../resources/cache";
import { validateFolder } from "../../../resources/source";
import { gameFolderSource } from "../../../resources/gameFolder";

type Phase = "checking" | "missing" | "installing" | "ready";

// Shown instead of the game when the resources (images, audio, data) cannot be loaded, e.g. on GitHub Pages: asks for the resources folder,
// checks it against its manifest.json, copies it into the browser and reloads. Plain HTML on purpose: no game art is available yet.
export const ResourceGate = ({
  children,
  reload = () => location.reload(),
}: {
  children: ReactNode;
  reload?: () => void;
}) => {
  const t = useT();
  const [phase, setPhase] = useState<Phase>("checking");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    resourcesPresent().then((p) => alive.current && setPhase(p ? "ready" : "missing"));
    return () => {
      alive.current = false;
    };
  }, []);

  const choose = async () => {
    setError(null);
    const source = await pickFolder();
    if (!source) {
      return;
    }
    // The original game folder (TECH.ALL, lang, SCENARIO): installed on top of whatever is cached, the art is kept.
    const game = await gameFolderSource(source);
    const v = game ? { ok: true as const } : await validateFolder(source);
    if (!v.ok) {
      if (v.reason === "no-manifest") {
        setError(t("This folder has no TECH.ALL or manifest.json"));
      } else if (v.reason === "bad-manifest") {
        setError(t("manifest.json cannot be read"));
      } else {
        setError(
          t("The folder is incomplete: {0} files are missing or have the wrong size").replace(
            "{0}",
            String(v.missing.length + v.wrongSize.length),
          ),
        );
      }
      return;
    }
    setPhase("installing");
    try {
      await installResources(game ?? source, (d, n) => setProgress([d, n]), !!game);
      await registerWorker();
    } catch {
      setError(t("The resources could not be stored in this browser"));
      setPhase("missing");
      return;
    }
    reload();
  };

  if (phase === "ready") {
    return <>{children}</>;
  }
  if (phase === "checking") {
    return null;
  }
  return (
    <div className="resource-gate" role="dialog" aria-label={t("Resources")}>
      <h1>{t("Game resources not found")}</h1>
      <p>
        {t(
          "The game needs its game files. Choose the game folder (the one that contains TECH.ALL and SCENARIO), or a prepared resources folder with manifest.json.",
        )}
      </p>
      {phase === "installing" ? (
        <p role="status">
          {t("Copying resources: {0} of {1}").replace("{0}", String(progress[0])).replace("{1}", String(progress[1]))}
        </p>
      ) : (
        <button type="button" className="resource-gate__pick" onClick={choose}>
          {t("Choose folder")}
        </button>
      )}
      {error && (
        <p className="resource-gate__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
