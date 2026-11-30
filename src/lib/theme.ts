// Settings → CSS variables. User colors override the preset; panel, selection, divider and muted text colors are mixed.
// In the macOS app, surface colors get alpha (the opacity setting). --solid-* for floating windows is always opaque.
import { DENSITY_ROWS, findPreset, type ThemeKind, type ThemePalette } from "@/lib/themePresets";
import type { Settings } from "@/lib/types";

type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Mixes b into a by t (0 = a, 1 = b). */
export function mixHex(a: string, b: string, t: number): string {
  const [x, y] = [parseHex(a), parseHex(b)];
  if (!x || !y) return a;
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as Rgb);
}

export function withAlpha(hex: string, alpha: number): string {
  const c = parseHex(hex);
  return c ? `rgb(${c[0]} ${c[1]} ${c[2]} / ${Math.round(alpha * 1000) / 1000})` : hex;
}

/** Overlays user colors (valid hex only) on the preset colors. */
export function resolvePalette(s: Settings): { kind: ThemeKind; palette: ThemePalette } {
  const preset = findPreset(s.theme);
  const palette = { ...preset.palette };
  for (const [key, value] of Object.entries(s.colorOverrides ?? {})) {
    if (key in palette && parseHex(value)) palette[key as keyof ThemePalette] = value;
  }
  return { kind: preset.kind, palette };
}

/** How much text color to lay under a hovered row. Clearly weaker than a selected row (accent 24%). */
const HOVER_TINT: Record<ThemeKind, number> = { dark: 0.1, light: 0.07 };

function surfaceVars(p: ThemePalette, kind: ThemeKind, contentA: number, chromeA: number): Record<string, string> {
  const panel = mixHex(p.bgApp, p.text, 0.035);
  const raised = mixHex(p.bgApp, p.text, 0.08);
  const hover = HOVER_TINT[kind];
  return {
    "--bg-hover": withAlpha(p.text, hover), "--graph-hover-bg": withAlpha(mixHex(p.bgApp, p.text, hover), contentA),
    "--bg-deep": withAlpha(p.bgDeep, contentA), "--bg-app": withAlpha(p.bgApp, contentA),
    "--bg-panel": withAlpha(panel, contentA), "--bg-raised": withAlpha(raised, contentA),
    "--chrome-bg-deep": withAlpha(p.bgDeep, chromeA), "--chrome-bg-app": withAlpha(p.bgApp, chromeA),
    "--solid-bg-deep": p.bgDeep, "--solid-bg-app": p.bgApp, "--solid-bg-panel": panel, "--solid-bg-raised": raised,
  };
}

function inkVars(p: ThemePalette, kind: ThemeKind): Record<string, string> {
  const diff = kind === "light" ? 0.13 : 0.11;
  return {
    "--text": p.text, "--text-2": mixHex(p.text, p.bgApp, 0.22), "--text-3": mixHex(p.text, p.bgApp, 0.42),
    "--hair": withAlpha(p.text, 0.08), "--hair-strong": withAlpha(p.text, 0.15),
    "--accent": p.accent, "--accent-soft": withAlpha(p.accent, 0.13),
    "--st-added": p.added, "--st-modified": p.modified, "--st-deleted": p.deleted, "--st-renamed": p.renamed,
    "--st-conflict": p.conflict, "--st-untracked": mixHex(p.text, p.bgApp, 0.42),
    "--add-bg": withAlpha(p.added, diff), "--add-gutter": withAlpha(p.added, diff * 2),
    "--del-bg": withAlpha(p.deleted, diff), "--del-gutter": withAlpha(p.deleted, diff * 2),
    "--graph-filter": kind === "light" ? "brightness(0.72) saturate(1.5)" : "none",
  };
}

const quote = (font: string) => (/^[\w-]+$/.test(font) && !font.includes(" ") ? font : `"${font.replace(/"/g, "")}"`);

function typeVars(s: Settings): Record<string, string> {
  const ui = s.uiFont.trim() ? `${quote(s.uiFont.trim())}, ` : "";
  const mono = s.monoFont.trim() ? `${quote(s.monoFont.trim())}, ` : "";
  const density = DENSITY_ROWS[s.density] ?? DENSITY_ROWS.regular;
  return {
    "--ui": `${ui}"Pretendard Variable", Pretendard, -apple-system, "Segoe UI", sans-serif`,
    "--mono": `${mono}"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, "Pretendard Variable", monospace`,
    "--code-size": `${s.codeFontSize}px`, "--code-line": `${Math.round(s.codeFontSize * 1.65)}px`,
    "--tab-size": String(s.tabSize), "--row": `${density.row}px`,
    "--radius": `${s.cornerRadius}px`, "--sidebar-width": `${s.sidebarWidth}px`, "--file-list-width": `${s.fileListWidth || 340}px`,
  };
}

/** All CSS variables to set on the document. translucent is true only in the macOS app (transparent window). */
export function buildThemeVars(s: Settings, translucent: boolean): { kind: ThemeKind; vars: Record<string, string> } {
  const { kind, palette } = resolvePalette(s);
  const contentA = translucent ? s.contentOpacity / 100 : 1;
  const chromeA = translucent ? s.chromeOpacity / 100 : 1;
  const vars = { ...surfaceVars(palette, kind, contentA, chromeA), ...inkVars(palette, kind), ...typeVars(s) };
  return { kind, vars };
}
