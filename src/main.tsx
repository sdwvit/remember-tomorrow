import { createRoot } from "react-dom/client";
import { Screen } from "./components/Screen/Screen";
import { ResourceGate } from "./screens/menu/ResourceGate/ResourceGate";
import { AudioHost } from "./audio";
import { initRouter } from "./app/routing/router";
import "./app.css";

import { loadLang } from "./i18n/i18n";
import { loadEngineData } from "./game/engine/data";
import { assetUrl } from "./resources/assetUrl";

// every t() reads json/lang/{en,uk}.json; the engine reads its tables from json/ (engine/data.ts)
await Promise.all([loadLang(), loadEngineData(async (path) => (await fetch(assetUrl(path))).json())]);
createRoot(document.getElementById("root")!).render(
  <ResourceGate>
    <Screen />
    <AudioHost />
  </ResourceGate>,
);
initRouter();
