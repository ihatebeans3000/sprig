// Commit graph look: lane color palette, line shape, thickness. Picked in settings under Theme > Commit graph.
import { STASH_COLOR } from "@/lib/graph";
import type { Settings } from "@/lib/types";

export type GraphStyle = "curved" | "angular" | "metro";
export type GraphThickness = "thin" | "regular" | "bold";

export const GRAPH_PALETTES: Record<string, { name: string; colors: string[] }> = {
  sprig: { name: "Sprig", colors: ["#82aaff", "#c792ea", "#7fdbca", "#f78c6c", "#addb67", "#ffcb8b", "#ff5874", "#21c7a8"] },
  vivid: { name: "Vivid", colors: ["#3b82f6", "#a855f7", "#14b8a6", "#f97316", "#22c55e", "#eab308", "#ef4444", "#06b6d4"] },
  pastel: { name: "Pastel", colors: ["#a5b4fc", "#f0abfc", "#99f6e4", "#fdba74", "#bef264", "#fde68a", "#fda4af", "#a5f3fc"] },
  earth: { name: "Earth", colors: ["#88a07d", "#c49a6c", "#7d9ab0", "#b07d8a", "#a8a65e", "#8f7fb0", "#c47a5a", "#6fa39a"] },
  mono: { name: "Mono", colors: ["#c2c9d2", "#8792a0", "#a8b1bd", "#6b7684", "#b5bdc8", "#7c8796", "#9aa4b2", "#75808e"] },
};

export const GRAPH_STYLES: { value: GraphStyle; label: string }[] = [
  { value: "curved", label: "Curved" },
  { value: "angular", label: "Straight" },
  { value: "metro", label: "Metro (right angles)" },
];

const THICKNESS: Record<GraphThickness, { stroke: number; dot: number }> = {
  thin: { stroke: 1.5, dot: 3.5 },
  regular: { stroke: 2, dot: 4.5 },
  bold: { stroke: 3, dot: 5.5 },
};

/** Range and default for lane spacing (px). */
export const LANE_GAP = { min: 10, max: 28, default: 14 } as const;

export interface GraphLook {
  colors: string[];
  style: GraphStyle;
  stroke: number;
  dot: number;
  laneGap: number;
}

type GraphSettings = Pick<Settings, "graphPalette" | "graphStyle" | "graphThickness" | "graphLaneGap">;

export function graphLookOf(s: GraphSettings): GraphLook {
  const palette = GRAPH_PALETTES[s.graphPalette] ?? GRAPH_PALETTES.sprig;
  const size = THICKNESS[s.graphThickness] ?? THICKNESS.regular;
  const gap = Number.isFinite(s.graphLaneGap) ? s.graphLaneGap : LANE_GAP.default;
  return { colors: palette.colors, style: s.graphStyle, ...size, laneGap: Math.min(LANE_GAP.max, Math.max(LANE_GAP.min, gap)) };
}

/** Stash dots and lines, the same in every palette. */
const STASH_GRAY = "#8792a0";

export function laneColor(look: GraphLook, index: number): string {
  return index === STASH_COLOR ? STASH_GRAY : look.colors[index % look.colors.length];
}

/** One line from top (y1) to bottom (y2). Straight within the same lane. */
export function segmentPath(x1: number, y1: number, x2: number, y2: number, style: GraphStyle): string {
  if (x1 === x2) return `M${x1} ${y1}L${x2} ${y2}`;
  if (style === "angular") return `M${x1} ${y1}L${x2} ${y2}`;
  const mid = (y1 + y2) / 2;
  if (style === "curved") return `M${x1} ${y1}C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`;
  const dir = Math.sign(x2 - x1);
  const r = Math.min(4, Math.abs(x2 - x1) / 2, mid - y1);
  return `M${x1} ${y1}V${mid - r}Q${x1} ${mid} ${x1 + dir * r} ${mid}H${x2 - dir * r}Q${x2} ${mid} ${x2} ${mid + r}V${y2}`;
}
