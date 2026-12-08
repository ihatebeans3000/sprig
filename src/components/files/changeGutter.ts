// Lines changed since a commit (the last one, or where the branch started), in the Files editor: a thin bar beside
// each changed line (green added, amber changed, a red notch where lines were removed). Clicking a bar opens the old lines under the change (changePeek.ts),
// with previous / next change and revert. The comparison follows typing; revert is an ordinary edit (undo and ⌘S work).
import { Chunk, type DiffConfig } from "@codemirror/merge";
import { Prec, RangeSetBuilder, StateEffect, StateField, Text, type EditorState, type Extension, type RangeSet, type Transaction } from "@codemirror/state";
import { EditorView, gutter, GutterMarker, keymap, type BlockInfo } from "@codemirror/view";
import { peekDecorations, type LineChangeKind, type OpenChange, type PeekActions } from "@/components/files/changePeek";

/** Gives up on a detailed comparison of very different files instead of freezing the editor. */
const DIFF: DiffConfig = { scanLimit: 2000, timeout: 200 };

/** The text to compare with and how to name it ("the last commit", "origin/develop"). null: no marks. */
export const setChangeBase = StateEffect.define<{ text: string; since: string } | null>();
/** Opens the old lines of the change at this position (null closes them). */
const showPeek = StateEffect.define<number | null>();

export interface LineChanges {
  base: Text | null;
  since: string;
  chunks: readonly Chunk[];
  /** Anchor of the change whose old lines are open, or null. */
  peek: number | null;
  marks: RangeSet<GutterMarker>;
}

export const kindOf = (c: Chunk): LineChangeKind => (c.fromA === c.toA ? "added" : c.fromB === c.toB ? "removed" : "modified");

/** Where a change starts in the editor (removed lines: where they were). */
export const anchorOf = (c: Chunk, doc: Text) => Math.min(c.fromB, doc.length);

/** First and last position of the lines a change covers in the editor. */
function spanOf(c: Chunk, doc: Text): { from: number; to: number } {
  return { from: doc.lineAt(anchorOf(c, doc)).from, to: doc.lineAt(Math.min(Math.max(c.endB, c.fromB), doc.length)).to };
}

export function chunkAt(changes: LineChanges, pos: number, doc: Text): Chunk | undefined {
  return changes.chunks.find((c) => { const s = spanOf(c, doc); return s.from <= pos && pos <= s.to; });
}

class ChangeMarker extends GutterMarker {
  constructor(readonly kind: LineChangeKind) { super(); }
  eq(other: ChangeMarker) { return other.kind === this.kind; }
  toDOM() {
    const el = document.createElement("div");
    el.className = `cm-change cm-change--${this.kind}`;
    el.title = `${this.kind === "added" ? "Added" : this.kind === "removed" ? "Lines removed" : "Changed"}. Click to see what was there before.`;
    return el;
  }
}

const MARKERS: Record<LineChangeKind, ChangeMarker> = { added: new ChangeMarker("added"), modified: new ChangeMarker("modified"), removed: new ChangeMarker("removed") };

function marksOf(chunks: readonly Chunk[], doc: Text): RangeSet<GutterMarker> {
  const marks = new RangeSetBuilder<GutterMarker>();
  for (const c of chunks) {
    const kind = kindOf(c), { from, to } = spanOf(c, doc);
    for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
      marks.add(line.from, line.from, MARKERS[kind]);
      if (line.to >= to || line.number === doc.lines) break;
    }
  }
  return marks.finish();
}

/** The comparison after a transaction: a new base compares again, an edit updates only around what changed. */
type Compared = { base: Text | null; since: string; chunks: readonly Chunk[]; isNewBase: boolean };

function compared(value: LineChanges, tr: Transaction): Compared {
  type Next = { text: string; since: string } | null | undefined;
  const next = tr.effects.reduce<Next>((got, e) => (e.is(setChangeBase) ? e.value : got), undefined);
  if (next !== undefined) {
    const base = next === null ? null : Text.of(next.text.split("\n"));
    return { base, since: next?.since ?? value.since, chunks: base ? Chunk.build(base, tr.state.doc, DIFF) : [], isNewBase: true };
  }
  const chunks = tr.docChanged && value.base ? Chunk.updateB(value.chunks, value.base, tr.state.doc, tr.changes, DIFF) : value.chunks;
  return { base: value.base, since: value.since, chunks, isNewBase: false };
}

function update(value: LineChanges, tr: Transaction): LineChanges {
  const { base, since, chunks, isNewBase } = compared(value, tr);
  let peek = isNewBase || value.peek === null ? null : tr.changes.mapPos(value.peek);
  for (const e of tr.effects) if (e.is(showPeek)) peek = e.value;
  const marks = chunks === value.chunks && !tr.docChanged ? value.marks : marksOf(chunks, tr.state.doc);
  const next: LineChanges = { base, since, chunks, peek, marks };
  return peek !== null && !chunkAt(next, peek, tr.state.doc) ? { ...next, peek: null } : next;
}

export const changesField = StateField.define<LineChanges>({
  create: (): LineChanges => ({ base: null, since: "the last commit", chunks: [], peek: null, marks: new RangeSetBuilder<GutterMarker>().finish() }),
  update,
});

/** Opens the clicked change's old lines, or closes them if they're already open. Focuses the editor so Esc closes them. */
function togglePeek(view: EditorView, line: BlockInfo): boolean {
  const changes = view.state.field(changesField);
  const chunk = chunkAt(changes, line.from, view.state.doc);
  if (!chunk) return false;
  const anchor = anchorOf(chunk, view.state.doc);
  view.dispatch({ effects: showPeek.of(changes.peek === anchor ? null : anchor) });
  view.focus();
  return true;
}

/** Goes to the change before or after the open one (or the cursor) and opens it. */
function moveChange(view: EditorView, dir: 1 | -1): void {
  const { state } = view, changes = state.field(changesField);
  const from = changes.peek ?? state.selection.main.head;
  const anchors = changes.chunks.map((c) => anchorOf(c, state.doc));
  const next = dir > 0 ? anchors.find((a) => a > from) : anchors.reverse().find((a) => a < from);
  if (next === undefined) return;
  view.dispatch({ selection: { anchor: next }, effects: [showPeek.of(next), EditorView.scrollIntoView(next, { y: "center" })] });
}

/** Puts back the compared commit's lines for the open change (an ordinary edit: undo brings the change back). */
function revertChange(view: EditorView): void {
  const { state } = view, changes = state.field(changesField);
  const chunk = changes.peek === null ? undefined : chunkAt(changes, changes.peek, state.doc);
  if (!changes.base || !chunk || state.readOnly) return;
  let insert = changes.base.sliceString(chunk.fromA, Math.max(chunk.fromA, chunk.toA - 1));
  if (chunk.fromA !== chunk.toA && chunk.toB <= state.doc.length) insert += state.lineBreak;
  view.dispatch({ changes: { from: chunk.fromB, to: Math.min(state.doc.length, chunk.toB), insert }, userEvent: "revert" });
}

const closePeek = (view: EditorView) => view.dispatch({ effects: showPeek.of(null) });

const ACTIONS: PeekActions = { move: moveChange, revert: revertChange, close: closePeek };

function openChange(state: EditorState): OpenChange | null {
  const changes = state.field(changesField);
  const chunk = changes.peek === null ? undefined : chunkAt(changes, changes.peek, state.doc);
  if (!chunk || !changes.base) return null;
  const { base, since, chunks } = changes;
  return { chunk, kind: kindOf(chunk), base, since, index: chunks.indexOf(chunk), total: chunks.length, canRevert: !state.readOnly };
}

/** Esc closes the open change. */
const escapeKey = Prec.high(keymap.of([{ key: "Escape", run: (view) => {
  if (view.state.field(changesField).peek === null) return false;
  closePeek(view);
  return true;
} }]));

/** The bars, the open change and its keys. Marks nothing until setChangeBase gives the text to compare with. */
export function lineChanges(): Extension {
  return [
    changesField,
    gutter({
      class: "cm-changes-gutter",
      markers: (view) => view.state.field(changesField).marks,
      domEventHandlers: { mousedown: (view, line, event) => (event as MouseEvent).button === 0 && togglePeek(view, line) },
    }),
    EditorView.decorations.compute([changesField], (state: EditorState) => peekDecorations(state, openChange(state), ACTIONS)),
    escapeKey,
  ];
}
