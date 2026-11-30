// Conflict editing in CodeMirror (VS Code style). Each conflict's two sides are tinted (HEAD side green, the other
// side blue, a diff3 base grey), marker lines are dimmed, and a small bar above each conflict offers
// Accept <side> · Accept <other side> · Accept both. Choosing just edits the text, so ⌘Z undoes it and anything can
// still be typed by hand. The conflicts are found again from the text on every change.
import { StateField, type EditorState, type Extension, type Text } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";

export interface ConflictRegion {
  /** Start of the <<<<<<< line and the end of the >>>>>>> line (including its line break). */
  from: number;
  to: number;
  ours: string;
  theirs: string;
  oursLabel: string;
  theirsLabel: string;
  /** Line numbers (1-based) of the markers, and of the ||||||| base marker when there is one. */
  open: number;
  base: number | null;
  sep: number;
  close: number;
}

const marker = (text: string, m: string) => text.startsWith(m) && (text.length === m.length || text[m.length] === " ");

/** Finds one conflict starting at line n (a <<<<<<< line). Null if it doesn't close. */
function regionAt(doc: Text, n: number): ConflictRegion | null {
  const open = doc.line(n);
  let base: number | null = null;
  let sep = 0;
  for (let i = n + 1; i <= doc.lines; i++) {
    const t = doc.line(i).text;
    if (marker(t, "<<<<<<<")) return null;
    if (!sep && base === null && marker(t, "|||||||")) base = i;
    else if (!sep && marker(t, "=======")) sep = i;
    else if (sep && marker(t, ">>>>>>>")) {
      const slice = (a: number, b: number) => (b > a ? doc.sliceString(doc.line(a).from, doc.line(b - 1).to) + "\n" : "");
      const close = doc.line(i);
      return { from: open.from, to: Math.min(close.to + 1, doc.length), ours: slice(n + 1, base ?? sep), theirs: slice(sep + 1, i),
        oursLabel: open.text.slice(7).trim() || "Ours", theirsLabel: t.slice(7).trim() || "Theirs", open: n, base, sep, close: i };
    }
  }
  return null;
}

export function findConflicts(doc: Text): ConflictRegion[] {
  const out: ConflictRegion[] = [];
  for (let n = 1; n <= doc.lines; n++) {
    if (!marker(doc.line(n).text, "<<<<<<<")) continue;
    const r = regionAt(doc, n);
    if (r) { out.push(r); n = r.close; }
  }
  return out;
}

/** Replaces conflict `index` (as found now) with the chosen text and puts the cursor there. */
export function acceptConflict(view: EditorView, index: number, pick: (r: ConflictRegion) => string) {
  const r = findConflicts(view.state.doc)[index];
  if (!r) return;
  const insert = pick(r);
  view.dispatch({ changes: { from: r.from, to: r.to, insert }, selection: { anchor: r.from }, scrollIntoView: true });
  view.focus();
}

class ActionsBar extends WidgetType {
  constructor(readonly index: number, readonly ours: string, readonly theirs: string) { super(); }
  eq(other: ActionsBar) { return other.index === this.index && other.ours === this.ours && other.theirs === this.theirs; }
  toDOM(view: EditorView) {
    const bar = document.createElement("div");
    bar.className = "cm-conflictBar";
    const link = (label: string, pick: (r: ConflictRegion) => string) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => acceptConflict(view, this.index, pick);
      return b;
    };
    bar.append(link(`Accept ${this.ours}`, (r) => r.ours), link(`Accept ${this.theirs}`, (r) => r.theirs),
      link("Accept both", (r) => r.ours + r.theirs), link(`Both, ${this.theirs} first`, (r) => r.theirs + r.ours));
    return bar;
  }
  ignoreEvent() { return true; }
}

const line = (cls: string) => Decoration.line({ class: cls });

function decorate(state: EditorState): DecorationSet {
  const doc = state.doc;
  const ranges = findConflicts(doc).flatMap((r, i) => {
    const out = [Decoration.widget({ widget: new ActionsBar(i, r.oursLabel, r.theirsLabel), block: true, side: -1 }).range(r.from)];
    for (let n = r.open; n <= r.close; n++) {
      const cls = n === r.open ? "cm-conflictMarker cm-conflictMarker--ours" : n === r.close ? "cm-conflictMarker cm-conflictMarker--theirs"
        : n === r.sep || n === r.base ? "cm-conflictMarker" : r.base !== null && n > r.base && n < r.sep ? "cm-conflictBase"
        : n < r.sep ? "cm-conflictOurs" : "cm-conflictTheirs";
      out.push(line(cls).range(doc.line(n).from));
    }
    return out;
  });
  return Decoration.set(ranges, true);
}

const conflictField = StateField.define<DecorationSet>({
  create: decorate,
  update: (deco, tr) => (tr.docChanged ? decorate(tr.state) : deco),
  provide: (f) => EditorView.decorations.from(f),
});

/** The editor extension. onCount: how many conflicts are left, after every change. */
export function conflictEditing(onCount: (count: number) => void): Extension {
  return [conflictField, EditorView.updateListener.of((u) => { if (u.docChanged) onCount(findConflicts(u.state.doc).length); })];
}

/** Resolves every conflict the same way (last first, so earlier positions stay valid). */
export function acceptAll(view: EditorView, pick: (r: ConflictRegion) => string) {
  const changes = findConflicts(view.state.doc).reverse().map((r) => ({ from: r.from, to: r.to, insert: pick(r) }));
  if (changes.length) view.dispatch({ changes });
}

/** Moves the cursor to the next (step 1) or previous (-1) conflict, wrapping around. */
export function goToConflict(view: EditorView, step: 1 | -1) {
  const all = findConflicts(view.state.doc);
  if (all.length === 0) return;
  const at = view.state.selection.main.head;
  const next = step > 0 ? all.find((r) => r.from > at) ?? all[0] : [...all].reverse().find((r) => r.from < at) ?? all[all.length - 1];
  view.dispatch({ selection: { anchor: next.from }, effects: EditorView.scrollIntoView(next.from, { y: "center" }) });
  view.focus();
}
