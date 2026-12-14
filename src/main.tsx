import { createRoot } from "react-dom/client";
import { Screen } from "./components/Screen/Screen";
import { ResourceGate } from "./screens/menu/ResourceGate/ResourceGate";
import { AudioHost } from "./audio";
import { initRouter } from "./app/router";
import "./app/app.css";

createRoot(document.getElementById("root")!).render(
  <ResourceGate>
    <Screen />
    <AudioHost />
  </ResourceGate>,
);
initRouter();
