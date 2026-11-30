// Commit detail: drag the divider between the top info strip (author, message) and the files/diff below to set the strip's height.
// While dragging only the CSS variable changes; on release it's saved to settings. Double-clicking the divider resets to fit content (auto).
import type { RefObject } from "react";
import { useSettings } from "@/context/SettingsContext";

/** Minimum info strip height, and minimum height left for the files/diff below (px). */
const INFO_MIN = 56;
const BODY_MIN = 140;

function trackHeightDrag(e: React.PointerEvent<HTMLDivElement>, start: number, max: number, onMove: (px: number) => void, onDone: (px: number) => void) {
  const handle = e.currentTarget;
  const [startY, clamp] = [e.clientY, (px: number) => Math.round(Math.min(max, Math.max(INFO_MIN, px)))];
  let px = clamp(start);
  handle.setPointerCapture(e.pointerId);
  document.body.classList.add("is-resizing-rows");
  const move = (ev: PointerEvent) => { px = clamp(start + ev.clientY - startY); onMove(px); };
  const end = () => {
    handle.removeEventListener("pointermove", move);
    document.body.classList.remove("is-resizing-rows");
    onDone(px);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end, { once: true });
  handle.addEventListener("pointercancel", end, { once: true });
}

/** section: the whole commit detail (.cdetail). style is the height variable to set on that element. */
export function useDetailInfoHeight(section: RefObject<HTMLElement | null>) {
  const { settings, patchSettings } = useSettings();
  const setLive = (px: number) => section.current?.style.setProperty("--detail-info-height", `${px}px`);
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = section.current;
    const info = box?.querySelector(".info");
    if (!box || !info) return;
    e.preventDefault();
    const max = Math.max(INFO_MIN, box.getBoundingClientRect().height - BODY_MIN);
    trackHeightDrag(e, info.getBoundingClientRect().height, max, setLive, (px) => void patchSettings({ detailInfoHeight: px }));
  };
  const reset = () => {
    section.current?.style.removeProperty("--detail-info-height");
    void patchSettings({ detailInfoHeight: 0 });
  };
  const height = settings.detailInfoHeight;
  const style = (height > 0 ? { "--detail-info-height": `${height}px` } : {}) as React.CSSProperties;
  return { style, startDrag, reset };
}

/** Resize handle on the info strip's bottom edge. */
export function InfoGrip({ onDrag, onReset }: { onDrag: (e: React.PointerEvent<HTMLDivElement>) => void; onReset: () => void }) {
  return (
    <div className="hsplit">
      <div className="hsplit__grip" role="separator" aria-orientation="horizontal" aria-label="Resize commit message area"
        title="Drag to resize. Double-click to fit the message." onPointerDown={onDrag} onDoubleClick={onReset} />
    </div>
  );
}
