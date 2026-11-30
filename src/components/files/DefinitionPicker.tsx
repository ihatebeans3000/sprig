// Definition candidates when several match (by name only, so other definitions with the same name appear too), or usages on ⌘+click at a definition: list + preview.
// ↑↓ selects, Enter or double-click opens. Esc closes. Looks the same as the Find in Files dialog.
import { useEffect, useRef, useState } from "react";
import { Marked, Preview } from "@/components/files/FindInFiles";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { FindItem, FindOptions } from "@/hooks/useFindInFiles";
import type { DefinitionChoice } from "@/hooks/useGoToDefinition";
import type { Definition } from "@/lib/types";

const OPTIONS: FindOptions = { caseSensitive: true, wholeWord: true, regex: false, scope: "project" };
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const itemOf = (d: Definition): FindItem => ({ kind: "hit", hit: { path: d.path, line: d.line, text: d.text } });

interface RowProps {
  def: Definition;
  name: string;
  isPicked: boolean;
  onPick: () => void;
  onOpen: () => void;
  showKind: boolean;
}

function DefRow({ def, name, isPicked, onPick, onOpen, showKind }: RowProps) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { if (isPicked) row.current?.scrollIntoView({ block: "nearest" }); }, [isPicked]);
  return (
    <div ref={row} role="option" aria-selected={isPicked} className={isPicked ? "findall__row findall__row--picked" : "findall__row"} onClick={onPick} onDoubleClick={onOpen}>
      {showKind && <span className="findall__kind">{def.kind}</span>}
      <span className="findall__text"><Marked text={def.text} query={name} options={OPTIONS} /></span>
      <span className="findall__where" title={def.label}>{def.isExternal ? def.label.split("/")[0] + " · " : ""}{nameOf(def.label)}:{def.line}</span>
    </div>
  );
}

function countText(choice: DefinitionChoice): string {
  const n = choice.defs.length;
  if (choice.mode === "usages") return `${n >= 1000 ? "1000+" : n} ${n === 1 ? "usage" : "usages"} in ${new Set(choice.defs.map((d) => d.path)).size} files`;
  return `${n >= 100 ? "100+" : n} definitions with this name`;
}

interface PickerProps {
  choice: DefinitionChoice;
  onOpen: (def: Definition) => void;
  onClose: () => void;
}

/** Selected candidate, open (closes the dialog, then opens), ↑↓/Enter/Esc. */
function usePicker({ choice, onOpen, onClose }: PickerProps) {
  const [at, setAt] = useState(0);
  const picked = choice.defs[at];
  const open = (def: Definition) => { onClose(); onOpen(def); };
  useEscapeKey(onClose);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") return picked && open(picked);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.min(choice.defs.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))); }
  };
  return { at, setAt, picked, open, onKey };
}

export function DefinitionPicker(props: PickerProps) {
  const { choice, onClose } = props;
  const { at, setAt, picked, open, onKey } = usePicker(props);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  return (
    <div className="overlay overlay--top" onMouseDown={onClose}>
      <div ref={box} className="findall findall--defs" role="dialog" aria-modal="true" aria-label={`Definitions of ${choice.name}`} tabIndex={-1} onKeyDown={onKey} onMouseDown={(e) => e.stopPropagation()}>
        <div className="findall__scope">
          <span>{choice.mode === "usages" && "Usages of "}<b className="findall__title">{choice.name}</b></span>
          <span className="findall__status">{countText(choice)}</span>
        </div>
        <div className="findall__results" role="listbox" aria-label="Definitions">
          {choice.defs.map((d, i) => <DefRow key={`${d.path}:${d.line}`} def={d} name={choice.name} isPicked={i === at} onPick={() => setAt(i)} onOpen={() => open(d)} showKind={choice.mode === "definitions"} />)}
        </div>
        <Preview item={picked ? itemOf(picked) : null} query={choice.name} options={OPTIONS} />
      </div>
    </div>
  );
}
