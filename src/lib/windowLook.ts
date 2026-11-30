// Applies the theme to the document immediately. Previews before saving settings take the same path.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { HAS_NATIVE_MENU } from "@/lib/shortcuts";
import { buildThemeVars } from "@/lib/theme";
import type { ThemeKind } from "@/lib/themePresets";
import type { Settings } from "@/lib/types";

let lastKind: ThemeKind | null = null;
let lastBlur: number | null = null;

/** Window background blur radius (macOS app only). Skips the call if the value is unchanged. */
function syncWindowBlur(radius: number) {
  if (!HAS_NATIVE_MENU || radius === lastBlur) return;
  lastBlur = radius;
  void invoke("set_window_blur", { radius }).catch(() => undefined);
}

/** Matches the macOS window appearance (translucent background) to the theme. On failure the UI still works. */
function syncWindowTheme(kind: ThemeKind) {
  if (!HAS_NATIVE_MENU || kind === lastKind) return;
  lastKind = kind;
  void getCurrentWindow().setTheme(kind).catch(() => undefined);
}

export function applyTheme(settings: Settings) {
  const root = document.documentElement;
  const { kind, vars } = buildThemeVars(settings, HAS_NATIVE_MENU);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.style.fontSize = `${settings.fontSize}px`;
  root.style.colorScheme = kind;
  root.classList.toggle("is-translucent", HAS_NATIVE_MENU);
  root.classList.toggle("is-light", kind === "light");
  syncWindowTheme(kind);
  syncWindowBlur(settings.blurRadius ?? 24);
}
