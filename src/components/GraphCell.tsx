// Graph cell of one commit row. Draws lane lines and dots in SVG (color, line shape and width from GraphLook).
import type { GraphRow, GraphSegment } from "@/lib/graph";
import { laneColor, segmentPath, type GraphLook } from "@/lib/graphLook";

/** Up to the center of the first lane. */
const PAD = 10;
/** From the center of the last lane to the cell edge. The HEAD ring may stick out of the cell slightly (into the row gap) (overflow: visible). */
const TRAIL = 6;

/** Cell width for the given number of lanes. Measured per row by the lanes passing through it, so the message starts right after the last lane. */
export function graphWidth(lanes: number, laneGap: number): number {
  return PAD + (Math.max(1, lanes) - 1) * laneGap + TRAIL;
}

const laneX = (lane: number, look: GraphLook) => PAD + lane * look.laneGap;

function pathOf(s: GraphSegment, height: number, look: GraphLook): string {
  const y = (v: 0 | 1 | 2) => (v / 2) * height;
  return segmentPath(laneX(s.x1, look), y(s.y1), laneX(s.x2, look), y(s.y2), look.style);
}

interface GraphCellProps {
  row: GraphRow;
  width: number;
  height: number;
  isHead: boolean;
  look: GraphLook;
}

export function GraphCell({ row, width, height, isHead, look }: GraphCellProps) {
  const color = laneColor(look, row.color);
  const cx = laneX(row.col, look);
  const cy = height / 2;
  return (
    <svg className="graph" width={width} height={height} aria-hidden="true">
      {row.segments.map((s, i) => (
        <path key={i} d={pathOf(s, height, look)} stroke={laneColor(look, s.color)} strokeWidth={look.stroke} fill="none" strokeOpacity={0.75} />
      ))}
      {isHead && <circle cx={cx} cy={cy} r={look.dot + 2.5} fill="none" stroke={color} strokeOpacity={0.5} strokeWidth={1.5} />}
      {row.isMerge
        ? <circle cx={cx} cy={cy} r={look.dot - 0.5} fill="var(--graph-bg)" stroke={color} strokeWidth={look.stroke} />
        : <circle cx={cx} cy={cy} r={look.dot} fill={color} />}
    </svg>
  );
}
