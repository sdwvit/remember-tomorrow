import { createRoot } from "react-dom/client";
import { Screen } from "./components/Screen/Screen";
import { ResourceGate } from "./screens/menu/ResourceGate/ResourceGate";
import { AudioHost } from "./audio";
import { initRouter } from "./app/router";
import "./app/app.css";

import { loadLang } from "./lib/i18n";

await loadLang(); // every t() reads json/lang/{en,uk}.json
createRoot(document.getElementById("root")!).render(
  <ResourceGate>
    <Screen />
    <AudioHost />
  </ResourceGate>,
);
initRouter();
