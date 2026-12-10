type Field = HTMLInputElement | HTMLTextAreaElement;

type Caret = { el: Field; start: number; end: number; value: string };

let caret: Caret | null = null;
let placed = false;

function isField(target: EventTarget | null): target is Field {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function read(field: Field): Caret {
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  return { el: field, start, end, value: field.value };
}

function remember(field: Field, trustZero: boolean) {
  const next = read(field);
  if (!trustZero && next.start === 0 && next.end === 0 && caret && caret.el === field && caret.start > 0) return;
  caret = next;
}

export function undoPrepend(prior: string, start: number, end: number, next: string) {
  if (start !== end || start <= 0) return null;
  const added = next.length - prior.length;
  if (added < 1) return null;
  if (next.slice(added) !== prior) return null;
  const typed = next.slice(0, added);
  return prior.slice(0, start) + typed + prior.slice(start);
}

function write(field: Field, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value);
}

export function installTextEntry(doc: Document = document) {
  doc.addEventListener("pointerdown", (event) => {
    if (isField(event.target)) placed = true;
  }, true);

  doc.addEventListener("keydown", (event) => {
    if (!isField(event.target)) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown" || event.key === "Home" || event.key === "End" || event.key === "Backspace" || event.key === "Delete") placed = true;
  }, true);

  doc.addEventListener("selectionchange", () => {
    const active = doc.activeElement;
    if (!isField(active) || active.dataset.fixing === "1") return;
    remember(active, placed);
    placed = false;
  });

  doc.addEventListener("beforeinput", (event) => {
    if (!isField(event.target) || event.target.readOnly) return;
    if (event instanceof InputEvent && event.isComposing) return;
    remember(event.target, placed || (event.target.selectionStart ?? 0) !== 0);
    placed = false;
  }, true);

  doc.addEventListener("input", (event) => {
    if (!isField(event.target) || event.target.readOnly || event.target.dataset.fixing === "1") return;
    if (event instanceof InputEvent && event.isComposing) return;
    const field = event.target;
    const prior = caret;
    if (!prior || prior.el !== field) return;
    const fixed = undoPrepend(prior.value, prior.start, prior.end, field.value);
    if (fixed == null) {
      const next = field.value;
      const added = next.length - prior.value.length;
      const at = prior.start + Math.max(0, added);
      const jumped = (field.selectionStart ?? 0) === 0 && (field.selectionEnd ?? 0) === 0 && at > 0 && next === prior.value.slice(0, prior.start) + next.slice(prior.start, prior.start + Math.max(0, added)) + prior.value.slice(prior.start);
      if (jumped) {
        field.dataset.fixing = "1";
        field.setSelectionRange(Math.min(at, next.length), Math.min(at, next.length));
        caret = { el: field, start: Math.min(at, next.length), end: Math.min(at, next.length), value: next };
        field.dataset.fixing = "0";
        return;
      }
      caret = read(field);
      return;
    }
    const nextCaret = prior.start + (field.value.length - prior.value.length);
    field.dataset.fixing = "1";
    write(field, fixed);
    field.setSelectionRange(nextCaret, nextCaret);
    caret = { el: field, start: nextCaret, end: nextCaret, value: fixed };
    field.dataset.fixing = "0";
    window.requestAnimationFrame(() => {
      if (doc.activeElement !== field || field.dataset.fixing === "1") return;
      if ((field.selectionStart ?? 0) !== 0) return;
      field.dataset.fixing = "1";
      field.setSelectionRange(nextCaret, nextCaret);
      caret = { el: field, start: nextCaret, end: nextCaret, value: field.value };
      field.dataset.fixing = "0";
    });
  }, true);
}

let rawKeyboard = 0;
let closedHeight = 0;

export function visibleAppHeight(base: number, visible: number, raw: number) {
  const safeBase = Math.max(base, visible, 1);
  const already = Math.max(0, safeBase - visible);
  if (already > 24) return Math.max(1, Math.round(visible));
  const inset = Math.min(Math.max(0, raw), safeBase - 96);
  return Math.max(1, safeBase - inset);
}

function scrollParent(node: HTMLElement) {
  let current = node.parentElement;
  while (current && current !== document.body) {
    const style = getComputedStyle(current);
    if ((style.overflowY === "auto" || style.overflowY === "scroll") && current.scrollHeight > current.clientHeight + 1) return current;
    current = current.parentElement;
  }
  return null;
}

function clearSeat(doc: Document) {
  doc.querySelectorAll<HTMLElement>("[data-seat]").forEach((node) => {
    node.style.marginTop = "";
    node.removeAttribute("data-seat");
  });
}

function reveal(doc: Document) {
  const field = doc.activeElement;
  if (!isField(field)) return;
  const app = doc.querySelector(".app");
  if (!(app instanceof HTMLElement)) return;
  clearSeat(doc);
  const form = field.closest("form");
  const appBox = app.getBoundingClientRect();
  const formBox = form?.getBoundingClientRect();
  const target = form && formBox && formBox.height <= appBox.height - 8 ? form : field;
  target.style.marginTop = "0px";
  const seat = app.getBoundingClientRect().bottom - 1;
  let gap = seat - target.getBoundingClientRect().bottom;
  if (gap > 1) {
    target.style.marginTop = `${Math.round(gap)}px`;
    target.setAttribute("data-seat", "1");
    gap = seat - target.getBoundingClientRect().bottom;
  }
  if (gap < -1) {
    const scroller = scrollParent(target);
    if (scroller) scroller.scrollTop += Math.round(-gap);
    else target.scrollIntoView({ block: "end", inline: "nearest" });
  }
}

export function fitKeyboard(doc: Document = document) {
  const view = window.visualViewport;
  const layout = window.innerHeight;
  const visible = view ? Math.round(view.height) : layout;
  const open = rawKeyboard > 80 || (closedHeight > 0 && closedHeight - visible > 80);
  if (!open) closedHeight = Math.max(layout, visible);
  const height = visibleAppHeight(closedHeight || layout, visible, rawKeyboard);
  const root = doc.documentElement;
  root.style.setProperty("--app-h", `${height}px`);
  root.style.setProperty("--vv-top", "0px");
  root.dataset.kb = open ? "open" : "closed";
  if (open && window.scrollY !== 0) window.scrollTo(0, 0);
  if (open) reveal(doc);
  else clearSeat(doc);
}

export function installKeyboardFit(doc: Document = document) {
  const apply = (px: number) => {
    rawKeyboard = Number.isFinite(px) ? px : 0;
    fitKeyboard(doc);
  };
  (window as Window & { __orionKeyboard?: (px: number) => void }).__orionKeyboard = apply;
  window.visualViewport?.addEventListener("resize", () => fitKeyboard(doc));
  window.visualViewport?.addEventListener("scroll", () => fitKeyboard(doc));
  fitKeyboard(doc);
  doc.addEventListener("focusin", (event) => {
    if (!isField(event.target) && !(event.target instanceof HTMLSelectElement)) return;
    if (isField(event.target)) event.target.dir = "ltr";
    window.setTimeout(() => {
      if (doc.activeElement === event.target) reveal(doc);
    }, 280);
  });
}
