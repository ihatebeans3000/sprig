// Find in Files dialog (⌘⇧F, like Find in Files in Android Studio). Top: search box, options (case, word, regex), scope;
// middle: results (a few file names + lines found in code); bottom: preview of the selected result.
// ↑↓ selects, Enter or double-click opens that line in that file. Esc closes.
import { useEffect, useMemo, useRef, useState } from "react";
import { CodeEditor, type JumpTarget } from "@/components/files/CodeEditor";
import { Icon } from "@/components/Icon";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { HIT_LIMIT, initialQuery, remembered, useFindResults, type FindItem, type FindOptions } from "@/hooks/useFindInFiles";
import { readAnyFile } from "@/lib/api";
import { matchRanges } from "@/lib/findMatch";

const pathOf = (item: FindItem) => (item.kind === "file" ? item.path : item.hit.path);
const lineOf = (item: FindItem) => (item.kind === "file" ? 1 : item.hit.line);
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

/** Text with matches highlighted in <mark>. */
export function Marked({ text, query, options }: { text: string; query: string; options: FindOptions }) {
  const ranges = matchRanges(text, query, options);
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const [s, e] of ranges) {
    parts.push(text.slice(from, s), <mark key={s}>{text.slice(s, e)}</mark>);
    from = e;
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}

/** Keeps focus in the search box when buttons or result rows are clicked (so ↑↓, Enter and typing keep working). */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

function OptionButton({ label, title, isOn, onToggle }: { label: string; title: string; isOn: boolean; onToggle: () => void }) {
  return <button type="button" className={isOn ? "findall__opt findall__opt--on" : "findall__opt"} aria-pressed={isOn} title={title} onMouseDown={keepFocus} onClick={onToggle}>{label}</button>;
}

interface BarProps {
  query: string;
  onQuery: (q: string) => void;
  options: FindOptions;
  onOptions: (o: FindOptions) => void;
  onKey: (e: React.KeyboardEvent) => void;
}

function FindBar({ query, onQuery, options, onOptions, onKey }: BarProps) {
  const flip = (k: "caseSensitive" | "wholeWord" | "regex") => onOptions({ ...options, [k]: !options[k] });
  return (
    <div className="findall__bar">
      <Icon name="search" size={15} />
      <input className="findall__input" value={query} onChange={(e) => onQuery(e.target.value)} onKeyDown={onKey} autoFocus spellCheck={false}
        placeholder="Find in files" aria-label="Find in files" onFocus={(e) => e.currentTarget.select()} />
      <OptionButton label="Aa" title="Match case" isOn={options.caseSensitive} onToggle={() => flip("caseSensitive")} />
      <OptionButton label="W" title="Whole words" isOn={options.wholeWord} onToggle={() => flip("wholeWord")} />
      <OptionButton label=".*" title="Regular expression" isOn={options.regex} onToggle={() => flip("regex")} />
    </div>
  );
}

type Results = ReturnType<typeof useFindResults>;

function ScopeRow({ options, onOptions, results }: { options: FindOptions; onOptions: (o: FindOptions) => void; results: Results }) {
  const { selected } = useFiles();
  const scope = (id: FindOptions["scope"], label: string, disabled = false) => (
    <button type="button" className={options.scope === id ? "seg seg--active" : "seg"} disabled={disabled} onMouseDown={keepFocus} onClick={() => onOptions({ ...options, scope: id })}>{label}</button>
  );
  const status = results.tooShort ? "Type 2 or more letters to search code" : results.error ?? (results.isSearching ? "Searching…"
    : `${results.hitCount}${results.hitCount >= HIT_LIMIT ? "+" : ""} matches in ${results.fileCount} ${results.fileCount === 1 ? "file" : "files"}`);
  return (
    <div className="findall__scope">
      <div className="segs">{scope("project", "Project")}{scope("file", selected ? `This file · ${nameOf(selected)}` : "This file", !selected)}</div>
      <span className={results.error ? "findall__status findall__status--error" : "findall__status"}>{status}</span>
    </div>
  );
}

interface ListProps {
  results: Results;
  at: number;
  onPick: (i: number) => void;
  onOpen: (item: FindItem) => void;
  query: string;
  options: FindOptions;
}

function ResultList({ results, at, onPick, onOpen, query, options }: ListProps) {
  if (results.items.length === 0) return <div className="findall__results findall__results--empty">{results.isSearching || results.tooShort ? "" : "Nothing found"}</div>;
  return (
    <div className="findall__results" role="listbox" aria-label="Results">
      {results.items.map((item, i) => (
        <ResultRow key={item.kind === "file" ? `f:${item.path}` : `h:${item.hit.path}:${item.hit.line}`} item={item} isPicked={i === at}
          onPick={() => onPick(i)} onOpen={() => onOpen(item)} query={query} options={options} />
      ))}
    </div>
  );
}

function ResultRow({ item, isPicked, onPick, onOpen, query, options }: { item: FindItem; isPicked: boolean; onPick: () => void; onOpen: () => void; query: string; options: FindOptions }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { if (isPicked) row.current?.scrollIntoView({ block: "nearest" }); }, [isPicked]);
  const path = pathOf(item);
  return (
    <div ref={row} role="option" aria-selected={isPicked} className={isPicked ? "findall__row findall__row--picked" : "findall__row"}
      onMouseDown={keepFocus} onClick={onPick} onDoubleClick={onOpen}>
      {item.kind === "file"
        ? <span className="findall__text findall__text--file"><Icon name="file" size={13} /><span className="findall__name"><Marked text={nameOf(path)} query={query} options={options} /><span className="findall__dir">{dirOf(path)}</span></span></span>
        : <span className="findall__text"><Marked text={item.hit.text.trim()} query={query} options={options} /></span>}
      <span className="findall__where">{item.kind === "file" ? "file name" : `${nameOf(path)}:${item.hit.line}`}</span>
    </div>
  );
}

/** The find options used for text matching (scope left out). */
const matchOf = (o: FindOptions) => ({ regex: o.regex, caseSensitive: o.caseSensitive, wholeWord: o.wholeWord });

/** Target that changes only when the selected result changes (re-renders on the same result keep it, so scroll doesn't jump). */
function useJumpTarget(item: FindItem | null, query: string, options: FindOptions): JumpTarget | null {
  const seq = useRef(0);
  const key = item ? `${pathOf(item)}:${lineOf(item)}:${item.kind}:${query}:${options.regex}:${options.caseSensitive}:${options.wholeWord}` : "";
  return useMemo(() => (item ? { line: lineOf(item), query: item.kind === "file" ? "" : query, ...matchOf(options), seq: ++seq.current } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]);
}

/** File content to preview (not reloaded when the new result is in the same file). */
function usePreviewContent(path: string | null) {
  const { repo } = useRepo();
  const { rev } = useFiles();
  const [content, setContent] = useState<{ path: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let isStale = false;
    void readAnyFile(repo.root, path, rev).then((r) => !isStale && setContent({ path, text: r.success ? r.data.content.text : null }));
    return () => { isStale = true; };
  }, [repo.root, path, rev]);
  return { content, rev };
}

/** Shows the selected result's file read-only and goes to the line (focus stays in the search box). Highlights matches across the whole file. */
export function Preview({ item, query, options }: { item: FindItem | null; query: string; options: FindOptions }) {
  const path = item ? pathOf(item) : null;
  const { content, rev } = usePreviewContent(path);
  const jump = useJumpTarget(item, query, options);
  if (!item || !path) return <div className="findall__preview findall__preview--empty" />;
  return (
    <div className="findall__preview">
      <div className="findall__previewhead">{dirOf(path)}<b>{nameOf(path)}</b>{item.kind === "hit" && `:${item.hit.line}`}</div>
      {content?.path === path && content.text !== null
        ? <CodeEditor docKey={`preview\0${path}\0${rev ?? ""}`} path={path} text={content.text} isEditable={false} jumpTo={jump} focusOnJump={false}
          highlight={item.kind === "hit" ? { query, ...matchOf(options) } : null} />
        : <p className="diff__notice">{content?.path === path ? "This file can't be previewed." : ""}</p>}
    </div>
  );
}

function useFindKeys(count: number, at: number, setAt: (i: number) => void, openAt: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); return openAt(); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    setAt(Math.min(count - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1))));
  };
}

/** Search text, options, results, selected row, and opening a result (closes the dialog and goes to that line in that file). */
function useFindState(onClose: () => void, initialScope: FindOptions["scope"]) {
  const files = useFiles();
  const [query, setQuery] = useState(initialQuery);
  const [options, setOptions] = useState<FindOptions>({ ...remembered.options, scope: initialScope });
  const results = useFindResults(query, options);
  const [at, setAt] = useState(0);
  useEffect(() => { setAt(0); }, [results.key]);
  useEffect(() => { remembered.query = query; remembered.options = options; }, [query, options]);
  const picked = results.items[at] ?? null;
  const open = (item: FindItem | null) => {
    if (!item) return;
    onClose();
    files.openAt(pathOf(item), lineOf(item), item.kind === "file" ? "" : query.trim(), { ...matchOf(options), highlight: true });
  };
  const onKey = useFindKeys(results.items.length, at, setAt, () => open(picked));
  useEscapeKey(onClose);
  return { query, setQuery, options, setOptions, results, at, setAt, picked, open, onKey };
}

/** initialScope: ⌘⇧F is the project, ⌘F the current file. */
export function FindInFiles({ onClose, initialScope }: { onClose: () => void; initialScope: FindOptions["scope"] }) {
  const { query, setQuery, options, setOptions, results, at, setAt, picked, open, onKey } = useFindState(onClose, initialScope);
  return (
    <div className="overlay overlay--top" onMouseDown={onClose}>
      <div className="findall" role="dialog" aria-modal="true" aria-label="Find in files" onMouseDown={(e) => e.stopPropagation()}>
        <FindBar query={query} onQuery={setQuery} options={options} onOptions={setOptions} onKey={onKey} />
        <ScopeRow options={options} onOptions={setOptions} results={results} />
        <ResultList results={results} at={at} onPick={setAt} onOpen={open} query={query.trim()} options={options} />
        <Preview item={picked} query={query.trim()} options={options} />
      </div>
    </div>
  );
}
