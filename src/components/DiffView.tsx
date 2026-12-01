// Shared diff renderer. Used by the changes view and commit detail.
// Syntax colors usually arrive pre-highlighted with the diff (painted). Otherwise draws plain text first and overlays the highlight when it arrives.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DiffImage } from "@/components/DiffImage";
import { usePaint } from "@/hooks/useDiff";
import type { LineAt, LineSelection } from "@/hooks/useLineSelection";
import { highlightDiff, type LineTokens } from "@/lib/highlight";
import { isImagePath, isSvgPath, type ImageSides } from "@/lib/images";
import type { ThemeKind } from "@/lib/themePresets";
import { hunkEmphasis, type Range } from "@/lib/wordDiff";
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
  /** For image files (by extension): which versions to show as pictures, from the loaded diff. */
  images?: (diff: FileDiff) => ImageSides;
}

export function DiffView({ header, state, hunkButtons, onHunkAction, scrollKey, lines, floating, images }: DiffViewProps) {
  const body = useRef<HTMLDivElement>(null);
  const key = scrollKey ?? (state.phase === "ready" ? state.diff.path : state.phase);
  useLayoutEffect(() => { if (body.current) body.current.scrollTop = 0; }, [key]);
  return (
    <div className={lines ? "diff diff--pickable" : "diff"}>
      <div className="diff__head">{header}</div>
      <div className="diff__body" ref={body}>
        {state.phase === "failed" && <p className="diff__notice">{state.error}</p>}
        {state.phase === "ready" && <ReadyBody diff={state.diff} painted={state.painted} hunkButtons={hunkButtons} onHunkAction={onHunkAction} lines={lines} images={images} />}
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

type DiffBodyProps = Omit<DiffViewProps, "header" | "state" | "scrollKey" | "floating" | "images"> & { diff: FileDiff; painted?: Painted };

/** The text diff, or for an image file its pictures (an SVG can switch between both). */
function ReadyBody({ images, ...props }: DiffBodyProps & { images?: (diff: FileDiff) => ImageSides }) {
  const text = <DiffBody {...props} />;
  if (!images || !isImagePath(props.diff.path)) return text;
  return <DiffImage key={props.diff.path} sides={images(props.diff)} isSvg={isSvgPath(props.diff.path)} text={text} />;
}

function DiffBody({ diff, painted, hunkButtons, onHunkAction, lines }: DiffBodyProps) {
  const tokens = useHighlight(diff, painted);
  const marks = useMemo(() => diff.hunks.map((h) => hunkEmphasis(h.lines)), [diff]);
  if (diff.binary) return <p className="diff__notice">Binary file. There is no text to compare.</p>;
  if (diff.hunks.length === 0) return <p className="diff__notice">No text changes. Only the file mode or name changed.</p>;
  return (
    <>
      {diff.hunks.map((hunk, i) => (
        <HunkBlock key={i} index={i} hunk={hunk} tokens={tokens?.[i]} marks={marks[i]} buttons={hunkButtons} onAction={onHunkAction ? (a) => onHunkAction(i, a) : undefined} lines={lines} />
      ))}
      {diff.truncated && <p className="diff__notice">This diff is too large, so only the first part is shown.</p>}
    </>
  );
}

interface HunkBlockProps {
  index: number;
  hunk: Hunk;
  tokens?: LineTokens[];
  /** Word-level marks per line (changed words of a replaced line). */
  marks?: (Range[] | undefined)[];
  buttons?: HunkButton[];
  onAction?: (action: HunkAction) => void;
  lines?: LineSelection;
}

function HunkBlock({ index, hunk, tokens, marks, buttons, onAction, lines }: HunkBlockProps) {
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
      {hunk.lines.map((line, i) => <LineRow key={i} line={line} tokens={tokens?.[i]} marks={marks?.[i]} at={{ hunk: index, line: i }} lines={lines} />)}
    </div>
  );
}

const SIGN = { context: " ", add: "+", del: "−" } as const;

/** Shiki fontStyle bits: 1 italic, 2 bold, 4 underline. */
function tokenStyle(t: LineTokens[number]): React.CSSProperties {
  const f = t.fontStyle ?? 0;
  return { color: t.color, fontStyle: f & 1 ? "italic" : undefined, fontWeight: f & 2 ? 600 : undefined, textDecoration: f & 4 ? "underline" : undefined };
}

interface Piece {
  text: string;
  style?: React.CSSProperties;
  isMarked?: boolean;
}

/** Cuts a coloured piece starting at offset `at` where the word marks begin and end. */
function cutPiece(p: Piece, at: number, marks: Range[]): Piece[] {
  const end = at + p.text.length;
  const cuts = [...new Set(marks.flat().filter((x) => x > at && x < end))].sort((a, b) => a - b);
  return [at, ...cuts].map((from, k, all) => {
    const to = all[k + 1] ?? end;
    return { ...p, text: p.text.slice(from - at, to - at), isMarked: marks.some(([s, e]) => from >= s && from < e) };
  });
}

/** Line text as spans: syntax colours (only when the tokens spell the text exactly) with the word marks laid over them. */
function lineText(text: string, tokens: LineTokens | undefined, marks: Range[] | undefined): ReactNode {
  const coloured = !!tokens && tokens.map((t) => t.content).join("") === text;
  const pieces: Piece[] = coloured ? tokens.map((t) => ({ text: t.content, style: tokenStyle(t) })) : [{ text }];
  if (!coloured && !marks?.length) return text;
  let at = 0;
  const cut = pieces.flatMap((p) => { const out = marks?.length ? cutPiece(p, at, marks) : [p]; at += p.text.length; return out; });
  return cut.map((p, i) => <span key={i} style={p.style} className={p.isMarked ? "line__mark" : undefined}>{p.text}</span>);
}

function LineRow({ line, tokens, marks, at, lines }: { line: DiffLine; tokens?: LineTokens; marks?: Range[]; at: LineAt; lines?: LineSelection }) {
  const isChange = line.kind !== "context";
  const isPicked = !!lines && isChange && lines.isSelected(at);
  return (
    <div className={isPicked ? `line line--${line.kind} line--picked` : `line line--${line.kind}`}
      onMouseDown={lines ? (e) => lines.down(at, isChange, e) : undefined} onMouseEnter={lines ? () => lines.enter(at, isChange) : undefined}>
      <span className="line__no">{line.oldNo ?? ""}</span>
      <span className="line__no">{line.newNo ?? ""}</span>
      <span className="line__sign">{SIGN[line.kind]}</span>
      <span className="line__text">
        {lineText(line.text, tokens, marks)}
        {line.noNewline && <span className="line__eof">No newline at end of file</span>}
      </span>
    </div>
  );
}
