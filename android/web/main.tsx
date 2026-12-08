import { createRoot } from "react-dom/client";
import Studio from "../../components/studio";
import { installLocalApi } from "./local-api";
import "../../app/globals.css";

document.documentElement.style.setProperty("--font-jakarta", "Roboto, 'Segoe UI', sans-serif");
installLocalApi();

const root = document.getElementById("root");
if (root) createRoot(root).render(<Studio shell="android" />);
