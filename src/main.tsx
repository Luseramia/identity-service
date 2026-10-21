import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./glitter.css";
import "./cosmic.css";
import "./scroll-performance.css";

// Keep the original path available while evaluating scroll compositing.
document.documentElement.dataset.scrollLayers = new URLSearchParams(window.location.search).get("scrollLayers") === "on" ? "on" : "off";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
