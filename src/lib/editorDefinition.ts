// Editor go to definition: ⌘+click (Windows: Ctrl+click). Hovering a word with ⌘ held underlines it (a sign it's clickable).
// Add-cursor moves to ⌥+click, as in VS Code.
import { StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import { IS_MAC } from "@/lib/shortcuts";

type Span = { from: number; to: number } | null;

const setLink = StateEffect.define<Span>();
const linkMark = Decoration.mark({ class: "cm-defLink" });

const linkField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) if (e.is(setLink)) return e.value ? Decoration.set([linkMark.range(e.value.from, e.value.to)]) : Decoration.none;
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

const isMod = (e: MouseEvent | KeyboardEvent) => (IS_MAC ? e.metaKey : e.ctrlKey);

/** Word under the mouse (identifier-like only). */
function wordAt(view: EditorView, x: number, y: number): Span {
  const pos = view.posAtCoords({ x, y });
  const word = pos === null ? null : view.state.wordAt(pos);
  if (!word || word.from === word.to) return null;
  return /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(view.state.sliceDoc(word.from, word.to)) ? { from: word.from, to: word.to } : null;
}

/** Redraws the underline only when it changes (so the editor isn't updated on every mouse move). */
function linkPainter() {
  let shown: Span = null;
  return (view: EditorView, span: Span) => {
    if (span?.from === shown?.from && span?.to === shown?.to) return;
    shown = span;
    view.dispatch({ effects: setLink.of(span) });
  };
}

/** On ⌘+click, calls onDefinition with the word and swallows the click (so the cursor doesn't move). */
function clickHandler(show: ReturnType<typeof linkPainter>, onDefinition: (name: string, line: number) => void) {
  return (e: MouseEvent, view: EditorView) => {
    const span = isMod(e) && e.button === 0 ? wordAt(view, e.clientX, e.clientY) : null;
    if (!span) return false;
    e.preventDefault();
    show(view, null);
    onDefinition(view.state.sliceDoc(span.from, span.to), view.state.doc.lineAt(span.from).number);
    return true;
  };
}

export function definitionClicks(onDefinition: (name: string, line: number) => void): Extension {
  const show = linkPainter();
  const click = clickHandler(show, onDefinition);
  return [
    linkField,
    EditorView.clickAddsSelectionRange.of((e) => e.altKey),
    EditorView.domEventHandlers({
      mousedown: click,
      mousemove: (e, view) => { show(view, isMod(e) ? wordAt(view, e.clientX, e.clientY) : null); return false; },
      mouseleave: (_e, view) => { show(view, null); return false; },
      keyup: (e, view) => { if (!isMod(e)) show(view, null); return false; },
    }),
  ];
}
