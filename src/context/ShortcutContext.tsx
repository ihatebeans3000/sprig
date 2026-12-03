// Command entry point. Shortcuts, the menu bar and the palette all come in through run(id).
// Each screen pushes a command layer (useCommandHandlers); lookup starts from the top layer.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { isAppKeyTarget } from "@/lib/keyGuard";
import { HAS_NATIVE_MENU, IS_MAC, matchShortcut, type CommandId } from "@/lib/shortcuts";

export type Handlers = Partial<Record<CommandId, () => void>>;

interface ShortcutValue {
  register: (layer: Handlers) => () => void;
  /** true if a screen handled it. */
  run: (id: CommandId) => boolean;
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

/**
 * Context keys: they act only where a screen handles them (Changes: ↵ stages, ⌫ discards, ⌘↵ commits…), outside text
 * fields, dialogs and menus, and are left alone otherwise. Not menu shortcuts, so a text field keeps its own ⌘↵, ⌘⌫ and ↵,
 * and a focused button keeps ↵. ⌘C only takes over with no text selected.
 */
function contextCommand(e: KeyboardEvent): CommandId | null {
  const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (e.altKey || e.isComposing) return null;
  if (!mod && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
    if (e.target instanceof Element && e.target.closest("button, a, [role='tab'], [role='menuitem']")) return null;
    return e.key === "Enter" ? "stage_selected" : e.key === "Backspace" ? "delete" : null;
  }
  if (!mod) return null;
  if (e.key === "Enter") return e.shiftKey ? "commit_push" : "commit";
  if (e.shiftKey) return null;
  if (e.key === "Backspace") return "delete";
  return e.code === "KeyC" && !window.getSelection()?.toString() ? "copy_selection" : null;
}

function useContextKeys(run: (id: CommandId) => boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = isAppKeyTarget(e) ? contextCommand(e) : null;
      if (id && run(id)) e.preventDefault();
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
    return !!layer;
  }, []);
  const register = useCallback((layer: Handlers) => {
    layers.current = [...layers.current, layer];
    return () => { layers.current = layers.current.filter((l) => l !== layer); };
  }, []);
  const openSearch = useCallback(() => run("search"), [run]);
  useKeyboard(run);
  useContextKeys(run);
  useMenuEvents(run);
  useDoubleShift(openSearch);
  return <ShortcutContext.Provider value={{ register, run }}>{children}</ShortcutContext.Provider>;
}

export function useRunCommand(): (id: CommandId) => boolean {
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
