import { createRoot } from "react-dom/client";
import { StrictMode } from "react";
import { Overlay } from "./Overlay";
import { Settings } from "./Settings";
import "./styles.css";

const view = window.location.hash.replace(/^#\/?/, "") === "settings" ? "settings" : "overlay";
document.body.dataset.view = view;

createRoot(document.getElementById("root")!).render(
  <StrictMode>{view === "settings" ? <Settings /> : <Overlay />}</StrictMode>,
);
