// Drag a vertical divider (sidebar, file list) to resize. While dragging only the CSS variable changes; on release it's saved to settings.
import { useSettings } from "@/context/SettingsContext";

export type WidthSetting = "sidebarWidth" | "fileListWidth";

interface ColumnSpec {
  key: WidthSetting;
  cssVar: string;
  min: number;
  max: number;
  fallback: number;
}

export const SIDEBAR_COLUMN: ColumnSpec = { key: "sidebarWidth", cssVar: "--sidebar-width", min: 180, max: 520, fallback: 260 };
export const FILE_LIST_COLUMN: ColumnSpec = { key: "fileListWidth", cssVar: "--file-list-width", min: 220, max: 720, fallback: 340 };

/** While the handle is held, width follows the pointer; on release the final width goes to onDone. */
function trackDrag(e: React.PointerEvent<HTMLDivElement>, spec: ColumnSpec, startWidth: number, onDone: (width: number) => void) {
  const handle = e.currentTarget;
  const startX = e.clientX;
  let width = startWidth;
  handle.setPointerCapture(e.pointerId);
  document.body.classList.add("is-resizing");
  const move = (ev: PointerEvent) => {
    width = Math.round(Math.min(spec.max, Math.max(spec.min, startWidth + ev.clientX - startX)));
    document.documentElement.style.setProperty(spec.cssVar, `${width}px`);
  };
  const end = () => {
    handle.removeEventListener("pointermove", move);
    document.body.classList.remove("is-resizing");
    onDone(width);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end, { once: true });
  handle.addEventListener("pointercancel", end, { once: true });
}

export function useColumnResize(spec: ColumnSpec) {
  const { settings, saveSettings } = useSettings();
  const current = settings[spec.key] || spec.fallback;
  const save = (width: number) => void saveSettings({ ...settings, [spec.key]: width });
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    trackDrag(e, spec, current, (width) => width !== current && save(width));
  };
  const reset = () => {
    document.documentElement.style.setProperty(spec.cssVar, `${spec.fallback}px`);
    save(spec.fallback);
  };
  return { startDrag, reset };
}

/** Right-edge resize handle. Parent must be position: relative. */
export function ColumnGrip({ spec, label }: { spec: ColumnSpec; label: string }) {
  const { startDrag, reset } = useColumnResize(spec);
  return (
    <div className="col-grip" role="separator" aria-orientation="vertical" aria-label={label}
      title="Drag to resize. Double-click to reset." onPointerDown={startDrag} onDoubleClick={reset} />
  );
}
