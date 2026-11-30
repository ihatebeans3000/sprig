import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { appApi, DEFAULT_SETTINGS } from "@/lib/apiApp";
import { applyTheme } from "@/lib/windowLook";
import type { DiffOptions, Settings } from "@/lib/types";

type SettingsChange = Partial<Settings> | ((current: Settings) => Partial<Settings>);

interface SettingsValue {
  settings: Settings;
  saveSettings: (next: Settings) => Promise<string | null>;
  /** Saves a partial change. Applies it over the latest value (including saves still in flight), so near-simultaneous calls from several places don't clobber each other. */
  patchSettings: (change: SettingsChange) => Promise<string | null>;
  diffOptions: DiffOptions;
  /** Whether saved settings have loaded. Until then values are defaults (must not overwrite the saved ones). */
  isLoaded: boolean;
}

const SettingsContext = createContext<SettingsValue | null>(null);

/** Applies the theme (colors, font, size, opacity) to the document immediately. */
function useWindowLook(settings: Settings) {
  useEffect(() => applyTheme(settings), [settings]);
}

/** Reads saved settings once and passes them to onLoad. Returns whether loading is done (on failure, ends with defaults). */
function useLoadSettings(onLoad: (loaded: Settings) => void): boolean {
  const [isLoaded, setLoaded] = useState(false);
  const latestOnLoad = useRef(onLoad);
  useEffect(() => {
    void appApi.fetchSettings().then((res) => {
      if (res.success) latestOnLoad.current({ ...DEFAULT_SETTINGS, ...res.data });
      setLoaded(true);
    });
  }, []);
  return isLoaded;
}

/** Loaded settings and saving. latest is the last value requested to save (even before the response), so overlapping saves don't overwrite each other. */
function useSettingsStore() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const latest = useRef<Settings>(DEFAULT_SETTINGS);
  const isLoaded = useLoadSettings((loaded) => setSettings((latest.current = loaded)));
  const saveSettings = useCallback(async (next: Settings) => {
    latest.current = next;
    const res = await appApi.saveSettings(next);
    if (!res.success) return res.error;
    setSettings(res.data);
    return null;
  }, []);
  const patchSettings = useCallback((change: SettingsChange) => {
    const part = typeof change === "function" ? change(latest.current) : change;
    return saveSettings({ ...latest.current, ...part });
  }, [saveSettings]);
  return { settings, saveSettings, patchSettings, isLoaded };
}

/** Loads settings and applies the font size straight to a CSS variable. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const { settings, saveSettings, patchSettings, isLoaded } = useSettingsStore();
  useWindowLook(settings);
  const diffOptions = { context: settings.diffContext, ignoreWhitespace: settings.ignoreWhitespace };
  return <SettingsContext.Provider value={{ settings, saveSettings, patchSettings, diffOptions, isLoaded }}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("useSettings needs SettingsProvider");
  return value;
}
