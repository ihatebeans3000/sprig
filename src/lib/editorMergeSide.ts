// A side pane of the merge view (mergeLayout.ts): its conflict lines tinted, filler rows hatched, and an Accept bar
// above each conflict, the same height as the result pane's bar so the rows stay lined up.
import { RangeSetBuilder, StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import type { SidePane } from "@/lib/mergeLayout";

class AcceptBar extends WidgetType {
  constructor(readonly index: number, readonly label: string, readonly onAccept: (index: number) => void, readonly isLeft: boolean) { super(); }
  eq(other: AcceptBar) { return other.index === this.index && other.label === this.label; }
  toDOM() {
    const bar = document.createElement("div");
    bar.className = this.isLeft ? "cm-conflictBar cm-mergeAccept cm-mergeAccept--left" : "cm-conflictBar cm-mergeAccept";
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = this.label;
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => this.onAccept(this.index);
    bar.append(b);
    return bar;
  }
  ignoreEvent() { return true; }
}

function decorate(state: EditorState, pane: SidePane, tint: string, label: string, onAccept: (i: number) => void): DecorationSet {
  const marks = new Map<number, Decoration[]>();
  const add = (line: number, d: Decoration) => marks.set(line, [...(marks.get(line) ?? []), d]);
  pane.bars.forEach((b) => add(b.line, Decoration.widget({ widget: new AcceptBar(b.index, label, onAccept, tint === "cm-conflictOurs"), block: true, side: -1 })));
  pane.chosen.forEach((l) => add(l, Decoration.line({ class: tint })));
  pane.fillers.forEach((l) => add(l, Decoration.line({ class: "cm-mergeFiller" })));
  const builder = new RangeSetBuilder<Decoration>();
  [...marks.keys()].sort((a, b) => a - b).filter((l) => l <= state.doc.lines).forEach((l) => {
    const from = state.doc.line(l).from;
    marks.get(l)?.forEach((d) => builder.add(from, from, d));
  });
  return builder.finish();
}

/** side: which pane (sets the tint and the bar's label, e.g. "Accept →"). onAccept takes the conflict index. */
export function mergeSide(pane: SidePane, side: "ours" | "theirs", onAccept: (index: number) => void): Extension {
  const tint = side === "ours" ? "cm-conflictOurs" : "cm-conflictTheirs";
  const label = side === "ours" ? "Accept →" : "← Accept";
  return StateField.define<DecorationSet>({
    create: (state) => decorate(state, pane, tint, label, onAccept),
    update: (deco) => deco,
    provide: (f) => EditorView.decorations.from(f),
  });
}
