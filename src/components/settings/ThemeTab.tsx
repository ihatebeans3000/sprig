// Settings > Theme: preset, colors, fonts, size and density, macOS window opacity. Changes preview and save immediately.
import { GraphRows } from "@/components/settings/GraphThemeRows";
import { ThemeColors } from "@/components/settings/ThemeColors";
import { LayoutRows, TypeRows, WindowRows } from "@/components/settings/ThemeRows";
import { useSettingPatch } from "@/components/settings/fields";
import { DEFAULT_SETTINGS } from "@/lib/apiApp";
import { HAS_NATIVE_MENU, IS_WINDOWS_APP } from "@/lib/shortcuts";
import { PRESETS, type ThemePreset } from "@/lib/themePresets";
import { applyTheme } from "@/lib/windowLook";
import type { Settings } from "@/lib/types";

const THEME_KEYS = [
  "theme", "colorOverrides", "uiFont", "monoFont", "fontSize", "codeFontSize", "tabSize",
  "density", "cornerRadius", "sidebarWidth", "chromeOpacity", "contentOpacity", "authorPictures",
  "graphPalette", "graphStyle", "graphThickness", "graphLaneGap", "graphOrder", "blurRadius",
] as const satisfies readonly (keyof Settings)[];

/** Preview (applied to the document only) and save. Saving updates settings and the same theme is applied again. */
export function useThemeEdit() {
  const { settings, patch, error } = useSettingPatch();
  return {
    settings,
    error,
    preview: (change: Partial<Settings>) => applyTheme({ ...settings, ...change }),
    save: (change: Partial<Settings>) => void patch(change),
  };
}

export type ThemeEdit = ReturnType<typeof useThemeEdit>;

function resetTheme(edit: ThemeEdit) {
  const defaults = Object.fromEntries(THEME_KEYS.map((k) => [k, DEFAULT_SETTINGS[k]])) as Partial<Settings>;
  edit.save(defaults);
}

export function ThemeTab() {
  const edit = useThemeEdit();
  return (
    <section>
      <div className="settings__titlebar">
        <h2 className="settings__title">Theme</h2>
        <button className="btn btn--small" onClick={() => resetTheme(edit)}>Reset theme</button>
      </div>
      <ThemeSections edit={edit} />
      {edit.error && <p className="pref__error">{edit.error}</p>}
    </section>
  );
}

function ThemeSections({ edit }: { edit: ThemeEdit }) {
  return (
    <>
      <PresetPicker edit={edit} />
      <ThemeColors edit={edit} />
      <h3 className="settings__subtitle">Commit graph</h3>
      <GraphRows edit={edit} />
      <h3 className="settings__subtitle">Text</h3>
      <TypeRows edit={edit} />
      <h3 className="settings__subtitle">Layout</h3>
      <LayoutRows edit={edit} />
      {(HAS_NATIVE_MENU || IS_WINDOWS_APP) && <><h3 className="settings__subtitle">Window</h3><WindowRows edit={edit} /></>}
    </>
  );
}

/** Switching presets clears color overrides (so a dark background doesn't linger on a light theme). */
function PresetPicker({ edit }: { edit: ThemeEdit }) {
  return (
    <div className="presets" role="radiogroup" aria-label="Theme preset">
      {PRESETS.map((p) => (
        <button key={p.id} role="radio" aria-checked={edit.settings.theme === p.id}
          className={edit.settings.theme === p.id ? "preset preset--active" : "preset"}
          onClick={() => edit.save({ theme: p.id, colorOverrides: {} })}>
          <PresetSample preset={p} />
          <span className="preset__name">{p.name}</span>
        </button>
      ))}
    </div>
  );
}

function PresetSample({ preset }: { preset: ThemePreset }) {
  const c = preset.palette;
  return (
    <span className="preset__sample" style={{ background: c.bgApp, borderColor: c.bgDeep }}>
      <span className="preset__side" style={{ background: c.bgDeep }} />
      <span className="preset__lines">
        <span style={{ background: c.text, width: "70%" }} />
        <span style={{ background: c.added, width: "50%" }} />
        <span style={{ background: c.deleted, width: "40%" }} />
        <span style={{ background: c.accent, width: "30%" }} />
      </span>
    </span>
  );
}
