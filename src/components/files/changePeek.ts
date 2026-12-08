// The old lines of one change, opened under it from its bar (changeGutter.ts). Previous / next change, revert and close
// sit on the left (a wide file can't push them out of sight), then the compared commit's lines, removed text marked.
// While open, the change's lines are tinted.
import { highlightingFor, language } from "@codemirror/language";
import type { Chunk } from "@codemirror/merge";
import type { EditorState, Range, Text } from "@codemirror/state";
import { Decoration, WidgetType, type DecorationSet, type EditorView } from "@codemirror/view";
import { highlightTree } from "@lezer/highlight";
import { iconElement, type IconName } from "@/components/Icon";

export type LineChangeKind = "added" | "modified" | "removed";

/** The change whose old lines are open. */
export interface OpenChange {
  chunk: Chunk;
  kind: LineChangeKind;
  base: Text;
  /** How to name the compared commit: "the last commit", "origin/develop". */
  since: string;
  /** Its place among the file's changes (0-based) and how many there are. */
  index: number;
  total: number;
  canRevert: boolean;
}

export interface PeekActions {
  move: (view: EditorView, dir: 1 | -1) => void;
  revert: (view: EditorView) => void;
  close: (view: EditorView) => void;
}

const SUMMARY: Record<LineChangeKind, string> = { added: "Added", modified: "Changed", removed: "Removed" };

/** The old text and the parts of it that are gone, as [from, to] within that text. */
function oldLines(open: OpenChange): { text: string; gone: [number, number][] } {
  const { chunk, base, kind } = open;
  const text = base.sliceString(chunk.fromA, chunk.endA);
  const inner = kind === "modified" && chunk.precise ? chunk.changes.filter((c) => c.toA > c.fromA) : [];
  return { text, gone: inner.map((c): [number, number] => [c.fromA, Math.min(c.toA, text.length)]) };
}

function button(icon: IconName, label: string, isEnabled: boolean, run: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cm-peek__btn";
  b.title = label;
  b.setAttribute("aria-label", label);
  b.disabled = !isEnabled;
  b.append(iconElement(icon, 14));
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = run;
  return b;
}

function toolbar(view: EditorView, open: OpenChange, act: PeekActions): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "cm-peek__bar";
  const summary = document.createElement("span");
  summary.className = "cm-peek__summary";
  summary.textContent = `${SUMMARY[open.kind]} since ${open.since} · ${open.index + 1} of ${open.total}`;
  bar.append(
    button("arrowUp", "Previous change", open.index > 0, () => act.move(view, -1)),
    button("arrowDown", "Next change", open.index < open.total - 1, () => act.move(view, 1)),
    ...(open.canRevert ? [button("undo", `Revert to the lines in ${open.since}`, true, () => act.revert(view))] : []),
    button("close", "Close (Esc)", true, () => act.close(view)),
    summary,
  );
  return bar;
}

/** Old text longer than this keeps plain colors (parsing it would hold up the click). */
const MAX_COLORED = 20_000;

type Run = { from: number; to: number; cls: string };

/** Syntax colors for the old text, from the editor's language. */
function syntaxRuns(state: EditorState, text: string): Run[] {
  const lang = state.facet(language);
  if (!lang || text.length > MAX_COLORED) return [];
  const runs: Run[] = [];
  highlightTree(lang.parser.parse(text), { style: (tags) => highlightingFor(state, tags) }, (from, to, cls) => runs.push({ from, to, cls }));
  return runs;
}

/** The text cut at every color and removed-part edge, each piece with its classes. */
function pieces(text: string, syntax: Run[], gone: [number, number][]): { text: string; cls: string }[] {
  const cuts = [...new Set([0, text.length, ...syntax.flatMap((r) => [r.from, r.to]), ...gone.flat()])].sort((a, b) => a - b);
  return cuts.slice(1).map((to, i) => {
    const from = cuts[i];
    const color = syntax.find((r) => r.from <= from && to <= r.to)?.cls;
    const isGone = gone.some(([f, t]) => f <= from && to <= t);
    return { text: text.slice(from, to), cls: [color, isGone && "cm-peek__gone"].filter(Boolean).join(" ") };
  });
}

/** The compared commit's lines in the file's colors, removed parts marked. Added lines have none, so a note says so. */
function oldLinesElement(state: EditorState, open: OpenChange): HTMLElement {
  const pre = document.createElement("pre");
  pre.className = `cm-peek__old cm-peek__old--${open.kind}`;
  if (open.kind === "added") {
    pre.textContent = "These lines are new.";
    return pre;
  }
  const { text, gone } = oldLines(open);
  for (const piece of pieces(text, syntaxRuns(state, text), gone)) {
    if (!piece.cls) { pre.append(piece.text); continue; }
    const span = document.createElement("span");
    span.className = piece.cls;
    span.textContent = piece.text;
    pre.append(span);
  }
  return pre;
}

class PeekWidget extends WidgetType {
  constructor(readonly open: OpenChange, readonly act: PeekActions) { super(); }

  /** Same change, same old text and same removed parts (typing in the change can move them). */
  eq(other: PeekWidget) {
    const [a, b] = [this.open, other.open];
    const gone = (o: OpenChange) => JSON.stringify(oldLines(o).gone);
    return a.kind === b.kind && a.index === b.index && a.total === b.total && a.canRevert === b.canRevert && a.since === b.since
      && a.chunk.fromA === b.chunk.fromA && a.chunk.toA === b.chunk.toA && a.base === b.base && gone(a) === gone(b);
  }

  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "cm-peek";
    box.append(toolbar(view, this.open, this.act), oldLinesElement(view.state, this.open));
    return box;
  }

  ignoreEvent() { return true; }
}

/** Tint on the change's lines and its inserted text (for a precise comparison). */
function changedLineMarks(state: EditorState, open: OpenChange): Range<Decoration>[] {
  const { chunk, kind } = open, doc = state.doc;
  if (kind === "removed") return [];
  const marks: Range<Decoration>[] = [];
  for (let n = doc.lineAt(chunk.fromB).number, last = doc.lineAt(Math.min(chunk.endB, doc.length)).number; n <= last; n++) {
    marks.push(Decoration.line({ class: `cm-changeLine cm-changeLine--${kind}` }).range(doc.line(n).from));
  }
  const inserted = kind === "modified" && chunk.precise ? chunk.changes.filter((c) => c.toB > c.fromB) : [];
  for (const c of inserted) {
    const [from, to] = [chunk.fromB + c.fromB, Math.min(chunk.fromB + c.toB, doc.length)];
    if (to > from) marks.push(Decoration.mark({ class: "cm-changeText" }).range(from, to));
  }
  return marks;
}

/** The open change: its old lines under it (removed lines: where they were), and its lines tinted. */
export function peekDecorations(state: EditorState, open: OpenChange | null, act: PeekActions): DecorationSet {
  if (!open) return Decoration.none;
  const doc = state.doc, { chunk } = open;
  const isRemoved = open.kind === "removed";
  const at = isRemoved ? doc.lineAt(Math.min(chunk.fromB, doc.length)).from : doc.lineAt(Math.min(chunk.endB, doc.length)).to;
  const widget = Decoration.widget({ widget: new PeekWidget(open, act), block: true, side: isRemoved ? -1 : 1 }).range(at);
  return Decoration.set([widget, ...changedLineMarks(state, open)], true);
}
