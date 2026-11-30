// Shared diff renderer. Used by the changes view and commit detail.
// Syntax colors usually arrive pre-highlighted with the diff (painted). Otherwise draws plain text first and overlays the highlight when it arrives.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePaint } from "@/hooks/useDiff";
import type { LineAt, LineSelection } from "@/hooks/useLineSelection";
import { highlightDiff, type LineTokens } from "@/lib/highlight";
import type { ThemeKind } from "@/lib/themePresets";
import type { DiffLine, FileDiff, Hunk, HunkAction } from "@/lib/types";

/** Pre-highlighted colors. tokens null means the diff can't be highlighted (unknown language, too large). */
export interface Painted {
  kind: ThemeKind;
  tokens: LineTokens[][] | null;
}

export type DiffState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ready"; diff: FileDiff; painted?: Painted }
  | { phase: "failed"; error: string };

export interface HunkButton {
  label: string;
  action: HunkAction;
  danger?: boolean;
}

interface DiffViewProps {
  header: ReactNode;
  state: DiffState;
  hunkButtons?: HunkButton[];
  onHunkAction?: (hunkIndex: number, action: HunkAction) => void;
  /** Scrolls to the top when this changes. Defaults to the file path (reloading the same file keeps the scroll position). */
  scrollKey?: string;
  /** Line picking (changes view only). Rows become selectable instead of text-selectable. */
  lines?: LineSelection;
  /** Floats over the diff (the picked-lines actions place themselves next to the picked rows). */
  floating?: ReactNode;
}

export function DiffView({ header, state, hunkButtons, onHunkAction, scrollKey, lines, floating }: DiffViewProps) {
  const body = useRef<HTMLDivElement>(null);
  const key = scrollKey ?? (state.phase === "ready" ? state.diff.path : state.phase);
  useLayoutEffect(() => { if (body.current) body.current.scrollTop = 0; }, [key]);
  return (
    <div className={lines ? "diff diff--pickable" : "diff"}>
      <div className="diff__head">{header}</div>
      <div className="diff__body" ref={body}>
        {state.phase === "failed" && <p className="diff__notice">{state.error}</p>}
        {state.phase === "ready" && <DiffBody diff={state.diff} painted={state.painted} hunkButtons={hunkButtons} onHunkAction={onHunkAction} lines={lines} />}
      </div>
      {floating}
    </div>
  );
}

/** Uses pre-highlighted colors if they match the current theme; otherwise highlights here (plain text until then). */
function useHighlight(diff: FileDiff, painted: Painted | undefined): LineTokens[][] | null {
  const { kind, isOn } = usePaint();
  const given = painted && painted.kind === kind ? painted.tokens : undefined;
  const [late, setLate] = useState<{ diff: FileDiff; kind: ThemeKind; tokens: LineTokens[][] | null } | null>(null);
  useEffect(() => {
    if (!isOn || given !== undefined) return;
    let isStale = false;
    void highlightDiff(diff, kind).then((tokens) => !isStale && setLate({ diff, kind, tokens })).catch(() => undefined);
    return () => { isStale = true; };
  }, [diff, kind, isOn, given]);
  if (!isOn) return null;
  if (given !== undefined) return given;
  return late && late.diff === diff && late.kind === kind ? late.tokens : null;
}

type DiffBodyProps = Omit<DiffViewProps, "header" | "state" | "scrollKey" | "floating"> & { diff: FileDiff; painted?: Painted };

function DiffBody({ diff, painted, hunkButtons, onHunkAction, lines }: DiffBodyProps) {
  const tokens = useHighlight(diff, painted);
  if (diff.binary) return <p className="diff__notice">Binary file. There is no text to compare.</p>;
  if (diff.hunks.length === 0) return <p className="diff__notice">No text changes. Only the file mode or name changed.</p>;
  return (
    <>
      {diff.hunks.map((hunk, i) => (
        <HunkBlock key={i} index={i} hunk={hunk} tokens={tokens?.[i]} buttons={hunkButtons} onAction={onHunkAction ? (a) => onHunkAction(i, a) : undefined} lines={lines} />
      ))}
      {diff.truncated && <p className="diff__notice">This diff is too large, so only the first part is shown.</p>}
    </>
  );
}

interface HunkBlockProps {
  index: number;
  hunk: Hunk;
  tokens?: LineTokens[];
  buttons?: HunkButton[];
  onAction?: (action: HunkAction) => void;
  lines?: LineSelection;
}

function HunkBlock({ index, hunk, tokens, buttons, onAction, lines }: HunkBlockProps) {
  return (
    <div className="hunk">
      <div className="hunk__head">
        <span className="hunk__range">{hunk.header}</span>
        {onAction && buttons?.map((b) => (
          <button key={b.action} className={b.danger ? "hunk__btn hunk__btn--danger" : "hunk__btn"} onClick={() => onAction(b.action)}>
            {b.label}
          </button>
        ))}
      </div>
      {hunk.lines.map((line, i) => <LineRow key={i} line={line} tokens={tokens?.[i]} at={{ hunk: index, line: i }} lines={lines} />)}
    </div>
  );
}

const SIGN = { context: " ", add: "+", del: "−" } as const;

/** Shiki fontStyle bits: 1 italic, 2 bold, 4 underline. */
function tokenStyle(t: LineTokens[number]): React.CSSProperties {
  const f = t.fontStyle ?? 0;
  return { color: t.color, fontStyle: f & 1 ? "italic" : undefined, fontWeight: f & 2 ? 600 : undefined, textDecoration: f & 4 ? "underline" : undefined };
}

function LineRow({ line, tokens, at, lines }: { line: DiffLine; tokens?: LineTokens; at: LineAt; lines?: LineSelection }) {
  const isChange = line.kind !== "context";
  const isPicked = !!lines && isChange && lines.isSelected(at);
  return (
    <div className={isPicked ? `line line--${line.kind} line--picked` : `line line--${line.kind}`}
      onMouseDown={lines ? (e) => lines.down(at, isChange, e) : undefined} onMouseEnter={lines ? () => lines.enter(at, isChange) : undefined}>
      <span className="line__no">{line.oldNo ?? ""}</span>
      <span className="line__no">{line.newNo ?? ""}</span>
      <span className="line__sign">{SIGN[line.kind]}</span>
      <span className="line__text">
        {tokens ? tokens.map((t, i) => <span key={i} style={tokenStyle(t)}>{t.content}</span>) : line.text}
        {line.noNewline && <span className="line__eof">No newline at end of file</span>}
      </span>
    </div>
  );
}
