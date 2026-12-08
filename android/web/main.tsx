import { createRoot } from "react-dom/client";
import Room from "../../components/room";
import "../../app/globals.css";

document.documentElement.style.setProperty("--font-jakarta", "Roboto, 'Segoe UI', sans-serif");

function Shell() {
  return (
    <div className="app shell-android fill">
      <main className="stage">
        <Room autoPeer />
      </main>
    </div>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Shell />);
