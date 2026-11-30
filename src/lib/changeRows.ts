// The changed-file rows as the list shows them (display order, collapsed folders hide their files). Read from the DOM
// so keyboard moves and range picks follow exactly what is on screen, in list or tree layout.
import type { DiffSource, FileSelection, Status } from "@/lib/types";

/** Identity of a row: the same path can be both staged and unstaged. */
export const rowKey = (s: { source: DiffSource; file: { path: string } }) => `${s.source}\u0000${s.file.path}`;

/** Staged files form one list; modified, untracked and conflicted files all sit in the working-tree lists. */
export type RowGroup = "staged" | "work";
export const groupOf = (source: DiffSource | string | undefined): RowGroup => (source === "staged" ? "staged" : "work");

export function changeRows(group?: RowGroup): HTMLElement[] {
  const all = [...document.querySelectorAll<HTMLElement>(".changes__lists .file[data-path]")];
  return group ? all.filter((r) => groupOf(r.dataset.source) === group) : all;
}

const isRow = (r: HTMLElement, sel: FileSelection | null) => r.dataset.path === sel?.file.path && r.dataset.source === sel?.source;

/** The row `step` away from sel. sameGroup: only rows of the same group. */
export function neighborRow(sel: FileSelection | null, step: 1 | -1, sameGroup = false): HTMLElement | null {
  const all = changeRows(sameGroup && sel ? groupOf(sel.source) : undefined);
  const at = all.findIndex((r) => isRow(r, sel));
  if (at < 0) return sameGroup ? null : all[step > 0 ? 0 : all.length - 1] ?? null;
  return all[at + step] ?? null;
}

export function selectionOf(row: HTMLElement | null, status: Status): FileSelection | null {
  const source = row?.dataset.source as DiffSource | undefined;
  if (!row || !source) return null;
  const list = source === "staged" ? status.staged : [...status.conflicted, ...status.unstaged];
  const file = list.find((f) => f.path === row.dataset.path);
  return file ? { file, source } : null;
}

/** Rows of one group from a to b (inclusive), in display order. */
export function rowsBetween(a: FileSelection, b: FileSelection, status: Status): FileSelection[] {
  const rows = changeRows(groupOf(b.source));
  const [i, j] = [rows.findIndex((r) => isRow(r, a)), rows.findIndex((r) => isRow(r, b))];
  const slice = i < 0 || j < 0 ? rows.filter((r) => isRow(r, b)) : rows.slice(Math.min(i, j), Math.max(i, j) + 1);
  return slice.map((r) => selectionOf(r, status)).filter((s): s is FileSelection => !!s);
}
