// Windows app: the window has no native title bar (tauri.windows.conf.json), so the minimize, maximize and close
// buttons sit at the top right over the top row, as in other Windows apps. Close asks the window to close, which the
// backend holds (and the page asks first) while the file editor has unsaved edits.
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";

/** Caption glyphs of Segoe Fluent Icons (Windows 11), also in Segoe MDL2 Assets (Windows 10). */
const GLYPH = { minimize: "", maximize: "", restore: "", close: "" };

function useIsMaximized() {
  const [isMaximized, setMaximized] = useState(false);
  useEffect(() => {
    const win = getCurrentWindow();
    const check = () => void win.isMaximized().then(setMaximized).catch(() => undefined);
    check();
    const listening = win.onResized(check);
    return () => void listening.then((stop) => stop()).catch(() => undefined);
  }, []);
  return isMaximized;
}

export function WindowControls() {
  const win = getCurrentWindow();
  const isMaximized = useIsMaximized();
  const size = isMaximized ? { label: "Restore down", glyph: GLYPH.restore } : { label: "Maximize", glyph: GLYPH.maximize };
  return (
    <div className="wincontrols" role="group" aria-label="Window">
      <button type="button" className="wincontrols__btn" aria-label="Minimize" title="Minimize" onClick={() => void win.minimize()}>{GLYPH.minimize}</button>
      <button type="button" className="wincontrols__btn" aria-label={size.label} title={size.label} onClick={() => void win.toggleMaximize()}>{size.glyph}</button>
      <button type="button" className="wincontrols__btn wincontrols__btn--close" aria-label="Close" title="Close" onClick={() => void win.close()}>{GLYPH.close}</button>
    </div>
  );
}
