// Context menu. openMenu(event, items) opens at the click point, openMenuAt(x, y, items) at a given point.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ContextMenuView } from "@/components/ContextMenu";

export type MenuEntry =
  /** image: a small picture before the label (an app's icon), as a URL. */
  | { label: string; run: () => void; hint?: string; danger?: boolean; disabled?: boolean; image?: string }
  /** A submenu: opens beside the item on hover or click. */
  | { label: string; items: MenuEntry[]; disabled?: boolean }
  | "separator";

export interface OpenMenu {
  x: number;
  y: number;
  items: MenuEntry[];
}

interface MenuValue {
  openMenu: (event: React.MouseEvent, items: MenuEntry[]) => void;
  openMenuAt: (x: number, y: number, items: MenuEntry[]) => void;
}

const MenuContext = createContext<MenuValue | null>(null);

function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA"].includes(target.tagName));
}

/**
 * Never shows the webview's default menu (Reload, Inspect Element). Blocks it first in the capture phase (inputs get the system edit menu);
 * if the event bubbles up with no app menu opened, shows Copy only when text is selected.
 */
function useBlockWebviewMenu(setMenu: (menu: OpenMenu) => void) {
  useEffect(() => {
    const block = (e: MouseEvent) => { if (!isEditable(e.target)) e.preventDefault(); };
    const offerCopy = (e: MouseEvent) => {
      const text = window.getSelection()?.toString() ?? "";
      if (isEditable(e.target) || !text.trim()) return;
      setMenu({ x: e.clientX, y: e.clientY, items: [{ label: "Copy", run: () => void navigator.clipboard.writeText(text).catch(() => undefined) }] });
    };
    window.addEventListener("contextmenu", block, true);
    window.addEventListener("contextmenu", offerCopy);
    return () => { window.removeEventListener("contextmenu", block, true); window.removeEventListener("contextmenu", offerCopy); };
  }, [setMenu]);
}

export function MenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  useBlockWebviewMenu(setMenu);
  const openMenu = useCallback((event: React.MouseEvent, items: MenuEntry[]) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, items });
  }, []);
  const openMenuAt = useCallback((x: number, y: number, items: MenuEntry[]) => setMenu({ x, y, items }), []);
  return (
    <MenuContext.Provider value={{ openMenu, openMenuAt }}>
      {children}
      {menu && <ContextMenuView menu={menu} onClose={() => setMenu(null)} />}
    </MenuContext.Provider>
  );
}

export function useContextMenu(): MenuValue {
  const value = useContext(MenuContext);
  if (!value) throw new Error("useContextMenu needs MenuProvider");
  return value;
}
