// A side pane of the merge view (mergeLayout.ts): its conflict lines tinted, filler rows hatched, and an Accept bar
// above each conflict, the same height as the result pane's bar so the rows stay lined up. The pane stays mounted
// while the result is edited: updateSide changes only the part that differs, so its scroll position is kept.
import { RangeSetBuilder, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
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

const setPane = StateEffect.define<SidePane>();

/** side: which pane (sets the tint and the bar's label, e.g. "Accept →"). onAccept takes the conflict index. */
export function mergeSide(start: SidePane, side: "ours" | "theirs", onAccept: (index: number) => void): Extension {
  const tint = side === "ours" ? "cm-conflictOurs" : "cm-conflictTheirs";
  const label = side === "ours" ? "Accept →" : "← Accept";
  return StateField.define<DecorationSet>({
    create: (state) => decorate(state, start, tint, label, onAccept),
    update: (deco, tr) => {
      const next = tr.effects.find((e) => e.is(setPane));
      return next ? decorate(tr.state, next.value as SidePane, tint, label, onAccept) : deco.map(tr.changes);
    },
    provide: (f) => EditorView.decorations.from(f),
  });
}

/** Puts the new pane into the view, replacing only the text between the unchanged start and end. */
export function updateSide(view: EditorView, pane: SidePane) {
  const now = view.state.doc.toString();
  const next = pane.text;
  let head = 0;
  while (head < now.length && head < next.length && now[head] === next[head]) head++;
  let tail = 0;
  while (tail < now.length - head && tail < next.length - head && now[now.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  const changes = now === next ? [] : { from: head, to: now.length - tail, insert: next.slice(head, next.length - tail) };
  view.dispatch({ changes, effects: setPane.of(pane) });
}
