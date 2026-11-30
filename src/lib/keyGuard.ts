// When plain keys (Space, letters, arrows) and ⌘⌫ may act on the app: not while typing in a text field or the
// code editor, and not while a dialog, menu or the search palette is open (they own the keyboard then).

const TYPING = "input, textarea, select, [contenteditable=''], [contenteditable='true'], .cm-editor";
const MODAL = "[role='dialog'], [aria-modal='true'], .ctxmenu, .palette";

export function isAppKeyTarget(e: KeyboardEvent): boolean {
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest(TYPING)) return false;
  return !document.querySelector(MODAL);
}

/** A key with no ⌘, Ctrl or ⌥ held (Shift allowed only when asked). */
export function isPlainKey(e: KeyboardEvent, allowShift = false): boolean {
  return !e.metaKey && !e.ctrlKey && !e.altKey && (allowShift || !e.shiftKey) && !e.isComposing;
}
