// Highlights every match of a word in the editor (Find in Files dialog preview, files opened from its results). Only the visible range is highlighted, so big files stay light.
import type { Extension } from "@codemirror/state";
import { Decoration, MatchDecorator, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";
import { termRegExp, type MatchOptions } from "@/lib/findMatch";

export interface TermHighlight extends MatchOptions {
  query: string;
}

const mark = Decoration.mark({ class: "cm-termMatch" });

export function termHighlight(term: TermHighlight | null | undefined): Extension {
  const regexp = term ? termRegExp(term.query, term) : null;
  if (!regexp) return [];
  const decorator = new MatchDecorator({ regexp, decoration: mark, maxLength: 2000 });
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) { this.decorations = decorator.createDeco(view); }
      update(u: ViewUpdate) { this.decorations = decorator.updateDeco(u, this.decorations); }
    },
    { decorations: (v) => v.decorations },
  );
}
