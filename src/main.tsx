import { createRoot } from "react-dom/client";
import { Screen } from "./Screen";
import { ResourceGate } from "./ResourceGate";
import { AudioHost } from "./audio";
import { initRouter } from "./router";
import "./app.css";

createRoot(document.getElementById("root")!).render(<ResourceGate><Screen /><AudioHost /></ResourceGate>);
initRouter();
