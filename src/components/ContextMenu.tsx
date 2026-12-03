import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import type { MenuEntry, OpenMenu } from "@/context/MenuContext";

type Item = Exclude<MenuEntry, "separator">;
type SubItem = Extract<Item, { items: MenuEntry[] }>;
const isSub = (item: Item): item is SubItem => "items" in item;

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
  useCloseOnOutside(onClose);
  return <MenuPanel menu={menu} onClose={onClose} />;
}

/** One panel. A submenu item opens its own panel beside it (as a sibling, so it isn't clipped by this one). */
function MenuPanel({ menu, onClose }: { menu: OpenMenu; onClose: () => void }) {
  const { box, pos } = useMenuPosition(menu);
  const [sub, setSub] = useState<{ at: number; menu: OpenMenu } | null>(null);
  const hover = (i: number, item: Item, el: HTMLElement) => {
    if (!isSub(item) || item.disabled) return setSub(null);
    const r = el.getBoundingClientRect();
    setSub({ at: i, menu: { x: r.right + 2, y: r.top - 5, items: item.items } });
  };
  return (
    <>
      <div className="ctxmenu" ref={box} style={pos} role="menu" onMouseDown={(e) => e.stopPropagation()}>
        {menu.items.map((item, i) => (item === "separator" ? <div key={i} className="ctxmenu__sep" />
          : <MenuItem key={i} item={item} isOpen={sub?.at === i} onHover={(el) => hover(i, item, el)} onClose={onClose} />))}
      </div>
      {sub && <MenuPanel key={sub.at} menu={sub.menu} onClose={onClose} />}
    </>
  );
}

interface MenuItemProps {
  item: Item;
  isOpen: boolean;
  onHover: (el: HTMLElement) => void;
  onClose: () => void;
}

function MenuItem({ item, isOpen, onHover, onClose }: MenuItemProps) {
  const cls = ["ctxmenu__item", "danger" in item && item.danger && "ctxmenu__item--danger", isOpen && "ctxmenu__item--open"].filter(Boolean).join(" ");
  const click = (el: HTMLElement) => (isSub(item) ? onHover(el) : (onClose(), item.run()));
  return (
    <button role="menuitem" aria-haspopup={isSub(item) ? "menu" : undefined} aria-expanded={isSub(item) ? isOpen : undefined} className={cls}
      disabled={item.disabled} onMouseEnter={(e) => onHover(e.currentTarget)} onClick={(e) => click(e.currentTarget)}>
      {"image" in item && item.image && <img className="ctxmenu__image" src={item.image} alt="" />}
      <span>{item.label}</span>
      {"hint" in item && item.hint && <span className="ctxmenu__hint">{item.hint}</span>}
      {isSub(item) && <span className="ctxmenu__more"><Icon name="chevron" size={12} /></span>}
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
