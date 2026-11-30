// Theme presets. Define only two backgrounds, text, accent and status colors; theme.ts mixes the rest (panel, selection, divider, muted text).

export type ThemeKind = "dark" | "light";

export interface ThemePalette {
  /** Sidebar and input background */
  bgDeep: string;
  /** Main content background */
  bgApp: string;
  text: string;
  accent: string;
  added: string;
  modified: string;
  deleted: string;
  renamed: string;
  conflict: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  kind: ThemeKind;
  palette: ThemePalette;
}

/** Colors the user can change. Keys are ThemePalette keys. */
export const EDITABLE_COLORS: { key: keyof ThemePalette; label: string }[] = [
  { key: "accent", label: "Accent" },
  { key: "bgApp", label: "Background" },
  { key: "bgDeep", label: "Sidebar" },
  { key: "text", label: "Text" },
  { key: "added", label: "Added" },
  { key: "modified", label: "Modified" },
  { key: "deleted", label: "Deleted" },
  { key: "conflict", label: "Conflict" },
];

export const PRESETS: ThemePreset[] = [
  {
    id: "sprig-night", name: "Sprig Night", kind: "dark",
    palette: { bgDeep: "#0a110d", bgApp: "#0c1410", text: "#d6deeb", accent: "#82aaff", added: "#8fd6a6", modified: "#e2c08d", deleted: "#f28b82", renamed: "#82aaff", conflict: "#ff8a80" },
  },
  {
    id: "graphite", name: "Graphite", kind: "dark",
    palette: { bgDeep: "#141517", bgApp: "#18191c", text: "#e4e5e7", accent: "#7aa2f7", added: "#9ece6a", modified: "#e0af68", deleted: "#f7768e", renamed: "#7dcfff", conflict: "#ff7a93" },
  },
  {
    id: "midnight", name: "Midnight", kind: "dark",
    palette: { bgDeep: "#0a0e17", bgApp: "#0d1220", text: "#dbe3f4", accent: "#c792ea", added: "#7fdbca", modified: "#ffcb8b", deleted: "#ff5874", renamed: "#82aaff", conflict: "#ff6e6e" },
  },
  {
    id: "paper", name: "Paper", kind: "light",
    palette: { bgDeep: "#eceee9", bgApp: "#fafaf7", text: "#1d2421", accent: "#2f6fdb", added: "#1f8a4c", modified: "#9a6b00", deleted: "#c93c37", renamed: "#2f6fdb", conflict: "#d13b3b" },
  },
];

export const UI_FONTS = ["Pretendard", "system-ui", "Apple SD Gothic Neo", "Noto Sans KR", "Inter", "Segoe UI", "Malgun Gothic"];
export const CODE_FONTS = ["JetBrains Mono", "SF Mono", "Menlo", "D2Coding", "Fira Code", "Cascadia Code", "Consolas"];

export const DENSITY_ROWS: Record<string, { row: number; commit: number }> = {
  compact: { row: 24, commit: 26 },
  regular: { row: 28, commit: 30 },
  comfortable: { row: 32, commit: 34 },
};

export function findPreset(id: string): ThemePreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}
