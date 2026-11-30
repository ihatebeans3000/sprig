// Side-by-side merge, like Android Studio's: HEAD on the left, the result in the middle (editable), the other side on
// the right. The three panes have the same rows (mergeLayout.ts) and scroll together. Each conflict in a side pane has
// an Accept arrow that puts that side into the result; the result keeps the inline Accept links and free editing.
import { EditorView } from "@codemirror/view";
import { useMemo, useRef, useState } from "react";
import { CodeEditor, type EditorHandle } from "@/components/files/CodeEditor";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { acceptAll, acceptConflict, conflictEditing, findConflicts, goToConflict, type ConflictRegion } from "@/lib/editorConflicts";
import { mergeSide } from "@/lib/editorMergeSide";
import { mergePanes } from "@/lib/mergeLayout";
import { Text } from "@codemirror/state";

type Pane = "ours" | "center" | "theirs";

/** Keeps the three panes at the same scroll row: whichever scrolls, the others follow. */
function useScrollSync() {
  const views = useRef<Partial<Record<Pane, EditorView>>>({});
  const top = useRef(0);
  const isSyncing = useRef(false);
  const attach = (pane: Pane, v: EditorView) => {
    views.current[pane] = v;
    v.scrollDOM.scrollTop = top.current;
    v.scrollDOM.addEventListener("scroll", () => {
      if (isSyncing.current || views.current[pane] !== v) return;
      isSyncing.current = true;
      top.current = v.scrollDOM.scrollTop;
      Object.values(views.current).forEach((o) => { if (o && o !== v) o.scrollDOM.scrollTop = top.current; });
      requestAnimationFrame(() => { isSyncing.current = false; });
    });
  };
  return attach;
}

const labelsOf = (text: string) => {
  const r = findConflicts(Text.of(text.split("\n")))[0];
  return { ours: r?.oursLabel ?? "HEAD", theirs: r?.theirsLabel ?? "Theirs" };
};

/** The result text (updated as it changes) and how many conflicts are left. */
function useResult(start: string) {
  const [text, setText] = useState(start);
  const [left, setLeft] = useState(() => findConflicts(Text.of(start.split("\n"))).length);
  const timer = useRef(0);
  const extensions = useMemo(() => [conflictEditing(setLeft), EditorView.updateListener.of((u) => {
    if (!u.docChanged) return;
    window.clearTimeout(timer.current);
    const now = u.state.doc.toString();
    timer.current = window.setTimeout(() => setText(now), 200);
  })], []);
  return { text, setText, left, extensions };
}

interface Props {
  path: string;
  start: string;
  onInline: (text: string) => void;
  onSave: (text: string) => void;
}

function useMerge({ start }: Props) {
  const result = useResult(start);
  const center = useRef<EditorHandle | null>(null);
  const attach = useScrollSync();
  const [labels] = useState(() => labelsOf(start));
  const panes = useMemo(() => mergePanes(result.text), [result.text]);
  const take = (pick: (r: ConflictRegion) => string) => (index: number) => center.current?.withView((v) => {
    acceptConflict(v, index, pick);
    result.setText(v.state.doc.toString());
  });
  const takeAll = (pick: (r: ConflictRegion) => string) => center.current?.withView((v) => { acceptAll(v, pick); result.setText(v.state.doc.toString()); });
  const current = () => center.current?.snapshot().text ?? result.text;
  return { result, center, attach, labels, panes, take, takeAll, current };
}

function Toolbar({ path, m, props }: { path: string; m: ReturnType<typeof useMerge>; props: Props }) {
  const left = m.result.left;
  const jump = (step: 1 | -1) => m.center.current?.withView((v) => goToConflict(v, step));
  return (
    <div className="conflictbar merge__bar">
      <span className="diff__path">{path}</span>
      <span className={left ? "conflictbar__left" : "conflictbar__left conflictbar__left--done"}>{left ? `${left} ${left === 1 ? "conflict" : "conflicts"} left` : "No conflicts left"}</span>
      <button className="icon-btn" disabled={!left} onClick={() => jump(-1)} aria-label="Previous conflict" title="Previous conflict">↑</button>
      <button className="icon-btn" disabled={!left} onClick={() => jump(1)} aria-label="Next conflict" title="Next conflict">↓</button>
      <button className="btn btn--small" disabled={!left} onClick={() => m.takeAll((r) => r.ours)}>Accept all {m.labels.ours}</button>
      <button className="btn btn--small" disabled={!left} onClick={() => m.takeAll((r) => r.theirs)}>Accept all {m.labels.theirs}</button>
      <span className="conflictbar__gap" />
      <button className="btn btn--small" onClick={() => props.onInline(m.current())}>Inline</button>
      <button className="btn btn--small btn--primary" disabled={left > 0} onClick={() => props.onSave(m.current())}>Save and mark resolved</button>
    </div>
  );
}

export function MergeWindow(props: Props) {
  const m = useMerge(props);
  useEscapeKey(() => props.onInline(m.current()));
  const side = (pane: "ours" | "theirs") => (
    <CodeEditor key={`${pane}:${m.panes[pane].text.length}:${m.result.text}`} docKey={`${pane}:${m.result.text}`} path={props.path} text={m.panes[pane].text}
      isEditable={false} gutters={false} extensions={mergeSide(m.panes[pane], pane, m.take((r) => r[pane]))} onReady={(h) => h?.withView((v) => m.attach(pane, v))} />
  );
  return (
    <div className="merge" role="dialog" aria-modal="true" aria-label={`Merge ${props.path}`}>
      <Toolbar path={props.path} m={m} props={props} />
      <div className="merge__heads"><span>{m.labels.ours}</span><span>Result</span><span>{m.labels.theirs}</span></div>
      <div className="merge__panes">
        {side("ours")}
        <CodeEditor docKey="center" path={props.path} text={props.start} isEditable extensions={m.result.extensions}
          onReady={(h) => { m.center.current = h; h?.withView((v) => m.attach("center", v)); }} />
        {side("theirs")}
      </div>
    </div>
  );
}
