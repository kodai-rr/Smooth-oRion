import { createRoot } from "react-dom/client";
import Studio from "../../components/studio";
import { installLocalApi } from "./local-api";
import { installKeyboardFit, installTextEntry } from "./text-entry";
import "../../app/globals.css";

document.documentElement.lang = "en";
document.documentElement.dir = "ltr";
document.documentElement.style.setProperty("--font-jakarta", "Roboto, 'Segoe UI', sans-serif");
document.documentElement.style.setProperty("--font-ui", "Roboto, 'Segoe UI', sans-serif");
document.documentElement.style.setProperty("--font-display", "Georgia, 'Times New Roman', serif");
installLocalApi("android");
installTextEntry(document);
installKeyboardFit(document);

const root = document.getElementById("root");
if (root) createRoot(root).render(<Studio shell="android" />);
