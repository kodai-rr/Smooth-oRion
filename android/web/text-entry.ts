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
const FORM_GAP = 1;
let seated: HTMLElement | null = null;

export function visibleAppHeight(base: number, visible: number, raw: number) {
  const safeBase = Math.max(base, visible, 1);
  const already = Math.max(0, safeBase - visible);
  if (already > 24) return Math.max(1, Math.round(visible));
  const inset = Math.min(Math.max(0, raw), Math.round(safeBase * 0.5));
  return Math.max(1, safeBase - inset);
}

export function seatedFormHeight(formTop: number, keyboardTop: number) {
  if (!Number.isFinite(formTop) || !Number.isFinite(keyboardTop)) return 1;
  return Math.max(1, keyboardTop - formTop - FORM_GAP);
}

function clearSeat() {
  if (!seated) return;
  seated.style.height = "";
  seated.style.maxHeight = "";
  seated.style.overflowY = "";
  seated.style.marginBottom = "";
  seated.style.boxSizing = "";
  delete seated.dataset.seated;
  seated = null;
}

function reveal(doc: Document) {
  const target = doc.activeElement;
  if (!isField(target) && !(target instanceof HTMLSelectElement)) return;
  const root = doc.documentElement;
  const top = Number.parseFloat(root.style.getPropertyValue("--vv-top")) || 0;
  const height = Number.parseFloat(root.style.getPropertyValue("--app-h")) || window.innerHeight;
  const bottom = top + height;
  const place = () => {
    const rect = target.getBoundingClientRect();
    return rect.height > 0 && rect.top >= top + 8 && rect.bottom <= bottom - FORM_GAP;
  };
  if (place()) return;
  let node = target.parentElement;
  while (node && node !== doc.body && node !== doc.documentElement) {
    const style = getComputedStyle(node);
    const scroll = style.overflowY === "auto" || style.overflowY === "scroll";
    if (scroll && node.scrollHeight > node.clientHeight + 1) {
      const rect = target.getBoundingClientRect();
      if (rect.top < top + 8) node.scrollTop += rect.top - (top + 72);
      else if (rect.bottom > bottom - FORM_GAP) node.scrollTop += rect.bottom - (bottom - FORM_GAP);
      if (place()) return;
    }
    node = node.parentElement;
  }
}

function seatForm(doc: Document, edge: number) {
  const active = doc.activeElement;
  const form = active instanceof Element ? active.closest("form") : null;
  if (!(form instanceof HTMLElement) || !Number.isFinite(edge)) {
    clearSeat();
    return;
  }
  if (seated && seated !== form) clearSeat();
  const docked = form.classList.contains("chat-compose") || Boolean(form.closest(".air-chat"));
  form.dataset.seated = "1";
  form.style.marginBottom = "0px";
  seated = form;
  if (docked) {
    const target = edge - FORM_GAP;
    let scroller = form.parentElement;
    while (scroller && scroller !== doc.body && scroller !== doc.documentElement) {
      const style = getComputedStyle(scroller);
      const scroll = style.overflowY === "auto" || style.overflowY === "scroll";
      if (scroll && scroller.scrollHeight > scroller.clientHeight + 1) {
        scroller.scrollTop += form.getBoundingClientRect().bottom - target;
        break;
      }
      scroller = scroller.parentElement;
    }
    return;
  }
  let node = form.parentElement;
  while (node && node !== doc.body && node !== doc.documentElement) {
    const style = getComputedStyle(node);
    const scroll = style.overflowY === "auto" || style.overflowY === "scroll";
    if (scroll && node.scrollHeight > node.clientHeight + 1) {
      const rect = form.getBoundingClientRect();
      if (rect.top > edge - 120) node.scrollTop += rect.top - 8;
      else if (rect.top < 0) node.scrollTop += rect.top - 8;
    }
    node = node.parentElement;
  }
  const top = Math.max(0, form.getBoundingClientRect().top);
  const next = seatedFormHeight(top, edge);
  form.style.boxSizing = "border-box";
  form.style.overflowY = "auto";
  form.style.height = `${next}px`;
  form.style.maxHeight = `${next}px`;
  const drift = form.getBoundingClientRect().bottom - (edge - FORM_GAP);
  if (Math.abs(drift) > 0.5) {
    const fixed = Math.max(1, next - drift);
    form.style.height = `${fixed}px`;
    form.style.maxHeight = `${fixed}px`;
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
  if (open && (window.scrollX !== 0 || window.scrollY !== 0)) window.scrollTo(0, 0);
  if (!open) {
    clearSeat();
    return;
  }
  window.requestAnimationFrame(() => {
    seatForm(doc, height);
    reveal(doc);
  });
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
      if (doc.activeElement === event.target) fitKeyboard(doc);
    }, 280);
  });
}
