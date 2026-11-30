// Command entry point. Shortcuts, the menu bar and the palette all come in through run(id).
// Each screen pushes a command layer (useCommandHandlers); lookup starts from the top layer.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { isAppKeyTarget } from "@/lib/keyGuard";
import { HAS_NATIVE_MENU, IS_MAC, matchShortcut, type CommandId } from "@/lib/shortcuts";

export type Handlers = Partial<Record<CommandId, () => void>>;

interface ShortcutValue {
  register: (layer: Handlers) => () => void;
  run: (id: CommandId) => void;
}

const ShortcutContext = createContext<ShortcutValue | null>(null);

function useKeyboard(run: (id: CommandId) => void) {
  useEffect(() => {
    // Keys aren't blocked in the macOS app: if blocked, WebKit treats them as handled and doesn't pass them to the menu bar.
    const onKey = (e: KeyboardEvent) => {
      const id = HAS_NATIVE_MENU ? null : matchShortcut(e);
      if (!id) return;
      e.preventDefault();
      run(id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run]);
}

/** Keys that act on the current selection, outside text fields only. */
const SELECTION_KEYS: Record<string, CommandId> = { Backspace: "delete", Enter: "stage_selected" };

/** ⌘⌫ runs "delete" and ⌘↵ runs "stage_selected" (Windows: Ctrl); each screen decides what they do. Not menu shortcuts,
 *  so text fields keep their own ⌘⌫ (delete to line start) and ⌘↵ (commit in the message box). */
function useSelectionKeys(run: (id: CommandId) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      const id = SELECTION_KEYS[e.key];
      if (!mod || !id || e.altKey || e.shiftKey || e.isComposing || !isAppKeyTarget(e)) return;
      e.preventDefault();
      run(id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run]);
}

function useMenuEvents(run: (id: CommandId) => void) {
  useEffect(() => {
    if (!HAS_NATIVE_MENU) return;
    const pending = listen<string>("menu", (e) => run(e.payload as CommandId));
    return () => void pending.then((stop) => stop()).catch(() => undefined);
  }, [run]);
}

/** Pressing Shift twice quickly with no other key opens the palette (IntelliJ style). */
function useDoubleShift(onDouble: () => void) {
  useEffect(() => {
    let last = 0;
    let isClean = false;
    const down = (e: KeyboardEvent) => { isClean = e.key === "Shift" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey; };
    const up = (e: KeyboardEvent) => {
      if (e.key !== "Shift" || !isClean) return;
      const now = Date.now();
      if (now - last < 400) { last = 0; onDouble(); } else last = now;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [onDouble]);
}

export function ShortcutProvider({ children }: { children: ReactNode }) {
  const layers = useRef<Handlers[]>([]);
  const run = useCallback((id: CommandId) => {
    const layer = [...layers.current].reverse().find((l) => l[id]);
    layer?.[id]?.();
  }, []);
  const register = useCallback((layer: Handlers) => {
    layers.current = [...layers.current, layer];
    return () => { layers.current = layers.current.filter((l) => l !== layer); };
  }, []);
  const openSearch = useCallback(() => run("search"), [run]);
  useKeyboard(run);
  useSelectionKeys(run);
  useMenuEvents(run);
  useDoubleShift(openSearch);
  return <ShortcutContext.Provider value={{ register, run }}>{children}</ShortcutContext.Provider>;
}

export function useRunCommand(): (id: CommandId) => void {
  const value = useContext(ShortcutContext);
  if (!value) throw new Error("useRunCommand needs ShortcutProvider");
  return value.run;
}

/** Registers command handlers while this screen is mounted. Assumes the handler set (keys) doesn't change. */
export function useCommandHandlers(handlers: Handlers) {
  useCommandLayer(handlers, true);
}

/** Puts a command layer on top only while isActive (e.g. ⌘S becomes "Save" while the editor has focus). */
export function useCommandLayer(handlers: Handlers, isActive: boolean) {
  const value = useContext(ShortcutContext);
  if (!value) throw new Error("useCommandLayer needs ShortcutProvider");
  const latest = useRef(handlers);
  useLayoutEffect(() => { latest.current = handlers; });
  const { register } = value;
  useEffect(() => {
    if (!isActive) return;
    const proxy: Handlers = {};
    (Object.keys(latest.current) as CommandId[]).forEach((id) => { proxy[id] = () => latest.current[id]?.(); });
    return register(proxy);
  }, [register, isActive]);
}
