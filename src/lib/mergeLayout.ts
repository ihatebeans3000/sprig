// Side panes of the side-by-side merge view, built from the result text so the three panes line up row for row.
// Outside conflicts each pane shows the same lines. Inside a conflict the HEAD pane puts the HEAD lines beside the
// result's HEAD lines and the other pane puts its lines beside the result's other-side lines; every other row of the
// conflict (marker lines, the opposite side) is an empty filler row. Same row count everywhere, so scrolling one pane
// to a row scrolls the others to the same row.
import { Text } from "@codemirror/state";
import { findConflicts } from "@/lib/editorConflicts";

export interface SidePane {
  text: string;
  /** 1-based rows that are filler (drawn hatched). */
  fillers: number[];
  /** 1-based rows holding this side's conflict lines (tinted). */
  chosen: number[];
  /** Rows where each conflict starts (an Accept bar goes above), with the conflict's index. */
  bars: { line: number; index: number }[];
}

export interface MergePanes {
  ours: SidePane;
  theirs: SidePane;
}

function emptyPane(): SidePane {
  return { text: "", fillers: [], chosen: [], bars: [] };
}

/** Which rows of a conflict (open .. close) carry this side's lines. */
function sideRows(side: "ours" | "theirs", r: { open: number; base: number | null; sep: number; close: number }): [number, number] {
  return side === "ours" ? [r.open + 1, (r.base ?? r.sep) - 1] : [r.sep + 1, r.close - 1];
}

/** A conflict's rows in a side pane: this side's lines where the result has them, filler everywhere else. */
function addConflictRows(doc: Text, r: { open: number; close: number }, [from, to]: [number, number], pane: SidePane, lines: string[]) {
  for (let k = r.open; k <= r.close; k++) {
    const isSide = k >= from && k <= to;
    lines.push(isSide ? doc.line(k).text : "");
    (isSide ? pane.chosen : pane.fillers).push(k);
  }
}

function buildPane(doc: Text, side: "ours" | "theirs"): SidePane {
  const pane = emptyPane();
  const lines: string[] = [];
  const regions = findConflicts(doc);
  let next = 0;
  for (let n = 1; n <= doc.lines; n++) {
    const r = regions[next];
    if (!r || n < r.open) { lines.push(doc.line(n).text); continue; }
    pane.bars.push({ line: r.open, index: next });
    addConflictRows(doc, r, sideRows(side, r), pane, lines);
    n = r.close;
    next++;
  }
  pane.text = lines.join("\n");
  return pane;
}

export function mergePanes(result: string | Text): MergePanes {
  const doc = typeof result === "string" ? Text.of(result.split("\n")) : result;
  return { ours: buildPane(doc, "ours"), theirs: buildPane(doc, "theirs") };
}
