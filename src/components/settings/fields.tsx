// One settings row (name, description, input) and save helpers.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSettings } from "@/context/SettingsContext";
import type { Settings } from "@/lib/types";

export function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="pref">
      <div className="pref__text">
        <div className="pref__label">{label}</div>
        {help && <div className="pref__help">{help}</div>}
      </div>
      <div className="pref__control">{children}</div>
    </div>
  );
}

/** Saves one changed value right away. Returns the reason on failure. */
export function useSettingPatch() {
  const { settings, saveSettings } = useSettings();
  const [error, setError] = useState<string | null>(null);
  const patch = async (change: Partial<Settings>) => setError(await saveSettings({ ...settings, ...change }));
  return { settings, patch, error };
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span className="switch__track" />
    </label>
  );
}

/** Saves once typing is done (on blur or Enter). */
export function TextSetting({ value, placeholder, label, list, onSave }: { value: string; placeholder?: string; label: string; list?: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const commit = () => draft !== value && onSave(draft.trim());
  return (
    <input className="input" value={draft} placeholder={placeholder} aria-label={label} spellCheck={false} list={list}
      onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
  );
}

/** Saves the moment the value is in range. Leaves intermediate input ("1" → "12") alone. */
export function NumberSetting({ value, min, max, label, onSave }: { value: number; min: number; max: number; label: string; onSave: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const change = (text: string) => {
    setDraft(text);
    const n = Number(text);
    if (text.trim() && Number.isInteger(n) && n >= min && n <= max && n !== value) onSave(n);
  };
  return (
    <input className="input input--number" type="number" min={min} max={max} value={draft} aria-label={label}
      onChange={(e) => change(e.target.value)} onBlur={() => setDraft(String(value))} />
  );
}

export function Select<T extends string>({ value, options, label, onChange }: { value: T; options: { value: T; label: string }[]; label: string; onChange: (v: T) => void }) {
  return (
    <select className="input select" value={value} aria-label={label} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

interface RangeSettingProps {
  value: number;
  min: number;
  max: number;
  label: string;
  step?: number;
  unit?: string;
  onPreview: (v: number) => void;
  onSave: (v: number) => void;
}

/** Shows live while dragging (onPreview), saves on release. */
export function RangeSetting({ value, min, max, label, step = 5, unit = "%", onPreview, onSave }: RangeSettingProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const commit = () => draft !== value && onSave(draft);
  const change = (v: number) => { setDraft(v); onPreview(v); };
  return (
    <div className="range">
      <input type="range" min={min} max={max} step={step} value={draft} aria-label={label}
        onChange={(e) => change(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      <span className="range__value">{draft}{unit}</span>
    </div>
  );
}

/** Runs only the last call, after delay. Always calls fn from the latest render. */
export function useDebounced<A extends unknown[]>(fn: (...args: A) => void, delay: number) {
  const latest = useRef(fn);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { latest.current = fn; });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (...args: A) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => latest.current(...args), delay);
  };
}
