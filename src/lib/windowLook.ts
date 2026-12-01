// Applies the theme to the document immediately. Previews before saving settings take the same path.
// The window itself follows: macOS (appearance, blur radius) and Windows 11 (caption theme, Acrylic or Mica backdrop).
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { HAS_NATIVE_MENU, IS_WINDOWS_APP } from "@/lib/shortcuts";
import { buildThemeVars } from "@/lib/theme";
import type { ThemeKind } from "@/lib/themePresets";
import type { Settings } from "@/lib/types";

let lastKind: ThemeKind | null = null;
let lastBlur: number | null = null;
let lastBackdrop: string | null = null;
/** Whether Windows put a backdrop behind the window (the page is transparent only then). */
let hasBackdrop = false;
let lastSettings: Settings | null = null;

/** Window background blur radius (macOS app only). Skips the call if the value is unchanged. */
function syncWindowBlur(radius: number) {
  if (!HAS_NATIVE_MENU || radius === lastBlur) return;
  lastBlur = radius;
  void invoke("set_window_blur", { radius }).catch(() => undefined);
}

/** Matches the window's appearance (macOS translucency, Windows caption and backdrop tint) to the theme. On failure the UI still works. */
function syncWindowTheme(kind: ThemeKind) {
  if ((!HAS_NATIVE_MENU && !IS_WINDOWS_APP) || kind === lastKind) return;
  lastKind = kind;
  void getCurrentWindow().setTheme(kind).catch(() => undefined);
}

/** Windows 11 backdrop. The page turns transparent only once the backend says one is on (never on Windows 10). */
function syncWindowBackdrop(backdrop: Settings["windowBackdrop"]) {
  if (!IS_WINDOWS_APP || backdrop === lastBackdrop) return;
  lastBackdrop = backdrop;
  void invoke<boolean>("set_window_backdrop", { backdrop }).then((isOn) => {
    if (isOn === hasBackdrop) return;
    hasBackdrop = isOn;
    if (lastSettings) applyTheme(lastSettings);
  }).catch(() => undefined);
}

export function applyTheme(settings: Settings) {
  lastSettings = settings;
  const root = document.documentElement;
  const isTranslucent = HAS_NATIVE_MENU || (IS_WINDOWS_APP && hasBackdrop);
  const { kind, vars } = buildThemeVars(settings, isTranslucent);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.style.fontSize = `${settings.fontSize}px`;
  root.style.colorScheme = kind;
  root.classList.toggle("is-translucent", isTranslucent);
  root.classList.toggle("is-light", kind === "light");
  syncWindowTheme(kind);
  syncWindowBlur(settings.blurRadius ?? 24);
  syncWindowBackdrop(settings.windowBackdrop ?? "acrylic");
}
