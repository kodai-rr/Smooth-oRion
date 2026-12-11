import { createRoot } from "react-dom/client";
import Studio from "../../components/studio";
import { installLocalApi } from "../../android/web/local-api";
import "../../app/globals.css";

document.documentElement.lang = "en";
document.documentElement.dir = "ltr";
document.documentElement.style.setProperty("--font-jakarta", "Roboto, 'Segoe UI', sans-serif");
installLocalApi("windows");

const root = document.getElementById("root");
if (root) createRoot(root).render(<Studio shell="desktop" />);
