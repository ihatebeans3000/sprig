// History screen: drag the divider between commit list and commit detail to split the height. Only the CSS variable while dragging; saved to settings on release.
import type { RefObject } from "react";
import { useSettings } from "@/context/SettingsContext";

const DEFAULT_SPLIT = 40;
const clamp = (pct: number) => Math.round(Math.min(85, Math.max(15, pct)));

function trackRowDrag(e: React.PointerEvent<HTMLDivElement>, box: DOMRect, onMove: (pct: number) => void, onDone: (pct: number) => void) {
  const handle = e.currentTarget;
  let pct = clamp(((e.clientY - box.top) / box.height) * 100);
  handle.setPointerCapture(e.pointerId);
  document.body.classList.add("is-resizing-rows");
  const move = (ev: PointerEvent) => { pct = clamp(((ev.clientY - box.top) / box.height) * 100); onMove(pct); };
  const end = () => {
    handle.removeEventListener("pointermove", move);
    document.body.classList.remove("is-resizing-rows");
    onDone(pct);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end, { once: true });
  handle.addEventListener("pointercancel", end, { once: true });
}

export function useHistorySplit(container: RefObject<HTMLDivElement | null>) {
  const { settings, saveSettings } = useSettings();
  const setLive = (pct: number) => container.current?.style.setProperty("--history-split", `${pct}%`);
  const save = (historySplit: number) => void saveSettings({ ...settings, historySplit });
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = container.current?.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    trackRowDrag(e, box, setLive, (pct) => pct !== settings.historySplit && save(pct));
  };
  return { split: settings.historySplit || DEFAULT_SPLIT, startDrag, reset: () => { setLive(DEFAULT_SPLIT); save(DEFAULT_SPLIT); } };
}
