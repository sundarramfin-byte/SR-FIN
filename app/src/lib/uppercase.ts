// Everything typed into the software is capitalised. E-mail, website, password and similar boxes keep their case.
const SKIP_TYPES = new Set(["email", "password", "url", "number", "date", "month", "time", "file", "checkbox", "radio", "range", "color", "hidden", "search"]);
const KEEP_CASE = /e-?mail|website|password|url|username|user id/i;

function shouldUppercase(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return !KEEP_CASE.test(el.closest("label")?.textContent ?? "");
  if (!(el instanceof HTMLInputElement)) return false;
  if (SKIP_TYPES.has(el.type)) return false;
  if (el.inputMode === "email" || el.autocomplete === "email" || el.autocomplete === "username") return false;
  return !KEEP_CASE.test(el.closest("label")?.textContent ?? "") && !KEEP_CASE.test(el.placeholder);
}

// boxes that keep their case are tagged so the stylesheet does not show them in capitals either
function tag(root: ParentNode) {
  root.querySelectorAll("input, textarea").forEach((el) => {
    if (!shouldUppercase(el) && !(el instanceof HTMLInputElement && SKIP_TYPES.has(el.type) && el.type !== "email" && el.type !== "password" && el.type !== "url")) {
      el.setAttribute("data-keep-case", "");
    }
  });
}

export function installUppercase() {
  tag(document);
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => { if (n instanceof Element) tag(n); });
  }).observe(document.body, { childList: true, subtree: true });

  // capture phase: runs before React reads the value, so state and saved data are capitalised too
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!shouldUppercase(el)) return;
    const upper = el.value.toUpperCase();
    if (upper === el.value) return;
    const start = el.selectionStart, end = el.selectionEnd;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, upper);
    try { el.setSelectionRange(start, end); } catch { /* not supported for this input type */ }
  }, true);
}
