import { createRoot } from "react-dom/client";
import Studio from "../../components/studio";
import { installLocalApi } from "./local-api";
import "../../app/globals.css";

document.documentElement.lang = "en";
document.documentElement.dir = "ltr";
document.documentElement.style.setProperty("--font-jakarta", "Roboto, 'Segoe UI', sans-serif");
installLocalApi();

type Field = HTMLInputElement | HTMLTextAreaElement;
type Snap = { el: Field; start: number; end: number; value: string };

let snap: Snap | null = null;

function isField(target: EventTarget | null): target is Field {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function setNativeValue(field: Field, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(field, value);
}

document.addEventListener("beforeinput", (event) => {
  if (!isField(event.target) || event.target.readOnly) return;
  if (event instanceof InputEvent && event.isComposing) return;
  snap = {
    el: event.target,
    start: event.target.selectionStart ?? event.target.value.length,
    end: event.target.selectionEnd ?? event.target.value.length,
    value: event.target.value,
  };
}, true);

document.addEventListener("input", (event) => {
  if (!isField(event.target) || event.target.dataset.fixing === "1") return;
  if (event instanceof InputEvent && event.isComposing) return;
  const field = event.target;
  const prior = snap;
  snap = null;
  if (!prior || prior.el !== field || prior.start !== prior.end) return;
  const next = field.value;
  const added = next.length - prior.value.length;
  if (added < 1 || prior.start === 0) return;
  if (next.slice(added) !== prior.value) return;
  const typed = next.slice(0, added);
  const fixed = prior.value.slice(0, prior.start) + typed + prior.value.slice(prior.start);
  const caret = prior.start + typed.length;
  field.dataset.fixing = "1";
  setNativeValue(field, fixed);
  field.setSelectionRange(caret, caret);
  field.dispatchEvent(new InputEvent("input", { bubbles: true, data: typed, inputType: "insertText" }));
  field.dataset.fixing = "0";
  window.requestAnimationFrame(() => {
    if (document.activeElement !== field) return;
    if ((field.selectionStart ?? 0) === 0) field.setSelectionRange(caret, caret);
  });
});

document.addEventListener("focusin", (event) => {
  if (!isField(event.target) && !(event.target instanceof HTMLSelectElement)) return;
  const target = event.target;
  if (isField(target)) target.dir = "ltr";
  window.setTimeout(() => {
    if (document.activeElement !== target) return;
    const stage = target.closest(".stage");
    if (!stage) return;
    const rect = target.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    if (rect.top >= box.top + 8 && rect.bottom <= box.bottom - 12) return;
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, 280);
});

const root = document.getElementById("root");
if (root) createRoot(root).render(<Studio shell="android" />);
