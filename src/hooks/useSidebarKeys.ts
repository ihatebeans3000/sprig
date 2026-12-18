// Keys in the sidebar's ref list, tree style. ↑↓ steps between rows as a click would (a branch, tag, worktree or stash
// shows in history; a folder is only stepped on, not opened or closed). → opens a closed folder, or steps into an open
// one. ← closes an open folder, or steps out to the folder holding the row. ↓ in the filter steps onto the first row.
// Rows are read from the DOM (every .side-row on screen, in order); the row stepped on carries data-cursor.
// While the keys move, the list carries data-keys and shows no hover: the row left under a resting mouse would otherwise
// look like a second selection. Moving the mouse brings hover back.
import { useRef } from "react";
import { isPlainKey } from "@/lib/keyGuard";

const ROW = ".side-row";
const isFolder = (row: HTMLElement) => row.classList.contains("side-row--folder");
const isOpen = (row: HTMLElement) => row.getAttribute("aria-expanded") === "true";
/** How deep the row sits: a folder's indent, or a leaf's without the 16px its icon column adds (BranchTree indentOf). */
const levelOf = (row: HTMLElement) => (parseFloat(row.style.paddingLeft) || 0) - (isFolder(row) ? 0 : 16);

const rowsIn = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>(ROW)];
const cursorIn = (box: HTMLElement) => box.querySelector<HTMLElement>(`${ROW}[data-cursor]`) ?? box.querySelector<HTMLElement>(".side-row--shown");

function mark(box: HTMLElement, row: HTMLElement) {
  box.querySelectorAll("[data-cursor]").forEach((el) => el.removeAttribute("data-cursor"));
  row.setAttribute("data-cursor", "");
  row.scrollIntoView({ block: "nearest" });
}

/** Steps onto the row; a leaf is clicked (shown in history), a folder is left as it is. */
function stepOn(box: HTMLElement, row: HTMLElement | undefined, from: HTMLElement | null) {
  if (!row || row === from) return;
  mark(box, row);
  if (!isFolder(row)) row.click();
}

/** The folder holding rows[at]: the nearest folder above it, in the same section, that sits less deep. */
function parentOf(rows: HTMLElement[], at: number): HTMLElement | undefined {
  const section = rows[at].closest("section");
  for (let i = at - 1; i >= 0 && rows[i].closest("section") === section; i--) {
    if (isFolder(rows[i]) && levelOf(rows[i]) < levelOf(rows[at])) return rows[i];
  }
  return undefined;
}

function sideways(box: HTMLElement, rows: HTMLElement[], at: number, isRight: boolean) {
  const row = rows[at];
  if (!row) return;
  if (isFolder(row) && isOpen(row) !== isRight) return row.click();
  if (isRight) return isFolder(row) ? stepOn(box, rows[at + 1], row) : undefined;
  const parent = parentOf(rows, at);
  if (parent) mark(box, parent);
}

/** Handles the key; false if it isn't one of these. */
function handleKey(box: HTMLElement, key: string): boolean {
  const rows = rowsIn(box);
  const cursor = cursorIn(box);
  const at = cursor ? rows.indexOf(cursor) : -1;
  if (key === "ArrowDown") stepOn(box, rows[Math.min(rows.length - 1, at + 1)], cursor);
  else if (key === "ArrowUp") stepOn(box, rows[Math.max(0, at - 1)], cursor);
  else if (key === "ArrowRight" || key === "ArrowLeft") sideways(box, rows, at, key === "ArrowRight");
  else return false;
  return true;
}

/** Hover off while the keys move, back on when the mouse really moves (WebKit also sends a still one after a scroll). */
function useKeysHideHover() {
  const point = useRef("");
  const onMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const at = `${e.screenX},${e.screenY}`;
    if (at === point.current) return;
    point.current = at;
    e.currentTarget.removeAttribute("data-keys");
  };
  return { onMouseMove, hide: (box: HTMLElement) => box.setAttribute("data-keys", "") };
}

export function useSidebarKeys() {
  const box = useRef<HTMLDivElement>(null);
  const hover = useKeysHideHover();
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!box.current || !isPlainKey(e.nativeEvent) || !handleKey(box.current, e.key)) return;
    e.preventDefault();
    e.stopPropagation(); // Not also the Changes list's ↑↓.
    hover.hide(box.current);
  };
  const onMouseDown = (e: React.MouseEvent) => box.current && markClicked(box.current, e.target);
  const fromFilter = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" || !isPlainKey(e.nativeEvent) || !box.current) return;
    e.preventDefault();
    enterList(box.current);
  };
  return { listProps: { ref: box, tabIndex: -1, onKeyDown, onMouseDown, onMouseMove: hover.onMouseMove }, fromFilter };
}

/** A click marks the row, so the keys go on from there. */
function markClicked(box: HTMLElement, target: EventTarget) {
  const row = target instanceof Element ? target.closest<HTMLElement>(ROW) : null;
  if (row) mark(box, row);
}

/** ↓ in the filter: into the list, on its first row. */
function enterList(box: HTMLElement) {
  box.focus();
  box.querySelectorAll("[data-cursor]").forEach((el) => el.removeAttribute("data-cursor"));
  stepOn(box, rowsIn(box)[0], null);
}
