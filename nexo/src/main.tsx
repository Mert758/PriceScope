import "@fontsource-variable/ibm-plex-sans";
import "@fontsource-variable/saira";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startI18n } from "./i18n";

void startI18n().then(() => createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>));
