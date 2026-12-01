// Commit graph lane layout. Walks rows top to bottom (child → parent),
// carrying "the commit expected next" in each lane. Pass-through lanes never move, so lines stay straight.
// A stash row (see stashRows.ts) is drawn off to the side in gray and never takes a lane or a color from the branches.
import { isStashRow } from "@/lib/stashRows";
import type { Commit } from "@/lib/types";

/** Color index of stash dots and lines (gray, outside the palette). */
export const STASH_COLOR = -1;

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
  /** Lanes whose line down to the commit they wait for is a stash's (gray), not the lane's own color. */
  lineColors: Map<number, number>;
  nextColor: number;
}

const freeLane = (state: LaneState): number => {
  const k = state.lanes.indexOf(null);
  return k < 0 ? state.lanes.length : k;
};

function takeFreeLane(state: LaneState, oid: string): number {
  const k = freeLane(state);
  state.lanes[k] = oid;
  state.colors[k] = state.nextColor++;
  state.lineColors.delete(k);
  return k;
}

const lineColor = (state: LaneState, lane: number): number => state.lineColors.get(lane) ?? state.colors[lane];

/** Lines coming down from above: lanes converging on this commit end at the dot; the rest pass straight through. */
function incomingSegments(state: LaneState, top: (string | null)[], oid: string, col: number): GraphSegment[] {
  const segs: GraphSegment[] = [];
  top.forEach((waiting, j) => {
    if (waiting === null) return;
    if (waiting === oid) {
      segs.push({ x1: j, y1: 0, x2: col, y2: 1, color: lineColor(state, j) });
      state.lineColors.delete(j);
      if (j !== col) state.lanes[j] = null;
    } else {
      segs.push({ x1: j, y1: 0, x2: j, y2: 2, color: lineColor(state, j) });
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
    state.lineColors.delete(state.lanes.length);
  }
}

/** Number of lanes drawn in this row (rightmost lane among the dot and passing/bending lines + 1). */
export function laneCount(row: GraphRow): number {
  return row.segments.reduce((max, s) => Math.max(max, s.x1, s.x2), row.col) + 1;
}

function commitRow(state: LaneState, top: (string | null)[], commit: Commit): GraphRow {
  const found = state.lanes.indexOf(commit.oid);
  const col = found >= 0 ? found : takeFreeLane(state, commit.oid);
  const color = state.colors[col];
  const segments = [...incomingSegments(state, top, commit.oid, col), ...outgoingSegments(state, commit, col)];
  return { col, color, isMerge: commit.parents.length > 1, segments };
}

/**
 * A stash: its dot in a free lane used by this row only, one gray line down to the lane of the commit it was made on.
 * That lane keeps the branch's color. A stash on a branch tip reserves the lane the tip would take itself (the line into
 * it stays gray), so the branch doesn't move over or turn gray.
 */
function stashRow(state: LaneState, top: (string | null)[], commit: Commit): GraphRow {
  const base = commit.parents[0];
  let to = base === undefined ? -1 : state.lanes.indexOf(base);
  if (base !== undefined && to < 0) {
    to = takeFreeLane(state, base);
    state.lineColors.set(to, STASH_COLOR);
  }
  const col = freeLane(state);
  const segments = incomingSegments(state, top, commit.oid, col);
  if (to >= 0) segments.push({ x1: col, y1: 1, x2: to, y2: 2, color: STASH_COLOR });
  return { col, color: STASH_COLOR, isMerge: false, segments };
}

export function layoutGraph(commits: Commit[]): Graph {
  const state: LaneState = { lanes: [], colors: [], lineColors: new Map(), nextColor: 0 };
  let width = 1;
  const rows = commits.map((commit) => {
    const top = state.lanes.slice();
    const row = isStashRow(commit) ? stashRow(state, top, commit) : commitRow(state, top, commit);
    width = Math.max(width, top.length, state.lanes.length, row.col + 1);
    trimLanes(state);
    return row;
  });
  return { rows, width };
}

/** Night Owl family. Lane colors cycle. */
