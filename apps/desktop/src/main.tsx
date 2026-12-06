import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "@fontsource/bree-serif/latin-400.css";
import "@fontsource/bree-serif/latin-ext-400.css";
import "@fontsource-variable/montserrat/wght.css";
import "@fontsource-variable/dm-sans/wght.css";
import "./styles/index.css";
import "./styles/light.css";
import "./styles/roadmap.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
