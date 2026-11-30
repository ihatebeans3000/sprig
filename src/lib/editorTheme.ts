// Editor (CodeMirror) look. Surface, text and selection colors follow the app's CSS variables (they track theme changes),
// syntax colors match diff syntax highlighting (Shiki): Night Owl for dark themes, GitHub Light for light themes.
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import type { ThemeKind } from "@/lib/themePresets";

const base = EditorView.theme({
  "&": { height: "100%", backgroundColor: "var(--bg-app)", color: "var(--text)" },
  ".cm-scroller": { fontFamily: "var(--mono)", fontSize: "var(--code-size, 12px)", lineHeight: "var(--code-line, 20px)" },
  ".cm-content": { caretColor: "var(--accent)", padding: "6px 0" },
  "&.cm-focused": { outline: "none" },
  "&.cm-focused .cm-cursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
  ".cm-gutters": { backgroundColor: "var(--bg-app)", color: "var(--text-3)", border: "none", paddingRight: "4px" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 8px 0 16px", fontVariantNumeric: "tabular-nums" },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--text) 4%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--text)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in srgb, var(--accent) 28%, transparent)",
  },
  ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--accent) 14%, transparent)" },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": { backgroundColor: "color-mix(in srgb, var(--accent) 20%, transparent)", outline: "none" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, var(--st-modified) 30%, transparent)", outline: "none" },
  ".cm-termMatch": { backgroundColor: "color-mix(in srgb, var(--st-modified) 30%, transparent)", borderRadius: "2px" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "color-mix(in srgb, var(--st-modified) 55%, transparent)" },
  ".cm-panels": { backgroundColor: "var(--bg-deep)", color: "var(--text)", borderColor: "var(--hair)" },
  ".cm-panels input, .cm-panels button": { fontFamily: "var(--ui)", fontSize: "12px" },
  ".cm-foldPlaceholder": { backgroundColor: "var(--bg-raised)", border: "none", color: "var(--text-2)" },
  ".cm-tooltip": { backgroundColor: "var(--solid-bg-panel)", border: "1px solid var(--hair-strong)", color: "var(--text)" },
});

const NIGHT_OWL = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier, t.moduleKeyword], color: "#c792ea" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "#ecc48d" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#f78c6c" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "#637777", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: "#82aaff" },
  { tag: [t.typeName, t.className, t.namespace, t.definition(t.typeName)], color: "#ffcb8b" },
  { tag: [t.propertyName, t.attributeName, t.labelName], color: "#80cbc4" },
  { tag: [t.tagName, t.heading], color: "#7fdbca" },
  { tag: [t.operator, t.punctuation, t.separator], color: "#c792ea" },
  { tag: [t.meta, t.annotation, t.processingInstruction], color: "#82aaff" },
  { tag: t.link, textDecoration: "underline" },
  { tag: t.strong, fontWeight: "600" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.invalid, color: "#ef5350" },
]);

const GITHUB_LIGHT = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier, t.moduleKeyword], color: "#d73a49" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "#032f62" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#005cc5" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "#6a737d", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: "#6f42c1" },
  { tag: [t.typeName, t.className, t.namespace, t.definition(t.typeName)], color: "#e36209" },
  { tag: [t.propertyName, t.attributeName, t.labelName], color: "#005cc5" },
  { tag: [t.tagName, t.heading], color: "#22863a" },
  { tag: [t.meta, t.annotation, t.processingInstruction], color: "#6f42c1" },
  { tag: t.link, textDecoration: "underline" },
  { tag: t.strong, fontWeight: "600" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.invalid, color: "#cb2431" },
]);

/** Look + syntax colors for the theme kind. */
export function editorLook(kind: ThemeKind): Extension {
  return [base, EditorView.darkTheme.of(kind === "dark"), syntaxHighlighting(kind === "dark" ? NIGHT_OWL : GITHUB_LIGHT)];
}
