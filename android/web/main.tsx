import { createRoot } from "react-dom/client";
import Studio from "../../components/studio";
import { installLocalApi } from "./local-api";
import "../../app/globals.css";

document.documentElement.lang = "en";
document.documentElement.dir = "ltr";
document.documentElement.style.setProperty("--font-jakarta", "Roboto, 'Segoe UI', sans-serif");
installLocalApi();
document.addEventListener("focusin", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) return;
  window.setTimeout(() => target.scrollIntoView({ block: "center", inline: "nearest" }), 60);
});

const root = document.getElementById("root");
if (root) createRoot(root).render(<Studio shell="android" />);
