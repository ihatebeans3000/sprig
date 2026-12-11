// Search everywhere (⌘T / Shift twice). ↑↓ selects, ↵ opens. ⌘↵ runs the second action. A group's "more" row shows more in place.
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { usePaletteItems, type PaletteItem } from "@/hooks/usePaletteItems";
import { IS_MAC } from "@/lib/shortcuts";

interface PaletteProps {
  onClose: () => void;
  onOpenRepo: (path: string) => void;
}

function usePaletteKeys(items: PaletteItem[], choose: (item: PaletteItem, alt: boolean) => void, onClose: () => void) {
  const [active, setActive] = useState(0);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return onClose();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (items.length === 0 ? 0 : (i + step + items.length) % items.length));
    }
    if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      choose(items[active], IS_MAC ? e.metaKey : e.ctrlKey);
    }
  };
  return { active, setActive, onKeyDown };
}

/** Input, results, selected row. Choosing closes the palette and runs it. */
function usePalette(onClose: () => void, onOpenRepo: (path: string) => void) {
  const [query, setQuery] = useState("");
  const items = usePaletteItems(query, onOpenRepo);
  const choose = (item: PaletteItem, alt: boolean) => {
    if (item.isMore) return item.run();
    onClose();
    if (alt && item.alt) item.alt.run();
    else item.run();
  };
  const { active, setActive, onKeyDown } = usePaletteKeys(items, choose, onClose);
  useEffect(() => { setActive(0); }, [query, setActive]);
  return { query, setQuery, items, choose, active, setActive, onKeyDown };
}

export function Palette({ onClose, onOpenRepo }: PaletteProps) {
  const { query, setQuery, items, choose, active, setActive, onKeyDown } = usePalette(onClose, onOpenRepo);
  return (
    <div className="overlay overlay--top" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Search everywhere" onMouseDown={(e) => e.stopPropagation()}>
        <label className="palette__input">
          <Icon name="search" />
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown}
            placeholder="Branches, files, commits, actions" aria-label="Search" spellCheck={false} />
        </label>
        <PaletteList items={items} active={active} query={query} onHover={setActive} onChoose={choose} />
        <PaletteFooter item={items[active]} />
      </div>
    </div>
  );
}

interface PaletteListProps {
  items: PaletteItem[];
  active: number;
  query: string;
  onHover: (index: number) => void;
  onChoose: (item: PaletteItem, alt: boolean) => void;
}

function PaletteList({ items, active, query, onHover, onChoose }: PaletteListProps) {
  const activeRow = useRef<HTMLDivElement>(null);
  useEffect(() => { void activeRow.current?.scrollIntoView({ block: "nearest" }); }, [active]);
  if (items.length === 0) return <div className="palette__empty">{query.trim() ? "Nothing matches. Try part of a branch, file or commit message." : ""}</div>;
  return (
    <div className="palette__list" role="listbox">
      {items.map((item, i) => (
        <div key={item.key}>
          {(i === 0 || items[i - 1].group !== item.group) && <div className="palette__group">{item.group}</div>}
          <PaletteRow item={item} rowRef={i === active ? activeRow : undefined} isActive={i === active}
            onHover={() => i !== active && onHover(i)} onChoose={onChoose} />
        </div>
      ))}
    </div>
  );
}

interface PaletteRowProps {
  item: PaletteItem;
  rowRef: React.Ref<HTMLDivElement> | undefined;
  isActive: boolean;
  onHover: () => void;
  onChoose: (item: PaletteItem, alt: boolean) => void;
}

function PaletteRow({ item, rowRef, isActive, onHover, onChoose }: PaletteRowProps) {
  return (
    <div ref={rowRef} role="option" aria-selected={isActive} className={`pitem${isActive ? " pitem--active" : ""}${item.isMore ? " pitem--more" : ""}`}
      onMouseMove={onHover} onMouseDown={(e) => e.preventDefault()} onClick={(e) => onChoose(item, IS_MAC ? e.metaKey : e.ctrlKey)}>
      <Icon name={item.icon} size={15} />
      <span className="pitem__title">{item.title}</span>
      {item.detail && <span className="pitem__detail">{item.detail}</span>}
      {item.hint && <kbd className="kbd">{item.hint}</kbd>}
    </div>
  );
}

function PaletteFooter({ item }: { item: PaletteItem | undefined }) {
  const mod = IS_MAC ? "⌘" : "Ctrl+";
  return (
    <div className="palette__footer">
      <span><kbd className="kbd">↑↓</kbd> move</span>
      <span><kbd className="kbd">↵</kbd> {item?.isMore ? "show more" : "open"}</span>
      {item?.alt && <span><kbd className="kbd">{mod}↵</kbd> {item.alt.label}</span>}
      <span><kbd className="kbd">esc</kbd> close</span>
    </div>
  );
}
