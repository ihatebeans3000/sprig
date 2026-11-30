import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MenuEntry, OpenMenu } from "@/context/MenuContext";

/** Adjusts the position so the menu stays on screen. */
function useMenuPosition(menu: OpenMenu) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ left: Math.min(menu.x, window.innerWidth - r.width - 8), top: Math.min(menu.y, window.innerHeight - r.height - 8) });
  }, [menu]);
  return { box, pos };
}

/** Closes on outside click or Esc. Clicking an item closes the menu, then runs it. */
export function ContextMenuView({ menu, onClose }: { menu: OpenMenu; onClose: () => void }) {
  const { box, pos } = useMenuPosition(menu);
  useCloseOnOutside(onClose);
  return (
    <div className="ctxmenu" ref={box} style={pos} role="menu" onMouseDown={(e) => e.stopPropagation()}>
      {menu.items.map((item, i) => (item === "separator" ? <div key={i} className="ctxmenu__sep" /> : <MenuItem key={i} item={item} onClose={onClose} />))}
    </div>
  );
}

function MenuItem({ item, onClose }: { item: Exclude<MenuEntry, "separator">; onClose: () => void }) {
  return (
    <button role="menuitem" className={item.danger ? "ctxmenu__item ctxmenu__item--danger" : "ctxmenu__item"}
      disabled={item.disabled} onClick={() => { onClose(); item.run(); }}>
      <span>{item.label}</span>
      {item.hint && <span className="ctxmenu__hint">{item.hint}</span>}
    </button>
  );
}

function useCloseOnOutside(onClose: () => void) {
  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
}
