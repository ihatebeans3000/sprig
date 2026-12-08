// File editor (CodeMirror 6). The editor holds the document, not React state; only "is it edited" goes up to React.
// When docKey changes (another file, reloaded content), builds a new editor. Languages load and plug in on first use.
// With focus in the editor, ⌘S saves instead of staging (raises the command layer only then).
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit } from "@codemirror/language";
import { highlightSelectionMatches, openSearchPanel } from "@codemirror/search";
import { Compartment, EditorState, Prec, type Extension, type Text } from "@codemirror/state";
import {
  drawSelection, dropCursor, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection,
} from "@codemirror/view";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { lineChanges, setChangeBase } from "@/components/files/changeGutter";
import { useSettings } from "@/context/SettingsContext";
import { useCommandLayer } from "@/context/ShortcutContext";
import { definitionClicks } from "@/lib/editorDefinition";
import { findBar } from "@/lib/editorFind";
import { loadLanguage } from "@/lib/editorLanguages";
import { termHighlight, type TermHighlight } from "@/lib/editorTerm";
import { editorLook } from "@/lib/editorTheme";
import { termRegExp } from "@/lib/findMatch";
import { resolvePalette } from "@/lib/theme";

export interface EditorHandle {
  /** Opens the in-editor find bar (⌘F). */
  openFind: () => void;
  /** Current content. markSaved treats the content at this moment as saved (anything typed afterwards still counts as edited). */
  snapshot: () => { text: string; markSaved: () => void };
  /** Reverts to the last saved (or opened) content. */
  revert: () => void;
  focus: () => void;
  /** Runs something against the editor view (e.g. jump to the next conflict). */
  withView: (run: (view: EditorView) => void) => void;
}

interface CodeEditorProps {
  docKey: string;
  path: string;
  text: string;
  isEditable: boolean;
  onDirtyChange?: (isDirty: boolean) => void;
  onReady?: (handle: EditorHandle | null) => void;
  onSave?: () => void;
  /** Extra extensions (blame gutter, etc.). Read only at creation. */
  extensions?: Extension;
  /** Goes to this line (centered) and selects the match. Reports via onJumped afterwards (so the caller clears it and doesn't jump again). */
  jumpTo?: JumpTarget | null;
  onJumped?: (seq: number) => void;
  /** If false, jumping to the line doesn't take focus (Find in Files dialog preview). */
  focusOnJump?: boolean;
  /** Name ⌘+clicked (go to definition). Enabled only when present (read at creation). */
  onDefinition?: (name: string, line: number) => void;
  /** Search text to highlight across the whole file (⌘⇧F). Esc reports via onClearHighlight. */
  highlight?: TermHighlight | null;
  onClearHighlight?: () => void;
  /** false: no line numbers or fold gutter (the merge view's side panes, whose rows aren't the file's lines). */
  gutters?: boolean;
  /**
   * The file as of the commit compared with: marks the lines changed since (a bar beside them; clicking it shows the
   * old lines). null: nothing to compare with yet. Leave it out for no change bars at all (decided at creation).
   */
  changesBase?: string | null;
  /** How to name that commit in the old lines' bar: "the last commit", "origin/develop". */
  changesSince?: string;
}

export interface JumpTarget {
  line: number;
  query: string;
  seq: number;
  regex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

/** Match on that line as [start, length]. null if not found. */
function findInLine(text: string, jump: JumpTarget): [number, number] | null {
  const m = termRegExp(jump.query, jump)?.exec(text);
  return m && m[0] ? [m.index, m[0].length] : null;
}

/** Goes to that line and selects the match. Without one, puts the cursor at the line start. */
function jumpToLine(v: EditorView, jump: JumpTarget, focus: boolean) {
  if (jump.line < 1 || jump.line > v.state.doc.lines) return;
  const at = v.state.doc.line(jump.line);
  const hit = findInLine(at.text, jump);
  const anchor = at.from + (hit?.[0] ?? 0);
  v.dispatch({ selection: { anchor, head: anchor + (hit?.[1] ?? 0) }, effects: EditorView.scrollIntoView(anchor, { y: "center" }) });
  if (focus) v.focus();
}

function baseExtensions(isEditable: boolean, hasGutters = true): Extension {
  return [
    hasGutters ? [lineNumbers(), highlightActiveLineGutter(), foldGutter()] : [], highlightSpecialChars(), history(), drawSelection(), dropCursor(),
    EditorState.allowMultipleSelections.of(true), indentOnInput(), bracketMatching(), closeBrackets(), rectangularSelection(),
    highlightActiveLine(), highlightSelectionMatches(), findBar(), EditorState.readOnly.of(!isEditable),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
  ];
}

/** Look for the theme kind and tab size. */
function useLook(): Extension {
  const { settings } = useSettings();
  const kind = resolvePalette(settings).kind;
  const tabSize = settings.tabSize || 4;
  return useMemo(() => [editorLook(kind), EditorState.tabSize.of(tabSize)], [kind, tabSize]);
}

/** Indentation the file already uses (tab, or the smallest space indent of 2–8). Two spaces if no line is indented. */
export function indentOf(text: string): string {
  const indents = text.split("\n", 400).map((l) => /^([ \t]+)\S/.exec(l)?.[1]).filter((s): s is string => !!s);
  if (indents.some((s) => s.startsWith("\t"))) return "\t";
  const smallest = Math.min(...indents.map((s) => s.length).filter((n) => n >= 2), 8);
  return " ".repeat(indents.length ? Math.max(2, smallest) : 2);
}

function handleOf(v: EditorView, mark: { saved: Text | null }, onDirty: (isDirty: boolean) => void): EditorHandle {
  return {
    snapshot: () => {
      const doc = v.state.doc;
      return { text: doc.toString(), markSaved: () => { mark.saved = doc; onDirty(!v.state.doc.eq(doc)); } };
    },
    revert: () => { if (mark.saved) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: mark.saved } }); },
    openFind: () => { openSearchPanel(v); },
    focus: () => v.focus(),
    withView: (run) => run(v),
  };
}

/** Esc clears the highlighted search text, if any (otherwise passes Esc to the editor's default). */
function clearTermOnEscape(latest: React.RefObject<CodeEditorProps>): Extension {
  const run = () => {
    const { highlight, onClearHighlight } = latest.current;
    if (!highlight?.query || !onClearHighlight) return false;
    onClearHighlight();
    return true;
  };
  return Prec.high(keymap.of([{ key: "Escape", run }]));
}

/** Extensions added at creation: basics, the file's indentation, swappable slots (look, highlight, language), edit notification, ⌘+click, Esc to clear highlight, extras. */
function creationExtensions(props: CodeEditorProps, latest: React.RefObject<CodeEditorProps>, mark: { saved: Text | null }, slots: Extension): Extension {
  const onUpdate = EditorView.updateListener.of((u) => { if (u.docChanged && mark.saved) latest.current.onDirtyChange?.(!u.state.doc.eq(mark.saved)); });
  const nav = props.onDefinition ? definitionClicks((name, line) => latest.current.onDefinition?.(name, line)) : [];
  const changes = props.changesBase !== undefined ? lineChanges() : [];
  return [baseExtensions(props.isEditable, props.gutters !== false), changes, indentUnit.of(indentOf(props.text)), slots, onUpdate, nav, clearTermOnEscape(latest), props.extensions ?? []];
}

function useEditorView(host: React.RefObject<HTMLDivElement | null>, props: CodeEditorProps, slots: Extension) {
  const view = useRef<EditorView | null>(null);
  const latest = useRef(props);
  useLayoutEffect(() => { latest.current = props; });
  useEffect(() => {
    if (!host.current) return;
    const lang = new Compartment();
    const mark: { saved: Text | null } = { saved: null };
    const state = EditorState.create({ doc: props.text, extensions: creationExtensions(props, latest, mark, [slots, lang.of([])]) });
    const v = (view.current = new EditorView({ state, parent: host.current }));
    mark.saved = v.state.doc;
    latest.current.onReady?.(handleOf(v, mark, (isDirty) => latest.current.onDirtyChange?.(isDirty)));
    void loadLanguage(props.path).then((ext) => { if (ext && view.current === v) v.dispatch({ effects: lang.reconfigure(ext) }); });
    return () => { latest.current.onReady?.(null); view.current = null; v.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.docKey]);
  return view;
}

/** Search text to highlight (same text and options give the same value, so the editor isn't highlighted again). */
function useTermExtension(term: TermHighlight | null | undefined): Extension {
  const key = term?.query ? [term.query, term.regex, term.caseSensitive, term.wholeWord].join("\0") : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => termHighlight(term), [key]);
}

/** Goes to jumpTo when it changes (or the editor is rebuilt), then reports it done. */
function useJump(view: React.RefObject<EditorView | null>, props: CodeEditorProps) {
  useEffect(() => {
    const jump = props.jumpTo;
    if (!jump || !view.current) return;
    jumpToLine(view.current, jump, props.focusOnJump !== false);
    props.onJumped?.(jump.seq);
  }, [props.jumpTo?.seq, props.docKey, view]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Hands the compared text to the change bars (again after the editor is rebuilt for another file or reload). */
function useChangesBase(view: React.RefObject<EditorView | null>, props: CodeEditorProps) {
  const { changesBase: text, changesSince: since = "the last commit", docKey } = props;
  useEffect(() => {
    if (text !== undefined) view.current?.dispatch({ effects: setChangeBase.of(text === null ? null : { text, since }) });
  }, [text, since, docKey, view]);
}

export function CodeEditor(props: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const look = useLook();
  const term = useTermExtension(props.highlight);
  const slot = useRef({ look: new Compartment(), term: new Compartment() });
  const view = useEditorView(host, props, [slot.current.look.of(look), slot.current.term.of(term)]);
  useEffect(() => { view.current?.dispatch({ effects: [slot.current.look.reconfigure(look), slot.current.term.reconfigure(term)] }); }, [look, term, view]);
  useChangesBase(view, props);
  const [isFocused, setFocused] = useState(false);
  useJump(view, props);
  useCommandLayer({ stage_selected: () => props.onSave?.() }, isFocused && props.isEditable && !!props.onSave);
  return (
    <div className="code-editor" ref={host} onFocus={() => setFocused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocused(false)} />
  );
}
