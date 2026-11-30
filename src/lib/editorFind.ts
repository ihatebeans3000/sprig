// In-editor find bar (⌘F). Uses CodeMirror's search engine (highlight all matches, next/previous); only the bar is app-styled.
// [query][3/12][Aa][W][.*][↑][↓][×]. Typing jumps to the match nearest the cursor. Enter next, ⇧Enter previous, Esc close.
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, search, SearchQuery, setSearchQuery } from "@codemirror/search";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap, type Panel, type ViewUpdate } from "@codemirror/view";

const MAX_COUNT = 9999;

type Flag = "caseSensitive" | "wholeWord" | "regexp";

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/** Position of the selection among all current matches, and the total count. */
function countMatches(view: EditorView, query: SearchQuery): { at: number; total: number } {
  if (!query.valid || !query.search) return { at: 0, total: 0 };
  const sel = view.state.selection.main;
  const cursor = query.getCursor(view.state);
  let [total, at] = [0, 0];
  for (let m = cursor.next(); !m.done && total < MAX_COUNT; m = cursor.next()) {
    total++;
    if (m.value.from === sel.from && m.value.to === sel.to) at = total;
  }
  return { at, total };
}

/** Selects the first match after from (from the start if none) and scrolls it into view. */
function selectFrom(view: EditorView, query: SearchQuery, from: number) {
  if (!query.valid || !query.search) return;
  const after = query.getCursor(view.state, from).next();
  const hit = after.done ? query.getCursor(view.state).next() : after;
  if (hit.done) return;
  view.dispatch({ selection: { anchor: hit.value.from, head: hit.value.to }, effects: EditorView.scrollIntoView(hit.value.from, { y: "center" }) });
}

function iconButton(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = make("button", "cm-find__btn", { type: "button", title, "aria-label": title });
  b.textContent = label;
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = onClick;
  return b;
}

interface Parts {
  input: HTMLInputElement;
  count: HTMLSpanElement;
  flags: Record<Flag, boolean>;
  toggles: Record<Flag, HTMLButtonElement>;
}

function buildParts(view: EditorView): Parts {
  const prev = getSearchQuery(view.state);
  const picked = view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
  const input = make("input", "cm-find__input", { placeholder: "Find in file", "aria-label": "Find in file", "main-field": "true", spellcheck: "false" });
  input.value = picked && !picked.includes("\n") && picked.length <= 200 ? picked : prev.search;
  const flags: Record<Flag, boolean> = { caseSensitive: prev.caseSensitive, wholeWord: prev.wholeWord, regexp: prev.regexp };
  const toggle = (label: string, title: string) => make("button", "cm-find__opt", { type: "button", title, "aria-label": title, "data-label": label });
  const toggles = { caseSensitive: toggle("Aa", "Match case"), wholeWord: toggle("W", "Whole words"), regexp: toggle(".*", "Regular expression") };
  Object.values(toggles).forEach((t) => { t.textContent = t.dataset.label ?? ""; t.onmousedown = (e) => e.preventDefault(); });
  return { input, count: make("span", "cm-find__count"), flags, toggles };
}

/** Applies query and options to the editor (with jump, goes to the match nearest the starting point) and rewrites the count. */
function controller(view: EditorView, p: Parts, origin: number) {
  const query = () => new SearchQuery({ search: p.input.value, caseSensitive: p.flags.caseSensitive, wholeWord: p.flags.wholeWord, regexp: p.flags.regexp });
  const showCount = () => {
    const q = getSearchQuery(view.state);
    const { at, total } = countMatches(view, q);
    p.count.textContent = !q.search ? "" : !q.valid ? "Invalid" : total === 0 ? "No results" : `${at || "–"}/${total}${total >= MAX_COUNT ? "+" : ""}`;
    p.input.classList.toggle("cm-find__input--none", !!q.search && total === 0);
    (Object.keys(p.toggles) as Flag[]).forEach((k) => p.toggles[k].setAttribute("aria-pressed", String(p.flags[k])));
  };
  const apply = (jump: boolean) => {
    view.dispatch({ effects: setSearchQuery.of(query()) });
    if (jump) selectFrom(view, query(), origin);
    showCount();
  };
  const step = (dir: 1 | -1) => { (dir > 0 ? findNext : findPrevious)(view); showCount(); };
  const close = () => { closeSearchPanel(view); view.focus(); };
  return { apply, showCount, step, close };
}

function wireInputs(p: Parts, c: ReturnType<typeof controller>) {
  (Object.keys(p.toggles) as Flag[]).forEach((k) => { p.toggles[k].onclick = () => { p.flags[k] = !p.flags[k]; c.apply(true); }; });
  p.input.oninput = () => c.apply(true);
  p.input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); c.step(e.shiftKey ? -1 : 1); }
    else if (e.key === "Escape") { e.preventDefault(); c.close(); }
  };
}

function findPanel(view: EditorView): Panel {
  const p = buildParts(view);
  const c = controller(view, p, view.state.selection.main.from);
  wireInputs(p, c);
  const dom = make("div", "cm-find", { role: "search" });
  dom.append(p.input, p.count, p.toggles.caseSensitive, p.toggles.wholeWord, p.toggles.regexp,
    iconButton("↑", "Previous match (⇧Enter)", () => c.step(-1)), iconButton("↓", "Next match (Enter)", () => c.step(1)), iconButton("×", "Close (Esc)", c.close));
  return {
    dom, top: true,
    // The editor can't be updated again while the bar is mounting, so the first search runs after that update ends.
    mount: () => { p.input.focus(); p.input.select(); queueMicrotask(() => c.apply(!!p.input.value)); },
    update: (u: ViewUpdate) => { if (u.selectionSet || u.docChanged) c.showCount(); },
  };
}

/** Editor extension. The bar opens with openSearchPanel(view) (on ⌘F an app command opens it). ⌘G / ⇧⌘G go next/previous. */
export function findBar(): Extension {
  return [
    search({ top: true, createPanel: findPanel }),
    keymap.of([{ key: "Mod-g", run: findNext, shift: findPrevious, preventDefault: true }]),
  ];
}
