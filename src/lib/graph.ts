// Commit graph lane layout. Walks rows top to bottom (child → parent),
// carrying "the commit expected next" in each lane. Pass-through lanes never move, so lines stay straight.
import type { Commit } from "@/lib/types";

/** y: 0 = row top, 1 = middle (dot), 2 = row bottom. x is the lane index. */
export interface GraphSegment {
  x1: number;
  y1: 0 | 1;
  x2: number;
  y2: 1 | 2;
  color: number;
}

export interface GraphRow {
  col: number;
  color: number;
  isMerge: boolean;
  segments: GraphSegment[];
}

export interface Graph {
  rows: GraphRow[];
  width: number;
}

interface LaneState {
  lanes: (string | null)[];
  colors: number[];
  nextColor: number;
}

function takeFreeLane(state: LaneState, oid: string): number {
  let k = state.lanes.indexOf(null);
  if (k < 0) k = state.lanes.length;
  state.lanes[k] = oid;
  state.colors[k] = state.nextColor++;
  return k;
}

/** Lines coming down from above: lanes converging on this commit end at the dot; the rest pass straight through. */
function incomingSegments(state: LaneState, top: (string | null)[], oid: string, col: number): GraphSegment[] {
  const segs: GraphSegment[] = [];
  top.forEach((waiting, j) => {
    if (waiting === null) return;
    if (waiting === oid) {
      segs.push({ x1: j, y1: 0, x2: col, y2: 1, color: state.colors[j] });
      if (j !== col) state.lanes[j] = null;
    } else {
      segs.push({ x1: j, y1: 0, x2: j, y2: 2, color: state.colors[j] });
    }
  });
  return segs;
}

/** Lines from the dot down to parents. The first parent continues the same lane; the rest go to an existing or new lane. */
function outgoingSegments(state: LaneState, commit: Commit, col: number): GraphSegment[] {
  const [first, ...rest] = commit.parents;
  if (first === undefined) {
    state.lanes[col] = null;
    return [];
  }
  state.lanes[col] = first;
  const segs: GraphSegment[] = [{ x1: col, y1: 1, x2: col, y2: 2, color: state.colors[col] }];
  for (const parent of rest) {
    const existing = state.lanes.indexOf(parent);
    const k = existing >= 0 ? existing : takeFreeLane(state, parent);
    segs.push({ x1: col, y1: 1, x2: k, y2: 2, color: state.colors[k] });
  }
  return segs;
}

function trimLanes(state: LaneState) {
  while (state.lanes.length > 0 && state.lanes[state.lanes.length - 1] === null) {
    state.lanes.pop();
    state.colors.pop();
  }
}

/** Number of lanes drawn in this row (rightmost lane among the dot and passing/bending lines + 1). */
export function laneCount(row: GraphRow): number {
  return row.segments.reduce((max, s) => Math.max(max, s.x1, s.x2), row.col) + 1;
}

export function layoutGraph(commits: Commit[]): Graph {
  const state: LaneState = { lanes: [], colors: [], nextColor: 0 };
  let width = 1;
  const rows = commits.map((commit) => {
    const top = state.lanes.slice();
    const found = state.lanes.indexOf(commit.oid);
    const col = found >= 0 ? found : takeFreeLane(state, commit.oid);
    const color = state.colors[col];
    const segments = [...incomingSegments(state, top, commit.oid, col), ...outgoingSegments(state, commit, col)];
    width = Math.max(width, top.length, state.lanes.length, col + 1);
    trimLanes(state);
    return { col, color, isMerge: commit.parents.length > 1, segments };
  });
  return { rows, width };
}

/** Night Owl family. Lane colors cycle. */
