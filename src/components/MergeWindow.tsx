// Side-by-side merge, like Android Studio's: HEAD on the left, the result in the middle (editable), the other side on
// the right. The three panes have the same rows (mergeLayout.ts) and scroll together. Each conflict in a side pane has
// an Accept arrow that puts that side into the result; the result keeps the inline Accept links and free editing.
// The side panes stay mounted: every change to the result is put into them in place, so nothing jumps while typing.
import { Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CodeEditor, type EditorHandle } from "@/components/files/CodeEditor";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { acceptAll, acceptConflict, conflictEditing, findConflicts, goToConflict, type ConflictRegion } from "@/lib/editorConflicts";
import { mergeSide, updateSide } from "@/lib/editorMergeSide";
import { mergePanes } from "@/lib/mergeLayout";

type Side = "ours" | "theirs";
type Pane = Side | "center";
type Views = React.MutableRefObject<Partial<Record<Pane, EditorView>>>;

/**
 * Keeps the three panes at the same scroll position: whichever scrolls, the others follow. A pane moved by the sync
 * ignores its own resulting scroll event, so a pane that can't go as far (a horizontal scrollbar makes it shorter)
 * doesn't pull the others back.
 */
function useScrollSync() {
  const views: Views = useRef({});
  const moved = useRef(new Set<EditorView>());
  const follow = (leader: EditorView, top: number) => Object.values(views.current).forEach((o) => {
    if (!o || o === leader) return;
    const before = o.scrollDOM.scrollTop;
    o.scrollDOM.scrollTop = top;
    if (o.scrollDOM.scrollTop !== before) moved.current.add(o);
  });
  const attach = (pane: Pane, v: EditorView) => {
    views.current[pane] = v;
    v.scrollDOM.addEventListener("scroll", () => {
      if (moved.current.delete(v) || views.current[pane] !== v) return;
      follow(v, v.scrollDOM.scrollTop);
    });
  };
  return { views, attach };
}

const labelsOf = (text: string) => {
  const r = findConflicts(Text.of(text.split("\n")))[0];
  return { ours: r?.oursLabel ?? "HEAD", theirs: r?.theirsLabel ?? "Theirs" };
};

/** The result pane's extensions: conflict editing, the count of conflicts left, and pushing each change to the sides. */
function useResult(start: string, views: Views) {
  const [left, setLeft] = useState(() => findConflicts(Text.of(start.split("\n"))).length);
  const last = useRef<Text | null>(null);
  const extensions = useMemo(() => [conflictEditing(setLeft), EditorView.updateListener.of((u) => {
    if (!u.docChanged) return;
    last.current = u.state.doc;
    const panes = mergePanes(u.state.doc);
    (["ours", "theirs"] as const).forEach((s) => { const v = views.current[s]; if (v) updateSide(v, panes[s]); });
  })], [views]);
  return { left, extensions, text: () => last.current?.toString() ?? start };
}

interface Props {
  path: string;
  start: string;
  onInline: (text: string) => void;
  onSave: (text: string) => void;
  /** Called with the result when the window goes away any other way (another file, another tab), to keep the work. */
  onLeave: (text: string) => void;
}

function useMerge({ start }: Props) {
  const sync = useScrollSync();
  const result = useResult(start, sync.views);
  const center = useRef<EditorHandle | null>(null);
  const [labels] = useState(() => labelsOf(start));
  const [panes] = useState(() => mergePanes(start));
  const onCenter = (run: (v: EditorView) => void) => center.current?.withView(run);
  const take = (pick: (r: ConflictRegion) => string) => (index: number) => onCenter((v) => acceptConflict(v, index, pick));
  const takeAll = (pick: (r: ConflictRegion) => string) => onCenter((v) => acceptAll(v, pick));
  return { result, center, attach: sync.attach, labels, panes, take, takeAll, onCenter };
}

function Toolbar({ path, m, props }: { path: string; m: ReturnType<typeof useMerge>; props: Props }) {
  const left = m.result.left;
  return (
    <div className="conflictbar merge__bar" data-tauri-drag-region>
      <span className="diff__path">{path}</span>
      <span className={left ? "conflictbar__left" : "conflictbar__left conflictbar__left--done"}>{left ? `${left} ${left === 1 ? "conflict" : "conflicts"} left` : "No conflicts left"}</span>
      <button className="icon-btn" disabled={!left} onClick={() => m.onCenter((v) => goToConflict(v, -1))} aria-label="Previous conflict" title="Previous conflict">↑</button>
      <button className="icon-btn" disabled={!left} onClick={() => m.onCenter((v) => goToConflict(v, 1))} aria-label="Next conflict" title="Next conflict">↓</button>
      <button className="btn btn--small" disabled={!left} onClick={() => m.takeAll((r) => r.ours)}>Accept all {m.labels.ours}</button>
      <button className="btn btn--small" disabled={!left} onClick={() => m.takeAll((r) => r.theirs)}>Accept all {m.labels.theirs}</button>
      <span className="conflictbar__gap" />
      <button className="btn btn--small" onClick={() => props.onInline(m.result.text())}>Inline</button>
      <button className="btn btn--small btn--primary" disabled={left > 0} onClick={() => props.onSave(m.result.text())}>Save and mark resolved</button>
    </div>
  );
}

/** Hands the result to onLeave when the window unmounts. */
function useKeepOnLeave(props: Props, text: () => string) {
  const latest = useRef({ props, text });
  useLayoutEffect(() => { latest.current = { props, text }; });
  useEffect(() => () => latest.current.props.onLeave(latest.current.text()), []);
}

/** A read-only side pane. Built once; later changes come in through updateSide. */
function SideEditor({ pane, path, m }: { pane: Side; path: string; m: ReturnType<typeof useMerge> }) {
  const [extensions] = useState(() => mergeSide(m.panes[pane], pane, m.take((r) => r[pane])));
  return <CodeEditor docKey={pane} path={path} text={m.panes[pane].text} isEditable={false} gutters={false} extensions={extensions}
    onReady={(h) => h?.withView((v) => m.attach(pane, v))} />;
}

export function MergeWindow(props: Props) {
  const m = useMerge(props);
  useEscapeKey(() => props.onInline(m.result.text()));
  useKeepOnLeave(props, m.result.text);
  const side = (pane: Side) => <SideEditor pane={pane} path={props.path} m={m} />;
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
