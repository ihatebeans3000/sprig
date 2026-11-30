// Theme color editing. Shows live while picking, saves when you stop. Reset returns to the preset color.
import { useEffect, useState } from "react";
import { useDebounced } from "@/components/settings/fields";
import type { ThemeEdit } from "@/components/settings/ThemeTab";
import { parseHex, resolvePalette } from "@/lib/theme";
import { EDITABLE_COLORS } from "@/lib/themePresets";

/** Adds one color to the overrides (hex) or removes it (null). */
function withColor(overrides: Record<string, string>, key: string, hex: string | null): Record<string, string> {
  const next = { ...overrides };
  if (hex) next[key] = hex;
  else delete next[key];
  return next;
}

export function ThemeColors({ edit }: { edit: ThemeEdit }) {
  const { palette } = resolvePalette(edit.settings);
  const overrides = edit.settings.colorOverrides ?? {};
  const set = (key: string, hex: string | null) => ({ colorOverrides: withColor(overrides, key, hex) });
  return (
    <>
      <h3 className="settings__subtitle">Colors</h3>
      <div className="colors">
        {EDITABLE_COLORS.map(({ key, label }) => (
          <ColorRow key={key} label={label} value={palette[key]} isCustom={key in overrides}
            onPreview={(hex) => edit.preview(set(key, hex))} onSave={(hex) => edit.save(set(key, hex))}
            onReset={() => edit.save(set(key, null))} />
        ))}
      </div>
    </>
  );
}

interface ColorRowProps {
  label: string;
  value: string;
  isCustom: boolean;
  onPreview: (hex: string) => void;
  onSave: (hex: string) => void;
  onReset: () => void;
}

function ColorRow({ label, value, isCustom, onPreview, onSave, onReset }: ColorRowProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const save = useDebounced(onSave, 400);
  const change = (text: string) => {
    setDraft(text);
    const hex = text.startsWith("#") ? text : `#${text}`;
    if (parseHex(hex)) { onPreview(hex.toLowerCase()); save(hex.toLowerCase()); }
  };
  return (
    <div className="color-row">
      <input type="color" className="swatch" value={parseHex(draft) ? draft : value} aria-label={`${label} color`}
        onChange={(e) => change(e.target.value)} />
      <span className="color-row__label">{label}</span>
      <input className="input input--hex" value={draft} spellCheck={false} aria-label={`${label} hex`} onChange={(e) => change(e.target.value)} />
      <button className="btn btn--ghost btn--small" disabled={!isCustom} onClick={onReset} title="Use the preset color">Reset</button>
    </div>
  );
}
